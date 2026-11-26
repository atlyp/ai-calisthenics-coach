// Gym Anywhere server logic: prompts, schemas, validation, fallbacks and the
// Claude calls. Handlers in api/*.js are thin wrappers around these so they can
// be tested with a fake client (no API key, no network).
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { matchExercise, TRACKABLE_NAMES } from '../../public/src/gym/match.js';

/** The one place the model name lives. */
export const MODEL = 'claude-opus-5-5';

export const SCAN_SYSTEM = `You are a calisthenics coach scouting a location for a workout. Look at the photo and identify every object or surface someone could safely use for bodyweight training. For each one, estimate its height relative to a person (floor, knee, hip, chest, overhead), say whether it looks sturdy enough to bear a person's weight, and list which exercise types it supports (pulling, pushing, dipping, step-ups, core, legs). Be conservative about safety: if you aren't sure something can hold a person's weight, mark it as not load-bearing. Also note the open floor space. Reply with JSON only, no other text.`;

export const BUILD_SYSTEM = `You are an expert calisthenics coach. Build a single workout that uses only the equipment provided plus the floor. Fit it into the time given, including a 3-minute warm-up and a 2-minute cool-down. Match the difficulty to the user's level, and include an easier and a harder version of every main exercise. Balance pushing, pulling, legs and core where the equipment allows. If there's a bar, include a pull-up or muscle-up progression suited to the level. Never use equipment that isn't on the list. Reply with JSON only.`;

// ---- Schemas ----------------------------------------------------------------------

const HEIGHTS = ['floor', 'knee', 'hip', 'chest', 'overhead'];
const SUPPORTS = ['pulling', 'pushing', 'dipping', 'step-ups', 'core', 'legs'];

export const ScanSchema = z.object({
  location_type: z.enum(['park', 'playground', 'home', 'hotel', 'office', 'other']),
  equipment: z.array(
    z.object({
      name: z.string(),
      height: z.enum(HEIGHTS),
      load_bearing: z.boolean(),
      confidence: z.number(),
      supports: z.array(z.enum(SUPPORTS)),
      safety_note: z.string(),
    }),
  ),
  floor_space: z.enum(['none', 'small', 'medium', 'large']),
  notes: z.string(),
});

const ExerciseSchema = z.object({
  name: z.string(),
  equipment: z.string(),
  sets: z.number(),
  reps: z.string(),
  rest_seconds: z.number(),
  easier: z.string(),
  harder: z.string(),
  cue: z.string(),
  rep_counter_supported: z.boolean(),
});

export const WorkoutSchema = z.object({
  title: z.string(),
  total_minutes: z.number(),
  blocks: z.array(z.object({ name: z.string(), exercises: z.array(ExerciseSchema) })),
});

// ---- Validation & fallbacks ---------------------------------------------------------

export class UserFacingError extends Error {
  constructor(message, status = 502, code = 'error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const clamp01 = (x) => Math.min(1, Math.max(0, Number(x) || 0));

/** Clean a scan; the floor always counts, so the result is never empty. */
export function normalizeScan(raw) {
  const scan = ScanSchema.parse(raw);
  const equipment = scan.equipment
    .filter((e) => e.name.trim())
    .map((e) => ({ ...e, name: e.name.trim(), confidence: clamp01(e.confidence) }));
  const floorListed = equipment.some((e) => /floor|ground|grass/i.test(e.name));
  if (!floorListed) {
    equipment.push({
      name: 'open floor',
      height: 'floor',
      load_bearing: true,
      confidence: 1,
      supports: ['pushing', 'core', 'legs'],
      safety_note: scan.floor_space === 'none' ? 'Very little space: keep movements small.' : '',
    });
  }
  const usable = equipment.some((e) => e.load_bearing && !/floor|ground|grass/i.test(e.name));
  return { ...scan, equipment, nothing_usable: !usable };
}

/** Request body for build-workout: validated and trimmed. */
export function parseBuildRequest(body) {
  const req = z
    .object({
      equipment: z.array(z.string().min(1).max(80)).max(30).default([]),
      minutes: z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(45)]),
      level: z.enum(['beginner', 'intermediate', 'advanced']),
    })
    .safeParse(body ?? {});
  if (!req.success) throw new UserFacingError('Pick a time (10, 20, 30 or 45 min) and a level.', 400, 'bad_request');
  const equipment = [...new Set(req.data.equipment.map((s) => s.trim()).filter(Boolean))];
  if (!equipment.some((e) => /floor|ground|grass/i.test(e))) equipment.push('open floor');
  return { ...req.data, equipment };
}

/**
 * Check a generated workout: it must have exercises, only use listed
 * equipment, and `rep_counter_supported` is decided here (true only when the
 * app's camera counter really tracks the exercise), with `exercise_id` attached.
 */
export function normalizeWorkout(raw, equipment) {
  const w = WorkoutSchema.parse(raw);
  const allowed = equipment.map((e) => e.toLowerCase());
  const okEquipment = (name) => {
    const n = name.toLowerCase().trim();
    return !n || /^(none|floor|ground|bodyweight|open floor|no equipment)/.test(n) || allowed.some((a) => n.includes(a) || a.includes(n));
  };
  const blocks = w.blocks
    .map((b) => ({
      name: b.name,
      exercises: b.exercises
        .filter((x) => okEquipment(x.equipment))
        .map((x) => {
          const id = matchExercise(x.name);
          return { ...x, sets: Math.max(1, Math.round(x.sets)), rest_seconds: Math.max(0, Math.round(x.rest_seconds)), rep_counter_supported: !!id, exercise_id: id };
        }),
    }))
    .filter((b) => b.exercises.length);
  if (!blocks.length) throw new Error('Workout had no usable exercises');
  return { ...w, blocks };
}

