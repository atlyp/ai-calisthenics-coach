import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pullUpFeatures, barAt, normalizeBar } from '../public/src/features.js';
import { ExerciseTracker } from '../public/src/tracker.js';
import { containRect } from '../public/src/views/barpicker.js';
import { hangingPose } from '../public/src/sim.js';

const NOSE = 0;

test('barAt reads a tilted bar at any x', () => {
  const bar = { y0: 0.2, y1: 0.3 };
  assert.equal(barAt(bar, 0), 0.2);
  assert.equal(barAt(bar, 1), 0.3);
  assert.ok(Math.abs(barAt(bar, 0.5) - 0.25) < 1e-9);
  assert.equal(barAt(bar, -1), 0.2); // clamped to the frame
});

test('normalizeBar keeps only valid saved bars', () => {
  assert.deepEqual(normalizeBar({ y0: 0.1, y1: 0.2, junk: 1 }), { y0: 0.1, y1: 0.2 });
  for (const bad of [null, undefined, 'x', {}, { y0: 0.1 }, { y0: -0.1, y1: 0.2 }, { y0: 0.1, y1: 2 }, { y0: NaN, y1: 0.2 }])
    assert.equal(normalizeBar(bad), null);
});

test('a marked bar replaces the hand estimate for the chin check', () => {
  const lm = hangingPose(30); // near the top
  const auto = pullUpFeatures(lm);
  assert.equal(auto.barManual, false);
  // Bar marked well above the chin: chin is NOT over it, whatever the hands say.
  const high = pullUpFeatures(lm, { bar: { y0: 0.01, y1: 0.01 } });
  assert.equal(high.barManual, true);
  assert.equal(high.barY, 0.01);
  assert.equal(high.chinAboveBar, false);
  // Bar marked well below the chin: chin clears it.
  const low = pullUpFeatures(lm, { bar: { y0: 0.99, y1: 0.99 } });
  assert.equal(low.chinAboveBar, true);
});

test('a tilted bar is read where the chin is', () => {
  const lm = hangingPose(30);
  const x = lm[NOSE].x;
  const f = pullUpFeatures(lm, { bar: { y0: 0.1, y1: 0.5 } });
  assert.ok(Math.abs(f.barY - (0.1 + 0.4 * x)) < 1e-9);
});

test('the tracker uses its bar, and it can be changed mid-session', () => {
  const tr = new ExerciseTracker('pullup', { bar: { y0: 0.01, y1: 0.01 } });
  tr.update(hangingPose(30), 0);
  assert.equal(tr.features.chinAboveBar, false);
  tr.bar = null;
  tr.update(hangingPose(30), 33);
  assert.equal(tr.features.barManual, false);
});

test('containRect matches object-fit: contain', () => {
  const box = { left: 0, top: 100, width: 400, height: 800 };
  // 16:9 landscape video in a tall box: full width, centered vertically.
  const r = containRect(box, 1280, 720);
  assert.equal(r.width, 400);
  assert.equal(r.height, 225);
  assert.equal(r.left, 0);
  assert.equal(r.top, 100 + (800 - 225) / 2);
  // Unknown size: the whole box.
  assert.deepEqual(containRect(box, 0, 0), box);
});
