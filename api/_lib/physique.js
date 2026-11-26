// Dream Physique: compares a photo of the user with their goal physique (Claude vision)
// and returns their stage, a body-fat RANGE, strengths and gaps, a realistic timeline
// and a plan matched to THEIR level, respecting injuries. Photos are never stored here.
import { z } from 'zod';
import { askJson, getClient, UserFacingError } from './gym.js';
import { LIBRARY } from '../../public/src/game/library.js';

export const PHYSIQUE_SYSTEM = `You are an encouraging, expert calisthenics and physique coach. You receive an adult's training details and photos: their current physique (front, maybe side) and a goal physique they admire.

Your job:
1. Estimate their current training stage (Beginner, Novice, Intermediate, Advanced, Elite) and a rough body-fat RANGE (a span of about 4-6 percentage points, never a single number).
2. Say what is already developed and what needs work, area by area: shoulders, back width, chest, arms, core, legs. Rate each 1-5 for the current photo and for the goal.
3. Describe what the goal physique emphasizes and the main gap to close.
4. Give a realistic timeline range in months for getting most of the way there, assuming consistent training and nutrition. Be honest and evidence-based: natural muscle gain is slow.
5. Build a weekly plan matched to their CURRENT level (not the goal's level): a 7-day split (Sunday first) using their days per week, the key exercises (choose ids only from the provided list), skill-tree progressions to focus on, low-impact cardio options, and basic nutrition direction (protein range in g per kg, and deficit / maintenance / surplus).

Rules you must follow:
- Tone: motivating, respectful and specific. Never body-shame, never comment on attractiveness, skin, face, clothing or anything unrelated to fitness.
- Respect every injury: never include exercises or cardio that load an injured area (for a bad knee: no jumping, running, stair climber or deep loaded knee bends; offer cycling, swimming or walking instead).
- If the goal photo looks edited, filtered, enhanced, or the physique would need many years or performance-enhancing drugs, say so kindly in goal_realism and set realistic expectations.
- If a photo is unusable (not a person, too dark, heavily covered, more than one person, appears to be a minor), set photo_check.usable to false, explain briefly and still return the rest of the fields with neutral defaults.
- These are rough visual estimates, not medical advice.
Reply with JSON only.`;

export const AREAS = ['shoulders', 'back_width', 'chest', 'arms', 'core', 'legs'];
export const STAGES = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'];
const FOCI = ['push', 'pull', 'legs', 'core', 'full', 'upper', 'lower', 'rest'];
const TREES = ['pull', 'push', 'dip', 'handstand', 'lsit', 'lever', 'pistol'];
const EX_IDS = LIBRARY.map((e) => e.id);

export const PhysiqueSchema = z.object({
  photo_check: z.object({ usable: z.boolean(), issue: z.string() }),
  goal_realism: z.object({ looks_edited_or_unrealistic: z.boolean(), note: z.string() }),
  stage: z.enum(STAGES),
  body_fat_range: z.object({ low: z.number(), high: z.number() }),
  areas: z.array(z.object({ area: z.enum(AREAS), current: z.number(), goal: z.number(), note: z.string() })),
  goal_emphasis: z.string(),
  gap_summary: z.string(),
  timeline: z.object({ min_months: z.number(), max_months: z.number(), note: z.string() }),
  plan: z.object({
    weekly_split: z.array(z.object({ focus: z.enum(FOCI), label: z.string() })),
    focus_areas: z.array(z.enum(['push', 'pull', 'legs', 'core', 'full', 'skills', 'fatloss', 'muscle', 'strength'])),
    key_exercises: z.array(z.object({ id: z.string(), sets: z.number(), reps: z.string(), why: z.string() })),
    skill_focus: z.array(z.object({ tree: z.enum(TREES), note: z.string() })),
    cardio: z.array(z.object({ name: z.string(), minutes: z.number(), per_week: z.number(), low_impact: z.boolean() })),
    nutrition: z.object({ protein_g_per_kg_low: z.number(), protein_g_per_kg_high: z.number(), calories: z.enum(['deficit', 'maintenance', 'surplus']), note: z.string() }),
    avoid: z.array(z.string()),
  }),
  progress_note: z.string(),
  encouragement: z.string(),
});

const IntakeSchema = z.object({
  age: z.number().int().min(18).max(100),
  height_cm: z.number().min(120).max(230),
  weight_kg: z.number().min(35).max(250),
  experience: z.enum(['none', 'under_6_months', '6_to_24_months', 'over_2_years']),
  days_per_week: z.number().int().min(1).max(7),
  equipment: z.array(z.enum(['none', 'bar', 'rings', 'dip', 'gym'])).max(5),
  injuries: z.array(z.enum(['knee', 'shoulder', 'wrist', 'back', 'neck', 'impact'])).max(6),
  injury_notes: z.string().max(300).default(''),
  sex: z.enum(['male', 'female', 'other', 'unsaid']).default('unsaid'),
});

const IMG = z.object({ data: z.string().min(100).max(4_600_000), media_type: z.enum(['image/jpeg', 'image/png', 'image/webp']) });
const BodySchema = z.object({
  intake: IntakeSchema,
  current_front: IMG,
  current_side: IMG.optional(),
  goal: IMG,
  previous: z.object({ date: z.string().max(40), stage: z.string().max(40), body_fat: z.string().max(40), summary: z.string().max(1500), photo: IMG.optional() }).optional(),
});

const MAX_B64 = 4_600_000; // ~3.4 MB per image after base64

