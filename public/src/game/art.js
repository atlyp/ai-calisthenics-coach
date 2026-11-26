// Exercise pictures: a gold athlete drawn from joint angles, animated between key
// poses with SVG <animate> (no images to download, works offline, any size).
//
// Angles are absolute: 0 = straight down, 90 = forward (+x, the way the athlete
// faces), 180 = up, -90 = backward. World units: floor at y = 0, y grows downward.
const SEG = { torso: 0.26, neck: 0.075, head: 0.058, upper: 0.145, fore: 0.135, thigh: 0.215, shin: 0.21, foot: 0.06 };
const R = Math.PI / 180;
const go = (p, len, a) => [p[0] + Math.sin(a * R) * len, p[1] + Math.cos(a * R) * len];

function skeleton(f) {
  const t = f.t ?? 180;
  const hd = f.hd ?? t;
  const a = f.a ?? [0, 0];
  const a2 = f.a2 ?? a;
  const l = f.straight ? [t - 180, t - 180] : f.thighLine != null ? [t - 180, f.thighLine] : f.l ?? [0, 0];
  const l2 = f.l2 ?? l;
  const hip = [0, 0];
  const sh = go(hip, SEG.torso, t);
  const head = go(sh, SEG.neck + SEG.head, hd);
  const arm = (aa, base, m = 1) => {
    const e = go(base, SEG.upper, m * aa[0]);
    return [base, e, go(e, SEG.fore, m * aa[1])];
  };
  const leg = (ll, base, fd, m = 1) => {
    const k = go(base, SEG.thigh, m * ll[0]);
    const an = go(k, SEG.shin, m * ll[1]);
    return [base, k, an, go(an, f.front ? 0.035 : SEG.foot, fd)];
  };
  if (f.front) {
    const off = (p, dx) => [p[0] + dx, p[1]];
    return {
      front: true, hip, sh, head,
      arm: arm(a, off(sh, 0.085)), arm2: arm(a2, off(sh, -0.085), -1),
      leg: leg(l, off(hip, 0.055), 90), leg2: leg(l2, off(hip, -0.055), -90, -1),
    };
  }
  return {
    hip, sh, head,
    arm: arm(a, sh), arm2: arm(a2, sh),
    leg: leg(l, hip, f.ft ?? l[1] + 90), leg2: leg(l2, hip, f.ft2 ?? f.ft ?? l2[1] + 90),
  };
}

const JOINTS = {
  hip: (s) => s.hip, sh: (s) => s.sh, head: (s) => s.head,
  elbow: (s) => s.arm[1], wrist: (s) => s.arm[2], knee: (s) => s.leg[1], ankle: (s) => s.leg[2], toe: (s) => s.leg[3],
  elbow2: (s) => s.arm2[1], wrist2: (s) => s.arm2[2], knee2: (s) => s.leg2[1], ankle2: (s) => s.leg2[2], toe2: (s) => s.leg2[3],
};
const J = (s, n) => JOINTS[n](s);
const mapPts = (s, fn) => ({ ...s, hip: fn(s.hip), sh: fn(s.sh), head: fn(s.head), arm: s.arm.map(fn), arm2: s.arm2.map(fn), leg: s.leg.map(fn), leg2: s.leg2.map(fn) });
const allPts = (s) => [s.hip, s.sh, s.head, ...s.arm, ...s.arm2, ...s.leg, ...s.leg2];

function place(f, prev) {
  const sk = skeleton(f);
  const [jn, ax, ay] = f.anchor ?? ['ankle', 0, 0];
  const target = ax === 'prev' ? J(prev[prev.length - 1], jn) : ax === 'first' ? J(prev[0], jn) : [ax, ay];
  const p = J(sk, jn);
  const [dx, dy] = [target[0] - p[0] + (f.shift?.[0] || 0), target[1] - p[1] + (f.shift?.[1] || 0)];
  return mapPts(sk, (q) => [q[0] + dx, q[1] + dy]);
}

function withVars(f, names, vals) {
  const g = { ...f, a: [...(f.a ?? [0, 0])], l: [...(f.l ?? [0, 0])] };
  if (f.a2) g.a2 = [...f.a2];
  if (f.l2) g.l2 = [...f.l2];
  names.forEach((n, i) => {
    const v = vals[i];
    if (n === 't' || n === 'hd' || n === 'ft') g[n] = v;
    else if (n === 'a') g.a = [v, v];
    else if (n === 'l') g.l = [v, v];
    else g[n.slice(0, -1)][Number(n.slice(-1))] = v;
  });
  return g;
}