// ---- Claude calls ------------------------------------------------------------------------

let client = null;
export function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new UserFacingError("Gym Anywhere isn't switched on yet: the server has no API key.", 503, 'no_key');
  }
  client ??= new Anthropic();
  return client;
}

/**
 * One structured-output call with a single retry if the JSON is missing or
 * invalid. `check` turns the parsed output into the final result (or throws).
 */
export async function askJson(anthropic, { system, content, schema, check, maxTokens = 8000, effort = 'low', refusedMessage = "The coach couldn't work with that photo. Try a different one." }) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      res = await anthropic.messages.parse({
        model: MODEL,
        max_tokens: maxTokens,
        system,
        output_config: { effort, format: zodOutputFormat(schema) },
        messages: [{ role: 'user', content }],
      });
    } catch (err) {
      throw toUserError(err);
    }
    if (res.stop_reason === 'refusal') throw new UserFacingError(refusedMessage, 422, 'refused');
    try {
      if (!res.parsed_output) throw new Error('No JSON in reply');
      return check(res.parsed_output);
    } catch (err) {
      lastErr = err; // retry once
    }
  }
  throw new UserFacingError("The coach got confused reading that. Please try again.", 502, 'bad_json');
}

export function toUserError(err) {
  if (err instanceof UserFacingError) return err;
  if (err instanceof Anthropic.AuthenticationError) return new UserFacingError("Gym Anywhere isn't set up correctly (API key rejected).", 503, 'auth');
  if (err instanceof Anthropic.RateLimitError) return new UserFacingError('Lots of people are scouting gyms right now. Try again in a minute.', 429, 'rate_limited');
  if (err instanceof Anthropic.BadRequestError) return new UserFacingError("That photo couldn't be read. Try another one.", 400, 'bad_request');
  if (err instanceof Anthropic.APIConnectionError) return new UserFacingError("Couldn't reach the AI coach. Check your connection and try again.", 503, 'connection');
  if (err instanceof Anthropic.APIError) return new UserFacingError('The AI coach is having a moment. Try again shortly.', 502, 'api_error');
  return new UserFacingError('Something went wrong. Please try again.', 500, 'internal');
}

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 3_500_000;

/** POST /api/scan-space body: {image: base64 (no data: prefix), media_type}. */
export async function scanSpace(body, anthropic = getClient()) {
  const image = typeof body?.image === 'string' ? body.image.replace(/^data:[^,]+,/, '') : '';
  const mediaType = body?.media_type ?? 'image/jpeg';
  if (!image || !IMAGE_TYPES.has(mediaType)) throw new UserFacingError('Send a JPEG photo.', 400, 'bad_request');
  if (image.length * 0.75 > MAX_IMAGE_BYTES) throw new UserFacingError('That photo is too big. Try again (the app shrinks it automatically).', 413, 'too_large');
  return askJson(anthropic, {
    system: SCAN_SYSTEM,
    schema: ScanSchema,
    check: normalizeScan,
    content: [
      { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
      { type: 'text', text: 'Scout this space for a bodyweight workout.' },
    ],
  });
  // The image only ever lives in this request: it is not stored or logged.
}

/** POST /api/build-workout body: {equipment: string[], minutes, level}. */
export async function buildWorkout(body, anthropic = getClient()) {
  const req = parseBuildRequest(body);
  const text = [
    `Equipment available: ${req.equipment.join('; ')}.`,
    `Time: ${req.minutes} minutes. Level: ${req.level}.`,
    `The app's camera rep counter can track these exercises: ${TRACKABLE_NAMES.join(', ')}. Prefer them where they fit, and use these exact names.`,
    'Use "reps" like "8", "8 per leg" or "30s". rest_seconds is the rest after each set.',
  ].join('\n');
  return askJson(anthropic, {
    system: BUILD_SYSTEM,
    schema: WorkoutSchema,
    check: (raw) => normalizeWorkout(raw, req.equipment),
    content: text,
  });
}

// ---- abuse protection ---------------------------------------------------------------
const ALLOWED_HOSTS = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
export function sameOrigin(req) {
  const origin = req.headers?.origin || req.headers?.referer || '';
  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const own = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '');
  return host === own || ALLOWED_HOSTS.test(host);
}
// Per-instance sliding window: 12 AI calls / 10 min per IP. Best effort (serverless
// instances don't share memory); the Anthropic console spend limit is the hard cap.
const hits = new Map();
export function rateLimited(ip, now = Date.now(), limit = 12, windowMs = 600_000) {
  if (!ip) return false;
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > limit;
}

/** Shared Vercel handler wrapper: POST only, JSON in/out, friendly errors, no logging of bodies. */
export function handler(fn) {
  return async (req, res) => {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ error: 'Use POST.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    // Only our own app may call the AI endpoints (stops other sites spending the API key).
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Not allowed.', code: 'forbidden' });
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    if (rateLimited(ip)) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.', code: 'rate_limited' });
    try {
      let body;
      try {
        body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      } catch {
        throw new UserFacingError('Bad request.', 400, 'bad_request');
      }
      return res.status(200).json(await fn(body));
    } catch (err) {
      const e = toUserError(err);
      if (e.status >= 500) console.error('gym-anywhere', e.code, err?.constructor?.name); // never log the request
      return res.status(e.status).json({ error: e.message, code: e.code });
    }
  };
}
