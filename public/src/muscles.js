// Which muscles you're training, and how hard: live during a set, per set
// ("% engaged"), and accumulated over days/weeks so you can see what you're
// skipping. Bad reps give less credit to the muscles their fault takes off.
import { EXERCISE_LIST, getExercise } from './exercises.js';
import { scoreFor } from './tracker.js';
import { repEngagement } from './counter.js';

export const MUSCLES = Object.freeze({
  chest: { label: 'Chest', side: 'front' },
  front_delts: { label: 'Front delts', side: 'front' },
  side_delts: { label: 'Side delts', side: 'front' },
  rear_delts: { label: 'Rear delts', side: 'back' },
  biceps: { label: 'Biceps', side: 'front' },
  triceps: { label: 'Triceps', side: 'back' },
  forearms: { label: 'Forearms & grip', side: 'front' },
  traps: { label: 'Traps & rhomboids', side: 'back' },
  lats: { label: 'Lats', side: 'back' },
  lower_back: { label: 'Lower back', side: 'back' },
  abs: { label: 'Abs', side: 'front' },
  obliques: { label: 'Obliques', side: 'front' },
  hip_flexors: { label: 'Hip flexors', side: 'front' },
  glutes: { label: 'Glutes', side: 'back' },
  glute_med: { label: 'Side glutes', side: 'back' },
  quads: { label: 'Quads', side: 'front' },
  adductors: { label: 'Inner thighs', side: 'front' },
  hamstrings: { label: 'Hamstrings', side: 'back' },
  calves: { label: 'Calves', side: 'back' },
});

/** Activation per exercise (from the exercise library). */
export const EXERCISES = Object.freeze(
  Object.fromEntries(EXERCISE_LIST.map((e) => [e.id, { label: e.name, activation: e.activation }])),
);

/** Legacy pull-up sets (saved before per-rep logs): kipping shifted load to the hips. */
export const FAULT_ACTIVATION = Object.freeze({
  kipping: { hip_flexors: 0.6, abs: 0.4 },
});

/** Suggestions for neglected muscles. */
export const FILL_THE_GAP = Object.freeze({
  chest: 'dips or push-ups',
  front_delts: 'pike push-ups or overhead presses',
  side_delts: 'lateral raises',
  triceps: 'dips or push-ups',
  quads: 'squats or lunges',
  glutes: 'squats or lunges',
  glute_med: 'single-leg bridges or lunges',
  adductors: 'sumo squats',
  hamstrings: 'Romanian deadlifts',
  lower_back: 'Romanian deadlifts',
  calves: 'calf raises',
  abs: 'hanging leg raises',
  obliques: 'hanging windshield wipers',
  hip_flexors: 'L-sits',
  lats: 'pull-ups or rows',
  biceps: 'chin-ups or curls',
  rear_delts: 'inverted rows',
  traps: 'inverted rows',
  forearms: 'dead hangs',
});

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const emptyMap = () => Object.fromEntries(Object.keys(MUSCLES).map((m) => [m, 0]));

/**
 * Average engagement per muscle across the counted reps of a set (0..1+),
 * e.g. {glutes: 0.62, quads: 0.95}. "How much of its full potential each
 * muscle got from your reps."
 */
export function setEngagement(set, exercise = 'pullup') {
  const ex = getExercise(exercise);
  const counted = (set.log ?? []).filter((r) => r.c);
  if (!set.log) return { ...ex.activation };
  if (!counted.length) return {};
  const sum = {};
  for (const r of counted) {
    for (const [m, v] of Object.entries(repEngagement(ex.activation, scoreFor(ex, r.n)))) sum[m] = (sum[m] ?? 0) + v;
  }
  return Object.fromEntries(Object.entries(sum).map(([m, v]) => [m, v / counted.length]));
}

