import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scriptedSet, createSimDetector } from '../public/src/sim.js';
import { pullUpFeatures } from '../public/src/features.js';
import { PullUpCounter } from '../public/src/pullup.js';
import { Workout } from '../public/src/workout.js';
import { Store, MemoryStorage } from '../public/src/storage.js';

function simulate(script, fps = 30) {
  const counter = new PullUpCounter();
  const store = new Store(new MemoryStorage());
  const workout = new Workout({ store, clock: () => Date.parse('2026-11-20T18:00:00') });
  const events = [];
  const lines = [];
  for (let t = 0; t <= script.duration; t += 1000 / fps) {
    for (const ev of counter.update(pullUpFeatures(script.at(t)), t)) {
      events.push(ev);
      const line = workout.handle(ev);
      if (line) lines.push(line);
    }
  }
  return { events, lines, store, workout };
}

test('scripted set: 6 good reps, the slow failed rep is a chin no-rep, set saved', () => {
  const { events, store, workout } = simulate(scriptedSet());
  const types = events.map((e) => e.type);
  assert.equal(types.filter((t) => t === 'rep').length, 6);
  assert.deepEqual(events.find((e) => e.type === 'no-rep').faults, ['chin']);
  assert.equal(types.at(-1), 'set-end');
  const saved = store.sessions()[0].sets[0];
  assert.equal(saved.reps, 6);
  assert.equal(saved.noReps, 1);
  // Rep 6 was already ~40% slower than rep 1, so velocity called the set first.
  assert.equal(saved.endedBy, 'velocity');
  assert.ok(saved.maxLoss >= 0.35, `velocity loss ${saved.maxLoss}`);
  assert.ok(workout.state.suggestion.targetReps >= 1);
});

test('scripted set: coach warns about slowing down before calling the set', () => {
  const { lines } = simulate(scriptedSet());
  const says = lines.map((l) => l.say);
  const slow = says.findIndex((s) => /slowing down/.test(s));
  const stop = says.findIndex((s) => /That's the set|End the set/.test(s));
  assert.ok(slow > 0 && stop > slow, says.join(' | '));
});

test('scripted set works at a low frame rate (older phones)', () => {
  const { events } = simulate(scriptedSet(), 12);
  assert.equal(events.filter((e) => e.type === 'rep').length, 6);
});

test('sim detector loops the script from its first call', () => {
  const script = scriptedSet();
  const d = createSimDetector(script);
  const a = d.detect(null, 5000);
  const b = d.detect(null, 5000 + script.duration);
  assert.deepEqual(a, b);
});
