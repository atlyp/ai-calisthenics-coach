import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PullUpCounter } from '../public/src/pullup.js';
import { pullUpFeatures } from '../public/src/features.js';
import { hangingPose } from '../public/src/sim.js';
import { ramp, run, offBar, types } from './helpers.js';

/**
 * Frames on the bar. Chin clears the bar whenever the elbow angle is at or
 * below `clearAt` (null = face not visible). Optional leg length / hip angle
 * per frame via functions of the angle.
 */
function frames(angles, { clearAt = 70, leg = () => 0.4, hip = () => 178 } = {}) {
  return angles.map((elbowAngle) => ({
    visible: true,
    onBar: true,
    elbowAngle,
    chinAboveBar: clearAt === null ? null : elbowAngle <= clearAt,
    legLength: leg(elbowAngle),
    hipAngle: hip(elbowAngle),
  }));
}

const faultsOf = (events) => events.filter((e) => e.type === 'no-rep').map((e) => e.faults);

test('strict reps with chin over the bar count', () => {
  const c = new PullUpCounter();
  const ev = run(c, frames(ramp([170, 50, 170, 50, 170])));
  assert.deepEqual(types(ev), ['set-start', 'rep', 'rep']);
  assert.equal(c.noReps, 0);
});

test('elbows bent but chin below the bar -> "chin" no-rep', () => {
  const c = new PullUpCounter();
  const ev = run(c, frames(ramp([170, 80, 170]), { clearAt: 50 }));
  assert.deepEqual(faultsOf(ev), [['chin']]);
  assert.equal(c.reps, 0);
});

test('chin clearing the bar counts even if the 2D elbow angle stays wide', () => {
  const c = new PullUpCounter();
  const ev = run(c, frames(ramp([170, 100, 170]), { clearAt: 105 }));
  assert.deepEqual(types(ev), ['set-start', 'rep']);
});

test('stopping well short of the top -> "partial" no-rep', () => {
  const c = new PullUpCounter();
  const ev = run(c, frames(ramp([170, 110, 170])));
  assert.deepEqual(faultsOf(ev), [['partial']]);
});

test('tiny movements (adjusting grip) are ignored', () => {
  const c = new PullUpCounter();
  const ev = run(c, frames(ramp([170, 132, 170, 135, 170])));
  assert.deepEqual(types(ev), ['set-start']);
});

test('half reps: re-pulling without straightening the arms -> "no-lockout"', () => {
  const c = new PullUpCounter();
  // Good first rep, then only lowers to 120° before pulling again (twice).
  const ev = run(c, frames(ramp([170, 50, 120, 50, 120, 50, 170, 50, 170])));
  assert.deepEqual(types(ev), ['set-start', 'rep', 'no-rep', 'no-rep', 'rep']);
  assert.deepEqual(faultsOf(ev), [['no-lockout'], ['no-lockout']]);
  assert.equal(c.reps, 2);
});

test('knee drive (legs shortening in a front view) -> "kipping"', () => {
  const c = new PullUpCounter();
  // Legs shorten by up to 35% while pulling.
  const leg = (a) => 0.4 * (1 - 0.35 * Math.max(0, (170 - a) / 120));
  const ev = run(c, frames(ramp([170, 50, 170]), { leg }));
  assert.deepEqual(faultsOf(ev), [['kipping']]);
});

test('hip swing (hip angle closing in a side view) -> "kipping"', () => {
  const c = new PullUpCounter();
  const hip = (a) => (a < 120 ? 125 : 178);
  const ev = run(c, frames(ramp([170, 50, 170]), { hip }));
  assert.deepEqual(faultsOf(ev), [['kipping']]);
});

test('bent legs held still (e.g. crossed ankles) are not kipping', () => {
  const c = new PullUpCounter();
  const ev = run(c, frames(ramp([170, 50, 170, 50, 170]), { leg: () => 0.28 }));
  assert.equal(c.reps, 2);
  assert.deepEqual(faultsOf(ev), []);
});

test('multiple faults are reported together', () => {
  const c = new PullUpCounter();
  const leg = (a) => (a < 120 ? 0.25 : 0.4);
  const ev = run(c, frames(ramp([170, 50, 120, 80, 170]), { clearAt: 60, leg }));
  // First rep: kipped. Second: didn't lock out, chin short (80° > clearAt), kipped.
  assert.deepEqual(faultsOf(ev), [['kipping'], ['chin', 'no-lockout', 'kipping']]);
});

test('face not visible: falls back to elbow angle for the top', () => {
  const c = new PullUpCounter();
  const ev = run(c, frames(ramp([170, 60, 170]), { clearAt: null }));
  assert.deepEqual(types(ev), ['set-start', 'rep']);
});

test('set-end reports reps and no-reps', () => {
  const c = new PullUpCounter();
  const ev = run(c, [...frames(ramp([170, 50, 170, 110, 170])), ...offBar(30)]);
  const end = ev.find((e) => e.type === 'set-end');
  assert.deepEqual({ reps: end.reps, noReps: end.noReps }, { reps: 1, noReps: 1 });
});

// ---- End to end from synthetic landmarks -------------------------------------

function runPoses(angles, poseOpts) {
  const c = new PullUpCounter();
  const ev = run(c, angles.map((a) => pullUpFeatures(hangingPose(a, poseOpts))));
  return { c, ev };
}

test('landmarks: chin and bar positions are extracted', () => {
  const top = pullUpFeatures(hangingPose(15));
  const hang = pullUpFeatures(hangingPose(170));
  assert.equal(top.chinAboveBar, true);
  assert.equal(hang.chinAboveBar, false);
  assert.ok(top.barY < top.wristY, 'bar is above the wrist joint');
});

test('landmarks: strict reps count', () => {
  const { c } = runPoses(ramp([170, 15, 170, 15, 170], 15));
  assert.equal(c.reps, 2);
});

test('landmarks: short neck pull (chin never over bar) is a no-rep', () => {
  const { c, ev } = runPoses(ramp([170, 15, 170], 15), { headHeight: 0 });
  assert.equal(c.reps, 0);
  assert.deepEqual(faultsOf(ev), [['chin']]);
});

test('landmarks: knee tuck is detected as kipping', () => {
  const angles = ramp([170, 15, 170], 15);
  const c = new PullUpCounter();
  const ev = run(
    c,
    angles.map((a) => pullUpFeatures(hangingPose(a, { kneeTuck: a < 130 ? 0.7 : 0 }))),
  );
  assert.deepEqual(faultsOf(ev), [['kipping']]);
});

test('landmarks: legs out of frame does not break counting', () => {
  const { c } = runPoses(ramp([170, 15, 170], 15), { legsVisible: false });
  assert.equal(c.reps, 1);
});
