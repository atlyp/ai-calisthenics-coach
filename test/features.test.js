import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pullUpFeatures } from '../public/src/features.js';
import { PullUpCounter } from '../public/src/pullup.js';
import { hangingPose } from '../public/src/sim.js';
import { ramp } from './helpers.js';

test('recovers the elbow angle from landmarks', () => {
  for (const angle of [170, 120, 90, 45]) {
    const f = pullUpFeatures(hangingPose(angle));
    assert.ok(f.visible);
    assert.ok(Math.abs(f.elbowAngle - angle) < 1, `${f.elbowAngle} vs ${angle}`);
  }
});

test('hanging from a bar is detected as on-bar', () => {
  assert.equal(pullUpFeatures(hangingPose(170)).onBar, true);
});

test('arms down by the sides is off-bar', () => {
  const lm = hangingPose(170);
  for (const i of [15, 16]) lm[i] = { ...lm[i], y: 0.9 }; // wrists at hip height
  assert.equal(pullUpFeatures(lm).onBar, false);
});

test('no person or no visible arms -> not visible', () => {
  assert.equal(pullUpFeatures(null).visible, false);
  const lm = hangingPose(170).map((p) => ({ ...p, visibility: 0.1 }));
  assert.equal(pullUpFeatures(lm).visible, false);
});

test('works with only one arm visible', () => {
  const lm = hangingPose(100);
  for (const i of [12, 14, 16]) lm[i] = { ...lm[i], visibility: 0.1 };
  const f = pullUpFeatures(lm);
  assert.ok(f.visible);
  assert.ok(Math.abs(f.elbowAngle - 100) < 1);
});

test('end to end: landmarks -> features -> counter', () => {
  const c = new PullUpCounter();
  const angles = ramp([170, 20, 170, 20, 170], 15);
  angles.forEach((a, i) => c.update(pullUpFeatures(hangingPose(a)), i * 33));
  assert.equal(c.reps, 2);
});
