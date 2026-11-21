// Maps free-text exercise names (from the AI workout builder) to exercises the
// camera rep counter can track. Shared by the server and the browser.

// Checked in order: more specific names first.
const RULES = [
  [/muscle[- ]?up/i, null],
  [/scap(ular)?/i, null],
  [/negative/i, null],
  [/side plank/i, null],
  [/archer|one[- ]arm|typewriter|clap/i, null],
  [/chin[- ]?ups?/i, 'chinup'],
  [/pull[- ]?ups?/i, 'pullup'],
  [/(inverted|australian|bodyweight|table) rows?/i, 'inverted_row'],
  [/bent[- ]?over rows?/i, 'bent_row'],
  [/pike push[- ]?ups?/i, 'pike_pushup'],
  [/(incline|wall|bench|elevated) push[- ]?ups?/i, 'incline_pushup'],
  [/knee push[- ]?ups?/i, 'knee_pushup'],
  [/push[- ]?ups?|press[- ]?ups?/i, 'pushup'],
  [/(bench|chair|step|ledge|box) dips?/i, 'bench_dip'],
  [/dips?\b/i, 'dip'],
  [/(bulgarian|rear[- ]foot[- ]elevated|split) squats?/i, 'bulgarian_split_squat'],
  [/sumo squats?/i, 'sumo_squat'],
  [/wall sits?/i, 'wall_sit'],
  [/jump squats?/i, null],
  [/squats?/i, 'squat'],
  [/lunges?/i, 'lunge'],
  [/single[- ]leg (glute )?bridges?/i, 'single_leg_bridge'],
  [/hip thrusts?/i, 'hip_thrust'],
  [/glute bridges?|hip bridges?/i, 'glute_bridge'],
  [/kickbacks?|donkey kicks?/i, 'glute_kickback'],
  [/romanian deadlifts?|\brdls?\b|single[- ]leg deadlift/i, 'rdl'],
  [/hanging knee raises?|knee tucks?/i, 'hanging_knee_raise'],
  [/hanging leg raises?|toes[- ]to[- ]bar/i, 'hanging_leg_raise'],
  [/sit[- ]?ups?/i, 'situp'],
  [/burpees?/i, 'burpee'],
  [/jumping jacks?|star jumps?/i, 'jumping_jack'],
  [/planks?/i, 'plank'],
  [/l[- ]sits?/i, 'l_sit'],
  [/dead hangs?|hangs?\b/i, 'dead_hang'],
  [/calf raises?/i, 'calf_raise'],
];

/** Exercise id the camera can count for this name, or null. */
export function matchExercise(name = '') {
  for (const [re, id] of RULES) if (re.test(name)) return id;
  return null;
}

/** Plain list for prompts: what the camera can count. */
export const TRACKABLE_NAMES = [
  'pull-ups', 'chin-ups', 'inverted rows', 'push-ups', 'incline push-ups', 'knee push-ups', 'pike push-ups',
  'dips', 'bench dips', 'squats', 'sumo squats', 'Bulgarian split squats', 'lunges', 'glute bridges',
  'single-leg glute bridges', 'hip thrusts', 'glute kickbacks', 'Romanian deadlifts', 'hanging knee raises',
  'hanging leg raises', 'sit-ups', 'burpees', 'jumping jacks', 'planks', 'wall sits', 'L-sits', 'dead hangs', 'calf raises',
];
