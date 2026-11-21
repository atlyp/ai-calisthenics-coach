// The exercise library: how to recognise each movement from pose landmarks,
// what a perfect rep looks like, what goes wrong, and which muscles it trains.
//
// A rep exercise is described by one joint-angle signal (from bodyFeatures):
//   start   – the value at the start/finish position (e.g. knees straight: 170°)
//   target  – the value a full-range rep must reach (e.g. squat depth: 95°)
// Progress p = 0 at start, 1 at target, so the same rep counter works for every
// movement in either direction (angles that close, like squats, or open, like
// glute bridges).
//
// Checks score each rep. A check measures one feature over the rep (min, max or
// range), and its severity runs from 0 at `good` to 1 at `bad`. Severity 1 is a
// fault (a bad rep). Anything in between costs quality points but still counts.
// `effect` scales how much each muscle gets credit when the fault happens (0.5 =
// half the heat); `adds` puts load on muscles that take over (lower back, etc.).
//
// Activation values are ballparks from EMG studies and coaching practice,
// relative within each exercise (1 = prime mover).
import { LM } from './landmarks.js';

const n = (x) => (x === null || x === undefined ? NaN : x);
const HIPS = [LM.LEFT_HIP, LM.RIGHT_HIP];
const KNEES = [LM.LEFT_KNEE, LM.RIGHT_KNEE];
const ELBOWS = [LM.LEFT_ELBOW, LM.RIGHT_ELBOW];
const SHOULDERS = [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER];
const WRISTS = [LM.LEFT_WRIST, LM.RIGHT_WRIST];
const ANKLES = [LM.LEFT_ANKLE, LM.RIGHT_ANKLE];

// ---- Postures (checked only at the start position) ---------------------------

const standing = (f) => f.legs > 0 && n(f.torsoLean) < 35 && n(f.ankleY) > n(f.hipY);
const upright = (f) => n(f.torsoLean) < 35; // standing or seated, legs optional
const plank = (f) => n(f.torsoLean) > 40 && n(f.torsoLean) < 130 && n(f.wristY) > n(f.shoulderY);
const lyingKneesUp = (f) => n(f.torsoLean) > 55 && n(f.torsoLean) < 125 && n(f.knee) < 135 && n(f.kneeY) < n(f.hipY);
const onBar = (f) => f.arms > 0 && n(f.wristY) < n(f.shoulderY);
const allFours = (f) => n(f.torsoLean) > 55 && n(f.torsoLean) < 125 && n(f.wristY) > n(f.shoulderY) && n(f.knee) < 140;

// ---- Reusable checks ----------------------------------------------------------

const kneesCave = (penalty = 30) => ({
  id: 'knees-in',
  metric: (f) => f.kneeRatio,
  agg: 'min',
  good: 0.9,
  bad: 0.7,
  penalty,
  say: 'Knees out',
  show: 'Knees caved in',
  tip: 'Push your knees out over your toes the whole way down.',
  joints: KNEES,
  effect: { glute_med: 0.4, glutes: 0.8 },
});

const hipSag = (metric = (f) => f.hipOffset, penalty = 35) => ({
  id: 'hip-sag',
  metric,
  agg: 'max',
  good: 0.03,
  bad: 0.08,
  penalty,
  say: 'Hips up. Squeeze your glutes',
  show: 'Hips sagging',
  tip: 'Brace your abs and squeeze your glutes so your body stays one straight line.',
  joints: HIPS,
  effect: { abs: 0.4, glutes: 0.5, chest: 0.9 },
  adds: { lower_back: 0.3 },
});

const hipPike = (metric = (f) => (f.hipOffset === null ? null : -f.hipOffset), penalty = 25) => ({
  id: 'hip-pike',
  metric,
  agg: 'max',
  good: 0.05,
  bad: 0.11,
  penalty,
  say: 'Hips down. Straight line',
  show: 'Hips piked up',
  tip: 'Lower your hips until shoulders, hips and ankles line up.',
  joints: HIPS,
  effect: { chest: 0.75, abs: 0.6 },
  adds: { front_delts: 0.2 },
});

const torsoSwing = (good, bad, effect, penalty = 30) => ({
  id: 'swing',
  metric: (f) => f.torsoLean,
  agg: 'range',
  good,
  bad,
  penalty,
  say: "Don't swing. Keep your body still",
  show: 'Swinging / using momentum',
  tip: 'Brace and keep your torso still. Lower the weight if you have to swing it.',
  joints: [...SHOULDERS, ...HIPS],
  effect,
  adds: { lower_back: 0.3 },
});

// ---- The library -----------------------------------------------------------------

