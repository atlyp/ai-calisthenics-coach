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
 * @returns {{visible: false} | {
 *   visible: true, elbowAngle: number, onBar: boolean, wristY: number, shoulderY: number,
 *   upperArm: number, barY: number, chinY: number|null, chinAboveBar: boolean|null,
 *   legLength: number|null, hipAngle: number|null }}
 */
export function pullUpFeatures(lm) {
  if (!lm) return { visible: false };
  const arms = ARMS.filter((ids) => ids.every((i) => isVisible(lm[i])));
  if (!arms.length) return { visible: false };

  const elbowAngle = mean(arms.map(([s, e, w]) => angleAt(lm[s], lm[e], lm[w])));
  const wristY = mean(arms.map(([, , w]) => lm[w].y));
  const shoulderY = mean(arms.map(([s]) => lm[s].y));
  const upperArm = mean(arms.map(([s, e]) => distance(lm[s], lm[e])));
  const barY = mean(arms.map(([, e, w]) => lm[w].y + HAND_EXTENSION * (lm[w].y - lm[e].y)));

  let chinY = null;
  const mouth = [lm[LM.MOUTH_LEFT], lm[LM.MOUTH_RIGHT]];
  if (isVisible(lm[LM.NOSE]) && mouth.every((p) => isVisible(p))) {
    const mouthY = (mouth[0].y + mouth[1].y) / 2;
    chinY = mouthY + CHIN_EXTENSION * (mouthY - lm[LM.NOSE].y);
  }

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
    legLength,
    hipAngle,
  };
}
