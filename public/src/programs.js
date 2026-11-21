// Program library: complete training plans by category, so you can train the
// way you want without hiring a trainer. Each program has days; each day is a
// list of steps. A step is either a camera-tracked exercise (`ex`, from
// exercises.js) or a manual one (`manual`, e.g. running or a SkiErg) that you
// tick off yourself.
//
// Programming follows standard practice for each style:
//   calisthenics – progressions, strict form, 3 full-body days a week
//   bodybuilding – push/pull/legs, 8-12 reps near failure, ~10-20 hard sets per muscle per week
//   HYROX        – the 8 race stations between 1 km runs, plus station-specific strength
//   glutes       – hip thrust/bridge emphasis, hinges and single-leg work, 3x a week
//   beginner     – easy versions, short circuits, building the habit
import { getExercise } from './exercises.js';

export const CATEGORIES = Object.freeze({
  calisthenics: { label: 'Strict Calisthenics', blurb: 'Master your bodyweight. Perfect reps, real progressions, pull-ups to muscle-ups.' },
  bodybuilding: { label: 'Strict Bodybuilding', blurb: 'Build muscle with controlled, full-range reps and smart volume.' },
  hyrox: { label: 'HYROX', blurb: 'Train for the race: 8 km of running and 8 functional stations.' },
  glutes: { label: 'Glutes & Legs', blurb: 'Bigger, stronger glutes and legs with perfect hip extension.' },
  beginner: { label: 'Beginner & Fat Loss', blurb: 'Start today. Easy versions, short sessions, real progress.' },
});

const S = (ex, sets, reps, rest = 90, note = '') => ({ ex, sets, reps, rest, note });
const H = (ex, sets, seconds, rest = 60, note = '') => ({ ex, sets, reps: seconds, rest, note, hold: true });
const M = (manual, sets, reps, rest = 60, note = '') => ({ manual, sets, reps, rest, note });

