// Helpers to synthesize pull-up feature streams for tests.

/** Linearly interpolate between keyframe values, `steps` frames per segment. */
export function ramp(keys, steps = 10) {
  const out = [];
  for (let i = 0; i < keys.length - 1; i++) {
    for (let s = 0; s < steps; s++) out.push(keys[i] + ((keys[i + 1] - keys[i]) * s) / steps);
  }
  out.push(keys.at(-1));
  return out;
}

/** Deterministic pseudo-random noise in [-amp, amp]. */
export function noise(amp, seed = 1) {
  let x = seed;
  return () => {
    x = (x * 16807) % 2147483647;
    return ((x / 2147483647) * 2 - 1) * amp;
  };
}

/**
 * Feed a sequence of per-frame feature objects through a counter at ~30 fps.
 * Returns all emitted events.
 */
export function run(counter, frames, { start = 0, dt = 33 } = {}) {
  const events = [];
  frames.forEach((f, i) => events.push(...counter.update(f, start + i * dt)));
  return events;
}

/** Frames hanging on the bar with the given elbow angles. */
export const onBar = (angles, extra = {}) =>
  angles.map((elbowAngle) => ({ visible: true, onBar: true, elbowAngle, ...extra }));

export const offBar = (n) => Array.from({ length: n }, () => ({ visible: true, onBar: false, elbowAngle: 170 }));

export const types = (events) => events.map((e) => e.type);