// Brute-force the free angles so the named joints land where they must (hands stay
// on the floor, feet stay planted...).
function realize(f, prev) {
  if (!f.solve) return place(f, prev);
  const names = Object.keys(f.solve.vars);
  const ref = (jn, v, i) => (v === 'first' ? J(prev[0], jn)[i] : v === 'prev' ? J(prev[prev.length - 1], jn)[i] : v);
  const cost = (vals) => {
    const sk = place(withVars(f, names, vals), prev);
    let c = 0;
    for (const [jn, x, y] of f.solve.fix) {
      const p = J(sk, jn);
      if (x != null) c += (p[0] - ref(jn, x, 0)) ** 2;
      if (y != null) c += (p[1] - ref(jn, y, 1)) ** 2;
    }
    return c;
  };
  const ranges = names.map((n) => f.solve.vars[n]);
  let best = ranges.map(([lo, hi]) => (lo + hi) / 2);
  let bestC = cost(best);
  for (const step of [2, 0.5, 0.1]) {
    const span = step === 2 ? null : step * 6;
    const axes = ranges.map(([lo, hi], i) => {
      const a = span == null ? lo : Math.max(lo, best[i] - span);
      const b = span == null ? hi : Math.min(hi, best[i] + span);
      const out = [];
      for (let v = a; v <= b + 1e-9; v += step) out.push(v);
      return out;
    });
    const walk = (i, cur) => {
      if (i === axes.length) {
        const c = cost(cur);
        if (c < bestC) (bestC = c), (best = [...cur]);
        return;
      }
      for (const v of axes[i]) walk(i + 1, [...cur, v]);
    };
    walk(0, []);
  }
  return place(withVars(f, names, best), prev);
}

// ------------------------------------------------------------------ poses
const stand = (o = {}) => ({ t: 180, a: [0, 0], l: [0, 0], anchor: ['ankle', 0, 0], ...o });
const hang = (o = {}) => ({ t: 180, a: [180, 180], l: [4, -4], ft: 20, anchor: ['wrist', 0, 0], ...o });
const BAR = { bar: { j: 'wrist', f: 0 } };
const FLOOR_W = { floor: { j: 'wrist', f: 0 } };
const PARA = { box: { j: 'wrist', f: 0, w: 0.09, h: 0.12, dy: 0.012 } };
// Straight-body push-up / plank: toes planted, angle solved so the hands touch the floor.
const pushFrame = (a, o = {}) => ({ straight: true, a, ft: 15, anchor: ['toe', 0, 0], solve: { vars: { t: [70, 140] }, fix: [['wrist', null, 0]] }, ...o });
const kneeFrame = (a) => ({ a, thighLine: -92, ft: -170, anchor: ['knee', 0, 0], solve: { vars: { t: [70, 160] }, fix: [['wrist', null, 0]] } });
const pushLow = [-58, 5];
// Hands planted after the first frame: solve body angle + upper arm so the wrist stays put.
const keepHand = (f, vars) => ({ ...f, solve: { vars, fix: [['wrist', 'first', 'first']] } });
const sup = (o = {}) => ({ t: 180, a: [-6, -6], l: [12, -8], ft: 30, anchor: ['wrist', 0, 0], ...o });
const squatLow = { t: 138, l: [82, -22], ft: 90, a: [92, 92] };
const lsit = (l, l2, o = {}) => ({ t: 180, a: [0, 0], l, l2, ft: 90, anchor: ['wrist', 0, 0], ...o });
const lie = (o = {}) => ({ anchor: ['hip', 0, -0.045], ...o });

