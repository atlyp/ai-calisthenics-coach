import { test } from 'node:test';
import assert from 'node:assert/strict';
import { predictMuscleUp, improvementRate, bestSets, typicalRate, TARGETS } from '../public/src/prediction.js';
import { pullHeight } from '../public/src/workout.js';

const TODAY = '2026-11-20';
const session = (date, ...reps) => ({ date, exercise: 'pullup', sets: reps.map((r) => ({ reps: r })) });

test('bestSets takes the best set per session', () => {
  assert.deepEqual(bestSets([session('2026-11-01', 8, 6, 5)]).map((p) => p.reps), [8]);
});

test('improvementRate fits reps per week; needs 3+ spread-out points', () => {
  assert.equal(improvementRate([{ date: '2026-11-01', reps: 5 }]), null);
  const pts = [
    { date: '2026-10-01', reps: 5 },
    { date: '2026-10-15', reps: 6 },
    { date: '2026-10-29', reps: 7 },
  ];
  assert.ok(Math.abs(improvementRate(pts) - 0.5) < 1e-9);
});

test('beginner with no history: uses typical rate and a wide range', () => {
  const p = predictMuscleUp({ maxPullups: 4, maxDips: 6 }, [], TODAY);
  assert.equal(p.rateSource, 'typical');
  assert.equal(p.rate, typicalRate(4));
  assert.ok(p.weeks > 10, String(p.weeks));
  assert.ok(p.range[0] < p.date && p.date < p.range[1]);
  assert.equal(p.ready, false);
  assert.equal(p.plan[0].area, 'height'); // weakest component first (4/12 × 0.8 ≈ 0.27)
});

test('ready athlete gets "now"', () => {
  const p = predictMuscleUp({ maxPullups: 14, maxDips: 20, chestToBar: true, negatives: true }, [], TODAY);
  assert.equal(p.ready, true);
  assert.equal(p.date, TODAY);
  assert.equal(p.plan.length, 0);
});

test('tracked sessions raise the max and drive the rate', () => {
  const sessions = [session('2026-10-23', 6), session('2026-11-06', 7), session('2026-11-20', 8)];
  const p = predictMuscleUp({ maxPullups: 5, maxDips: 15, negatives: true }, sessions, TODAY);
  assert.equal(p.pullups, 8);
  assert.equal(p.rateSource, 'tracked');
  assert.ok(Math.abs(p.rate - 0.5) < 1e-9);
  // 4 more reps at 0.5/week = 8 weeks.
  assert.ok(Math.abs(p.weeks - 8) < 1e-9);
  assert.equal(p.date, '2027-01-15');
});

test('more strength = earlier date, higher readiness', () => {
  const weak = predictMuscleUp({ maxPullups: 5 }, [], TODAY);
  const strong = predictMuscleUp({ maxPullups: 10 }, [], TODAY);
  assert.ok(strong.readiness > weak.readiness);
  assert.ok(strong.date < weak.date);
});

test('missing dips are estimated and flagged', () => {
  const p = predictMuscleUp({ maxPullups: 10 }, [], TODAY);
  assert.equal(p.dipsAssumed, true);
  assert.equal(p.dips, 14);
});

test('tracked pull height feeds the explosiveness component', () => {
  const low = predictMuscleUp({ maxPullups: 3 }, [], TODAY).components.height;
  const s = [{ date: TODAY, exercise: 'pullup', sets: [{ reps: 3, maxRise: TARGETS.pullHeight }] }];
  assert.equal(predictMuscleUp({ maxPullups: 3 }, s, TODAY).components.height, 1);
  assert.ok(low < 1);
});

test('pullHeight measures shoulder rise in upper-arm lengths', () => {
  assert.equal(pullHeight({ startShoulderY: 0.5, minShoulderY: 0.3, upperArm: 0.1 }), 2);
  assert.equal(pullHeight({}), 0);
});
