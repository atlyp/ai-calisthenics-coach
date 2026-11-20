// Turns raw pose landmarks into the few numbers the pull-up logic cares about.
import { LM } from './landmarks.js';
import { angleAt, distance, isVisible } from './geometry.js';

const ARMS = [
  [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST],
  [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
];

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

/**
 * @returns {{visible: false} | {visible: true, elbowAngle: number, onBar: boolean,
 *           wristY: number, shoulderY: number, upperArm: number}}
 */
export function pullUpFeatures(lm) {
  if (!lm) return { visible: false };
  const arms = ARMS.filter((ids) => ids.every((i) => isVisible(lm[i])));
  if (!arms.length) return { visible: false };

  const elbowAngle = mean(arms.map(([s, e, w]) => angleAt(lm[s], lm[e], lm[w])));
  const wristY = mean(arms.map(([, , w]) => lm[w].y));
  const shoulderY = mean(arms.map(([s]) => lm[s].y));
  const upperArm = mean(arms.map(([s, e]) => distance(lm[s], lm[e])));

  return {
    visible: true,
    elbowAngle,
    // Hanging from a bar: hands are above the shoulders (y grows downward).
    onBar: wristY < shoulderY,
    wristY,
    shoulderY,
    upperArm,
  };
}