const DEFS = {
  // ---- pull
  dead_hang: { frames: [hang(), hang({ l: [8, -2] })], props: BAR, hold: true },
  scap_pull: { frames: [hang(), hang({ t: 172, hd: 166, a: [184, 180], shift: [0, -0.02] })], props: BAR },
  pullup: { frames: [hang(), hang({ t: 176, a: [14, 174], l: [12, -22] })], props: BAR },
  chinup: { frames: [hang(), hang({ t: 178, a: [10, 176], l: [14, -20] })], props: BAR },
  negative_pullup: { peak: 0, frames: [hang({ t: 176, a: [14, 174], l: [12, -22] }), hang()], props: BAR },
  chest_to_bar: { frames: [hang(), hang({ t: 158, hd: 170, a: [-28, 168], l: [-8, -30] })], props: BAR },
  muscle_up: { peak: 2, frames: [hang({ l: [10, -2] }), hang({ t: 166, a: [10, 172], l: [-10, -24] }), hang({ t: 176, a: [-12, -4], l: [20, 4], ft: 60 })], props: BAR },
  tuck_front_lever: { frames: [hang({ t: 92, hd: 96, a: [196, 196], l: [118, -78], ft: -10 }), hang({ t: 94, hd: 98, a: [196, 196], l: [118, -78], ft: -10 })], props: BAR, hold: true },
  adv_tuck_front_lever: { frames: [hang({ t: 92, hd: 96, a: [196, 196], l: [178, -92], ft: 0 }), hang({ t: 94, hd: 98, a: [196, 196], l: [178, -92], ft: 0 })], props: BAR, hold: true },
  front_lever: { frames: [hang({ t: 92, hd: 95, a: [198, 198], l: [-88, -88], ft: -178 }), hang({ t: 94, hd: 97, a: [198, 198], l: [-86, -86], ft: -176 })], props: BAR, hold: true },
  inverted_row: {
    frames: [
      { t: 108, a: [178, 178], straight: true, ft: 170, anchor: ['ankle', 0, 0] },
      { t: 118, a: [-12, 172], straight: true, ft: 170, anchor: ['ankle', 0, 0], solve: { vars: { t: [100, 140], a0: [-40, 20] }, fix: [['wrist', 'first', 'first']] } },
    ],
    props: { bar: { j: 'wrist', f: 0 }, floor: { j: 'ankle', f: 0, dy: 0.03 } },
  },
  bent_row: { frames: [stand({ t: 118, l: [12, -12], a: [2, 2] }), stand({ t: 118, l: [12, -12], a: [-104, 0] })], props: { floor: 0, db: true } },
  curl: { frames: [stand({ a: [4, 4] }), stand({ a: [8, 168] })], props: { floor: 0, db: true } },

  // ---- push
  incline_pushup: {
    frames: [
      { straight: true, a: [0, 0], ft: 15, anchor: ['toe', 0, 0], solve: { vars: { t: [100, 170] }, fix: [['wrist', null, -0.26]] } },
      keepHand({ straight: true, a: pushLow, ft: 15, anchor: ['toe', 0, 0] }, { t: [90, 170], a0: [-90, -20] }),
    ],
    props: { floor: 0, box: { j: 'wrist', f: 0, w: 0.2, h: 0.26 } },
  },
  wall_pushup: {
    frames: [
      { straight: true, a: [96, 96], ft: 90, anchor: ['toe', 0, 0], t: 152 },
      keepHand({ straight: true, a: [20, 110], ft: 90, anchor: ['toe', 0, 0], t: 160 }, { t: [140, 178], a0: [-20, 60] }),
    ],
    props: { floor: 0, wall: { j: 'wrist', f: 0, dx: 0.012 } },
  },
  knee_pushup: { frames: [kneeFrame([0, 0]), keepHand(kneeFrame(pushLow), { t: [60, 160], a0: [-90, -20] })], props: { floor: 0 } },
  pushup: { frames: [pushFrame([0, 0]), keepHand(pushFrame(pushLow), { t: [60, 140], a0: [-90, -20] })], props: { floor: 0 } },
  diamond_pushup: { frames: [pushFrame([4, 4]), keepHand(pushFrame([-50, 18]), { t: [60, 140], a0: [-90, -10] })], props: { floor: 0 } },
  archer_pushup: { frames: [pushFrame([0, 0], { a2: [70, 70] }), keepHand(pushFrame(pushLow, { a2: [80, 80] }), { t: [60, 140], a0: [-90, -20] })], props: { floor: 0 } },
  one_arm_pushup: { frames: [pushFrame([0, 0], { a2: [-80, -100] }), keepHand(pushFrame(pushLow, { a2: [-80, -100] }), { t: [60, 140], a0: [-90, -20] })], props: { floor: 0 } },
  pike_pushup: {
    frames: [
      { t: 40, a: [22, 22], hd: 30, l: [-32, -32], ft: 40, anchor: ['toe', 0, 0], solve: { vars: { t: [20, 70], l: [-60, -10] }, fix: [['wrist', 0.5, 0]] } },
      { t: 22, hd: 10, a: [72, -10], l: [-32, -32], ft: 40, anchor: ['toe', 0, 0], solve: { vars: { t: [0, 50], a0: [40, 100] }, fix: [['wrist', 'first', 'first']] } },
    ],
    props: { floor: 0 },
  },
  elevated_pike_pushup: {
    frames: [
      { t: 10, a: [8, 8], hd: 6, l: [-80, -80], ft: 0, anchor: ['toe', 0, -0.3], solve: { vars: { t: [-10, 40], l: [-110, -50] }, fix: [['wrist', 0.45, 0]] } },
      { t: 0, hd: -10, a: [70, -12], l: [-80, -80], ft: 0, anchor: ['toe', 0, -0.3], solve: { vars: { t: [-20, 30], a0: [40, 100] }, fix: [['wrist', 'first', 'first']] } },
    ],
    props: { floor: 0, box: { j: 'toe', f: 0, w: 0.2, h: 0.3, dx: -0.04 } },
  },
  wall_handstand: { frames: [{ t: 0, hd: 0, a: [0, 0], l: [180, 180], ft: 170, anchor: ['wrist', 0, 0] }, { t: 2, hd: 2, a: [0, 0], l: [182, 180], ft: 170, anchor: ['wrist', 0, 0] }], props: { floor: { j: 'wrist', f: 0 }, wall: { j: 'hip', f: 0, dx: -0.075 } }, hold: true },
  freestanding_handstand: { frames: [{ t: 0, hd: 0, a: [0, 0], l: [180, 180], ft: 170, anchor: ['wrist', 0, 0] }, { t: 4, hd: 4, a: [2, 2], l: [184, 182], ft: 172, anchor: ['wrist', 0, 0] }], props: FLOOR_W, hold: true },
  handstand_pushup: {
    frames: [
      { t: 0, hd: 0, a: [0, 0], l: [180, 180], ft: 170, anchor: ['wrist', 0, 0] },
      { t: -8, hd: -10, a: [52, -42], l: [176, 176], ft: 166, anchor: ['wrist', 0, 0] },
    ],
    props: { floor: { j: 'wrist', f: 0 }, wall: { j: 'hip', f: 0, dx: -0.08 } },
  },
  bench_dip: {
    frames: [
      { t: 180, a: [-14, -14], l: [88, 2], ft: 90, anchor: ['wrist', 0, 0] },
      { t: 180, a: [-92, 10], l: [88, 2], ft: 90, anchor: ['wrist', 0, 0], solve: { vars: { l0: [50, 110], l1: [-40, 40] }, fix: [['toe', 'first', 'first']] } },
    ],
    props: { box: { j: 'wrist', f: 0, w: 0.22, h: 0.36, dx: -0.06 }, floor: { j: 'toe', f: 0 } },
  },
  support_hold: { frames: [sup(), sup({ l: [16, -14] })], props: { dbar: { j: 'wrist', f: 0 } }, hold: true },
  negative_dip: { frames: [sup(), sup({ t: 160, a: [-88, 4], l: [6, -30] })], props: { dbar: { j: 'wrist', f: 0 } } },
  dip: { frames: [sup(), sup({ t: 160, a: [-88, 4], l: [6, -30] })], props: { dbar: { j: 'wrist', f: 0 } } },
  weighted_dip: { frames: [sup(), sup({ t: 160, a: [-88, 4], l: [6, -30] })], props: { dbar: { j: 'wrist', f: 0 }, plate: 'hip' } },
  straight_bar_dip: { frames: [sup({ t: 172, a: [-14, -14], l: [24, 10] }), sup({ t: 140, hd: 150, a: [-96, 6], l: [44, 20] })], props: BAR },
  ohp: { frames: [stand({ a: [28, 176] }), stand({ a: [178, 178] })], props: { floor: 0, db: true } },
  lateral_raise: { frames: [stand({ front: true, a: [8, 8] }), stand({ front: true, a: [88, 92] })], props: { floor: 0, db: true } },

  // ---- legs
  squat: { frames: [stand({ a: [10, 10] }), stand(squatLow)], props: { floor: 0 } },
  box_squat: { frames: [stand({ a: [10, 10] }), stand(squatLow)], props: { floor: 0, box: { j: 'hip', f: 1, w: 0.24, dy: 0.05, floor: true, dx: -0.06 } } },
  jump_squat: { peak: 2, frames: [stand(squatLow), stand({ a: [-30, -20] }), stand({ a: [170, 170], ft: 40, shift: [0, -0.14] }), stand(squatLow)], props: { floor: 0 } },
  lunge: { frames: [stand({ l: [16, 0], l2: [-18, -18], ft2: 0, a: [4, 4] }), stand({ t: 182, l: [84, 0], l2: [-4, -94], ft2: -150, a: [4, 4] })], props: { floor: 0 } },
  bulgarian_split_squat: {
    frames: [stand({ l: [10, 0], l2: [-28, -70], ft2: -150 }), stand({ t: 176, l: [76, -8], l2: [-6, -96], ft2: -150 })],
    props: { floor: 0, box: { j: 'toe2', f: 0, w: 0.22, dy: -0.01, floor: true, dx: -0.02 } },
  },
  assisted_pistol: { frames: [stand({ l2: [40, 40], a: [80, 80] }), stand({ t: 140, l: [70, -36], l2: [90, 90], ft: 90, a: [84, 84] })], props: { floor: 0, pole: { j: 'wrist', f: 1, dx: 0.02 } } },
  box_pistol: { frames: [stand({ l2: [40, 40], a: [80, 80] }), stand({ t: 145, l: [76, -28], l2: [90, 90], ft: 90, a: [86, 86] })], props: { floor: 0, box: { j: 'hip', f: 1, w: 0.22, dy: 0.05, floor: true, dx: -0.05 } } },
  pistol_squat: { frames: [stand({ l2: [40, 40], a: [80, 80] }), stand({ t: 140, l: [70, -36], l2: [92, 92], ft: 90, a: [90, 90] })], props: { floor: 0 } },
  shrimp_squat: { frames: [stand({ l2: [-10, -120], a: [80, 80], a2: [-20, -60] }), stand({ t: 140, l: [72, -32], l2: [-2, -118], ft: 90, a: [90, 90], a2: [-30, -50] })], props: { floor: 0 } },
  glute_bridge: {
    frames: [
      lie({ t: -90, hd: -90, a: [90, 90], l: [138, 28], ft: 90, solve: { vars: { l0: [110, 160], l1: [0, 60] }, fix: [['ankle', null, 0]] } }),
      { t: -56, hd: -76, a: [88, 88], l: [138, 28], ft: 90, anchor: ['sh', 'first'], solve: { vars: { l0: [70, 160], l1: [-30, 60] }, fix: [['ankle', 'first', 'first']] } },
    ],
    props: { floor: 0 },
  },
  single_leg_bridge: {
    frames: [
      lie({ t: -90, hd: -90, a: [90, 90], l: [138, 28], l2: [130, 130], ft: 90, ft2: 200, solve: { vars: { l0: [110, 160], l1: [0, 60] }, fix: [['ankle', null, 0]] } }),
      { t: -56, hd: -76, a: [88, 88], l: [138, 28], l2: [100, 100], ft: 90, ft2: 190, anchor: ['sh', 'first'], solve: { vars: { l0: [70, 160], l1: [-30, 60] }, fix: [['ankle', 'first', 'first']] } },
    ],
    props: { floor: 0 },
  },
  hip_thrust: {
    frames: [
      { t: -40, hd: -70, a: [100, 100], l: [120, 10], ft: 90, anchor: ['sh', 0, -0.32], solve: { vars: { l0: [80, 160], l1: [-20, 60] }, fix: [['ankle', null, 0]] } },
      { t: -88, hd: -96, a: [100, 100], l: [100, 0], ft: 90, anchor: ['sh', 0, -0.32], solve: { vars: { l0: [60, 140], l1: [-30, 60] }, fix: [['ankle', 'first', 'first']] } },
    ],
    props: { floor: 0, box: { j: 'sh', f: 0, w: 0.26, h: 0.3, dx: -0.1, dy: 0.04 } },
  },
  calf_raise: { frames: [stand({ ft: 90, anchor: ['toe', 0, 0] }), stand({ ft: 40, anchor: ['toe', 0, 0] })], props: { floor: 0 } },
  rdl: { frames: [stand({ a: [2, 2] }), stand({ t: 98, l: [10, -6], a: [0, 0], ft: 96 })], props: { floor: 0, db: true } },
  wall_sit: { frames: [stand({ t: 180, l: [90, 0], ft: 90, a: [0, 0] }), stand({ t: 180, l: [90, 0], ft: 90, a: [4, 4] })], props: { floor: 0, wall: { j: 'hip', f: 0, dx: -0.06 } }, hold: true },

  // ---- core
  plank: { frames: [{ straight: true, a: [2, 92], ft: 15, anchor: ['toe', 0, 0], solve: { vars: { t: [70, 130] }, fix: [['elbow', null, -0.02]] } }, { straight: true, a: [2, 92], ft: 15, anchor: ['toe', 0, 0], solve: { vars: { t: [70, 130] }, fix: [['elbow', null, -0.018]] } }], props: { floor: 0 }, hold: true },
  hollow_hold: { frames: [lie({ t: -106, hd: -100, a: [-112, -112], l: [104, 104], ft: 150 }), lie({ t: -108, hd: -102, a: [-114, -114], l: [106, 106], ft: 152 })], props: { floor: 0 }, hold: true },
  situp: { frames: [lie({ t: -90, hd: -90, a: [-150, -150], l: [140, 26], ft: 90 }), lie({ t: 160, hd: 140, a: [110, 110], l: [140, 26], ft: 90 })], props: { floor: 0 } },
  hanging_knee_raise: { frames: [hang(), hang({ l: [104, 4], ft: 80 })], props: BAR },
  hanging_leg_raise: { frames: [hang(), hang({ t: 186, l: [94, 94], ft: 170 })], props: BAR },
  toes_to_bar: { frames: [hang(), hang({ t: 205, hd: 190, a: [180, 180], l: [168, 168], ft: 250 })], props: BAR },
  tuck_l_sit: { frames: [lsit([122, 4], [122, 4]), lsit([124, 6], [124, 6])], props: PARA, hold: true },
  one_leg_l_sit: { frames: [lsit([90, 90], [124, 4]), lsit([92, 92], [126, 6])], props: PARA, hold: true },
  l_sit: { frames: [lsit([90, 90], [90, 90]), lsit([92, 92], [92, 92])], props: PARA, hold: true },
  v_sit: { frames: [lsit([136, 136], [136, 136], { t: 200, a: [-20, -20] }), lsit([138, 138], [138, 138], { t: 202, a: [-22, -22] })], props: PARA, hold: true },

  // ---- full body
  burpee: {
    peak: 4,
    frames: [
      stand({ a: [4, 4] }),
      stand({ t: 110, l: [100, -40], ft: 90, a: [10, 10] }),
      { straight: true, a: [0, 0], ft: 15, anchor: ['wrist', 'prev'], solve: { vars: { t: [70, 130] }, fix: [['toe', null, 0]] } },
      stand({ t: 110, l: [100, -40], ft: 90, a: [10, 10] }),
      stand({ a: [178, 178], ft: 40, shift: [0, -0.12] }),
    ],
    props: { floor: 0 },
  },
  squat_thrust: {
    frames: [
      stand({ t: 110, l: [100, -40], ft: 90, a: [10, 10] }),
      { straight: true, a: [0, 0], ft: 15, anchor: ['wrist', 'prev'], solve: { vars: { t: [70, 130] }, fix: [['toe', null, 0]] } },
    ],
    props: { floor: 0 },
  },
  jumping_jack: { frames: [stand({ front: true, a: [10, 10], l: [4, 4], anchor: ['hip', 0, -0.47] }), stand({ front: true, a: [150, 170], l: [24, 24], anchor: ['hip', 0, -0.5] })], props: { floor: 0 } },
  step_jack: { frames: [stand({ front: true, a: [10, 10], l: [3, 3], anchor: ['hip', 0, -0.47] }), stand({ front: true, a: [150, 170], a2: [10, 10], l: [26, 26], l2: [3, 3], anchor: ['hip', 0, -0.47] })], props: { floor: 0 } },
  mountain_climber: {
    frames: [pushFrame([0, 0], { straight: false, l: [-70, -70], l2: [38, -88], ft2: 0, solve: { vars: { t: [70, 130] }, fix: [['wrist', null, 0]] } }), pushFrame([0, 0], { straight: false, l: [38, -88], l2: [-70, -70], ft: 0, ft2: 15, anchor: ['toe2', 0, 0], solve: { vars: { t: [70, 130] }, fix: [['wrist', null, 0]] } })],
    props: { floor: 0 },
  },
  brisk_walk: { frames: [stand({ l: [24, 4], l2: [-20, -40], ft2: 30, a: [-24, -10], a2: [22, 60], anchor: ['hip', 0, -0.445] }), stand({ l: [-20, -40], l2: [24, 4], ft: 30, ft2: 94, a: [22, 60], a2: [-24, -10], anchor: ['hip', 0, -0.445] })], props: { floor: 0 } },
  cycling: {
    frames: [
      { t: 160, hd: 150, a: [120, 100], l: [100, 10], l2: [50, -30], ft: 100, ft2: 100, anchor: ['hip', 0, -0.62] },
      { t: 160, hd: 150, a: [120, 100], l: [50, -30], l2: [100, 10], ft: 100, ft2: 100, anchor: ['hip', 0, -0.62] },
    ],
    props: { floor: 0, bike: true },
  },
};

