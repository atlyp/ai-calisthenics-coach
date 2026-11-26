import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanSpace, buildWorkout, normalizeScan, normalizeWorkout, parseBuildRequest, MODEL, handler, rateLimited } from '../api/_lib/gym.js';
import { matchExercise } from '../public/src/gym/match.js';
import { getExercise } from '../public/src/exercises.js';

/** Fake Anthropic client: returns the queued outputs in order, records requests. */
function fakeClient(...outputs) {
  const calls = [];
  return {
    calls,
    messages: {
      parse: async (req) => {
        calls.push(req);
        const out = outputs.shift();
        if (out instanceof Error) throw out;
        return { stop_reason: out?.stop_reason ?? 'end_turn', parsed_output: out?.stop_reason ? null : out };
      },
    },
  };
}

const PARK = {
  location_type: 'park',
  equipment: [
    { name: 'horizontal bar', height: 'overhead', load_bearing: true, confidence: 0.9, supports: ['pulling', 'core'], safety_note: '' },
    { name: 'park bench', height: 'knee', load_bearing: true, confidence: 0.8, supports: ['pushing', 'dipping', 'step-ups'], safety_note: '' },
    { name: 'trash can', height: 'hip', load_bearing: false, confidence: 0.6, supports: ['pushing'], safety_note: 'Could tip over' },
  ],
  floor_space: 'large',
  notes: '',
};
const BEDROOM = { location_type: 'home', equipment: [{ name: 'bed', height: 'knee', load_bearing: true, confidence: 0.7, supports: ['pushing', 'dipping'], safety_note: 'Soft edge' }], floor_space: 'small', notes: '' };
const EMPTY_ROOM = { location_type: 'other', equipment: [], floor_space: 'medium', notes: 'Empty room' };
const IMG = { image: Buffer.from('fake jpeg').toString('base64'), media_type: 'image/jpeg' };

test('one model constant, current vision model', () => {
  assert.equal(MODEL, 'claude-opus-5-5');
});

test('scan-space: park, bedroom and empty room all return valid equipment lists', async () => {
  for (const [scan, expectUsable] of [[PARK, true], [BEDROOM, true], [EMPTY_ROOM, false]]) {
    const fake = fakeClient(scan);
    const out = await scanSpace(IMG, fake);
    assert.ok(out.equipment.length >= 1);
    assert.ok(out.equipment.some((e) => e.name === 'open floor'), 'floor always counts');
    assert.equal(out.nothing_usable, !expectUsable);
    const req = fake.calls[0];
    assert.equal(req.model, MODEL);
    assert.equal(req.messages[0].content[0].type, 'image');
    assert.match(req.system, /conservative about safety/);
  }
});

test('scan-space: bad JSON is retried once, then a friendly error', async () => {
  const ok = await scanSpace(IMG, fakeClient(null, PARK));
  assert.equal(ok.location_type, 'park');
  await assert.rejects(scanSpace(IMG, fakeClient(null, { nope: 1 })), (e) => e.status === 502 && /try again/i.test(e.message));
});

test('scan-space: rejects missing or wrong images and handles refusals', async () => {
  await assert.rejects(scanSpace({}, fakeClient(PARK)), (e) => e.status === 400);
  await assert.rejects(scanSpace({ image: 'abc', media_type: 'image/gif' }, fakeClient(PARK)), (e) => e.status === 400);
  await assert.rejects(scanSpace(IMG, fakeClient({ stop_reason: 'refusal' })), (e) => e.status === 422);
});

const WORKOUT = (equipment = 'horizontal bar') => ({
  title: 'Park Bar Blast',
  total_minutes: 20,
  blocks: [
    { name: 'Warm-up', exercises: [{ name: 'Scapular pull-ups', equipment, sets: 2, reps: '8', rest_seconds: 30, easier: 'Dead hang 20s', harder: 'Pause 2s at top', cue: 'Shoulders down', rep_counter_supported: true }] },
    {
      name: 'Main',
      exercises: [
        { name: 'Pull-ups', equipment, sets: 3, reps: '6', rest_seconds: 90, easier: 'Negatives', harder: 'Chest to bar', cue: 'Chin over', rep_counter_supported: false },
        { name: 'Push-ups', equipment: 'floor', sets: 3, reps: '12', rest_seconds: 60, easier: 'Incline push-ups', harder: 'Decline', cue: 'Straight line', rep_counter_supported: true },
        { name: 'Box jumps', equipment: 'plyo box', sets: 3, reps: '8', rest_seconds: 60, easier: 'Step-ups', harder: 'Higher', cue: '', rep_counter_supported: true },
      ],
    },
  ],
});