const DEFS = [
  // -------- Pull --------
  {
    id: 'pullup', name: 'Pull-up', plural: 'pull-ups', group: 'pull', kind: 'pullup',
    tags: ['calisthenics', 'bodybuilding'], easier: 'inverted_row',
    setup: 'Phone 2–3 m in front of the bar, angled up: bar, face and legs in view.',
    activation: { lats: 1, biceps: 0.75, forearms: 0.65, traps: 0.5, rear_delts: 0.5, abs: 0.3, obliques: 0.2 },
    anchor: 'wrists',
  },
  {
    id: 'chinup', name: 'Chin-up', plural: 'chin-ups', group: 'pull', kind: 'pullup',
    tags: ['calisthenics', 'bodybuilding', 'beginner'], easier: 'inverted_row', harder: 'pullup',
    setup: 'Palms facing you. Phone in front of the bar: bar, face and legs in view.',
    activation: { lats: 0.9, biceps: 1, forearms: 0.6, traps: 0.4, rear_delts: 0.4, abs: 0.3 },
    anchor: 'wrists',
  },
  {
    id: 'inverted_row', name: 'Inverted row', plural: 'rows', group: 'pull',
    tags: ['calisthenics', 'beginner'], harder: 'chinup',
    setup: 'Side-on, phone at hip height: whole body and the bar in view.',
    signal: (f) => f.elbow, start: 160, target: 90, concentric: 'out',
    posture: (f) => onBar(f) && n(f.torsoLean) > 45 && n(f.torsoLean) < 115,
    postureHint: 'Hang under a low bar, body straight, side-on to the camera.',
    depth: { say: 'Chest to the bar', show: 'Pull your chest to the bar', tip: 'Pull until your chest touches the bar, squeezing your shoulder blades.', effect: { lats: 0.6, traps: 0.5, rear_delts: 0.6 } },
    reset: { say: 'Straighten your arms', show: 'Straighten your arms at the bottom', effect: { lats: 0.8 } },
    checks: [hipSag((f) => f.hipOffset, 30)],
    activation: { lats: 0.9, traps: 0.85, rear_delts: 0.75, biceps: 0.6, forearms: 0.4, abs: 0.3, glutes: 0.2 },
    anchor: 'wrists',
  },
  {
    id: 'bent_row', name: 'Bent-over row', plural: 'rows', group: 'pull',
    tags: ['bodybuilding'],
    setup: 'Side-on, phone at hip height, whole body in view.',
    signal: (f) => f.elbow, start: 160, target: 85, concentric: 'out',
    posture: (f) => n(f.torsoLean) > 25 && n(f.torsoLean) < 80 && n(f.wristY) > n(f.shoulderY),
    postureHint: 'Hinge forward with a flat back, arms hanging.',
    depth: { say: 'Row it to your hip', show: 'Row higher: elbows past your torso', tip: 'Drive your elbows back until the weight touches your stomach.', effect: { lats: 0.6, traps: 0.6, rear_delts: 0.6 } },
    reset: { say: 'Full stretch at the bottom', show: 'Let your arms straighten', effect: { lats: 0.8 } },
    checks: [torsoSwing(8, 18, { lats: 0.6, traps: 0.7 })],
    activation: { lats: 1, traps: 0.8, rear_delts: 0.7, biceps: 0.6, forearms: 0.5, lower_back: 0.45, hamstrings: 0.2 },
    anchor: 'ankles',
  },
  {
    id: 'curl', name: 'Biceps curl', plural: 'curls', group: 'pull',
    tags: ['bodybuilding'],
    setup: 'Side-on, phone at chest height, upper body in view.',
    signal: (f) => f.elbow, start: 155, target: 55, concentric: 'out',
    posture: (f) => upright(f) && n(f.wristY) > n(f.shoulderY),
    postureHint: 'Stand side-on with your arms hanging.',
    depth: { say: 'All the way up', show: 'Curl all the way up', tip: 'Squeeze your biceps at the top.', effect: { biceps: 0.6 } },
    reset: { say: 'All the way down', show: 'Straighten your arms at the bottom', tip: 'Full range: arms straight at the bottom.', effect: { biceps: 0.75 } },
    checks: [
      torsoSwing(6, 15, { biceps: 0.6 }),
      {
        id: 'elbow-drift', metric: (f) => f.upperArmTilt, agg: 'max', good: 22, bad: 42, penalty: 20,
        say: 'Pin your elbows', show: 'Elbows drifting forward', tip: 'Keep your elbows at your sides. Only your forearms move.',
        joints: ELBOWS, effect: { biceps: 0.75 }, adds: { front_delts: 0.4 },
      },
    ],
    activation: { biceps: 1, forearms: 0.6, front_delts: 0.15 },
    anchor: 'hips',
  },
  {
    id: 'hammer_curl', name: 'Hammer curl', plural: 'curls', group: 'pull', variantOf: 'curl',
    tags: ['bodybuilding'],
    activation: { biceps: 0.85, forearms: 0.9, front_delts: 0.15 },
  },

  // -------- Push --------
  {
    id: 'pushup', name: 'Push-up', plural: 'push-ups', group: 'push',
    tags: ['calisthenics', 'hyrox'], easier: 'knee_pushup', harder: 'pike_pushup',
    setup: 'Side-on, phone on the floor 2 m away: head to feet in view.',
    signal: (f) => f.elbow, start: 155, target: 90, concentric: 'back',
    posture: (f) => plank(f) && (f.legs === 0 || n(f.knee) > 140),
    postureHint: 'Get into a high plank, side-on to the camera.',
    depth: { say: 'Chest lower', show: 'Go lower: chest to fist height', tip: 'Lower until your elbows reach 90° or your chest nearly touches the floor.', effect: { chest: 0.5, front_delts: 0.7, triceps: 0.8 } },
    reset: { say: 'Lock out at the top', show: 'Push all the way up', tip: 'Straighten your arms fully at the top.', effect: { triceps: 0.6, chest: 0.9 } },
    checks: [hipSag(), hipPike()],
    activation: { chest: 1, triceps: 0.75, front_delts: 0.7, abs: 0.35, obliques: 0.15, glutes: 0.15 },
    anchor: 'wrists',
  },
  {
    id: 'knee_pushup', name: 'Knee push-up', plural: 'push-ups', group: 'push',
    tags: ['beginner'], easier: 'incline_pushup', harder: 'pushup',
    setup: 'Side-on, phone on the floor 2 m away: head to knees in view.',
    signal: (f) => f.elbow, start: 155, target: 90, concentric: 'back',
    posture: (f) => plank(f),
    postureHint: 'Plank on your knees, side-on to the camera.',
    depth: { say: 'Chest lower', show: 'Go lower: chest to fist height', tip: 'Lower your chest until your elbows reach 90°.', effect: { chest: 0.5, front_delts: 0.7, triceps: 0.8 } },
    reset: { say: 'Lock out at the top', show: 'Push all the way up', effect: { triceps: 0.6 } },
    checks: [hipSag((f) => f.hipOffsetK), hipPike((f) => (f.hipOffsetK === null ? null : -f.hipOffsetK))],
    activation: { chest: 0.8, triceps: 0.6, front_delts: 0.55, abs: 0.25 },
    anchor: 'wrists',
  },
  {
    id: 'incline_pushup', name: 'Incline push-up', plural: 'push-ups', group: 'push', variantOf: 'pushup',
    tags: ['beginner'], harder: 'knee_pushup',
    setup: 'Hands on a bench or wall, side-on to the phone.',
    posture: (f) => n(f.torsoLean) > 25 && n(f.torsoLean) < 110 && n(f.wristY) > n(f.shoulderY),
    activation: { chest: 0.7, triceps: 0.55, front_delts: 0.5, abs: 0.25 },
  },
  {
    id: 'pike_pushup', name: 'Pike push-up', plural: 'pike push-ups', group: 'push',
    tags: ['calisthenics'], easier: 'pushup',
    setup: 'Side-on, phone on the floor: hands to feet in view.',
    signal: (f) => f.elbow, start: 155, target: 90, concentric: 'back',
    posture: (f) => n(f.hip) < 125 && n(f.wristY) > n(f.shoulderY) && n(f.torsoLean) > 60,
    postureHint: 'Hips high in an upside-down V, side-on.',
    depth: { say: 'Head to the floor', show: 'Lower your head further', tip: 'Lower until your head nearly touches the floor in front of your hands.', effect: { front_delts: 0.5, side_delts: 0.6, triceps: 0.8 } },
    reset: { say: 'Press all the way up', show: 'Lock out at the top', effect: { triceps: 0.6 } },
    checks: [
      {
        id: 'hips-drop', metric: (f) => f.hip, agg: 'max', good: 115, bad: 140, penalty: 20,
        say: 'Keep your hips high', show: 'Hips dropped (turning into a push-up)', tip: 'Walk your feet in and keep your hips stacked over your shoulders.',
        joints: HIPS, effect: { front_delts: 0.7, side_delts: 0.7 }, adds: { chest: 0.3 },
      },
    ],
    activation: { front_delts: 1, side_delts: 0.6, triceps: 0.8, traps: 0.4, chest: 0.35, abs: 0.2 },
    anchor: 'wrists',
  },
  {
    id: 'dip', name: 'Dip', plural: 'dips', group: 'push',
    tags: ['calisthenics', 'bodybuilding'], easier: 'bench_dip',
    setup: 'Side-on to the dip bars, phone at hip height: whole body in view.',
    signal: (f) => f.elbow, start: 155, target: 90, concentric: 'back',
    posture: (f) => n(f.torsoLean) < 45 && n(f.wristY) > n(f.shoulderY) && n(f.wristY) < n(f.hipY) + 0.1,
    postureHint: 'Support yourself on the bars with straight arms.',
    depth: { say: 'Go deeper', show: 'Lower: shoulders to elbow height', tip: 'Lower until your upper arms are parallel to the floor.', effect: { chest: 0.5, front_delts: 0.6, triceps: 0.8 } },
    reset: { say: 'Lock out', show: 'Lock out at the top', tip: 'Straighten your arms fully at the top.', effect: { triceps: 0.6 } },
    checks: [],
    activation: { triceps: 1, chest: 0.75, front_delts: 0.8, abs: 0.2 },
    anchor: 'wrists',
  },
  {
    id: 'bench_dip', name: 'Bench dip', plural: 'dips', group: 'push', variantOf: 'dip',
    tags: ['beginner'], harder: 'dip',
    setup: 'Hands on a bench behind you, side-on to the phone.',
    posture: (f) => n(f.torsoLean) < 45 && n(f.wristY) > n(f.shoulderY),
    activation: { triceps: 1, front_delts: 0.6, chest: 0.3 },
  },
  {
    id: 'ohp', name: 'Overhead press', plural: 'presses', group: 'push',
    tags: ['bodybuilding'],
    setup: 'Side-on, phone at chest height: hips to hands overhead in view.',
    signal: (f) => f.elbow, start: 85, target: 165, concentric: 'out',
    posture: (f) => upright(f) && n(f.wristY) < n(f.shoulderY) + 0.05,
    postureHint: 'Stand tall with the weights at your shoulders.',
    depth: { say: 'Lock it out overhead', show: 'Press all the way overhead', tip: 'Finish with straight arms, biceps by your ears.', effect: { triceps: 0.5, side_delts: 0.8, front_delts: 0.85 } },
    reset: { say: 'Back to your shoulders', show: 'Lower to your shoulders', effect: { front_delts: 0.8 } },
    checks: [
      {
        id: 'lean-back', metric: (f) => f.torsoLean, agg: 'max', good: 10, bad: 22, penalty: 25,
        say: "Ribs down. Don't lean back", show: 'Leaning back', tip: 'Squeeze your glutes and abs so your ribs stay down.',
        joints: HIPS, effect: { front_delts: 0.85 }, adds: { lower_back: 0.4, chest: 0.2 },
      },
    ],
    activation: { front_delts: 1, side_delts: 0.7, triceps: 0.8, traps: 0.5, abs: 0.3 },
    anchor: 'ankles',
  },
  {
    id: 'lateral_raise', name: 'Lateral raise', plural: 'raises', group: 'push',
    tags: ['bodybuilding'],
    setup: 'Face the phone, chest height, upper body in view.',
    signal: (f) => f.armAngle, start: 20, target: 80, concentric: 'out',
    posture: upright,
    postureHint: 'Face the camera, arms by your sides.',
    depth: { say: 'Up to shoulder height', show: 'Raise to shoulder height', tip: 'Lift until your arms are level with your shoulders.', effect: { side_delts: 0.5 } },
    reset: { say: 'All the way down', show: 'Lower all the way', effect: { side_delts: 0.85 } },
    checks: [torsoSwing(6, 15, { side_delts: 0.6 })],
    activation: { side_delts: 1, front_delts: 0.35, traps: 0.45 },
    anchor: 'hips',
  },

  // -------- Legs --------
  {
    id: 'squat', name: 'Squat', plural: 'squats', group: 'legs',
    tags: ['calisthenics', 'legs', 'beginner'], harder: 'bulgarian_split_squat',
    setup: 'Side-on (depth) or facing (knees), phone at hip height, head to feet in view.',
    signal: (f) => f.knee, start: 165, target: 95, concentric: 'back',
    posture: (f) => standing(f) && n(f.knee) > 150,
    postureHint: 'Stand with your whole body in view.',
    depth: { say: 'Go deeper', show: 'Go deeper: hips to knee height', tip: 'Sit down until your hips reach knee height. Keep your chest up.', effect: { glutes: 0.5, adductors: 0.5, hamstrings: 0.6, quads: 0.8 } },
    reset: { say: 'Stand all the way up', show: 'Stand tall at the top', tip: 'Finish each rep standing tall and squeezing your glutes.', effect: { glutes: 0.85 } },
    checks: [
      kneesCave(),
      {
        id: 'lean', metric: (f) => f.torsoLean, agg: 'max', good: 45, bad: 65, penalty: 20,
        say: 'Chest up', show: 'Leaning too far forward', tip: 'Keep your chest up and sit back between your heels.',
        joints: SHOULDERS, effect: { quads: 0.85 }, adds: { lower_back: 0.4 },
      },
    ],
    activation: { quads: 1, glutes: 0.8, adductors: 0.6, hamstrings: 0.35, glute_med: 0.35, lower_back: 0.3, calves: 0.2, abs: 0.2 },
    anchor: 'ankles',
  },
  {
    id: 'sumo_squat', name: 'Sumo squat', plural: 'squats', group: 'legs', variantOf: 'squat',
    tags: ['glutes', 'legs'],
    activation: { glutes: 0.9, adductors: 0.9, quads: 0.85, glute_med: 0.5, hamstrings: 0.35, abs: 0.2 },
  },
  {
    id: 'back_squat', name: 'Barbell squat', plural: 'squats', group: 'legs', variantOf: 'squat',
    tags: ['bodybuilding', 'legs'],
    activation: { quads: 1, glutes: 0.85, adductors: 0.65, hamstrings: 0.4, lower_back: 0.5, glute_med: 0.35, traps: 0.3, abs: 0.35, calves: 0.2 },
  },
  {
    id: 'wall_ball', name: 'Wall balls', plural: 'wall balls', group: 'legs', variantOf: 'squat',
    tags: ['hyrox'],
    setup: 'Side-on, phone 3 m away: you and the ball in view.',
    activation: { quads: 1, glutes: 0.75, front_delts: 0.6, triceps: 0.4, side_delts: 0.3, abs: 0.3, adductors: 0.4, calves: 0.25 },
  },
  {
    id: 'lunge', name: 'Lunge', plural: 'lunges', group: 'legs',
    tags: ['calisthenics', 'legs', 'glutes', 'hyrox', 'beginner'], harder: 'bulgarian_split_squat',
    setup: 'Side-on, phone at hip height, head to feet in view.',
    signal: (f) => f.kneeMin, start: 165, target: 95, concentric: 'back',
    posture: (f) => standing(f) && n(f.kneeMin) > 150,
    postureHint: 'Stand side-on with your whole body in view.',
    depth: { say: 'Back knee to the floor', show: 'Go lower: back knee near the floor', tip: 'Drop straight down until both knees reach 90°.', effect: { glutes: 0.5, quads: 0.7, adductors: 0.6 } },
    reset: { say: 'Stand all the way up', show: 'Stand tall between reps', effect: { glutes: 0.85 } },
    checks: [
      kneesCave(25),
      {
        id: 'lean', metric: (f) => f.torsoLean, agg: 'max', good: 25, bad: 45, penalty: 20,
        say: 'Stay tall', show: 'Leaning forward', tip: 'Keep your torso upright, as if sliding down a wall.',
        joints: SHOULDERS, effect: { quads: 0.85 }, adds: { lower_back: 0.3 },
      },
    ],
    activation: { quads: 1, glutes: 0.85, adductors: 0.5, glute_med: 0.5, hamstrings: 0.35, calves: 0.25, abs: 0.2 },
    anchor: 'ankles',
  },
  {
    id: 'bulgarian_split_squat', name: 'Bulgarian split squat', plural: 'reps', group: 'legs', variantOf: 'lunge',
    tags: ['bodybuilding', 'glutes', 'legs'], easier: 'lunge',
    setup: 'Back foot on a bench, side-on to the phone, head to feet in view.',
    activation: { quads: 1, glutes: 1, adductors: 0.55, glute_med: 0.6, hamstrings: 0.4, calves: 0.2, abs: 0.2 },
  },
  {
    id: 'sandbag_lunge', name: 'Sandbag lunge', plural: 'lunges', group: 'legs', variantOf: 'lunge',
    tags: ['hyrox'],
    activation: { quads: 1, glutes: 0.9, adductors: 0.5, glute_med: 0.5, hamstrings: 0.35, traps: 0.4, abs: 0.4, lower_back: 0.3, calves: 0.25 },
  },
  {
    id: 'calf_raise', name: 'Calf raise', plural: 'calf raises', group: 'legs',
    tags: ['bodybuilding', 'legs'],
    setup: 'Side-on, phone at ankle height: feet clearly in view.',
    signal: (f) => f.heelLift, start: 3, target: 22, concentric: 'out',
    posture: standing,
    postureHint: 'Stand side-on with your feet in view.',
    depth: { say: 'All the way up on your toes', show: 'Rise higher onto your toes', effect: { calves: 0.5 } },
    reset: { say: 'Heels all the way down', show: 'Lower your heels fully', effect: { calves: 0.85 } },
    checks: [],
    counter: { smoothing: 0.35 },
    activation: { calves: 1 },
    anchor: 'ankles',
  },

  // -------- Glutes & hinge --------
  {
    id: 'glute_bridge', name: 'Glute bridge', plural: 'bridges', group: 'glutes',
    tags: ['glutes', 'beginner'], harder: 'single_leg_bridge',
    setup: 'Lie side-on to the phone, phone on the floor 2 m away.',
    signal: (f) => f.hipExt, start: 130, target: 168, concentric: 'out',
    posture: lyingKneesUp,
    postureHint: 'Lie on your back, knees bent, side-on to the camera.',
    depth: { say: 'Hips all the way up', show: 'Drive your hips higher', tip: 'Push through your heels until shoulders, hips and knees line up.', effect: { glutes: 0.5, hamstrings: 0.7 } },
    reset: { say: 'Lower all the way', show: 'Lower your hips to the floor', effect: { glutes: 0.9 } },
    checks: [
      {
        id: 'arch', metric: (f) => (f.hipOffsetK === null ? null : -f.hipOffsetK), agg: 'max', good: 0.04, bad: 0.1, penalty: 25,
        say: "Don't arch your back", show: 'Over-arching the lower back', tip: 'Tuck your ribs down and stop when your body is a straight line.',
        joints: HIPS, effect: { glutes: 0.8 }, adds: { lower_back: 0.4 },
      },
      {
        id: 'no-squeeze', value: (rep) => rep.topHoldMs, good: 500, bad: 0, fail: Infinity, penalty: 15,
        say: 'Squeeze at the top', show: 'Pause and squeeze at the top', tip: 'Hold the top for a second and squeeze your glutes hard.',
        joints: HIPS, effect: { glutes: 0.85 },
      },
    ],
    activation: { glutes: 1, hamstrings: 0.55, glute_med: 0.45, lower_back: 0.3, quads: 0.2, abs: 0.15 },
    anchor: 'shoulders',
  },
  {
    id: 'single_leg_bridge', name: 'Single-leg bridge', plural: 'bridges', group: 'glutes', variantOf: 'glute_bridge',
    tags: ['glutes'], easier: 'glute_bridge', harder: 'hip_thrust',
    activation: { glutes: 1, glute_med: 0.7, hamstrings: 0.6, lower_back: 0.3, abs: 0.25 },
  },
  {
    id: 'hip_thrust', name: 'Hip thrust', plural: 'thrusts', group: 'glutes', variantOf: 'glute_bridge',
    tags: ['glutes', 'bodybuilding'], easier: 'glute_bridge',
    setup: 'Upper back on a bench, side-on to the phone at hip height.',
    posture: (f) => n(f.torsoLean) > 40 && n(f.torsoLean) < 125 && n(f.knee) < 135,
    start: 120, target: 168,
    activation: { glutes: 1, hamstrings: 0.45, glute_med: 0.5, quads: 0.35, lower_back: 0.3, adductors: 0.3 },
  },
  {
    id: 'glute_kickback', name: 'Glute kickback', plural: 'kickbacks', group: 'glutes',
    tags: ['glutes', 'beginner'],
    setup: 'On all fours, side-on to the phone on the floor.',
    signal: (f) => f.hipMax, start: 100, target: 165, concentric: 'out',
    posture: allFours,
    postureHint: 'Hands and knees, side-on to the camera.',
    depth: { say: 'Kick all the way back', show: 'Extend your hip fully', tip: 'Drive your heel back and up until your thigh lines up with your body.', effect: { glutes: 0.5, hamstrings: 0.7 } },
    reset: { say: 'Knee back under your hip', show: 'Bring your knee all the way in', effect: { glutes: 0.9 } },
    checks: [],
    activation: { glutes: 1, hamstrings: 0.45, glute_med: 0.35, abs: 0.2, lower_back: 0.2 },
    anchor: 'wrists',
  },
  {
    id: 'rdl', name: 'Romanian deadlift', plural: 'RDLs', group: 'glutes',
    tags: ['bodybuilding', 'glutes', 'legs'],
    setup: 'Side-on, phone at hip height, head to feet in view.',
    signal: (f) => f.hip, start: 165, target: 100, concentric: 'back',
    posture: (f) => standing(f) && n(f.hip) > 150,
    postureHint: 'Stand tall, side-on, holding the weight.',
    depth: { say: 'Push your hips further back', show: 'Hinge deeper: push your hips back', tip: 'Push your hips back until you feel a strong hamstring stretch, weight past your knees.', effect: { hamstrings: 0.5, glutes: 0.75 } },
    reset: { say: 'Stand tall and squeeze', show: 'Finish standing tall', tip: 'Drive your hips forward and squeeze your glutes at the top.', effect: { glutes: 0.7 } },
    checks: [
      {
        id: 'squatting', metric: (f) => f.kneeMin, agg: 'min', good: 150, bad: 125, penalty: 25,
        say: 'Soft knees. Hips back', show: 'Knees bending too much (turning into a squat)', tip: 'Keep a slight knee bend. The movement comes from your hips.',
        joints: KNEES, effect: { hamstrings: 0.6 }, adds: { quads: 0.4 },
      },
    ],
    activation: { hamstrings: 1, glutes: 0.85, lower_back: 0.7, forearms: 0.4, traps: 0.3, adductors: 0.3 },
    anchor: 'ankles',
  },
  {
    id: 'deadlift', name: 'Deadlift', plural: 'deadlifts', group: 'glutes',
    tags: ['bodybuilding', 'legs'],
    setup: 'Side-on, phone at hip height, head to feet in view.',
    signal: (f) => f.hip, start: 165, target: 95, concentric: 'back',
    posture: (f) => standing(f) && n(f.hip) > 150,
    postureHint: 'Stand tall, side-on.',
    depth: { say: 'All the way to the floor', show: 'Bring the bar all the way down', effect: { glutes: 0.7, hamstrings: 0.7, quads: 0.6 } },
    reset: { say: 'Lock it out', show: 'Stand all the way up', tip: 'Finish tall: hips through, shoulders back.', effect: { glutes: 0.7 } },
    checks: [],
    activation: { glutes: 0.9, hamstrings: 0.75, lower_back: 0.9, quads: 0.5, traps: 0.6, forearms: 0.7, lats: 0.35, adductors: 0.4 },
    anchor: 'ankles',
  },

  // -------- Core --------
  {
    id: 'hanging_leg_raise', name: 'Hanging leg raise', plural: 'leg raises', group: 'core',
    tags: ['calisthenics'], easier: 'hanging_knee_raise',
    setup: 'Phone in front of the bar, angled up: hands to feet in view.',
    signal: (f) => f.hip, start: 165, target: 95, concentric: 'out',
    posture: (f) => onBar(f) && f.legs > 0,
    postureHint: 'Hang from the bar with your legs in view.',
    depth: { say: 'Legs higher', show: 'Raise your legs to 90°', tip: 'Lift until your legs are at least parallel to the floor.', effect: { abs: 0.5, hip_flexors: 0.7 } },
    reset: { say: 'Lower all the way', show: 'Lower your legs fully', effect: { abs: 0.85 } },
    checks: [
      {
        id: 'bent-knees', metric: (f) => f.kneeMin, agg: 'min', good: 150, bad: 110, penalty: 20,
        say: 'Straight legs', show: 'Knees bending', tip: 'Keep your legs straight (or switch to knee raises).',
        joints: KNEES, effect: { abs: 0.8, hip_flexors: 0.8 },
      },
      torsoSwing(10, 25, { abs: 0.6 }),
    ],
    activation: { abs: 1, hip_flexors: 0.9, obliques: 0.5, forearms: 0.5, lats: 0.25 },
    anchor: 'wrists',
  },
  {
    id: 'hanging_knee_raise', name: 'Hanging knee raise', plural: 'knee raises', group: 'core',
    tags: ['beginner'], harder: 'hanging_leg_raise',
    setup: 'Phone in front of the bar, angled up: hands to feet in view.',
    signal: (f) => f.hip, start: 165, target: 100, concentric: 'out',
    posture: (f) => onBar(f) && f.legs > 0,
    postureHint: 'Hang from the bar with your legs in view.',
    depth: { say: 'Knees higher', show: 'Knees to hip height', effect: { abs: 0.5 } },
    reset: { say: 'Lower all the way', show: 'Lower your legs fully', effect: { abs: 0.85 } },
    checks: [torsoSwing(10, 25, { abs: 0.6 })],
    activation: { abs: 0.85, hip_flexors: 0.8, obliques: 0.4, forearms: 0.5 },
    anchor: 'wrists',
  },
  {
    id: 'situp', name: 'Sit-up', plural: 'sit-ups', group: 'core',
    tags: ['beginner', 'calisthenics'],
    setup: 'Lie side-on to the phone, phone on the floor 2 m away.',
    signal: (f) => f.hip, start: 125, target: 70, concentric: 'out',
    posture: lyingKneesUp,
    postureHint: 'Lie on your back, knees bent, side-on.',
    depth: { say: 'All the way up', show: 'Sit all the way up', effect: { abs: 0.5 } },
    reset: { say: 'Shoulders to the floor', show: 'Lower your back all the way', effect: { abs: 0.8 } },
    checks: [],
    activation: { abs: 1, hip_flexors: 0.6, obliques: 0.45 },
    anchor: 'ankles',
  },
  {
    id: 'burpee', name: 'Burpee', plural: 'burpees', group: 'core',
    tags: ['hyrox', 'calisthenics'],
    setup: 'Side-on, phone 3 m away: room to stand and lie down in view.',
    signal: (f) => f.torsoLean, start: 15, target: 75, concentric: 'back',
    posture: (f) => standing(f),
    postureHint: 'Stand side-on with your whole body in view.',
    depth: { say: 'Chest to the floor', show: 'Get all the way down', effect: { chest: 0.4 } },
    reset: { say: 'Stand all the way up', show: 'Stand up fully between reps', effect: { glutes: 0.8 } },
    checks: [],
    counter: { idleMs: 10000 },
    activation: { quads: 0.6, chest: 0.5, glutes: 0.5, abs: 0.4, triceps: 0.35, front_delts: 0.35, calves: 0.3, hamstrings: 0.3 },
    anchor: 'ankles',
  },
  {
    id: 'jumping_jack', name: 'Jumping jacks', plural: 'jacks', group: 'core',
    tags: ['beginner'],
    setup: 'Face the phone, 3 m away, whole body in view.',
    signal: (f) => f.armAngle, start: 25, target: 140, concentric: 'out',
    posture: standing,
    postureHint: 'Face the camera with your whole body in view.',
    depth: { say: 'Arms all the way up', show: 'Hands overhead', effect: { side_delts: 0.6 } },
    reset: { say: 'Arms down', show: 'Arms back to your sides', effect: {} },
    checks: [],
    activation: { calves: 0.5, side_delts: 0.4, glute_med: 0.35, quads: 0.25 },
    anchor: 'ankles',
  },

  // -------- Holds (score = seconds) --------
  {
    id: 'plank', name: 'Plank', plural: 'seconds', group: 'hold', kind: 'hold',
    tags: ['calisthenics', 'beginner', 'hyrox'],
    setup: 'Side-on, phone on the floor 2 m away: head to feet in view.',
    posture: (f) => n(f.torsoLean) > 40 && n(f.torsoLean) < 125 && n(f.elbowY) > n(f.shoulderY),
    postureHint: 'Forearm or straight-arm plank, side-on.',
    checks: [hipSag(), hipPike()],
    activation: { abs: 1, obliques: 0.5, front_delts: 0.3, glutes: 0.3, quads: 0.2 },
    anchor: 'ankles',
  },
  {
    id: 'wall_sit', name: 'Wall sit', plural: 'seconds', group: 'hold', kind: 'hold',
    tags: ['legs', 'beginner'],
    setup: 'Side-on, phone at hip height: head to feet in view.',
    posture: (f) => f.legs > 0 && n(f.knee) > 65 && n(f.knee) < 135 && n(f.torsoLean) < 30,
    postureHint: 'Back on the wall, thighs parallel to the floor.',
    checks: [
      {
        id: 'too-high', metric: (f) => f.knee, good: 100, bad: 125, penalty: 30,
        say: 'Sit lower', show: 'Slide lower: thighs parallel', tip: 'Thighs parallel to the floor, knees at 90°.',
        joints: KNEES, effect: { quads: 0.6, glutes: 0.7 },
      },
    ],
    activation: { quads: 1, glutes: 0.5, adductors: 0.3, calves: 0.2 },
    anchor: 'ankles',
  },
  {
    id: 'l_sit', name: 'L-sit', plural: 'seconds', group: 'hold', kind: 'hold',
    tags: ['calisthenics'],
    setup: 'Side-on, phone at hip height: hands to feet in view.',
    posture: (f) => n(f.hip) < 130 && n(f.torsoLean) < 40 && n(f.knee) > 120,
    postureHint: 'Support on your hands, legs straight out in front.',
    checks: [
      {
        id: 'bent-knees', metric: (f) => f.knee, good: 160, bad: 135, penalty: 25,
        say: 'Straighten your legs', show: 'Knees bending', tip: 'Lock your knees and point your toes.',
        joints: KNEES, effect: { hip_flexors: 0.7, abs: 0.8 },
      },
      {
        id: 'legs-drop', metric: (f) => f.hip, good: 100, bad: 122, penalty: 25,
        say: 'Legs up', show: 'Legs dropping', tip: 'Keep your legs parallel to the floor.',
        joints: HIPS, effect: { abs: 0.6, hip_flexors: 0.6 },
      },
    ],
    activation: { abs: 1, hip_flexors: 1, triceps: 0.45, quads: 0.4, front_delts: 0.3, forearms: 0.3 },
    anchor: 'wrists',
  },
  {
    id: 'dead_hang', name: 'Dead hang', plural: 'seconds', group: 'hold', kind: 'hold',
    tags: ['calisthenics', 'beginner', 'hyrox'],
    setup: 'Phone in front of the bar, angled up.',
    posture: (f) => onBar(f) && n(f.elbow) > 140,
    postureHint: 'Hang from the bar with straight arms.',
    checks: [],
    activation: { forearms: 1, lats: 0.4, traps: 0.3, abs: 0.15 },
    anchor: 'wrists',
  },
];