// ------------------------------------------------------------------ render
const cache = new Map();
function build(id) {
  if (cache.has(id)) return cache.get(id);
  const def = DEFS[id];
  if (!def) return cache.set(id, null).get(id);
  const frames = [];
  for (const f of def.frames) frames.push(realize(f, frames));
  const out = { def, frames };
  cache.set(id, out);
  return out;
}

const fx = (n) => +n.toFixed(3);
const pathOf = (pts) => 'M' + pts.map((p) => `${fx(p[0])} ${fx(p[1])}`).join(' L');
const at = (frames, spec) => {
  const p = J(frames[spec.f ?? 0], spec.j);
  return [p[0] + (spec.dx || 0), p[1] + (spec.dy || 0)];
};

function propShapes({ def, frames }) {
  const P = def.props || {};
  const out = { back: [], front: [], pts: [], floorY: null, wallX: null };
  if (P.floor != null) out.floorY = typeof P.floor === 'number' ? P.floor : at(frames, P.floor)[1] + 0.012;
  if (P.wall) out.wallX = at(frames, P.wall)[0];
  if (P.bar) {
    const [x, y] = at(frames, P.bar);
    out.back.push(`<path d="M${fx(x - 0.2)} ${fx(y + 0.03)} L${fx(x + 0.2)} ${fx(y - 0.03)}" class="a-bar"/>`);
    out.pts.push([x - 0.2, y - 0.04], [x + 0.2, y]);
  }
  if (P.dbar) {
    const [x, y] = at(frames, P.dbar);
    const yb = y + 0.015;
    const fy = Math.max(yb + 0.5, ...frames.flatMap((s) => [s.leg[3][1], s.leg2[3][1]]).map((v) => v + 0.08));
    out.back.push(`<path d="M${fx(x - 0.2)} ${fx(yb + 0.03)} L${fx(x + 0.2)} ${fx(yb - 0.03)}" class="a-bar"/><path d="M${fx(x - 0.17)} ${fx(yb + 0.03)} L${fx(x - 0.17)} ${fx(fy)} M${fx(x + 0.17)} ${fx(yb - 0.025)} L${fx(x + 0.17)} ${fx(fy)}" class="a-prop"/>`);
    out.floorY = fy;
  }
  if (P.pole) {
    const [x, y] = at(frames, P.pole);
    out.back.push(`<path d="M${fx(x)} ${fx(y - 0.12)} L${fx(x)} 0" class="a-prop"/>`);
    out.pts.push([x, y - 0.12]);
  }
  if (P.box) {
    const b = P.box;
    const [x, y] = at(frames, b);
    const h = b.floor ? -y : b.h;
    const w = b.w || 0.22;
    out.back.push(`<rect x="${fx(x - w / 2)}" y="${fx(y)}" width="${fx(w)}" height="${fx(h)}" rx=".018" class="a-box"/>`);
    out.pts.push([x - w / 2, y], [x + w / 2, y + h]);
    if (out.floorY == null || b.floor) out.floorY = out.floorY ?? y + h;
  }
  if (P.bike) {
    const s = frames[0].hip;
    const w = frames[0].arm[2];
    const c = [(frames[0].leg[2][0] + frames[0].leg2[2][0]) / 2, (frames[0].leg[2][1] + frames[0].leg2[2][1]) / 2];
    out.back.push(`<path d="M${fx(s[0] - 0.08)} ${fx(s[1] + 0.035)} L${fx(s[0] + 0.05)} ${fx(s[1] + 0.035)} M${fx(s[0] - 0.01)} ${fx(s[1] + 0.035)} L${fx(c[0])} ${fx(c[1])} L${fx(w[0] - 0.02)} ${fx(w[1] + 0.02)} L${fx(w[0] + 0.03)} ${fx(w[1])} M${fx(c[0] - 0.2)} 0 L${fx(c[0] + 0.32)} 0 M${fx(c[0])} ${fx(c[1])} L${fx(c[0] - 0.1)} 0 M${fx(c[0] + 0.2)} ${fx(c[1] + 0.02)} L${fx(c[0] + 0.25)} 0" class="a-prop"/><circle cx="${fx(c[0] + 0.2)}" cy="${fx(c[1] + 0.02)}" r=".13" class="a-prop"/><circle cx="${fx(c[0])}" cy="${fx(c[1])}" r=".05" class="a-prop"/>`);
    out.pts.push([c[0] + 0.34, c[1]]);
  }
  return out;
}

