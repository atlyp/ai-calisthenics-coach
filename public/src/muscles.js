// Which muscles you're training, and how hard: live during a set, and
// accumulated over days/weeks so you can see what you're skipping.

export const MUSCLES = Object.freeze({
  lats: { label: 'Lats', side: 'back' },
  traps: { label: 'Traps & rhomboids', side: 'back' },
  rear_delts: { label: 'Rear delts', side: 'back' },
  biceps: { label: 'Biceps', side: 'front' },
  forearms: { label: 'Forearms & grip', side: 'front' },
  abs: { label: 'Abs', side: 'front' },
  obliques: { label: 'Obliques', side: 'front' },
  hip_flexors: { label: 'Hip flexors', side: 'front' },
  chest: { label: 'Chest', side: 'front' },
  front_delts: { label: 'Front delts', side: 'front' },
  triceps: { label: 'Triceps', side: 'back' },
  glutes: { label: 'Glutes', side: 'back' },
  quads: { label: 'Quads', side: 'front' },
  hamstrings: { label: 'Hamstrings', side: 'back' },
  calves: { label: 'Calves', side: 'back' },
});

/** Relative muscle activation (0..1) per exercise, from EMG literature ballparks. */
export const EXERCISES = Object.freeze({
  pullup: {
    label: 'Pull-ups',
    activation: { lats: 1, biceps: 0.75, forearms: 0.65, traps: 0.5, rear_delts: 0.5, abs: 0.3, obliques: 0.2 },
  },
});

/** Faults change what gets worked (kipping shifts load to hips and core). */
export const FAULT_ACTIVATION = Object.freeze({
  kipping: { hip_flexors: 0.6, abs: 0.4 },
});

/** Suggestions for neglected muscles. */
export const FILL_THE_GAP = Object.freeze({
  chest: 'dips or push-ups',
  front_delts: 'dips or pike push-ups',
  triceps: 'dips or push-ups',
  quads: 'squats or lunges',
  glutes: 'squats or lunges',
  hamstrings: 'Nordic curls or hip hinges',
  calves: 'calf raises',
  abs: 'hanging leg raises',
  obliques: 'hanging windshield wipers',
  hip_flexors: 'L-sits',
});

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const emptyMap = () => Object.fromEntries(Object.keys(MUSCLES).map((m) => [m, 0]));

/** Training load a set put on each muscle: reps × activation, weighted by effort. */
export function setLoad(set, exercise = 'pullup') {
  const act = EXERCISES[exercise]?.activation ?? {};
  const load = emptyMap();
  const effort = 1 + (set.maxLoss ?? 0); // grinding reps count for more
  const reps = (set.reps ?? 0) + 0.5 * (set.noReps ?? 0);
  for (const [m, a] of Object.entries(act)) load[m] += reps * a * effort;
  for (const f of set.faults ?? []) {
    for (const [m, a] of Object.entries(FAULT_ACTIVATION[f] ?? {})) load[m] += a;
  }
  return load;
}

/**
 * Live intensity during a set (0..1 per muscle): builds with reps and fatigue,
 * and pulses while you're actually pulling.
 */
export function liveHeat({ reps = 0, loss = 0, pulling = 0, exercise = 'pullup' } = {}) {
  const act = EXERCISES[exercise]?.activation ?? {};
  const effort = clamp01(0.25 + 0.07 * reps + 0.6 * loss + 0.25 * pulling);
  const heat = emptyMap();
  for (const [m, a] of Object.entries(act)) heat[m] = clamp01(a * effort);
  return heat;
}

const DAY = 86400000;
const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);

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
    for (const set of s.sets ?? []) {
      const l = setLoad(set, s.exercise);
      for (const m in l) load[m] += l[m];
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

/** Heat (0..1) to a colour ramp: cold slate -> amber -> red. Returns [r,g,b] 0..1. */
export function heatColor(h) {
  const stops = [
    [0, [0.2, 0.24, 0.3]],
    [0.25, [0.22, 0.45, 0.75]],
    [0.55, [1.0, 0.76, 0.3]],
    [1, [1.0, 0.27, 0.27]],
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
