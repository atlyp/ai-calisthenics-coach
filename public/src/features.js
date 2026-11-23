// Turns raw pose landmarks into the few numbers the pull-up logic cares about.
import { LM } from './landmarks.js';
import { angleAt, distance, isVisible } from './geometry.js';

const ARMS = [
  [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST],
  [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
];
const LEGS = [
  [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE],
  [LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
];

// The bar sits in the palm, a bit beyond the wrist joint along the forearm.
const HAND_EXTENSION = 0.2; // fraction of forearm length
// MediaPipe has no chin point: extrapolate from nose -> mouth.
const CHIN_EXTENSION = 1.0; // chin ≈ mouth + 1.0 × (mouth − nose)

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

/**
 * A bar marked on the camera view: its height (0 = top, 1 = bottom of the video
 * frame) at the frame's left edge (y0, video x = 0) and right edge (y1, x = 1).
 */
export function barAt(bar, x) {
  const t = Math.min(1, Math.max(0, x));
  return bar.y0 + (bar.y1 - bar.y0) * t;
}

/** A valid saved bar, or null (= estimate it from the hands). */
export function normalizeBar(bar) {
  if (!bar || typeof bar !== 'object') return null;
  const ok = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
  return ok(bar.y0) && ok(bar.y1) ? { y0: bar.y0, y1: bar.y1 } : null;
}

/**
 * @returns {{visible: false} | {
 *   visible: true, elbowAngle: number, onBar: boolean, wristY: number, shoulderY: number,
 *   upperArm: number, barY: number, chinY: number|null, chinAboveBar: boolean|null,
 *   legLength: number|null, hipAngle: number|null, barManual: boolean }}
 *
 * `bar` is the bar the user marked on the camera view (see barAt), or null to
 * estimate it from the hands. Marking it makes the chin-over-bar check exact.
 */
export function pullUpFeatures(lm, { bar = null } = {}) {
  if (!lm) return { visible: false };
  const arms = ARMS.filter((ids) => ids.every((i) => isVisible(lm[i])));
  if (!arms.length) return { visible: false };

  const elbowAngle = mean(arms.map(([s, e, w]) => angleAt(lm[s], lm[e], lm[w])));
  const wristY = mean(arms.map(([, , w]) => lm[w].y));
  const shoulderY = mean(arms.map(([s]) => lm[s].y));
  const upperArm = mean(arms.map(([s, e]) => distance(lm[s], lm[e])));
  const handBarY = mean(arms.map(([, e, w]) => lm[w].y + HAND_EXTENSION * (lm[w].y - lm[e].y)));

  let chinY = null;
  const mouth = [lm[LM.MOUTH_LEFT], lm[LM.MOUTH_RIGHT]];
  if (isVisible(lm[LM.NOSE]) && mouth.every((p) => isVisible(p))) {
    const mouthY = (mouth[0].y + mouth[1].y) / 2;
    chinY = mouthY + CHIN_EXTENSION * (mouthY - lm[LM.NOSE].y);
  }
  // A marked bar can be tilted (phone not level): read its height where the chin is.
  const atX = isVisible(lm[LM.NOSE]) ? lm[LM.NOSE].x : mean(arms.map(([, , w]) => lm[w].x));
  const barY = bar ? barAt(bar, atX) : handBarY;

  const legs = LEGS.filter((ids) => ids.every((i) => isVisible(lm[i])));
  const legLength = legs.length ? mean(legs.map(([, h, , a]) => distance(lm[h], lm[a]))) : null;
  const hipAngle = legs.length ? mean(legs.map(([s, h, k]) => angleAt(lm[s], lm[h], lm[k]))) : null;

  return {
    visible: true,
    elbowAngle,
    // Hanging from a bar: hands are above the shoulders (y grows downward).
    onBar: wristY < shoulderY,
    wristY,
    shoulderY,
    upperArm,
    barY,
    chinY,
    chinAboveBar: chinY === null ? null : chinY < barY,
    barManual: !!bar,
    legLength,
    hipAngle,
  };
}

// ---- Whole-body features (every exercise except pull-ups uses these) ----------

const SIDES = [
  { s: LM.LEFT_SHOULDER, e: LM.LEFT_ELBOW, w: LM.LEFT_WRIST, h: LM.LEFT_HIP, k: LM.LEFT_KNEE, a: LM.LEFT_ANKLE, heel: LM.LEFT_HEEL, toe: LM.LEFT_FOOT },
  { s: LM.RIGHT_SHOULDER, e: LM.RIGHT_ELBOW, w: LM.RIGHT_WRIST, h: LM.RIGHT_HIP, k: LM.RIGHT_KNEE, a: LM.RIGHT_ANKLE, heel: LM.RIGHT_HEEL, toe: LM.RIGHT_FOOT },
];

const DEG = 180 / Math.PI;
const avgOf = (arr, fn) => (arr.length ? mean(arr.map(fn)) : null);
const minOf = (arr, fn) => (arr.length ? Math.min(...arr.map(fn)) : null);
const maxOf = (arr, fn) => (arr.length ? Math.max(...arr.map(fn)) : null);
const avgPoint = (pts) => ({ x: mean(pts.map((p) => p.x)), y: mean(pts.map((p) => p.y)) });

/** Angle (deg) between vector a->b and straight down (0 = down, 90 = sideways, 180 = up). */
function fromDown(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const n = Math.hypot(dx, dy);
  return n ? Math.acos(Math.max(-1, Math.min(1, dy / n))) * DEG : NaN;
}

/**
 * Signed offset of point p from the line a->b, along image-down, as a fraction
 * of the line length. Positive = p is lower on screen than the line (hips
 * sagging in a plank), negative = higher (piking).
 */
function offsetBelowLine(a, b, p) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (!len2) return NaN;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  const cy = a.y + t * dy, cx = a.x + t * dx;
  const dist = Math.hypot(p.x - cx, p.y - cy) / Math.sqrt(len2);
  return p.y >= cy ? dist : -dist;
}

/**
 * Reduces 33 landmarks to joint angles and posture numbers. Works from the
 * front or the side: each value uses whichever sides are visible. Values that
 * can't be measured are null.
 */
export function bodyFeatures(lm) {
  if (!lm) return { visible: false };
  const vis = (i) => isVisible(lm[i]);
  const P = (i) => lm[i];
  const torsoSides = SIDES.filter((c) => vis(c.s) && vis(c.h));
  if (!torsoSides.length) return { visible: false };
  const arms = SIDES.filter((c) => vis(c.s) && vis(c.e) && vis(c.w));
  const legs = SIDES.filter((c) => vis(c.h) && vis(c.k) && vis(c.a));
  const hips = torsoSides.filter((c) => vis(c.k)); // shoulder-hip-knee
  const armsHip = arms.filter((c) => vis(c.h));
  const full = torsoSides.filter((c) => vis(c.a));
  const kneeLine = torsoSides.filter((c) => vis(c.k));
  const feet = legs.filter((c) => vis(c.heel) && vis(c.toe));

  const shoulder = avgPoint(torsoSides.map((c) => P(c.s)));
  const hip = avgPoint(torsoSides.map((c) => P(c.h)));
  const torsoLen = distance(shoulder, hip);
  const knee = (c) => angleAt(P(c.h), P(c.k), P(c.a));
  const hipA = (c) => angleAt(P(c.s), P(c.h), P(c.k));

  let kneeRatio = null;
  let frontal = false;
  const [L, R] = SIDES;
  const hipW = Math.abs(P(L.h).x - P(R.h).x);
  if (torsoSides.length === 2) frontal = hipW / (torsoLen || 1) > 0.3;
  if (frontal && legs.length === 2) {
    const ankleW = Math.abs(P(L.a).x - P(R.a).x);
    const kneeW = Math.abs(P(L.k).x - P(R.k).x);
    if (ankleW > 0.5 * hipW) kneeRatio = kneeW / ankleW;
  }

  const ankle = legs.length ? avgPoint(legs.map((c) => P(c.a))) : null;
  return {
    visible: true,
    frontal,
    torsoLen,
    shoulderX: shoulder.x,
    shoulderY: shoulder.y,
    hipX: hip.x,
    hipY: hip.y,
    // 0 = upright, 90 = horizontal (plank / lying), 180 = upside down.
    torsoLean: 180 - fromDown(hip, shoulder),
    arms: arms.length,
    legs: legs.length,
    elbow: avgOf(arms, (c) => angleAt(P(c.s), P(c.e), P(c.w))),
    elbowMin: minOf(arms, (c) => angleAt(P(c.s), P(c.e), P(c.w))),
    wristY: avgOf(arms, (c) => P(c.w).y),
    elbowY: avgOf(arms, (c) => P(c.e).y),
    // Upper arm vs. hanging straight down (0) – elbows drifting forward in curls.
    upperArmTilt: avgOf(arms, (c) => fromDown(P(c.s), P(c.e))),
    // Hip-shoulder-elbow: 0 arms at sides, 90 straight out, 180 overhead.
    armAngle: avgOf(armsHip, (c) => angleAt(P(c.h), P(c.s), P(c.e))),
    knee: avgOf(legs, knee),
    kneeMin: minOf(legs, knee),
    kneeMax: maxOf(legs, knee),
    kneeY: avgOf(kneeLine, (c) => P(c.k).y),
    ankleY: ankle?.y ?? null,
    hip: avgOf(hips, hipA),
    // Hip extension that keeps growing past straight (bridges): >180 = hips above
    // the shoulder-knee line (arching), so over-extending doesn't read as "lowering".
    hipExt: avgOf(hips, (c) => (offsetBelowLine(P(c.s), P(c.k), P(c.h)) < 0 ? 360 - hipA(c) : hipA(c))),
    hipMin: minOf(hips, hipA),
    hipMax: maxOf(hips, hipA),
    // Plank line: shoulder-hip-ankle (180 = straight) and how far the hips sit off it.
    bodyLine: avgOf(full, (c) => angleAt(P(c.s), P(c.h), P(c.a))),
    hipOffset: avgOf(full, (c) => offsetBelowLine(P(c.s), P(c.a), P(c.h))),
    // Same against shoulder->knee (bridges, knee push-ups).
    hipOffsetK: avgOf(kneeLine, (c) => offsetBelowLine(P(c.s), P(c.k), P(c.h))),
    // Shoulder->ankle vs horizontal: 0 = lying / plank, 90 = standing.
    bodyTilt: avgOf(full, (c) => Math.abs(90 - fromDown(P(c.s), P(c.a)))),
    kneeRatio,
    // Heel lift for calf raises: angle of heel->toe above flat (deg).
    heelLift: avgOf(feet, (c) => Math.atan2(P(c.toe).y - P(c.heel).y, Math.abs(P(c.toe).x - P(c.heel).x) || 1e-6) * DEG),
  };
}