const KEYS = (n) => Array.from({ length: n }, (_, i) => fx(i / (n - 1))).join(';');

/** SVG markup for an exercise picture ('' if we don't have one). */
export function exerciseArt(id, { animate = true, cls = '' } = {}) {
  const b = build(id);
  if (!b) return '';
  const { def, frames } = b;
  const props = propShapes(b);
  // view box: everything that's drawn, padded, square
  const pts = frames.flatMap(allPts).concat(props.pts);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) (x0 = Math.min(x0, x)), (y0 = Math.min(y0, y)), (x1 = Math.max(x1, x)), (y1 = Math.max(y1, y));
  if (props.floorY != null) y1 = Math.max(y1, props.floorY);
  y0 -= SEG.head;
  const pad = 0.1;
  const side = Math.max(x1 - x0, y1 - y0) + pad * 2;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const vb = [cx - side / 2, cy - side / 2, side, side].map(fx).join(' ');

  const seq = animate && frames.length > 1 ? [...frames, frames[0]] : [frames[def.peak ?? Math.min(1, frames.length - 1)]];
  const dur = (def.hold ? 3.2 : 1.1 * frames.length).toFixed(1);
  const spline = Array.from({ length: seq.length - 1 }, () => '.45 0 .55 1').join(';');
  const anim = (attr, values) => (seq.length > 1 ? `<animate attributeName="${attr}" values="${values.join(';')}" keyTimes="${KEYS(seq.length)}" dur="${dur}s" repeatCount="indefinite" calcMode="spline" keySplines="${spline}"/>` : '');
  const limb = (get, c) => {
    const ds = seq.map((s) => pathOf(get(s)));
    return `<path d="${ds[0]}" class="${c}">${anim('d', ds)}</path>`;
  };
  const head = `<circle r="${SEG.head}" cx="${fx(seq[0].head[0])}" cy="${fx(seq[0].head[1])}" class="a-head">${anim('cx', seq.map((s) => fx(s.head[0])))}${anim('cy', seq.map((s) => fx(s.head[1])))}</circle>`;
  const db = def.props?.db
    ? ['arm', 'arm2'].map((k) => limb((s) => { const w = s[k][2]; return s.front ? [[w[0], w[1] - 0.035], [w[0], w[1] + 0.035]] : [[w[0] - 0.035, w[1]], [w[0] + 0.035, w[1]]]; }, k === 'arm' ? 'a-db' : 'a-db far')).join('')
    : '';
  const plate = def.props?.plate ? limb((s) => [[s.hip[0], s.hip[1] + 0.05], [s.hip[0], s.hip[1] + 0.12]], 'a-db') : '';
  const floor = props.floorY != null ? `<path d="M${fx(cx - side / 2)} ${fx(props.floorY)} L${fx(cx + side / 2)} ${fx(props.floorY)}" class="a-floor"/>` : '';
  const wall = props.wallX != null ? `<path d="M${fx(props.wallX)} ${fx(cy - side / 2)} L${fx(props.wallX)} ${fx(props.floorY ?? cy + side / 2)}" class="a-floor"/>` : '';
  const far = (frames[0].front ? 'a-limb' : 'a-limb far');
  return `<svg class="ex-art ${cls}" viewBox="${vb}" aria-hidden="true">${floor}${wall}${props.back.join('')}
    ${limb((s) => s.leg2, far)}${limb((s) => s.arm2, far)}
    ${limb((s) => [s.hip, s.sh], 'a-torso')}${limb((s) => [s.sh, s.head], 'a-neck')}
    ${limb((s) => s.leg, 'a-limb')}${plate}${limb((s) => s.arm, 'a-limb')}${db}${head}${props.front.join('')}</svg>`;
}

export const hasArt = (id) => id in DEFS;
export const ART_IDS = Object.keys(DEFS);
