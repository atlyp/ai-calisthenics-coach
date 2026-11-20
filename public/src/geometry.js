// Small 2D geometry helpers over normalized landmarks ({x, y, visibility}).
// Image coordinates: x to the right, y DOWN, both in [0, 1].

export function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Angle ABC at vertex b, in degrees (0..180). Returns NaN for degenerate input. */
export function angleAt(a, b, c) {
  const v1x = a.x - b.x, v1y = a.y - b.y;
  const v2x = c.x - b.x, v2y = c.y - b.y;
  const n = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (n === 0) return NaN;
  const cos = Math.min(1, Math.max(-1, (v1x * v2x + v1y * v2y) / n));
  return (Math.acos(cos) * 180) / Math.PI;
}

/** True when the landmark exists and the model is reasonably sure it's in frame. */
export function isVisible(p, min = 0.5) {
  return !!p && (p.visibility ?? 1) >= min;
}

/** Exponential moving average for smoothing noisy per-frame signals. */
export class Ema {
  constructor(alpha = 0.5) {
    this.alpha = alpha;
    this.value = undefined;
  }
  next(x) {
    if (!Number.isFinite(x)) return this.value;
    this.value = this.value === undefined ? x : this.alpha * x + (1 - this.alpha) * this.value;
    return this.value;
  }
  reset() {
    this.value = undefined;
  }
}
