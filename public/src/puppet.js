// Simulated athlete for every exercise except pull-ups: a 2D side-view (or
// front-view) puppet that produces MediaPipe-style landmarks. Drives the unit
// tests and the in-browser demo (?sim&exercise=squat).
//
// Angles are measured from straight down (0), positive toward the way the
// athlete faces (+x in side view): 90 = forward, 180 = up, -90 = backward.
import { LM } from './landmarks.js';

const SEG = { torso: 0.25, thigh: 0.2, shin: 0.2, upper: 0.14, fore: 0.13, neck: 0.1 };
const rad = (d) => (d * Math.PI) / 180;
const dir = (deg) => ({ x: Math.sin(rad(deg)), y: Math.cos(rad(deg)) });
const go = (p, len, deg) => ({ x: p.x + dir(deg).x * len, y: p.y + dir(deg).y * len });
const lerpP = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const heading = (a, b) => (Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI;
const c01 = (p) => Math.max(0, Math.min(1, p));
const pos = (p) => Math.max(0, p);

/** Middle joint of a two-bone chain a→m→c; side = +1/-1 picks which way it bends. */
function twoBone(a, c, l1, l2, side) {
  const raw = dist(a, c) || 1e-6;
  const d = Math.min(raw, l1 + l2 - 1e-6);
  const ux = (c.x - a.x) / raw, uy = (c.y - a.y) / raw;
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  return { x: a.x + ux * along - uy * h * side, y: a.y + uy * along + ux * h * side };
}

/** Arm from the shoulder: upper-arm heading and elbow angle (180 = straight). */
function arm(shoulder, upperDeg, elbowAngle, bend = 1) {
  const elbow = go(shoulder, SEG.upper, upperDeg);
  return { elbow, wrist: go(elbow, SEG.fore, upperDeg + bend * (180 - elbowAngle)) };
}

const headFrom = (shoulder, torsoDeg) => go(go(shoulder, SEG.neck, torsoDeg), 0.03, torsoDeg - 90);

/** Standing leg chain from a fixed ankle: shin lean (deg forward) and knee angle. */
function legUp(ankle, shinLean, kneeAngle) {
  const knee = go(ankle, SEG.shin, 180 - shinLean);
  const hip = go(knee, SEG.thigh, -shinLean - kneeAngle);
  return { knee, hip };
}

const FLOOR = 0.86;

export const POSES = {
  // p: 0 = start, 1 = full depth. o.fault = check id to fake on this rep.
  squat(p, o) {
    const ankle = { x: 0.5, y: FLOOR };
    const { knee, hip } = legUp(ankle, 4 + 26 * pos(p), 165 - 72 * p);
    const lean = 8 + 32 * pos(p) + (o.fault === 'lean' ? 35 * pos(p) : 0);
    const shoulder = go(hip, SEG.torso, 180 - lean);
    return { ankle, knee, hip, shoulder, ...arm(shoulder, 85, 170), nose: headFrom(shoulder, 180 - lean) };
  },
  lunge(p, o) {
    const j = POSES.squat(p, { fault: o.fault === 'lean' ? 'lean' : null });
    if (o.fault !== 'lean') {
      const shoulder = go(j.hip, SEG.torso, 174);
      Object.assign(j, { shoulder, ...arm(shoulder, 0, 175), nose: headFrom(shoulder, 174) });
    }
    return j;
  },
  wallsit(p, o) {
    const j = POSES.squat(o.fault === 'too-high' ? 0.45 : 1, {});
    const shoulder = go(j.hip, SEG.torso, 180);
    return { ...j, shoulder, ...arm(shoulder, 0, 175), nose: headFrom(shoulder, 180) };
  },
  hinge(p, o, { kneeBend = 18, hipRange = 72 } = {}) {
    const ankle = { x: 0.5, y: FLOOR };
    const { knee, hip } = legUp(ankle, 4 + 8 * pos(p), 172 - (o.fault === 'squatting' ? 60 : kneeBend) * pos(p));
    const torsoDeg = heading(hip, knee) + (170 - hipRange * p);
    const shoulder = go(hip, SEG.torso, torsoDeg);
    return { ankle, knee, hip, shoulder, ...arm(shoulder, 0, 178), nose: headFrom(shoulder, torsoDeg) };
  },
  deadlift: (p, o) => POSES.hinge(p, o, { kneeBend: 70, hipRange: 80 }),
  bentRow(p, o) {
    const j = POSES.hinge(0.85, {});
    const swing = o.fault === 'swing' ? 25 * Math.sin(Math.PI * c01(p)) : 0;
    const torsoDeg = heading(j.hip, j.shoulder) + swing;
    const shoulder = go(j.hip, SEG.torso, torsoDeg);
    const elbow = go(shoulder, SEG.upper, -98 * pos(p));
    return { ...j, shoulder, elbow, wrist: go(elbow, SEG.fore, 0), nose: headFrom(shoulder, torsoDeg) };
  },
  pushup(p, o, { pivot = 'ankle', handsUp = 0 } = {}) {
    const elbowA = 168 - 82 * p;
    const reach = 2 * 0.135 * Math.sin(rad(elbowA / 2));
    const base = { x: 0.18, y: FLOOR };
    const len = pivot === 'knee' ? SEG.thigh + SEG.torso : SEG.shin + SEG.thigh + SEG.torso;
    const rise = Math.min(0.95 * len, reach + handsUp);
    const alpha = Math.asin(rise / len);
    const shoulder = { x: base.x + len * Math.cos(alpha), y: base.y - len * Math.sin(alpha) };
    const sag = o.fault === 'hip-sag' ? 0.12 : o.fault === 'hip-pike' ? -0.16 : 0;
    const on = (k, s) => {
      const q = lerpP(base, shoulder, k);
      return { x: q.x, y: q.y + sag * len * s };
    };
    let ankle, knee, hip;
    if (pivot === 'knee') {
      knee = base;
      hip = on(SEG.thigh / len, 1);
      ankle = go(knee, SEG.shin, -100);
    } else {
      ankle = base;
      knee = on(SEG.shin / len, 0.55);
      hip = on((SEG.shin + SEG.thigh) / len, 1);
    }
    const wrist = { x: shoulder.x + 0.01, y: FLOOR - handsUp };
    const elbow = twoBone(shoulder, wrist, SEG.upper, SEG.fore, 1);
    return { ankle, knee, hip, shoulder, elbow, wrist, nose: headFrom(shoulder, heading(hip, shoulder)) };
  },
  kneePushup: (p, o) => POSES.pushup(p, o, { pivot: 'knee' }),
  inclinePushup: (p, o) => POSES.pushup(p, o, { handsUp: 0.2 }),
  plank: (p, o) => POSES.pushup(0, o),
  pike(p, o) {
    const reach = 2 * 0.135 * Math.sin(rad((168 - 82 * p) / 2));
    const wrist = { x: 0.62, y: FLOOR };
    const shoulder = { x: 0.6, y: FLOOR - reach };
    const ankle = { x: 0.2, y: FLOOR };
    const hip = o.fault === 'hips-drop' ? { x: 0.41, y: shoulder.y + 0.03 } : twoBone(ankle, shoulder, SEG.shin + SEG.thigh, SEG.torso, -1);
    const knee = lerpP(ankle, hip, 0.5);
    const elbow = twoBone(shoulder, wrist, SEG.upper, SEG.fore, -1);
    return { ankle, knee, hip, shoulder, elbow, wrist, nose: headFrom(shoulder, heading(hip, shoulder)) };
  },
  dip(p, o) {
    const reach = 2 * 0.135 * Math.sin(rad((168 - 85 * p) / 2));
    const wrist = { x: 0.5, y: 0.5 };
    const shoulder = { x: 0.5, y: wrist.y - reach };
    const elbow = twoBone(shoulder, wrist, SEG.upper, SEG.fore, -1);
    const hip = go(shoulder, SEG.torso, -12);
    const knee = go(hip, SEG.thigh, 15);
    const ankle = go(knee, SEG.shin, -70);
    return { ankle, knee, hip, shoulder, elbow, wrist, nose: headFrom(shoulder, 168) };
  },
  curl(p, o) {
    const ankle = { x: 0.5, y: FLOOR };
    const { knee, hip } = legUp(ankle, 2, 176);
    const swing = o.fault === 'swing' ? -20 * Math.sin(Math.PI * c01(p)) : 0;
    const shoulder = go(hip, SEG.torso, 180 + swing);
    const upper = o.fault === 'elbow-drift' ? 50 * pos(p) : 0;
    return { ankle, knee, hip, shoulder, ...arm(shoulder, upper, 160 - 112 * p), nose: headFrom(shoulder, 180) };
  },
  press(p, o) {
    const ankle = { x: 0.5, y: FLOOR };
    const { knee, hip } = legUp(ankle, 2, 176);
    const lean = o.fault === 'lean-back' ? 28 * pos(p) : 0;
    const shoulder = go(hip, SEG.torso, 180 + lean);
    return { ankle, knee, hip, shoulder, ...arm(shoulder, 95 + 77 * p, 80 + 92 * p), nose: headFrom(shoulder, 180) };
  },
  bridge(p, o, { shoulderY = FLOOR - 0.01, ankleX = 0.68, from = 4, range = 17 } = {}) {
    const shoulder = { x: 0.22, y: shoulderY };
    const ankle = { x: ankleX, y: FLOOR };
    const phi = rad(from + range * p + (o.fault === 'arch' ? 12 * pos(p) : 0));
    const hip = { x: shoulder.x + SEG.torso * Math.cos(phi), y: shoulder.y - SEG.torso * Math.sin(phi) };
    const knee = twoBone(hip, ankle, SEG.thigh, SEG.shin, -1);
    const elbow = { x: shoulder.x + 0.13, y: FLOOR };
    return { ankle, knee, hip, shoulder, elbow, wrist: { x: elbow.x + 0.12, y: FLOOR }, nose: { x: shoulder.x - 0.1, y: shoulderY - 0.02 } };
  },
  thrust: (p, o) => POSES.bridge(p, o, { shoulderY: FLOOR - 0.2, ankleX: 0.72, from: -30, range: 28 }),
  situp(p, o) {
    const hip = { x: 0.5, y: FLOOR - 0.03 };
    const ankle = { x: 0.78, y: FLOOR };
    const knee = twoBone(hip, ankle, SEG.thigh, SEG.shin, -1);
    const torsoDeg = -92 - 70 * pos(p);
    const shoulder = go(hip, SEG.torso, torsoDeg);
    return { ankle, knee, hip, shoulder, ...arm(shoulder, torsoDeg + 160, 100), nose: headFrom(shoulder, torsoDeg + 180) };
  },
  kickback(p, o) {
    const wrist = { x: 0.68, y: FLOOR };
    const shoulder = { x: 0.68, y: FLOOR - 0.26 };
    const hip = { x: 0.43, y: FLOOR - 0.22 };
    const kick = -70 * p;
    const knee = go(hip, SEG.thigh, kick);
    const ankle = go(knee, SEG.shin, kick - 90);
    return {
      ankle, knee, hip, shoulder, elbow: lerpP(shoulder, wrist, 0.5), wrist, nose: headFrom(shoulder, 95),
      far: { knee: { x: 0.43, y: FLOOR }, ankle: { x: 0.25, y: FLOOR } },
    };
  },
  hang(p, o, { kneeBend = false } = {}) {
    const wrist = { x: 0.5, y: 0.12 };
    const elbow = { x: 0.5, y: wrist.y + SEG.fore };
    const shoulder = { x: 0.5, y: elbow.y + SEG.upper };
    const swing = o.fault === 'swing' ? 22 * Math.sin(Math.PI * c01(p)) : 0;
    const hip = go(shoulder, SEG.torso, swing);
    const thighDeg = 85 * p + swing;
    const knee = go(hip, SEG.thigh, thighDeg);
    const bend = kneeBend || o.fault === 'bent-knees' ? 85 * pos(p) : 0;
    return { ankle: go(knee, SEG.shin, thighDeg - bend), knee, hip, shoulder, elbow, wrist, nose: headFrom(shoulder, 180) };
  },
  kneeRaise: (p, o) => POSES.hang(p, o, { kneeBend: true }),
  deadHang: (p, o) => POSES.hang(0, o),
  lsit(p, o) {
    const wrist = { x: 0.5, y: 0.62 };
    const shoulder = { x: 0.5, y: wrist.y - 0.25 };
    const elbow = { x: 0.5, y: wrist.y - 0.125 };
    const hip = go(shoulder, SEG.torso, 5);
    const drop = o.fault === 'legs-drop' ? 35 : 0;
    const knee = go(hip, SEG.thigh, 92 - drop);
    const ankle = go(knee, SEG.shin, (o.fault === 'bent-knees' ? 40 : 92) - drop);
    return { ankle, knee, hip, shoulder, elbow, wrist, nose: headFrom(shoulder, 180) };
  },
  calf(p, o) {
    const lift = 26 * pos(p);
    const toe = { x: 0.56, y: FLOOR + 0.02 };
    const heel = go(toe, 0.08, -90 - lift);
    const ankle = { x: heel.x + 0.01, y: heel.y - 0.05 };
    const { knee, hip } = legUp(ankle, 2, 176);
    const shoulder = go(hip, SEG.torso, 180);
    return { ankle, knee, hip, shoulder, ...arm(shoulder, 0, 175), nose: headFrom(shoulder, 180), heel, toe };
  },
  burpee(p, o) {
    const ankle = { x: 0.3, y: FLOOR };
    const tilt = 8 + 80 * Math.max(0, Math.min(1.05, p));
    const knee = go(ankle, SEG.shin, 180 - tilt);
    const hip = go(knee, SEG.thigh, 180 - tilt);
    const shoulder = go(hip, SEG.torso, 180 - tilt);
    return { ankle, knee, hip, shoulder, ...arm(shoulder, 90 - tilt, 175), nose: headFrom(shoulder, 180 - tilt) };
  },
  invertedRow(p, o) {
    const reach = 2 * 0.135 * Math.sin(rad((168 - 85 * p) / 2));
    const wrist = { x: 0.62, y: 0.45 };
    const shoulder = { x: 0.6, y: wrist.y + reach };
    const ankle = { x: 0.1, y: FLOOR };
    const sag = o.fault === 'hip-sag' ? 0.12 : 0;
    const len = dist(ankle, shoulder);
    const mid = lerpP(ankle, shoulder, 0.62);
    const hip = { x: mid.x, y: mid.y + sag * len };
    const elbow = twoBone(shoulder, wrist, SEG.upper, SEG.fore, 1);
    return { ankle, knee: lerpP(ankle, hip, 0.5), hip, shoulder, elbow, wrist, nose: headFrom(shoulder, heading(hip, shoulder)) };
  },
  // Front views.
  lateral(p, o, { jack = false } = {}) {
    const a = 20 + (jack ? 125 : 68) * p;
    const tilt = o.fault === 'swing' ? 18 * Math.sin(Math.PI * c01(p)) : 0;
    const spread = jack ? 0.07 * pos(p) : 0;
    const side = (s) => {
      const hip = { x: 0.5 + s * 0.065, y: 0.5 };
      const sh = go(hip, SEG.torso, 180 + tilt);
      const shoulder = { x: sh.x + s * 0.045, y: sh.y };
      const elbow = go(shoulder, SEG.upper, s * a);
      const wrist = go(elbow, SEG.fore, s * a);
      const knee = { x: hip.x + s * spread * 0.5, y: hip.y + SEG.thigh };
      const ankle = { x: hip.x + s * spread, y: knee.y + SEG.shin };
      return { hip, shoulder, elbow, wrist, knee, ankle };
    };
    return { front: true, left: side(-1), right: side(1), nose: { x: 0.5 - tilt * 0.003, y: 0.17 } };
  },
  jack: (p, o) => POSES.lateral(p, o, { jack: true }),
};

/** Which puppet pose each exercise uses in the simulator. */
export const SIM_POSE = Object.freeze({
  inverted_row: 'invertedRow', bent_row: 'bentRow', curl: 'curl', hammer_curl: 'curl',
  pushup: 'pushup', knee_pushup: 'kneePushup', incline_pushup: 'inclinePushup', pike_pushup: 'pike',
  dip: 'dip', bench_dip: 'dip', ohp: 'press', lateral_raise: 'lateral',
  squat: 'squat', sumo_squat: 'squat', back_squat: 'squat', wall_ball: 'squat',
  lunge: 'lunge', bulgarian_split_squat: 'lunge', sandbag_lunge: 'lunge', calf_raise: 'calf',
  glute_bridge: 'bridge', single_leg_bridge: 'bridge', hip_thrust: 'thrust', glute_kickback: 'kickback',
  rdl: 'hinge', deadlift: 'deadlift', hanging_leg_raise: 'hang', hanging_knee_raise: 'kneeRaise',
  situp: 'situp', burpee: 'burpee', jumping_jack: 'jack',
  plank: 'plank', wall_sit: 'wallsit', l_sit: 'lsit', dead_hang: 'deadHang',
});

const SIDE_IDX = {
  left: { shoulder: LM.LEFT_SHOULDER, elbow: LM.LEFT_ELBOW, wrist: LM.LEFT_WRIST, hip: LM.LEFT_HIP, knee: LM.LEFT_KNEE, ankle: LM.LEFT_ANKLE, heel: LM.LEFT_HEEL, toe: LM.LEFT_FOOT },
  right: { shoulder: LM.RIGHT_SHOULDER, elbow: LM.RIGHT_ELBOW, wrist: LM.RIGHT_WRIST, hip: LM.RIGHT_HIP, knee: LM.RIGHT_KNEE, ankle: LM.RIGHT_ANKLE, heel: LM.RIGHT_HEEL, toe: LM.RIGHT_FOOT },
};

/** Turns puppet joints into a 33-point MediaPipe-style landmark array. */
export function puppetLandmarks(j) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.05 }));
  const put = (i, p, v = 0.99) => {
    if (p) lm[i] = { x: p.x, y: p.y, z: 0, visibility: v };
  };
  const feet = (s) => ({
    heel: s.heel ?? { x: s.ankle.x - 0.02, y: s.ankle.y + 0.02 },
    toe: s.toe ?? { x: s.ankle.x + 0.06, y: s.ankle.y + 0.025 },
  });
  if (j.front) {
    for (const side of ['left', 'right']) {
      const s = { ...j[side], ...feet(j[side]) };
      for (const [k, i] of Object.entries(SIDE_IDX[side])) put(i, s[k]);
    }
  } else {
    const near = { ...j, ...feet(j) };
    const farJ = { ...j, ...(j.far ?? {}) };
    const far = { ...farJ, ...feet(farJ) };
    for (const [k, i] of Object.entries(SIDE_IDX.left)) put(i, near[k]);
    for (const [k, i] of Object.entries(SIDE_IDX.right)) put(i, far[k] && { x: far[k].x + 0.006, y: far[k].y }, 0.9);
  }
  const nose = j.nose;
  put(LM.NOSE, nose);
  put(LM.LEFT_EYE, { x: nose.x - 0.012, y: nose.y - 0.02 });
  put(LM.RIGHT_EYE, { x: nose.x + 0.012, y: nose.y - 0.02 });
  put(LM.MOUTH_LEFT, { x: nose.x - 0.012, y: nose.y + 0.022 });
  put(LM.MOUTH_RIGHT, { x: nose.x + 0.012, y: nose.y + 0.022 });
  return lm;
}

