import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROGRAMS, CATEGORIES, stepDose, nextDayIndex } from '../public/src/programs.js';
import { EXERCISES_BY_ID } from '../public/src/exercises.js';
import { GuidedSession } from '../public/src/runner.js';
import { progressionAdvice } from '../public/src/progression.js';

test('every program is valid: category, days, steps, real exercises', () => {
  for (const c of Object.keys(CATEGORIES)) assert.ok(PROGRAMS.some((p) => p.category === c), `programs for ${c}`);
  for (const p of PROGRAMS) {
    assert.ok(CATEGORIES[p.category], p.id);
    assert.ok(p.days.length && p.goal && p.name, p.id);
    for (const d of p.days) {
      assert.ok(d.steps.length, `${p.id}/${d.name}`);
      for (const s of d.steps) {
        assert.ok(s.ex || s.manual, `${p.id}: step`);
        if (s.ex) assert.ok(EXERCISES_BY_ID[s.ex], `${p.id}: ${s.ex}`);
        if (s.hold) assert.equal(EXERCISES_BY_ID[s.ex].kind, 'hold', `${p.id}: ${s.ex} is a hold`);
        if (s.ex && !s.hold) assert.notEqual(EXERCISES_BY_ID[s.ex].kind, 'hold', `${p.id}: ${s.ex} should use H()`);
        assert.ok(s.sets >= 1);
      }
    }
  }
});

test('stepDose and day rotation', () => {
  assert.equal(stepDose({ sets: 3, reps: 12 }), '3 × 12');
  assert.equal(stepDose({ sets: 3, reps: 30, hold: true }), '3 × 30 s');
  assert.equal(stepDose({ sets: 1, reps: '1 km' }), '1 km');
  const p = PROGRAMS[0];
  assert.equal(nextDayIndex(p, []), 0);
  assert.equal(nextDayIndex(p, [{ program: p.id, day: 0 }]), 1);
  assert.equal(nextDayIndex(p, [{ program: p.id, day: p.days.length - 1 }]), 0);
});

function session(steps) {
  let now = 0;
  const s = new GuidedSession({ steps, clock: () => now });
  return { s, advance: (ms) => (now += ms) };
}

test('guided session: sets, rests, next exercise, finish', () => {
  const { s, advance } = session([{ ex: 'squat', sets: 2, reps: 10, rest: 60 }, { manual: 'Run', sets: 1, reps: '1 km', rest: 0 }]);
  assert.ok(s.tracked);
  assert.equal(s.completeSet({ reps: 10, quality: 95 }).type, 'rest');
  assert.equal(s.setIndex, 1);
  assert.equal(s.restLeft(), 60);
  advance(30000);
  assert.equal(s.restLeft(), 30);
  assert.equal(s.completeSet({ reps: 9, quality: 90 }).type, 'next-exercise');
  assert.equal(s.step.manual, 'Run');
  assert.ok(!s.tracked);
  assert.equal(s.completeSet().type, 'finished');
  assert.ok(s.finished);
  const sum = s.summary();
  assert.equal(sum.sets, 3);
  assert.equal(sum.quality, 93);
});

test('guided session: struggling form switches to the easier version', () => {
  const { s } = session([{ ex: 'pushup', sets: 4, reps: 10, rest: 60 }]);
  assert.equal(s.completeSet({ reps: 6, quality: 50 }).regress, null);
  const r = s.completeSet({ reps: 5, quality: 45 });
  assert.equal(r.regress, 'knee_pushup');
  assert.equal(s.step.ex, 'knee_pushup');
  assert.equal(s.step.swappedFrom, 'pushup');
  assert.deepEqual(s.summary().swaps, [{ from: 'pushup', to: 'knee_pushup' }]);
});

test('guided session: skip and empty', () => {
  const { s } = session([{ ex: 'squat', sets: 3, reps: 10 }, { ex: 'lunge', sets: 3, reps: 10 }]);
  s.skipStep();
  assert.equal(s.step.ex, 'lunge');
  assert.ok(new GuidedSession({ steps: [] }).finished);
});

test('progressionAdvice: regress on poor form, progress when it is easy, name the top fault', () => {
  const bad = { reps: 6, log: Array.from({ length: 6 }, () => ({ q: 50, n: { 'hip-sag': 1 }, c: 1 })) };
  const advice = progressionAdvice([{ date: '2026-11-20', exercise: 'pushup', sets: [bad, bad] }], 'pushup');
  assert.equal(advice[0].kind, 'fix');
  assert.match(advice[0].title, /hips sagging/);
  assert.equal(advice[1].kind, 'regress');
  assert.equal(advice[1].exercise, 'knee_pushup');
  const great = { reps: 15, log: Array.from({ length: 15 }, () => ({ q: 98, n: {}, c: 1 })) };
  const up = progressionAdvice([{ date: '2026-11-20', exercise: 'knee_pushup', sets: [great] }], 'knee_pushup');
  assert.equal(up[0].kind, 'progress');
  assert.equal(up[0].exercise, 'pushup');
  assert.deepEqual(progressionAdvice([], 'squat'), []);
});