export const COUNTER_DEFAULTS = Object.freeze({
  beginP: 0.2, // progress that starts a rep
  minP: 0.45, // smaller movements are ignored (adjusting, breathing)
  reverseP: 0.2, // travel back that counts as changing direction
  lockP: 0.15, // back within this of the start = reset/lockout reached
  depthBad: 0.7, // max progress at or below this = "depth" fault
  smoothing: 0.5,
  offMs: 1500, // out of position this long ends the set
  idleMs: 8000, // no reps this long ends the set
});

// Resolve variants: inherit everything from the base, override what's given.
const byId = new Map();
for (const d of DEFS) {
  const base = d.variantOf ? byId.get(d.variantOf) : null;
  byId.set(d.id, Object.freeze({ kind: 'reps', checks: [], ...(base ?? {}), ...d, base: d.variantOf ?? null }));
}

export const EXERCISE_LIST = Object.freeze([...byId.values()]);
export const EXERCISES_BY_ID = Object.freeze(Object.fromEntries(byId));

export const GROUPS = Object.freeze({
  pull: 'Back & biceps',
  push: 'Chest, shoulders & triceps',
  legs: 'Legs',
  glutes: 'Glutes & hamstrings',
  core: 'Core & conditioning',
  hold: 'Holds',
});

export function getExercise(id) {
  return EXERCISES_BY_ID[id] ?? EXERCISES_BY_ID.pullup;
}

/** All fault/check descriptions for an exercise, keyed by id (for review screens). */
export function faultInfo(ex) {
  const out = {};
  if (ex.depth) out.depth = { joints: [], ...ex.depth };
  if (ex.reset) out.reset = { joints: [], ...ex.reset };
  for (const c of ex.checks ?? []) out[c.id] = c;
  out.rushed = RUSHED;
  return out;
}

/** Built-in check: lowering too fast. Costs points, never fails a rep. */
export const RUSHED = Object.freeze({
  id: 'rushed',
  value: (rep) => rep.eccentricMs,
  good: 600,
  bad: 250,
  fail: Infinity,
  penalty: 12,
  say: 'Control the way down',
  show: 'Rushed the lowering',
  tip: 'Take about a second on the way down. Control builds more muscle.',
  joints: [],
  effect: {},
});

export { WRISTS, ANKLES, HIPS, SHOULDERS, KNEES, ELBOWS };
