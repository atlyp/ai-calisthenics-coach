import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzePhysique, normalizePhysique } from '../api/_lib/physique.js';

const intake = { age: 28, height_cm: 178, weight_kg: 82, experience: 'under_6_months', days_per_week: 3, equipment: ['bar'], injuries: ['knee'], injury_notes: '', sex: 'male' };
const IMG = { data: 'x'.repeat(200), media_type: 'image/jpeg' };
const OUT = {
  photo_check: { usable: true, issue: '' },
  goal_realism: { looks_edited_or_unrealistic: true, note: 'The goal photo looks heavily edited.' },
  stage: 'Novice',
  body_fat_range: { low: 18, high: 30 },
  areas: [{ area: 'shoulders', current: 2, goal: 5, note: 'Room to grow' }],
  goal_emphasis: 'Wide back and shoulders',
  gap_summary: 'Build upper body and drop some fat',
  timeline: { min_months: 12, max_months: 6, note: '' },
  plan: {
    weekly_split: [{ focus: 'rest', label: 'Rest' }, { focus: 'pull', label: 'Pull' }],
    focus_areas: ['pull', 'fatloss'],
    key_exercises: [{ id: 'pullup', sets: 3, reps: '5', why: 'Back width' }, { id: 'made_up', sets: 3, reps: '5', why: '' }],
    skill_focus: [{ tree: 'pull', note: 'First pull-up' }],
    cardio: [{ name: 'Running', minutes: 20, per_week: 3, low_impact: false }],
    nutrition: { protein_g_per_kg_low: 0.8, protein_g_per_kg_high: 3.5, calories: 'deficit', note: '' },
    avoid: ['jumping'],
  },
  progress_note: '',
  encouragement: 'You have a great base.',
};
function fake(out) {
  const calls = [];
  return { calls, messages: { parse: async (req) => (calls.push(req), { stop_reason: 'end_turn', parsed_output: out }) } };
}

test('normalize: body-fat is a narrow range, 7-day split, valid ids, knee-safe cardio, protein sane', () => {
  const r = normalizePhysique(OUT, intake);
  assert.ok(r.body_fat_range.high - r.body_fat_range.low <= 8 && r.body_fat_range.high > r.body_fat_range.low);
  assert.equal(r.plan.weekly_split.length, 7);
  assert.deepEqual(r.plan.key_exercises.map((k) => k.id), ['pullup']);
  assert.ok(r.plan.cardio.every((c) => c.low_impact && !/run/i.test(c.name)));
  assert.ok(r.plan.nutrition.protein_g_per_kg_low >= 1.2 && r.plan.nutrition.protein_g_per_kg_high <= 2.6);
  assert.ok(r.timeline.max_months >= r.timeline.min_months);
  assert.equal(r.areas.length, 6);
  assert.match(r.disclaimer, /not medical advice/);
});

test('analyze: under 18 refused before any AI call', async () => {
  const c = fake(OUT);
  await assert.rejects(analyzePhysique({ intake: { ...intake, age: 16 }, current_front: IMG, goal: IMG }, c), /18/);
  assert.equal(c.calls.length, 0);
});

test('analyze: sends both photos + intake, medium effort, returns normalized plan', async () => {
  const c = fake(OUT);
  const r = await analyzePhysique({ intake, current_front: IMG, goal: IMG }, c);
  assert.equal(c.calls.length, 1);
  const req = c.calls[0];
  assert.equal(req.model, 'claude-opus-5-5');
  assert.equal(req.output_config.effort, 'medium');
  assert.equal(req.messages[0].content.filter((b) => b.type === 'image').length, 2);
  assert.match(req.system, /Never body-shame/);
  assert.equal(r.stage, 'Novice');
});

test('analyze: missing photo -> friendly 400', async () => {
  await assert.rejects(analyzePhysique({ intake, current_front: IMG }, fake(OUT)), (e) => e.status === 400);
});
