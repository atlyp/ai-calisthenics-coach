// Simulated athlete: synthetic, front-facing MediaPipe landmarks for someone
// doing pull-ups. Used by the unit tests and by the app's `?sim` mode, which
// runs the whole pipeline in the browser without a camera (demos, smoke tests).
import { LM } from './landmarks.js';

const L = 0.12; // upper arm == forearm length (normalized image units)
const WRIST_Y = 0.25;
const HANDS = { left: 0.4, right: 0.6 };
const SHOULDERS = { left: 0.43, right: 0.57 };

/**
 * @param {number} elbowAngle degrees, ~170 hanging .. ~20 chin over bar
 * @param {object} o
 * @param {number} [o.headHeight] vertical distance shoulder -> chin
 * @param {number} [o.kneeTuck] 0..1, how far the knees are pulled up (kipping)
 * @param {boolean} [o.legsVisible]
 */
export function hangingPose(elbowAngle, { headHeight = 0.06, kneeTuck = 0, legsVisible = true } = {}) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.1 }));
  const set = (i, x, y, visibility = 0.99) => (lm[i] = { x, y, z: 0, visibility });

  const theta = (elbowAngle * Math.PI) / 180;
  const d = 2 * L * Math.sin(theta / 2); // shoulder-to-wrist distance
  let shoulderY = 0;

  for (const side of ['left', 'right']) {
    const wx = HANDS[side], wy = WRIST_Y;
    const sx = SHOULDERS[side];
    const dx = sx - wx;
    const sy = wy + Math.sqrt(Math.max(d * d - dx * dx, 0));
    shoulderY = sy;
    // Elbow: equidistant (L) from shoulder and wrist, bulging outward.
    const mx = (sx + wx) / 2, my = (sy + wy) / 2;
    const vx = wx - sx, vy = wy - sy;
    const vlen = Math.hypot(vx, vy) || 1e-9;
    const h = Math.sqrt(Math.max(L * L - (vlen / 2) ** 2, 0));
    let px = -vy / vlen, py = vx / vlen;
    const outward = side === 'left' ? -1 : 1;
    if (Math.sign(px) !== outward) (px = -px), (py = -py);
    const up = side === 'left';
    set(up ? LM.LEFT_WRIST : LM.RIGHT_WRIST, wx, wy);
    set(up ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER, sx, sy);
    set(up ? LM.LEFT_ELBOW : LM.RIGHT_ELBOW, mx + px * h, my + py * h);
  }

  const chinY = shoulderY - headHeight;
  const noseY = chinY - 0.05;
  set(LM.NOSE, 0.5, noseY);
  set(LM.LEFT_EYE, 0.48, noseY - 0.02);
  set(LM.RIGHT_EYE, 0.52, noseY - 0.02);
  set(LM.MOUTH_LEFT, 0.485, noseY + 0.025);
  set(LM.MOUTH_RIGHT, 0.515, noseY + 0.025);

  const hipY = shoulderY + 0.25;
  const thigh = 0.2, shin = 0.2;
  // Knee tuck rotates the thigh forward/up; in a front view that shortens it vertically.
  const kneeY = hipY + thigh * Math.cos((kneeTuck * Math.PI) / 2);
  const ankleY = kneeY + shin * (1 - kneeTuck * 0.5);
  const legVis = legsVisible ? 0.99 : 0.05;
  for (const [hip, knee, ankle, x] of [
    [LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE, 0.46],
    [LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE, 0.54],
  ]) {
    set(hip, x, hipY);
    set(knee, x, kneeY, legVis);
    set(ankle, x, ankleY, legVis);
  }
  return lm;
}

/** Standing under the bar with arms down (off the bar). */
export function standingPose() {
  const lm = hangingPose(170);
  for (const [s, e, w] of [
    [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST],
    [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
  ]) {
    lm[e] = { ...lm[e], x: lm[s].x, y: lm[s].y + L };
    lm[w] = { ...lm[w], x: lm[s].x, y: lm[s].y + 2 * L };
  }
  return lm;
}

/**
 * A scripted set: hang, reps that get slower (concentric durations in ms),
 * optionally a failed rep with the chin short of the bar, then let go.
 * Returns {duration, at(ms) -> landmarks}.
 */
export function scriptedSet({
  pulls = [650, 680, 720, 800, 930, 1100],
  failLast = true,
  top = 15,
  rest = 1500,
} = {}) {
  const keys = []; // [time, angle, poseOpts|null(off bar)]
  let t = 0;
  const add = (dt, angle, opts = {}) => keys.push([(t += dt), angle, opts]);
  keys.push([0, 170, null]);
  add(800, 170, null);
  add(10, 170);
  add(900, 170);
  const reps = failLast ? [...pulls, 1400] : pulls;
  reps.forEach((d, i) => {
    const fail = failLast && i === reps.length - 1;
    const opts = fail ? { headHeight: 0 } : {};
    add(d, fail ? 60 : top, opts);
    add(200, fail ? 60 : top, opts);
    add(900, 170);
    add(400, 170);
  });
  add(10, 170, null);
  add(rest, 170, null);
  const duration = t;

  return {
    duration,
    at(ms) {
      const time = ((ms % duration) + duration) % duration;
      let i = keys.findIndex(([kt]) => kt > time);
      if (i <= 0) i = keys.length - 1;
      const [t0, a0, o0] = keys[i - 1];
      const [t1, a1, o1] = keys[i];
      if (o0 === null || o1 === null) return standingPose();
      const k = t1 > t0 ? (time - t0) / (t1 - t0) : 1;
      return hangingPose(a0 + (a1 - a0) * k, { ...o0, ...o1 });
    },
  };
}

/** Same interface as pose.js's detector, driven by a script instead of a camera. */
export function createSimDetector(script = scriptedSet()) {
  let start = null;
  return {
    delegate: 'SIM',
    detect(_video, nowMs) {
      start ??= nowMs;
      return script.at(nowMs - start);
    },
    close() {},
  };
}