/** Clean the model's output: sensible ranges, valid exercise ids, 7-day split, injury-safe cardio. */
export function normalizePhysique(raw, intake) {
  const r = PhysiqueSchema.parse(raw);
  const clamp = (x, a, b) => Math.min(b, Math.max(a, Math.round(Number(x) || 0)));
  let { low, high } = r.body_fat_range;
  low = clamp(low, 3, 50);
  high = clamp(high, low + 2, 55);
  if (high - low > 8) high = low + 8;
  const split = r.plan.weekly_split.slice(0, 7);
  while (split.length < 7) split.push({ focus: 'rest', label: 'Rest' });
  const knee = intake.injuries.includes('knee') || intake.injuries.includes('impact');
  const cardio = r.plan.cardio.filter((c) => !knee || (c.low_impact && !/run|jog|stair|jump|sprint|hiit/i.test(c.name)));
  if (!cardio.length) cardio.push({ name: knee ? 'Cycling or brisk walking' : 'Brisk walking', minutes: 20, per_week: 3, low_impact: true });
  return {
    ...r,
    body_fat_range: { low, high },
    areas: AREAS.map((a) => r.areas.find((x) => x.area === a) || { area: a, current: 3, goal: 3, note: '' }).map((a) => ({ ...a, current: clamp(a.current, 1, 5), goal: clamp(a.goal, 1, 5) })),
    timeline: { ...r.timeline, min_months: clamp(r.timeline.min_months, 1, 120), max_months: clamp(Math.max(r.timeline.max_months, r.timeline.min_months), 1, 180) },
    plan: {
      ...r.plan,
      weekly_split: split,
      key_exercises: r.plan.key_exercises.filter((k) => EX_IDS.includes(k.id)).slice(0, 10),
      cardio,
      nutrition: { ...r.plan.nutrition, protein_g_per_kg_low: Math.min(2.4, Math.max(1.2, r.plan.nutrition.protein_g_per_kg_low)), protein_g_per_kg_high: Math.min(2.6, Math.max(1.4, r.plan.nutrition.protein_g_per_kg_high)) },
    },
    disclaimer: 'Photo-based estimates are rough and are not medical advice. Check with a doctor before starting if you have health concerns or injuries.',
  };
}

export async function analyzePhysique(body, anthropic) {
  const parsed = BodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    const ageIssue = parsed.error.issues.some((i) => i.path.join('.') === 'intake.age');
    throw new UserFacingError(ageIssue ? 'Dream Physique is for adults 18 and over.' : 'Please fill in every question and add both photos.', 400, ageIssue ? 'age' : 'bad_request');
  }
  const b = parsed.data;
  for (const img of [b.current_front, b.current_side, b.goal, b.previous?.photo].filter(Boolean)) {
    if (img.data.length > MAX_B64) throw new UserFacingError('A photo is too big. Try again (the app shrinks photos automatically).', 413, 'too_large');
  }
  try {
    anthropic ??= getClient();
  } catch (e) {
    if (e.code === 'no_key') throw new UserFacingError("Dream Physique isn't switched on yet: the server has no AI key.", 503, 'no_key');
    throw e;
  }
  const i = b.intake;
  const img = (x) => ({ type: 'image', source: { type: 'base64', media_type: x.media_type, data: x.data.replace(/^data:[^,]+,/, '') } });
  const content = [
    { type: 'text', text: 'Photo 1: my current physique (front).' },
    img(b.current_front),
    ...(b.current_side ? [{ type: 'text', text: 'Photo 2: my current physique (side).' }, img(b.current_side)] : []),
    { type: 'text', text: 'Goal photo: the physique I want to work toward.' },
    img(b.goal),
    ...(b.previous
      ? [
          { type: 'text', text: `This is a 4-week re-check. Last check on ${b.previous.date}: stage ${b.previous.stage}, body fat ${b.previous.body_fat}. Summary then: ${b.previous.summary}. Compare and fill progress_note with what changed (be honest and encouraging).` },
          ...(b.previous.photo ? [{ type: 'text', text: 'Previous photo (front):' }, img(b.previous.photo)] : []),
        ]
      : [{ type: 'text', text: 'First check: leave progress_note empty.' }]),
    {
      type: 'text',
      text: [
        `About me: age ${i.age}, height ${i.height_cm} cm, weight ${i.weight_kg} kg, sex ${i.sex}.`,
        `Training experience: ${i.experience.replace(/_/g, ' ')}. I can train ${i.days_per_week} days a week.`,
        `Equipment: ${i.equipment.length ? i.equipment.join(', ') : 'none (bodyweight only)'}.`,
        `Injuries: ${i.injuries.length ? i.injuries.join(', ') : 'none'}${i.injury_notes ? ` (${i.injury_notes})` : ''}.`,
        `Choose key_exercises ids only from: ${EX_IDS.join(', ')}.`,
        `weekly_split must have exactly 7 entries, Sunday first, with ${i.days_per_week} training days and the rest "rest".`,
      ].join('\n'),
    },
  ];
  return askJson(anthropic, {
    system: PHYSIQUE_SYSTEM,
    schema: PhysiqueSchema,
    content,
    maxTokens: 16000,
    effort: 'medium',
    refusedMessage: "The coach can't analyze those photos. Try clearer, fully clothed fitness photos (one adult per photo).",
    check: (raw) => normalizePhysique(raw, i),
  });
  // Photos only live in this request: they are not stored or logged on the server.
}
