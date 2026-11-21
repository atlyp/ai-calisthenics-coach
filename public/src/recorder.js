// Records pose frames and cuts out a clip for each good rep, so the best rep
// can be replayed as a "ghost" and viewed in 3D.
import { LM } from './landmarks.js';

/** Landmarks kept in clips (face anchors + body); the rest aren't drawn. */
export const CLIP_POINTS = Object.freeze([
  LM.NOSE, LM.LEFT_EYE, LM.RIGHT_EYE, LM.MOUTH_LEFT, LM.MOUTH_RIGHT,
  LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_ELBOW, LM.RIGHT_ELBOW, LM.LEFT_WRIST, LM.RIGHT_WRIST,
  LM.LEFT_HIP, LM.RIGHT_HIP, LM.LEFT_KNEE, LM.RIGHT_KNEE, LM.LEFT_ANKLE, LM.RIGHT_ANKLE,
]);

const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** Compact frame: p = [x,y,vis]*N image coords, w = [x,y,z]*N world metres (or null). */
export function packFrame(lm, world) {
  const p = [];
  for (const i of CLIP_POINTS) {
    const q = lm[i];
    p.push(r4(q?.x ?? 0), r4(q?.y ?? 0), q ? r4(q.visibility ?? 1) : 0);
  }
  let w = null;
  if (world) {
    w = [];
    for (const i of CLIP_POINTS) w.push(r4(world[i]?.x ?? 0), r4(world[i]?.y ?? 0), r4(world[i]?.z ?? 0));
  }
  return { p, w };
}

/** Back to a 33-long landmark array (missing points undefined). */
export function unpackImage(p) {
  const lm = new Array(33);
  CLIP_POINTS.forEach((idx, k) => (lm[idx] = { x: p[k * 3], y: p[k * 3 + 1], visibility: p[k * 3 + 2] }));
  return lm;
}

/**
 * World (metres, y up) points for 3D. Uses MediaPipe world landmarks when present,
 * else lifts the 2D image points onto a flat plane (good enough for sim/old clips).
 */
export function unpackWorld(frame) {
  const pts = new Array(33);
  CLIP_POINTS.forEach((idx, k) => {
    if (frame.w) pts[idx] = { x: frame.w[k * 3], y: -frame.w[k * 3 + 1], z: -frame.w[k * 3 + 2] };
    else pts[idx] = { x: (frame.p[k * 3] - 0.5) * 2.2, y: -(frame.p[k * 3 + 1] - 0.5) * 2.2, z: 0 };
  });
  return pts;
}

export class RepRecorder {
  /** keepBad: also cut clips for no-reps, so bad reps can be reviewed later. */
  constructor({ bufferMs = 12000, keepBad = false } = {}) {
    this.bufferMs = bufferMs;
    this.keepBad = keepBad;
    this.frames = [];
    this.pending = null;
    this.last = null;
  }

  /** Call for every counter event; reps become pending clips. */
  onEvent(ev, t) {
    if (ev.type === 'rep' || (this.keepBad && ev.type === 'no-rep')) {
      if (this.pending) this.finish(t);
      this.pending = { rep: ev.rep };
    } else if (ev.type === 'set-end' && this.pending) {
      return this.finish(t);
    }
    return null;
  }

  /**
   * Call every frame after the counter has updated. Returns a finished clip
   * once the pending rep is complete (back to hang, or a new pull started).
   */
  push(t, landmarks, world, phase, currentRep) {
    if (landmarks) this.frames.push({ t, ...packFrame(landmarks, world) });
    while (this.frames.length && t - this.frames[0].t > this.bufferMs) this.frames.shift();
    const p = this.pending;
    if (!p) return null;
    const idle = phase === 'hang' || phase === 'off' || phase === 'ready';
    const nextRep = (phase === 'up' || phase === 'out') && currentRep !== p.rep;
    const done = idle || nextRep || t - p.rep.topAt > 5000;
    return done ? this.finish(t) : null;
  }

