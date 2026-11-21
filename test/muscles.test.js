import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MUSCLES, EXERCISES, setLoad, liveHeat, periodHeat, gapAdvice, heatColor } from '../public/src/muscles.js';

test('every activated muscle exists', () => {
  for (const ex of Object.values(EXERCISES)) {
    for (const m of Object.keys(ex.activation)) assert.ok(MUSCLES[m], m);
  }
});

test('setLoad: lats get the most, effort and no-reps add load', () => {
  const easy = setLoad({ reps: 10, maxLoss: 0 });
  assert.equal(easy.lats, 10);
  assert.equal(easy.biceps, 7.5);
  assert.equal(easy.quads, 0);
  const hard = setLoad({ reps: 10, maxLoss: 0.4 });
  assert.ok(hard.lats > easy.lats);
  assert.equal(setLoad({ reps: 0, noReps: 2 }).lats, 1);
});

test('liveHeat builds with reps and fatigue, stays within 0..1', () => {
  const start = liveHeat({ reps: 0 });
  const mid = liveHeat({ reps: 5, loss: 0.1 });
  const late = liveHeat({ reps: 12, loss: 0.5, pulling: 1 });
  assert.ok(start.lats < mid.lats && mid.lats < late.lats);
  assert.equal(late.lats, 1);
  assert.equal(late.quads, 0);
  assert.ok(late.biceps < late.lats);
});

test('periodHeat: only counts sessions inside the window', () => {
  const sessions = [
    { date: '2026-11-01', exercise: 'pullup', sets: [{ reps: 100, maxLoss: 0 }] },
    { date: '2026-11-18', exercise: 'pullup', sets: [{ reps: 15, maxLoss: 0 }] },
    { date: '2026-11-20', exercise: 'pullup', sets: [{ reps: 15, maxLoss: 0 }] },
  ];
  const week = periodHeat(sessions, '2026-11-20', 7);
  assert.equal(week.load.lats, 30);
  assert.equal(week.heat.lats, 0.5);
  assert.equal(week.top[0], 'lats');
  const today = periodHeat(sessions, '2026-11-20', 1);
  assert.equal(today.load.lats, 15);
  assert.equal(today.heat.lats, 1); // 15 >= 60/7
});

test('periodHeat: lists skipped muscles only once something is trained', () => {
  assert.deepEqual(periodHeat([], '2026-11-20').skipping, []);
  const s = periodHeat([{ date: '2026-11-20', exercise: 'pullup', sets: [{ reps: 20 }] }], '2026-11-20');
  for (const m of ['chest', 'triceps', 'quads', 'calves']) assert.ok(s.skipping.includes(m), m);
  assert.ok(!s.skipping.includes('lats'));
  assert.ok(!s.skipping.includes('obliques'), 'lightly worked is not skipped');
});

test('gapAdvice suggests exercises for neglected muscles', () => {
  const advice = gapAdvice(['chest', 'triceps', 'quads']);
  assert.match(advice, /chest, triceps, quads/);
  assert.match(advice, /dips or push-ups/);
  assert.match(advice, /squats or lunges/);
  assert.equal(gapAdvice([]), '');
});

test('heatColor ramps from cold to red', () => {
  const [r0, , b0] = heatColor(0);
  const [r1, g1] = heatColor(1);
  assert.ok(r1 > r0 && b0 >= 0.3 - 1e-9);
  assert.ok(r1 === 1 && g1 < 0.3);
  assert.deepEqual(heatColor(2), heatColor(1));
});

import { setEngagement } from '../public/src/muscles.js';

test('per-rep logs: bad reps heat the muscles their fault takes off less', () => {
  const clean = { log: [{ q: 100, n: {}, c: 1 }, { q: 100, n: {}, c: 1 }] };
  const countedShallow = { log: [{ q: 100, n: {}, c: 1 }, { q: 60, n: { depth: 1 }, c: 1 }] };
  const strictShallow = { log: [{ q: 100, n: {}, c: 1 }, { q: 60, n: { depth: 1 }, c: 0 }] };
  const a = setLoad(clean, 'squat');
  const b = setLoad(countedShallow, 'squat');
  const c = setLoad(strictShallow, 'squat');
  assert.equal(a.glutes, 1.6);
  assert.equal(b.glutes, 0.8 + 0.4, 'shallow rep: half the glute credit');
  assert.equal(c.glutes, 0.8, "strict mode: a rep that doesn't count gives nothing");
  assert.ok(b.quads > b.glutes);
});

test('setEngagement: average % engaged per muscle across counted reps', () => {
  const e = setEngagement({ log: [{ n: {}, c: 1 }, { n: { depth: 1 }, c: 1 }] }, 'squat');
  assert.equal(e.quads, 0.9);
  assert.ok(Math.abs(e.glutes - 0.6) < 1e-9);
  assert.deepEqual(setEngagement({ log: [{ n: { depth: 1 }, c: 0 }] }, 'squat'), {});
  assert.equal(setEngagement({ reps: 5 }, 'squat').quads, 1, 'old sets: plain activation');
});

test('holds count as a quarter of a rep per second in the heat map', () => {
  const plank = periodHeat([{ date: '2026-11-20', exercise: 'plank', sets: [{ reps: 60, log: Array.from({ length: 60 }, () => ({ n: {}, c: 1 })) }] }], '2026-11-20');
  assert.equal(plank.load.abs, 15);
});
