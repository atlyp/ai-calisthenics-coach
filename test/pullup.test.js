import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PullUpCounter } from '../public/src/pullup.js';
import { ramp, noise, run, onBar, offBar, types } from './helpers.js';

const rep = (top = 60) => [170, top, 170];

test('counts clean reps', () => {
  const c = new PullUpCounter();
  const ev = run(c, onBar(ramp([170, ...rep(), ...rep(), ...rep()].slice(1))));
  assert.deepEqual(types(ev), ['set-start', 'rep', 'rep', 'rep']);
  assert.equal(c.reps, 3);
});

test('does not count a pull that never reaches the top', () => {
  const c = new PullUpCounter();
  run(c, onBar(ramp([170, 110, 170, 60, 170])));
  assert.equal(c.reps, 1);
});

test('must return to a hang before the next rep counts', () => {
  const c = new PullUpCounter();
  // Pumping between 60° and 120° never straightens the arms: only the first counts.
  run(c, onBar(ramp([170, 60, 120, 60, 120, 60])));
  assert.equal(c.reps, 1);
});

test('does not start until hanging with straight arms', () => {
  const c = new PullUpCounter();
  // Jumps up already bent; first rep only counts after a proper hang.
  const ev = run(c, onBar(ramp([100, 60, 100, 170, 60, 170])));
  assert.deepEqual(types(ev), ['set-start', 'rep']);
});

test('jitter around thresholds does not double count', () => {
  const c = new PullUpCounter();
  const jitter = noise(6, 42);
  const angles = ramp([170, 60, 170, 60, 170], 20).map((a) => a + jitter());
  run(c, onBar(angles));
  assert.equal(c.reps, 2);
});

test('letting go of the bar ends the set; next set starts from zero', () => {
  const c = new PullUpCounter();
  const ev = run(c, [...onBar(ramp([170, 60, 170, 60, 170])), ...offBar(30), ...onBar(ramp([170, 60, 170]))]);
  assert.deepEqual(types(ev), ['set-start', 'rep', 'rep', 'set-end', 'set-start', 'rep']);
  assert.equal(ev[3].reps, 2);
  assert.equal(c.reps, 1);
});

test('a brief tracking glitch below the bar does not end the set', () => {
  const c = new PullUpCounter();
  const ev = run(c, [...onBar(ramp([170, 60, 170])), ...offBar(5), ...onBar(ramp([170, 60, 170]))]);
  assert.deepEqual(types(ev), ['set-start', 'rep', 'rep']);
});

test('frames with no person are ignored', () => {
  const c = new PullUpCounter();
  const ev = run(c, [...onBar(ramp([170, 100])), ...Array(20).fill({ visible: false }), ...onBar(ramp([100, 60, 170]))]);
  assert.deepEqual(types(ev), ['set-start', 'rep']);
});

test('bending the arms without the body rising is not a failed rep', async () => {
  const { PullUpCounter } = await import('../public/src/pullup.js');
  const c = new PullUpCounter();
  const frame = (elbowAngle, shoulderY) => ({ visible: true, onBar: true, elbowAngle, shoulderY, upperArm: 0.12, chinAboveBar: false });
  const events = [];
  let t = 0;
  const feed = (a, y) => events.push(...c.update(frame(a, y), (t += 33)));
  for (let i = 0; i < 10; i++) feed(170, 0.4);
  for (let a = 170; a >= 80; a -= 5) feed(a, 0.4); // arms bend, shoulders stay put
  for (let a = 80; a <= 170; a += 5) feed(a, 0.4);
  assert.deepEqual(events.map((e) => e.type), ['set-start']);
});