  finish(endT) {
    const { rep } = this.pending;
    this.pending = null;
    const start = rep.startedAt - 150;
    const frames = this.frames.filter((f) => f.t >= start && f.t <= endT).map((f) => ({ t: Math.round(f.t - start), p: f.p, w: f.w }));
    if (frames.length < 3) return null;
    this.last = {
      quality: rep.quality,
      faults: rep.faults ?? [],
      flagged: !!rep.flagged,
      counted: rep.counted ?? true,
      speed: rep.speed,
      concentricMs: Math.round(rep.concentricMs),
      topMs: Math.round(rep.topAt - start),
      durationMs: frames.at(-1).t,
      recordedAt: Date.now(),
      frames,
    };
    // Link back to the live rep (not saved with the clip).
    Object.defineProperty(this.last, 'rep', { value: rep, enumerable: false });
    return this.last;
  }
}

/** Frame of a clip at time ms (nearest earlier frame; clamps to the ends). */
export function frameAt(clip, ms) {
  const f = clip.frames;
  if (ms <= 0) return f[0];
  let lo = 0, hi = f.length - 1;
  if (ms >= f[hi].t) return f[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (f[mid].t <= ms) lo = mid;
    else hi = mid;
  }
  return f[lo];
}

const seen = (p) => p && (p.visibility ?? 1) >= 0.5;
const ANCHORS = {
  wrists: [LM.LEFT_WRIST, LM.RIGHT_WRIST],
  ankles: [LM.LEFT_ANKLE, LM.RIGHT_ANKLE],
  hips: [LM.LEFT_HIP, LM.RIGHT_HIP],
  shoulders: [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
};

const wristAnchor = (lm) => {
  const a = lm[LM.LEFT_WRIST], b = lm[LM.RIGHT_WRIST];
  if (!seen(a) || !seen(b)) return null;
  const span = Math.hypot(a.x - b.x, a.y - b.y);
  return span > 0.01 ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span } : null;
};

/** Anchor point plus a size reference (torso length) – works from the side too. */
function bodyAnchor(lm, which) {
  const pts = (ANCHORS[which] ?? ANCHORS.hips).map((i) => lm[i]).filter(seen);
  const torso = [[LM.LEFT_SHOULDER, LM.LEFT_HIP], [LM.RIGHT_SHOULDER, LM.RIGHT_HIP]]
    .filter(([s, h]) => seen(lm[s]) && seen(lm[h]))
    .map(([s, h]) => Math.hypot(lm[s].x - lm[h].x, lm[s].y - lm[h].y));
  if (!pts.length || !torso.length) return null;
  const span = Math.max(...torso);
  if (span < 0.01) return null;
  return { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length, span };
}

/**
 * Moves/scales a ghost pose onto the user: for pull-ups both hold the same bar
 * (hands on hands); otherwise feet on feet, hands on hands etc. per exercise.
 */
export function alignGhost(ghostLm, ghostRef, userLm, anchor = 'wrists') {
  const viaWrists = anchor === 'wrists' && wristAnchor(ghostRef) && wristAnchor(userLm) && wristAnchor(userLm).span > 0.05;
  const from = viaWrists ? wristAnchor(ghostRef) : bodyAnchor(ghostRef, anchor);
  const to = viaWrists ? wristAnchor(userLm) : bodyAnchor(userLm, anchor);
  if (!from || !to) return null;
  const s = to.span / from.span;
  return ghostLm.map((p) => p && { ...p, x: to.x + (p.x - from.x) * s, y: to.y + (p.y - from.y) * s });
}

/** Is the new clip a better "best rep" than the current ghost? */
export function isBetterGhost(clip, ghost) {
  if (!clip || clip.flagged || clip.counted === false || (clip.quality ?? 100) < 90) return false;
  return !ghost || clip.speed > ghost.speed;
}
