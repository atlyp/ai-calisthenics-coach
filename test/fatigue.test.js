import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FatigueTracker } from '../public/src/fatigue.js';
import { nextSet, sessionFatigue, planNextWorkout } from '../public/src/planner.js';
import { PullUpCounter, repSpeed } from '../public/src/pullup.js';
import { ramp, run } from './helpers.js';

test('repSpeed: displacement-based when body measurements exist, else 1/duration', () => {
  assert.equal(repSpeed({ startShoulderY: 0.5, minShoulderY: 0.3, upperArm: 0.1, concentricMs: 1000 }), 2);
  assert.equal(repSpeed({ startShoulderY: undefined, minShoulderY: undefined, concentricMs: 500 }), 2);
});

test('counter: slower reps report lower speed', () => {
  const c = new PullUpCounter();
  const frames = (steps) => ramp([170, 50, 170], steps).map((elbowAngle) => ({ visible: true, onBar: true, elbowAngle }));
  const ev = run(c, [...frames(10), ...frames(25)]);
  const reps = ev.filter((e) => e.type === 'rep').map((e) => e.rep);
  assert.equal(reps.length, 2);
  assert.ok(reps[1].speed < reps[0].speed * 0.6, `${reps[1].speed} vs ${reps[0].speed}`);
  assert.ok(reps[0].concentricMs > 0);
});

test('fatigue: levels escalate once and only once', () => {
  const f = new FatigueTracker();
  assert.deepEqual(f.addRep(1.0), { loss: 0, level: 'fresh', changed: false });
  assert.equal(f.addRep(1.1).level, 'fresh'); // new best
  const slow = f.addRep(0.85); // 23% slower than 1.1
  assert.equal(slow.level, 'slowing');
  assert.equal(slow.changed, true);
  assert.equal(f.addRep(0.84).changed, false);
  const stop = f.addRep(0.6);
  assert.equal(stop.level, 'stop');
  assert.equal(stop.changed, true);
  assert.equal(f.endedBy, 'velocity');
  assert.ok(f.maxLoss > 0.45);
});

test('fatigue: a failed rep ends the set; a kipped rep does not', () => {
  const f = new FatigueTracker();
  f.addRep(1);
  assert.equal(f.addFailure(['kipping']).level, 'fresh');
  const r = f.addFailure(['chin']);
  assert.equal(r.level, 'stop');
  assert.equal(f.endedBy, 'failure');
});

test('nextSet: progresses when fast, holds when moderate, backs off when slow', () => {
  assert.equal(nextSet([{ reps: 8, maxLoss: 0.1 }]).targetReps, 9);
  assert.equal(nextSet([{ reps: 8, maxLoss: 0.25 }]).targetReps, 8);
  const slow = nextSet([{ reps: 8, maxLoss: 0.45 }]);
  assert.equal(slow.targetReps, 7);
  assert.ok(slow.restSec > nextSet([{ reps: 8, maxLoss: 0.1 }]).restSec, 'more rest after a grinding set');
});

test('nextSet: rest is 90..240s in 15s steps, longer after failure', () => {
  for (const loss of [0, 0.2, 0.5, 1]) {
    const { restSec } = nextSet([{ reps: 5, maxLoss: loss }]);
    assert.ok(restSec >= 90 && restSec <= 240 && restSec % 15 === 0, String(restSec));
  }
  assert.ok(nextSet([{ reps: 5, maxLoss: 0.3, endedBy: 'failure' }]).restSec > nextSet([{ reps: 5, maxLoss: 0.3 }]).restSec);
});

test('nextSet: calls the session when reps halve or after 6 sets', () => {
  assert.equal(nextSet([{ reps: 10, maxLoss: 0.3 }, { reps: 5, maxLoss: 0.4 }]).done, true);
  assert.equal(nextSet(Array(6).fill({ reps: 5, maxLoss: 0.1 })).done, true);
  assert.equal(nextSet([{ reps: 10, maxLoss: 0.3 }, { reps: 8, maxLoss: 0.3 }]).done, false);
});

test('sessionFatigue: bigger rep drop-off = more fatigue', () => {
  const easy = sessionFatigue([{ reps: 8, maxLoss: 0.1 }, { reps: 8, maxLoss: 0.15 }]);
  const hard = sessionFatigue([{ reps: 8, maxLoss: 0.4 }, { reps: 4, maxLoss: 0.5 }]);
  assert.ok(easy < 0.2 && hard > 0.45, `${easy} ${hard}`);
});

test('planNextWorkout: test day, progress, light, rest', () => {
  assert.equal(planNextWorkout([], '2026-11-21').kind, 'test');

  const easy = [{ date: '2026-11-20', sets: [{ reps: 10, maxLoss: 0.1 }, { reps: 10, maxLoss: 0.15 }] }];
  const p = planNextWorkout(easy, '2026-11-21');
  assert.equal(p.kind, 'progress');
  assert.deepEqual(p.sets, [9, 9, 9, 8]);

  const wrecked = [{ date: '2026-11-20', sets: [{ reps: 10, maxLoss: 0.5 }, { reps: 4, maxLoss: 0.6 }] }];
  assert.equal(planNextWorkout(wrecked, '2026-11-21').kind, 'rest');
  assert.equal(planNextWorkout(wrecked, '2026-11-23').kind, 'light'); // recovered a bit, still keep it easy
});

test('planNextWorkout: training two days in a row -> rest', () => {
  const s = [
    { date: '2026-11-19', sets: [{ reps: 8, maxLoss: 0.1 }] },
    { date: '2026-11-20', sets: [{ reps: 8, maxLoss: 0.1 }] },
  ];
  assert.equal(planNextWorkout(s, '2026-11-21').kind, 'rest');
});
