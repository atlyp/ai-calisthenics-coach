import { test } from 'node:test';
import assert from 'node:assert/strict';
import { angleAt, distance, midpoint, isVisible, Ema } from '../public/src/geometry.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('angleAt: straight, right and acute angles', () => {
  near(angleAt({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }), 180);
  near(angleAt({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }), 90);
  near(angleAt({ x: 1, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }), 45);
});

test('angleAt: degenerate input is NaN', () => {
  assert.ok(Number.isNaN(angleAt({ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 2 })));
});

test('distance and midpoint', () => {
  near(distance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  assert.deepEqual(midpoint({ x: 0, y: 2 }, { x: 2, y: 4 }), { x: 1, y: 3 });
});

test('isVisible respects threshold and missing visibility', () => {
  assert.equal(isVisible({ x: 0, y: 0, visibility: 0.9 }), true);
  assert.equal(isVisible({ x: 0, y: 0, visibility: 0.2 }), false);
  assert.equal(isVisible({ x: 0, y: 0 }), true);
  assert.equal(isVisible(undefined), false);
});

test('Ema smooths and ignores non-finite samples', () => {
  const e = new Ema(0.5);
  assert.equal(e.next(10), 10);
  assert.equal(e.next(20), 15);
  assert.equal(e.next(NaN), 15);
  e.reset();
  assert.equal(e.next(4), 4);
});
