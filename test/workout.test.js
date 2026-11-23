import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Workout, formatRest, sayRest } from '../public/src/workout.js';
import { Store, MemoryStorage, isoDate } from '../public/src/storage.js';

function setup() {
  let now = Date.parse('2026-11-20T18:00:00');
  const clock = () => now;
  const store = new Store(new MemoryStorage());
  const w = new Workout({ store, clock, rng: () => 0 });
  return { w, store, advance: (ms) => (now += ms), clock };
}

const rep = (reps, speed) => ({ type: 'rep', reps, rep: { speed } });

test('formatRest / sayRest', () => {
  assert.equal(formatRest(150), '2:30');
  assert.equal(formatRest(90), '1:30');
  assert.equal(sayRest(150), '2 minutes 30');
  assert.equal(sayRest(60), '1 minute');
  assert.equal(sayRest(45), '45 seconds');
});

test('a full set: reps, slowdown warning, save, rest, next target', () => {
  const { w, store, advance } = setup();
  w.handle({ type: 'set-start' });
  assert.equal(w.handle(rep(1, 1.0)).say, '1');
  assert.equal(w.handle(rep(2, 1.0)).say, '2');
  const warn = w.handle(rep(3, 0.75));
  assert.match(warn.say, /^3\. You're slowing down/);
  assert.equal(warn.tone, 'warn');
  assert.equal(w.state.speeds.length, 3);
  assert.ok(Math.abs(w.state.loss - 0.25) < 1e-9);

  const end = w.handle({ type: 'set-end', reps: 3, noReps: 0 });
  assert.match(end.say, /Set done\. 3 reps\. Rest \d minute/);
  const saved = store.sessions()[0];
  assert.equal(saved.date, '2026-11-20');
  assert.equal(saved.sets[0].reps, 3);
  assert.equal(saved.sets[0].maxLoss, 0.25);

  // Rest countdown and "go" cue (announced once).
  assert.ok(w.restLeft() > 0);
  assert.equal(w.tick(), null);
  advance(5 * 60 * 1000);
  assert.equal(w.restLeft(), 0);
  assert.match(w.tick().say, /Next set: 3/);
  assert.equal(w.tick(), null);

  // Next set announces the target.
  assert.match(w.handle({ type: 'set-start' }).say, /Target 3/);
});

test('velocity collapse tells you to end the set', () => {
  const { w } = setup();
  w.handle({ type: 'set-start' });
  w.handle(rep(1, 1));
  const line = w.handle(rep(2, 0.5));
  assert.match(line.say, /That's the set/);
  assert.equal(line.tone, 'bad');
});

test('a failed rep ends the set', () => {
  const { w } = setup();
  w.handle({ type: 'set-start' });
  w.handle(rep(1, 1));
  const line = w.handle({ type: 'no-rep', faults: ['chin'] });
  assert.match(line.say, /End the set/);
  w.handle({ type: 'set-end', reps: 1, noReps: 1 });
  assert.equal(w.state.lastSet.endedBy, 'failure');
});

test('empty sets (grabbed the bar, let go) are not saved', () => {
  const { w, store } = setup();
  w.handle({ type: 'set-start' });
  assert.equal(w.handle({ type: 'set-end', reps: 0, noReps: 0 }), null);
  assert.equal(store.sessions().length, 0);
});

test('history persists across reloads and drives tomorrow\'s plan', () => {
  const storage = new MemoryStorage();
  const clock = () => Date.parse('2026-11-20T18:00:00');
  const w1 = new Workout({ store: new Store(storage), clock, rng: () => 0 });
  w1.handle({ type: 'set-start' });
  for (let i = 1; i <= 10; i++) w1.handle(rep(i, 1));
  w1.handle({ type: 'set-end', reps: 10, noReps: 0 });

  const w2 = new Workout({ store: new Store(storage), clock });
  assert.equal(w2.todaySets().length, 1);
  assert.equal(w2.nextWorkout().kind, 'progress');
});

test('isoDate uses local calendar date', () => {
  assert.equal(isoDate(new Date(2026, 0, 5, 23, 30).getTime()), '2026-01-05');
});
