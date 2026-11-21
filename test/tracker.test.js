import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExerciseTracker, pullupNotes } from '../public/src/tracker.js';
import { scriptedSet } from '../public/src/sim.js';

function runPullups(mode) {
  const script = scriptedSet(); // 6 good reps, then one with the chin short of the bar
  const tr = new ExerciseTracker('pullup', { mode });
  const events = [];
  for (let t = 0; t < script.duration; t += 33) events.push(...tr.update(script.at(t), t));
  return events;
}

test('pull-ups, strict: the chin-short rep is a no-rep', () => {
  const events = runPullups('strict');
  const end = events.find((e) => e.type === 'set-end');
  assert.equal(end.reps, 6);
  assert.equal(end.noReps, 1);
  assert.equal(end.log.length, 7);
  const bad = events.find((e) => e.type === 'no-rep');
  assert.deepEqual(bad.faults, ['chin']);
  assert.ok(bad.rep.quality <= 55);
});

test('pull-ups, count all: it counts but is flagged and gives less lat credit', () => {
  const events = runPullups('all');
  const end = events.find((e) => e.type === 'set-end');
  assert.equal(end.reps, 7);
  assert.equal(end.flagged, 1);
  const reps = events.filter((e) => e.type === 'rep');
  const last = reps.at(-1);
  assert.ok(last.flagged);
  assert.ok(last.rep.engagement.lats < reps[0].rep.engagement.lats);
  assert.equal(reps[0].rep.quality, 100);
});

test('pullupNotes: slight kipping costs points before it becomes a fault', () => {
  assert.deepEqual(pullupNotes({ maxTuck: 0, minHipAngle: 180 }), {});
  const slight = pullupNotes({ maxTuck: 0.14, minHipAngle: 180 });
  assert.ok(slight.kipping > 0 && slight.kipping < 1);
  assert.equal(pullupNotes({ maxTuck: 0.3 }, ['kipping']).kipping, 1);
});