/** Training load a set put on each muscle: reps × engagement, weighted by effort. */
export function setLoad(set, exercise = 'pullup') {
  const load = emptyMap();
  const effort = 1 + (set.maxLoss ?? 0); // grinding reps count for more
  if (set.log) {
    const ex = getExercise(exercise);
    for (const r of set.log) {
      if (!r.c) continue; // strict mode: bad reps give no credit
      for (const [m, v] of Object.entries(repEngagement(ex.activation, scoreFor(ex, r.n)))) {
        if (m in load) load[m] += v * effort;
      }
    }
    return load;
  }
  const act = EXERCISES[exercise]?.activation ?? {};
  const reps = (set.reps ?? 0) + 0.5 * (set.noReps ?? 0);
  for (const [m, a] of Object.entries(act)) load[m] += reps * a * effort;
  for (const f of set.faults ?? []) {
    for (const [m, a] of Object.entries(FAULT_ACTIVATION[f] ?? {})) load[m] += a;
  }
  return load;
}

/**
 * Live intensity during a set (0..1 per muscle): builds with reps and fatigue,
 * pulses while you're in the hard part, and dims muscles your faults are
 * taking off (`engagement` = running average from the set's reps).
 */
export function liveHeat({ reps = 0, loss = 0, pulling = 0, exercise = 'pullup', engagement = null } = {}) {
  const act = engagement ?? EXERCISES[exercise]?.activation ?? {};
  const isHold = getExercise(exercise).kind === 'hold';
  const effort = clamp01(0.25 + (isHold ? 0.012 : 0.07) * reps + 0.6 * loss + 0.25 * pulling);
  const heat = emptyMap();
  for (const [m, a] of Object.entries(act)) if (m in heat) heat[m] = clamp01(a * effort);
  return heat;
}

const DAY = 86400000;
const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);

/** Holds log seconds, not reps: ~4 s of holding ≈ one rep of work. */
const repEquivalent = (exercise) => (getExercise(exercise).kind === 'hold' ? 0.25 : 1);

/**
 * Heat over the last `days` days (including today). A muscle at 1.0 got a
 * full week's worth of hard work (`weeklyTarget` effort-weighted reps), scaled
 * to the period length.
 */
export function periodHeat(sessions, today, days = 7, { weeklyTarget = 60 } = {}) {
  const end = dayNumber(today);
  const load = emptyMap();
  for (const s of sessions) {
    const d = end - dayNumber(s.date);
    if (d < 0 || d >= days) continue;
    const k = repEquivalent(s.exercise);
    for (const set of s.sets ?? []) {
      const l = setLoad(set, s.exercise);
      for (const m in l) load[m] += l[m] * k;
    }
  }
  const target = (weeklyTarget * days) / 7;
  const heat = Object.fromEntries(Object.entries(load).map(([m, v]) => [m, clamp01(v / target)]));
  const trained = Object.values(load).some((v) => v > 0);
  const skipping = trained ? Object.keys(load).filter((m) => load[m] === 0) : [];
  const top = Object.keys(heat)
    .filter((m) => heat[m] > 0)
    .sort((a, b) => heat[b] - heat[a]);
  return { heat, load, skipping, top, trained };
}

/** One-line advice for the most important gaps. */
export function gapAdvice(skipping) {
  const ideas = [...new Set(skipping.map((m) => FILL_THE_GAP[m]).filter(Boolean))];
  if (!ideas.length) return '';
  return `Not trained yet: ${skipping.map((m) => MUSCLES[m].label.toLowerCase()).join(', ')}. Try adding ${ideas.slice(0, 3).join(', ')}.`;
}

/** Heat (0..1) to a colour ramp: cold slate -> yellow -> orange -> red. Returns [r,g,b] 0..1. */
export function heatColor(h) {
  const stops = [
    [0, [0.24, 0.28, 0.34]],
    [0.35, [0.98, 0.8, 0.32]],
    [0.7, [1.0, 0.52, 0.18]],
    [1, [1.0, 0.22, 0.22]],
  ];
  const x = clamp01(h);
  for (let i = 1; i < stops.length; i++) {
    const [x1, c1] = stops[i];
    const [x0, c0] = stops[i - 1];
    if (x <= x1) {
      const k = (x - x0) / (x1 - x0);
      return c0.map((v, j) => v + (c1[j] - v) * k);
    }
  }
  return stops.at(-1)[1];
}

export const heatCss = (h) => `rgb(${heatColor(h).map((v) => Math.round(v * 255)).join(',')})`;