export const PROGRAMS = Object.freeze([
  // ---------------- Strict calisthenics ----------------
  {
    id: 'cali-foundations', category: 'calisthenics', level: 'Beginner', name: 'Calisthenics Foundations', daysPerWeek: 3, weeks: 8,
    goal: 'Build the base: your first strict pull-ups, push-ups with perfect form, and a strong core.',
    days: [
      { name: 'Full body A', steps: [S('inverted_row', 3, 8, 90, 'Body in a straight line'), S('pushup', 3, 8, 90), S('squat', 3, 15, 60), S('hanging_knee_raise', 3, 8, 60), H('plank', 3, 30, 45)] },
      { name: 'Full body B', steps: [S('chinup', 3, 4, 120, 'Use the easier version if you get fewer than 3'), S('bench_dip', 3, 10, 90), S('lunge', 3, 10, 60, 'Per leg'), S('glute_bridge', 3, 15, 60), H('dead_hang', 3, 30, 60)] },
      { name: 'Full body C', steps: [S('pullup', 4, 3, 120, 'Strict: chin over bar, full hang'), S('pike_pushup', 3, 6, 90), S('squat', 3, 20, 60), S('situp', 3, 15, 45), H('wall_sit', 2, 45, 60)] },
    ],
  },
  {
    id: 'cali-muscle-up', category: 'calisthenics', level: 'Intermediate', name: 'Pull-up to Muscle-up', daysPerWeek: 3, weeks: 10,
    goal: 'Go from 8 strict pull-ups to your first muscle-up: explosive pulls, deep dips and transition work.',
    days: [
      { name: 'Pull power', steps: [S('pullup', 5, 5, 150, 'Explode up, chest to the bar'), M('Muscle-up negatives', 3, 2, 120, 'Start on top, lower slowly through the transition'), S('dip', 4, 8, 120), S('hanging_leg_raise', 3, 10, 60)] },
      { name: 'Volume', steps: [S('pullup', 4, 8, 120), S('chinup', 3, 8, 90), S('dip', 4, 12, 90), H('l_sit', 4, 15, 60)] },
      { name: 'Skill + legs', steps: [M('False-grip hangs', 3, '20 s', 60), S('pullup', 6, 3, 120, 'Fastest reps of the week'), S('pushup', 3, 20, 60), S('bulgarian_split_squat', 3, 10, 90, 'Per leg')] },
    ],
  },
  {
    id: 'cali-push', category: 'calisthenics', level: 'Intermediate', name: 'Push Strength', daysPerWeek: 2, weeks: 6,
    goal: 'Stronger chest, shoulders and triceps toward handstand push-ups.',
    days: [
      { name: 'Vertical push', steps: [S('pike_pushup', 5, 6, 120), S('dip', 4, 10, 90), S('pushup', 3, 15, 60), H('plank', 3, 45, 45)] },
      { name: 'Horizontal push', steps: [S('pushup', 5, 12, 90, '2 seconds down'), S('dip', 4, 8, 120), S('pike_pushup', 3, 8, 90), S('hanging_leg_raise', 3, 10, 60)] },
    ],
  },

  // ---------------- Strict bodybuilding ----------------
  {
    id: 'bb-ppl', category: 'bodybuilding', level: 'Intermediate', name: 'Push / Pull / Legs', daysPerWeek: 6, weeks: 12,
    goal: 'Classic hypertrophy split: every muscle twice a week, 8–12 strict reps, last reps hard.',
    days: [
      { name: 'Push', steps: [S('ohp', 4, 8, 120), S('dip', 3, 10, 90), S('pushup', 3, 12, 60, 'Slow negatives'), S('lateral_raise', 4, 12, 60, 'No swinging')] },
      { name: 'Pull', steps: [S('pullup', 4, 8, 120), S('bent_row', 4, 10, 90), S('curl', 3, 12, 60), S('hammer_curl', 3, 12, 60)] },
      { name: 'Legs', steps: [S('back_squat', 4, 8, 150), S('rdl', 4, 10, 120), S('bulgarian_split_squat', 3, 10, 90, 'Per leg'), S('calf_raise', 4, 15, 60), S('hanging_leg_raise', 3, 12, 60)] },
    ],
  },
  {
    id: 'bb-upper-lower', category: 'bodybuilding', level: 'Beginner', name: 'Upper / Lower', daysPerWeek: 4, weeks: 10,
    goal: 'Simple 4-day muscle builder. Learn the big lifts with perfect form.',
    days: [
      { name: 'Upper', steps: [S('bent_row', 4, 10, 90), S('ohp', 3, 10, 90), S('chinup', 3, 6, 120), S('pushup', 3, 12, 60), S('curl', 3, 12, 60)] },
      { name: 'Lower', steps: [S('back_squat', 4, 10, 120), S('rdl', 3, 10, 120), S('lunge', 3, 10, 90, 'Per leg'), S('calf_raise', 3, 15, 60), H('plank', 3, 40, 45)] },
    ],
  },

  // ---------------- HYROX ----------------
  {
    id: 'hyrox-prep', category: 'hyrox', level: 'All levels', name: 'HYROX Race Prep', daysPerWeek: 4, weeks: 12,
    goal: 'The race is 8 × 1 km runs, each followed by a station: SkiErg, sled push, sled pull, burpee broad jumps, row, farmers carry, sandbag lunges, wall balls.',
    days: [
      { name: 'Compromised running', steps: [M('Run', 4, '1 km', 0, 'Race pace'), S('burpee', 4, 10, 60), S('sandbag_lunge', 4, 12, 60), S('wall_ball', 4, 20, 60)] },
      { name: 'Station strength', steps: [M('Sled push', 4, '25 m', 90, 'Low hips, drive through the balls of your feet'), M('Sled pull', 4, '25 m', 90), S('deadlift', 4, 8, 120, 'Builds the farmers carry'), S('lunge', 3, 12, 60), H('dead_hang', 3, 45, 60, 'Grip for the carry')] },
      { name: 'Engine', steps: [M('SkiErg', 5, '500 m', 60), M('Row', 5, '500 m', 60), S('burpee', 3, 15, 60)] },
      { name: 'Race simulation', steps: [M('Run', 1, '1 km'), M('SkiErg', 1, '1000 m'), M('Run', 1, '1 km'), S('burpee', 1, 20, 0, 'Stand-in for burpee broad jumps'), M('Run', 1, '1 km'), S('sandbag_lunge', 1, 30, 0), M('Run', 1, '1 km'), S('wall_ball', 1, 50, 0, 'Full squat depth every rep or it doesn’t count')] },
    ],
  },
  {
    id: 'hyrox-stations', category: 'hyrox', level: 'Beginner', name: 'HYROX Stations Without Equipment', daysPerWeek: 3, weeks: 6,
    goal: 'No sled or SkiErg? Build the same muscles and engine at home or in a park.',
    days: [
      { name: 'Legs + lungs', steps: [S('squat', 4, 25, 60, 'Wall-ball stand-in'), S('lunge', 4, 20, 60, 'Sandbag-lunge stand-in'), S('burpee', 4, 10, 60), M('Run', 3, '400 m', 90)] },
      { name: 'Pull + grip', steps: [S('inverted_row', 4, 12, 60, 'Sled-pull stand-in'), H('dead_hang', 4, 40, 60), S('rdl', 4, 12, 60), S('jumping_jack', 3, 50, 45)] },
      { name: 'Push + core', steps: [S('pushup', 4, 15, 60), S('wall_ball', 3, 20, 60), H('plank', 3, 60, 45), S('burpee', 3, 12, 60)] },
    ],
  },

  // ---------------- Glutes & legs ----------------
  {
    id: 'glute-builder', category: 'glutes', level: 'All levels', name: 'Glute Builder', daysPerWeek: 3, weeks: 10,
    goal: 'Grow your glutes from every angle: full hip extension, a squeeze at the top, and single-leg work.',
    days: [
      { name: 'Thrust day', steps: [S('hip_thrust', 4, 12, 90, 'Pause 1 s at the top'), S('rdl', 3, 10, 90), S('bulgarian_split_squat', 3, 10, 90, 'Per leg, lean slightly forward'), S('glute_kickback', 3, 15, 45, 'Per leg')] },
      { name: 'Squat day', steps: [S('sumo_squat', 4, 12, 90), S('single_leg_bridge', 3, 12, 60, 'Per leg'), S('lunge', 3, 12, 60, 'Per leg'), H('wall_sit', 3, 45, 60)] },
      { name: 'Pump day', steps: [S('glute_bridge', 4, 20, 60, 'Squeeze every rep'), S('glute_kickback', 4, 15, 45), S('rdl', 3, 12, 90), S('calf_raise', 3, 20, 45)] },
    ],
  },
  {
    id: 'leg-strength', category: 'glutes', level: 'Intermediate', name: 'Leg Strength', daysPerWeek: 2, weeks: 8,
    goal: 'Stronger quads, hamstrings and glutes with deep, controlled reps.',
    days: [
      { name: 'Quads', steps: [S('back_squat', 5, 6, 150), S('bulgarian_split_squat', 3, 8, 90), H('wall_sit', 3, 60, 60), S('calf_raise', 4, 15, 45)] },
      { name: 'Posterior chain', steps: [S('deadlift', 5, 5, 150), S('rdl', 3, 10, 90), S('hip_thrust', 3, 12, 90), S('hanging_knee_raise', 3, 12, 60)] },
    ],
  },

  // ---------------- Beginner & fat loss ----------------
  {
    id: 'start-here', category: 'beginner', level: 'Beginner', name: 'Start Here', daysPerWeek: 3, weeks: 4,
    goal: 'Never trained before? 20 minutes, three times a week. Every exercise has an easier version.',
    days: [
      { name: 'Day 1', steps: [S('incline_pushup', 3, 10, 60), S('squat', 3, 12, 60), S('glute_bridge', 3, 12, 45), H('plank', 3, 20, 45)] },
      { name: 'Day 2', steps: [S('knee_pushup', 3, 8, 60), S('lunge', 2, 8, 60, 'Per leg'), H('dead_hang', 3, 15, 60), S('situp', 3, 10, 45)] },
      { name: 'Day 3', steps: [S('jumping_jack', 3, 30, 45), S('squat', 3, 15, 60), S('incline_pushup', 3, 12, 60), H('wall_sit', 3, 30, 45)] },
    ],
  },
  {
    id: 'fat-loss', category: 'beginner', level: 'Beginner–Intermediate', name: 'Fat Loss Circuits', daysPerWeek: 4, weeks: 8,
    goal: 'Burn calories and keep muscle: full-body circuits with short rests. Pair with a calorie deficit and daily walks.',
    days: [
      { name: 'Circuit A', steps: [S('squat', 3, 20, 30), S('pushup', 3, 10, 30), S('jumping_jack', 3, 40, 30), S('glute_bridge', 3, 15, 30), H('plank', 3, 30, 60)] },
      { name: 'Circuit B', steps: [S('lunge', 3, 12, 30), S('inverted_row', 3, 10, 30), S('burpee', 3, 8, 45), S('situp', 3, 15, 30), H('wall_sit', 3, 40, 60)] },
      { name: 'Walk / run', steps: [M('Brisk walk or easy run', 1, '30 min', 0, 'You should still be able to talk')] },
    ],
  },
]);

export const PROGRAMS_BY_ID = Object.freeze(Object.fromEntries(PROGRAMS.map((p) => [p.id, p])));

export function stepLabel(step) {
  if (step.label) return step.label;
  if (step.manual) return step.manual;
  return getExercise(step.ex).name;
}

/** "3 × 12" / "3 × 30 s" / "4 × 1 km". */
export function stepDose(step) {
  const reps = typeof step.reps === 'number' ? (step.hold ? `${step.reps} s` : String(step.reps)) : step.reps;
  return step.sets > 1 ? `${step.sets} × ${reps}` : reps;
}

/** Which day of a program to do next, given completed days. */
export function nextDayIndex(program, history = []) {
  const done = history.filter((h) => h.program === program.id);
  if (!done.length) return 0;
  return (done.at(-1).day + 1) % program.days.length;
}