export function simPose(exerciseId, p, opts = {}) {
  const pose = POSES[SIM_POSE[exerciseId]];
  return pose ? puppetLandmarks(pose(p, opts)) : null;
}

/**
 * A scripted set for any exercise: `reps` reps getting a little slower, with
 * `fault` faked on rep number `faultRep` (1-based), then the athlete steps away.
 * Holds: `reps` seconds, with the fault faked for 3 s in the middle.
 */
export function exerciseSet(exerciseId, { reps = 6, fault = 'depth', faultRep = reps, hold = false, squeezeMs = 650 } = {}) {
  const keys = []; // [t, p, fault|null, present]
  let t = 0;
  const add = (dt, p, f = null, present = true) => keys.push([(t += dt), p, f, present]);
  keys.push([0, 0, null, false]);
  add(600, 0, null, false);
  add(10, 0);
  add(1200, 0);
  if (hold) {
    const mid = Math.floor(reps / 2);
    add(mid * 1000, 0);
    if (fault) {
      add(10, 0, fault);
      add(3000, 0, fault);
      add(10, 0);
    }
    add((reps - mid) * 1000, 0);
  } else {
    for (let i = 1; i <= reps; i++) {
      const bad = i === faultRep ? fault : null;
      const depth = bad === 'depth' ? 0.55 : 1.15;
      const f = bad && bad !== 'depth' ? bad : null;
      const slow = 1 + 0.06 * (i - 1);
      add(Math.round(750 * slow), depth, f);
      add(squeezeMs, depth, f);
      add(Math.round(900 * slow), -0.12, f);
      add(500, -0.12);
    }
  }
  add(800, 0);
  add(10, 0, null, false);
  add(2600, 0, null, false);
  const duration = t;
  return {
    duration,
    at(ms) {
      const time = ((ms % duration) + duration) % duration;
      let i = keys.findIndex(([kt]) => kt > time);
      if (i <= 0) i = keys.length - 1;
      const [t0, p0, f0, on0] = keys[i - 1];
      const [t1, p1, f1, on1] = keys[i];
      if (!on0 || !on1) return null;
      const k = t1 > t0 ? (time - t0) / (t1 - t0) : 1;
      return simPose(exerciseId, p0 + (p1 - p0) * k, { fault: f0 ?? f1 });
    },
  };
}