test('build-workout: rep_counter_supported is decided by the app, unlisted equipment is dropped', async () => {
  const fake = fakeClient(WORKOUT());
  const w = await buildWorkout({ equipment: ['horizontal bar'], minutes: 20, level: 'beginner' }, fake);
  const all = w.blocks.flatMap((b) => b.exercises);
  const by = Object.fromEntries(all.map((x) => [x.name, x]));
  assert.equal(by['Scapular pull-ups'].rep_counter_supported, false, 'the counter cannot track scap pulls');
  assert.equal(by['Pull-ups'].rep_counter_supported, true);
  assert.equal(by['Pull-ups'].exercise_id, 'pullup');
  assert.equal(by['Push-ups'].exercise_id, 'pushup');
  assert.ok(!by['Box jumps'], 'plyo box was not on the list');
  assert.match(fake.calls[0].messages[0].content, /open floor/, 'floor is always available');
  assert.match(fake.calls[0].system, /Never use equipment that isn't on the list/);
});

test('build-workout: empty equipment falls back to a floor workout; bad requests are rejected', async () => {
  const floorOnly = { ...WORKOUT('floor'), blocks: [WORKOUT('floor').blocks[1]] };
  const w = await buildWorkout({ equipment: [], minutes: 10, level: 'advanced' }, fakeClient(floorOnly));
  assert.ok(w.blocks.length >= 1);
  assert.throws(() => parseBuildRequest({ equipment: [], minutes: 15, level: 'beginner' }), /Pick a time/);
  assert.throws(() => parseBuildRequest({ minutes: 20, level: 'pro' }), /Pick a time/);
  assert.deepEqual(parseBuildRequest({ minutes: 20, level: 'beginner' }).equipment, ['open floor']);
});

test('build-workout: a workout with nothing usable is retried, then errors', async () => {
  const bad = { title: 'x', total_minutes: 10, blocks: [{ name: 'b', exercises: [{ ...WORKOUT().blocks[1].exercises[2] }] }] };
  await assert.rejects(buildWorkout({ equipment: [], minutes: 10, level: 'beginner' }, fakeClient(bad, bad)), (e) => e.code === 'bad_json');
});

test('no API key: a clear 503, never a crash', async () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  await assert.rejects(scanSpace(IMG), (e) => e.status === 503 && e.code === 'no_key');
  if (saved) process.env.ANTHROPIC_API_KEY = saved;
});

test('handler: POST only, JSON errors', async () => {
  const res = () => {
    const r = { headers: {}, code: 0, body: null };
    r.setHeader = (k, v) => (r.headers[k] = v);
    r.status = (c) => ((r.code = c), r);
    r.json = (b) => ((r.body = b), r);
    return r;
  };
  const h = handler(async (b) => ({ echo: b.x }));
  const get = res();
  await h({ method: 'GET' }, get);
  assert.equal(get.code, 405);
  const ok = res();
  await h({ method: 'POST', headers: { origin: 'https://app.test', host: 'app.test' }, body: { x: 1 } }, ok);
  assert.deepEqual(ok.body, { echo: 1 });
  const fail = res();
  await handler(async () => parseBuildRequest({}))({ method: 'POST', headers: { origin: 'https://app.test', host: 'app.test' }, body: {} }, fail);
  assert.equal(fail.code, 400);
  assert.ok(fail.body.error);
  // other sites / no origin are refused
  const evil = res();
  await h({ method: 'POST', headers: { origin: 'https://evil.example', host: 'app.test' }, body: { x: 1 } }, evil);
  assert.equal(evil.code, 403);
  const none = res();
  await h({ method: 'POST', headers: { host: 'app.test' }, body: { x: 1 } }, none);
  assert.equal(none.code, 403);
  // bad JSON is a 400, not a crash
  const bad = res();
  await h({ method: 'POST', headers: { origin: 'https://app.test', host: 'app.test' }, body: '{nope' }, bad);
  assert.equal(bad.code, 400);
});

test('rate limit: 12 AI calls per 10 minutes per IP', () => {
  const t = 1e12;
  for (let i = 0; i < 12; i++) assert.equal(rateLimited('9.9.9.9', t + i), false);
  assert.equal(rateLimited('9.9.9.9', t + 20), true);
  assert.equal(rateLimited('8.8.8.8', t + 20), false);
  assert.equal(rateLimited('9.9.9.9', t + 700_000), false);
});

test('normalizers: floor not duplicated; confidence clamped', () => {
  const s = normalizeScan({ ...EMPTY_ROOM, equipment: [{ name: 'grass', height: 'floor', load_bearing: true, confidence: 3, supports: ['core'], safety_note: '' }] });
  assert.equal(s.equipment.length, 1);
  assert.equal(s.equipment[0].confidence, 1);
  assert.throws(() => normalizeWorkout({ title: 'x' }, []));
});

test('exercise name matching covers the counter and ignores what it cannot track', () => {
  const cases = { 'Pull-ups': 'pullup', 'Australian rows': 'inverted_row', 'Incline push-ups on bench': 'incline_pushup', 'Bench dips': 'bench_dip', 'Bulgarian split squats': 'bulgarian_split_squat', 'Air squats': 'squat', 'Walking lunges': 'lunge', 'Glute bridge': 'glute_bridge', 'Plank hold': 'plank', 'Side plank': null, 'Muscle-up negatives': null, 'Hanging knee raises': 'hanging_knee_raise', 'Step-ups': null };
  for (const [name, id] of Object.entries(cases)) {
    assert.equal(matchExercise(name), id, name);
    if (id) assert.equal(getExercise(id).id, id);
  }
});
