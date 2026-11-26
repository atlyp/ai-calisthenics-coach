// The exercise library behind Train: filters, search and the how-to card for every
// exercise. `camera` = the id of the camera-tracked exercise (exercises.js), when the
// rep counter can count it. `easier`/`harder` point at other ids in this list.
//
// body:  push | pull | legs | core | full
// level: 1 beginner, 2 intermediate, 3 advanced
// equip: none | bar | rings | dip | gym   (what you need at minimum)
// goals: strength | muscle | fatloss | skills

const E = (id, name, body, level, equip, goals, unit, dose, how, mistakes, easier, harder, camera = null, impact = []) => ({
  id, name, body, level, equip, goals, unit, dose, how, mistakes, easier, harder, camera, impact,
});

export const LIBRARY = [
  // ---- Pull ------------------------------------------------------------------------
  E('dead_hang', 'Dead hang', 'pull', 1, 'bar', ['strength', 'skills'], 'secs', 30,
    'Hang from the bar with straight arms, shoulders active (pulled slightly down), legs together.',
    ['Shrugging the shoulders up to the ears', 'Swinging the legs'], null, 'scap_pull', 'dead_hang'),
  E('scap_pull', 'Scapular pull', 'pull', 1, 'bar', ['strength', 'skills'], 'reps', 10,
    'From a dead hang, keep the arms straight and pull your shoulder blades down and together so your body rises a few centimetres.',
    ['Bending the elbows', 'Rushing: pause one second at the top'], 'dead_hang', 'negative_pullup'),
  E('inverted_row', 'Inverted row', 'pull', 1, 'bar', ['strength', 'muscle'], 'reps', 10,
    'Lie under a low bar, body straight, heels on the floor. Pull your chest to the bar, then lower slowly.',
    ['Hips sagging', 'Not touching the bar with the chest'], 'scap_pull', 'pullup', 'inverted_row'),
  E('negative_pullup', 'Negative pull-up', 'pull', 1, 'bar', ['strength', 'skills'], 'reps', 5,
    'Jump or step up so your chin is over the bar, then lower yourself as slowly as you can (aim for 5 seconds).',
    ['Dropping the last half', 'Kicking the legs'], 'scap_pull', 'pullup'),
  E('chinup', 'Chin-up', 'pull', 2, 'bar', ['strength', 'muscle'], 'reps', 6,
    'Palms facing you, hands shoulder-width. Pull until your chin clears the bar, lower all the way.',
    ['Half reps', 'Kipping with the legs'], 'negative_pullup', 'pullup', 'chinup'),
  E('pullup', 'Pull-up', 'pull', 2, 'bar', ['strength', 'muscle', 'skills'], 'reps', 6,
    'Palms facing away, slightly wider than shoulders. Start from straight arms, pull your chin over the bar, lower under control.',
    ['Not straightening the arms at the bottom', 'Chin not clearing the bar', 'Kipping'], 'negative_pullup', 'chest_to_bar', 'pullup'),
  E('chest_to_bar', 'Chest-to-bar pull-up', 'pull', 3, 'bar', ['strength', 'skills'], 'reps', 5,
    'An explosive pull-up where your chest touches the bar: lean back slightly and pull your elbows down and back.',
    ['Kipping to get height', 'Losing a hollow body position'], 'pullup', 'muscle_up', 'pullup'),
  E('muscle_up', 'Muscle-up', 'pull', 3, 'bar', ['skills', 'strength'], 'reps', 3,
    'Explosive pull to the chest, rotate the wrists over the bar, lean forward and press up to a straight-arm support.',
    ['Chicken-winging one arm over', 'Too slow a pull: you need height first'], 'chest_to_bar', null),
  E('tuck_front_lever', 'Tuck front lever', 'pull', 2, 'bar', ['skills', 'strength'], 'secs', 10,
    'Hang, pull the shoulder blades down, and raise your hips until your back is level with the floor, knees tucked to the chest.',
    ['Bent arms', 'Hips below the shoulders'], 'scap_pull', 'adv_tuck_front_lever'),
  E('adv_tuck_front_lever', 'Advanced tuck front lever', 'pull', 3, 'bar', ['skills', 'strength'], 'secs', 8,
    'Like the tuck front lever, but with a flat back and the hips opened so the thighs are at 90° to the body.',
    ['Rounding the back', 'Bending the arms'], 'tuck_front_lever', 'front_lever'),
  E('front_lever', 'Front lever', 'pull', 3, 'bar', ['skills'], 'secs', 5,
    'Straight body held horizontal under the bar with straight arms.',
    ['Piking at the hips', 'Bent arms'], 'adv_tuck_front_lever', null),
  E('bent_row', 'Bent-over row', 'pull', 1, 'gym', ['muscle', 'strength'], 'reps', 10,
    'Hinge forward with a flat back, pull the weight to your lower ribs, lower slowly.',
    ['Rounding the back', 'Jerking the weight up'], null, null, 'bent_row'),
  E('curl', 'Biceps curl', 'pull', 1, 'gym', ['muscle'], 'reps', 12,
    'Elbows pinned to your sides, curl the weights up, lower slowly.',
    ['Swinging the body', 'Elbows drifting forward'], null, null, 'curl'),

  // ---- Push ------------------------------------------------------------------------
  E('incline_pushup', 'Incline push-up', 'push', 1, 'none', ['strength', 'fatloss'], 'reps', 12,
    'Hands on a bench or wall, body straight. Lower your chest to the edge, push back up.',
    ['Hips sagging', 'Flaring elbows to 90°'], 'wall_pushup', 'knee_pushup', 'incline_pushup', ['wrist']),
  E('wall_pushup', 'Wall push-up', 'push', 1, 'none', ['strength'], 'reps', 15,
    'Hands on a wall at chest height, step back, lower your chest to the wall and push away.',
    ['Not keeping the body straight'], null, 'incline_pushup'),
  E('knee_pushup', 'Knee push-up', 'push', 1, 'none', ['strength', 'muscle'], 'reps', 12,
    'Knees on the floor, straight line from knees to head. Chest to the floor, push up.',
    ['Hips piking up', 'Half reps'], 'incline_pushup', 'pushup', 'knee_pushup', ['wrist']),
  E('pushup', 'Push-up', 'push', 1, 'none', ['strength', 'muscle', 'fatloss'], 'reps', 10,
    'Hands under shoulders, body straight like a plank. Lower until your chest nearly touches, press up.',
    ['Hips sagging', 'Not going low enough', 'Elbows flared straight out'], 'knee_pushup', 'diamond_pushup', 'pushup', ['wrist']),
  E('diamond_pushup', 'Diamond push-up', 'push', 2, 'none', ['muscle', 'strength'], 'reps', 8,
    'Hands together under your chest, thumbs and index fingers making a diamond. Elbows stay close.',
    ['Elbows flaring', 'Short range'], 'pushup', 'archer_pushup', null, ['wrist']),
  E('archer_pushup', 'Archer push-up', 'push', 3, 'none', ['strength', 'skills'], 'reps', 5,
    'Wide hands. Lower toward one hand while the other arm straightens out to the side. Alternate.',
    ['Bending the straight arm', 'Twisting the hips'], 'diamond_pushup', 'one_arm_pushup', null, ['wrist']),
  E('one_arm_pushup', 'One-arm push-up', 'push', 3, 'none', ['skills', 'strength'], 'reps', 3,
    'Feet wide, one hand under the chest, body tight. Lower and press with one arm.',
    ['Rotating the body open', 'Hips sagging'], 'archer_pushup', null, null, ['wrist']),
  E('pike_pushup', 'Pike push-up', 'push', 2, 'none', ['strength', 'skills'], 'reps', 8,
    'Hips high in an upside-down V. Bend the elbows to bring the top of your head toward the floor, press back up.',
    ['Hips dropping', 'Elbows flaring wide'], 'pushup', 'elevated_pike_pushup', 'pike_pushup', ['wrist', 'shoulder']),
  E('elevated_pike_pushup', 'Feet-elevated pike push-up', 'push', 2, 'none', ['strength', 'skills'], 'reps', 6,
    'Pike push-up with your feet on a bench or box so your body is more upside down.',
    ['Arching the back', 'Head going in front of the hands'], 'pike_pushup', 'wall_handstand', null, ['wrist', 'shoulder']),
  E('wall_handstand', 'Wall handstand hold', 'push', 2, 'none', ['skills'], 'secs', 30,
    'Kick up (or walk up) with your back or chest to a wall. Arms locked, push the floor away, squeeze the legs.',
    ['Banana back', 'Bent elbows'], 'elevated_pike_pushup', 'freestanding_handstand', null, ['wrist', 'shoulder']),
  E('freestanding_handstand', 'Freestanding handstand', 'push', 3, 'none', ['skills'], 'secs', 15,
    'Kick up away from the wall and balance using your fingers. Bail by turning out to the side.',
    ['Looking at the floor too far forward', 'Overarching'], 'wall_handstand', 'handstand_pushup', null, ['wrist', 'shoulder']),
  E('handstand_pushup', 'Handstand push-up (wall)', 'push', 3, 'none', ['skills', 'strength'], 'reps', 3,
    'In a wall handstand, lower your head to the floor (on a cushion) and press back up.',
    ['Head landing in front of the hands', 'Kipping with the legs'], 'wall_handstand', null, null, ['wrist', 'shoulder', 'neck']),
  E('bench_dip', 'Bench dip', 'push', 1, 'none', ['strength', 'muscle'], 'reps', 12,
    'Hands on a bench behind you, legs out. Bend the elbows to 90°, press back up.',
    ['Shoulders rolling forward', 'Going too deep'], null, 'support_hold', 'bench_dip', ['shoulder']),
  E('support_hold', 'Dip support hold', 'push', 1, 'dip', ['strength', 'skills'], 'secs', 20,
    'On parallel bars with straight arms, shoulders pushed down, body still.',
    ['Shrugging', 'Bent elbows'], 'bench_dip', 'negative_dip', null, ['shoulder']),
  E('negative_dip', 'Negative dip', 'push', 1, 'dip', ['strength'], 'reps', 5,
    'From the top of a dip, lower yourself slowly (4-5 seconds) until the shoulders are just below the elbows.',
    ['Dropping fast at the bottom'], 'support_hold', 'dip', null, ['shoulder']),
  E('dip', 'Dip', 'push', 2, 'dip', ['strength', 'muscle'], 'reps', 8,
    'Straight-arm support on parallel bars, lower until your shoulders are just below the elbows, press up.',
    ['Half reps', 'Shoulders shrugging up'], 'negative_dip', 'straight_bar_dip', 'dip', ['shoulder']),
  E('straight_bar_dip', 'Straight bar dip', 'push', 3, 'bar', ['strength', 'skills'], 'reps', 6,
    'On top of a single bar, lean slightly forward and dip until the bar touches your lower chest, press up.',
    ['Leaning back', 'Elbows flaring'], 'dip', 'weighted_dip', null, ['shoulder']),
  E('weighted_dip', 'Weighted dip', 'push', 3, 'dip', ['strength', 'muscle'], 'reps', 5,
    'A full dip wearing a backpack or belt with extra weight.',
    ['Losing depth as the weight goes up'], 'straight_bar_dip', null, null, ['shoulder']),
  E('ohp', 'Overhead press', 'push', 2, 'gym', ['muscle', 'strength'], 'reps', 8,
    'Press the weight from your shoulders to straight arms overhead, ribs down.',
    ['Leaning back', 'Pressing forward instead of up'], null, null, 'ohp', ['shoulder']),
  E('lateral_raise', 'Lateral raise', 'push', 1, 'gym', ['muscle'], 'reps', 12,
    'Raise light weights out to the sides to shoulder height, lower slowly.',
    ['Swinging', 'Shrugging'], null, null, 'lateral_raise', ['shoulder']),

  // ---- Legs ------------------------------------------------------------------------
  E('squat', 'Squat', 'legs', 1, 'none', ['strength', 'muscle', 'fatloss'], 'reps', 15,
    'Feet shoulder-width, sit back and down until thighs are parallel, knees over toes, stand up.',
    ['Knees caving in', 'Heels lifting', 'Not going deep enough'], 'box_squat', 'bulgarian_split_squat', 'squat', ['knee']),
  E('box_squat', 'Box squat', 'legs', 1, 'none', ['strength'], 'reps', 12,
    'Squat down to tap a chair or box behind you, then stand up.',
    ['Dropping onto the box'], null, 'squat', null, ['knee']),
  E('lunge', 'Lunge', 'legs', 1, 'none', ['strength', 'muscle', 'fatloss'], 'reps', 10,
    'Step forward, lower until both knees are at 90°, push back up. Alternate legs.',
    ['Front knee caving in', 'Leaning forward'], 'box_squat', 'bulgarian_split_squat', 'lunge', ['knee']),
  E('bulgarian_split_squat', 'Bulgarian split squat', 'legs', 2, 'none', ['strength', 'muscle'], 'reps', 8,
    'Back foot on a bench, lower straight down on the front leg until the back knee nearly touches the floor.',
    ['Front heel lifting', 'Torso collapsing forward'], 'lunge', 'shrimp_squat', 'bulgarian_split_squat', ['knee']),
  E('assisted_pistol', 'Assisted pistol squat', 'legs', 2, 'none', ['skills', 'strength'], 'reps', 6,
    'Hold a pole or door frame and squat on one leg, the other leg straight out in front.',
    ['Heel lifting', 'Knee caving in'], 'bulgarian_split_squat', 'box_pistol', null, ['knee']),
  E('box_pistol', 'Box pistol squat', 'legs', 2, 'none', ['skills', 'strength'], 'reps', 5,
    'One-leg squat down to a box or bench, then stand back up without help.',
    ['Plopping onto the box'], 'assisted_pistol', 'pistol_squat', null, ['knee']),
  E('pistol_squat', 'Pistol squat', 'legs', 3, 'none', ['skills', 'strength'], 'reps', 5,
    'Full one-leg squat to the bottom with the other leg held straight out, then stand up.',
    ['Losing balance backward: reach the arms forward', 'Knee caving in'], 'box_pistol', 'shrimp_squat', null, ['knee']),
  E('shrimp_squat', 'Shrimp squat', 'legs', 3, 'none', ['skills', 'strength'], 'reps', 5,
    'Hold your back foot behind you and squat on one leg until the back knee touches the floor.',
    ['Leaning too far forward'], 'bulgarian_split_squat', null, null, ['knee']),
  E('glute_bridge', 'Glute bridge', 'legs', 1, 'none', ['muscle', 'strength'], 'reps', 15,
    'Lie on your back, feet flat, push your hips up until knees, hips and shoulders line up. Squeeze, lower.',
    ['Arching the lower back', 'Not squeezing at the top'], null, 'single_leg_bridge', 'glute_bridge'),
  E('single_leg_bridge', 'Single-leg bridge', 'legs', 2, 'none', ['muscle'], 'reps', 10,
    'A glute bridge with one foot on the floor and the other leg straight up.',
    ['Hips tilting to one side'], 'glute_bridge', 'hip_thrust', 'single_leg_bridge'),
  E('hip_thrust', 'Hip thrust', 'legs', 2, 'none', ['muscle', 'strength'], 'reps', 12,
    'Upper back on a bench, feet flat, drive the hips up to full lockout, squeeze, lower.',
    ['Overarching', 'Feet too far forward'], 'glute_bridge', null, 'hip_thrust'),
  E('calf_raise', 'Calf raise', 'legs', 1, 'none', ['muscle'], 'reps', 20,
    'Rise onto your toes as high as you can, pause, lower slowly.',
    ['Bouncing'], null, null, 'calf_raise'),
  E('rdl', 'Romanian deadlift', 'legs', 2, 'gym', ['muscle', 'strength'], 'reps', 10,
    'Soft knees, push the hips back with a flat back until you feel the hamstrings stretch, stand up.',
    ['Rounding the back', 'Squatting instead of hinging'], 'glute_bridge', null, 'rdl', ['back']),
  E('wall_sit', 'Wall sit', 'legs', 1, 'none', ['strength'], 'secs', 40,
    'Back flat on a wall, slide down until your thighs are parallel to the floor and hold.',
    ['Hips higher than the knees'], null, 'squat', 'wall_sit', ['knee']),
  E('jump_squat', 'Jump squat', 'legs', 2, 'none', ['fatloss', 'strength'], 'reps', 12,
    'Squat down and jump as high as you can, land softly and go straight into the next rep.',
    ['Landing stiff-legged'], 'squat', null, null, ['knee', 'impact']),

  // ---- Core ------------------------------------------------------------------------
  E('plank', 'Plank', 'core', 1, 'none', ['strength', 'fatloss'], 'secs', 40,
    'Forearms on the floor, body in a straight line from head to heels, squeeze the glutes.',
    ['Hips sagging', 'Hips too high'], null, 'hollow_hold', 'plank'),
  E('hollow_hold', 'Hollow body hold', 'core', 1, 'none', ['skills', 'strength'], 'secs', 30,
    'On your back, press your lower back into the floor, lift shoulders and legs a few centimetres, arms overhead.',
    ['Lower back lifting off the floor'], 'plank', 'tuck_l_sit'),
  E('situp', 'Sit-up', 'core', 1, 'none', ['fatloss'], 'reps', 15,
    'Knees bent, curl up until your chest reaches your knees, lower with control.',
    ['Pulling on the neck'], null, null, 'situp', ['back']),
  E('hanging_knee_raise', 'Hanging knee raise', 'core', 1, 'bar', ['strength', 'skills'], 'reps', 10,
    'Hang from the bar and bring your knees up to your chest without swinging.',
    ['Swinging', 'Dropping the legs fast'], null, 'hanging_leg_raise', 'hanging_knee_raise'),
  E('hanging_leg_raise', 'Hanging leg raise', 'core', 2, 'bar', ['strength', 'skills'], 'reps', 8,
    'Hang with straight legs and raise them until they are level with your hips or higher.',
    ['Bending the knees', 'Swinging'], 'hanging_knee_raise', 'toes_to_bar', 'hanging_leg_raise'),
  E('toes_to_bar', 'Toes to bar', 'core', 3, 'bar', ['skills', 'strength'], 'reps', 6,
    'From a hang, lift straight legs all the way up until your toes touch the bar.',
    ['Kipping'], 'hanging_leg_raise', null),
  E('tuck_l_sit', 'Tuck L-sit', 'core', 1, 'none', ['skills', 'strength'], 'secs', 15,
    'Hands on the floor or parallettes beside your hips, press down and lift your hips and tucked knees.',
    ['Shoulders shrugging', 'Bent elbows'], 'hollow_hold', 'one_leg_l_sit', null, ['wrist']),
  E('one_leg_l_sit', 'One-leg L-sit', 'core', 2, 'none', ['skills'], 'secs', 10,
    'Like the tuck L-sit with one leg straight out in front. Swap legs each set.',
    ['Straight leg dropping'], 'tuck_l_sit', 'l_sit', null, ['wrist']),
  E('l_sit', 'L-sit', 'core', 2, 'none', ['skills', 'strength'], 'secs', 10,
    'Support yourself on straight arms with both legs straight out in front, level with the hips.',
    ['Legs dropping', 'Rounded shoulders'], 'one_leg_l_sit', 'v_sit', 'l_sit', ['wrist']),
  E('v_sit', 'V-sit', 'core', 3, 'none', ['skills'], 'secs', 5,
    'From an L-sit, lean back and lift the legs higher into a V.',
    ['Bending the knees'], 'l_sit', null, null, ['wrist']),

  // ---- Full body / conditioning -------------------------------------------------------
  E('burpee', 'Burpee', 'full', 2, 'none', ['fatloss'], 'reps', 10,
    'Squat, jump the feet back to a plank, push-up, jump the feet in, jump up.',
    ['Sagging hips in the plank'], 'squat_thrust', null, 'burpee', ['knee', 'impact', 'wrist']),
  E('squat_thrust', 'Squat thrust', 'full', 1, 'none', ['fatloss'], 'reps', 12,
    'Hands down, step or jump the feet back to a plank and back in, stand up.',
    ['Rushing and losing the plank'], null, 'burpee', null, ['wrist']),
  E('jumping_jack', 'Jumping jacks', 'full', 1, 'none', ['fatloss'], 'reps', 40,
    'Jump the feet out while raising the arms overhead, jump back in.',
    ['Landing on the heels'], 'step_jack', null, 'jumping_jack', ['impact']),
  E('step_jack', 'Step jacks (low impact)', 'full', 1, 'none', ['fatloss'], 'reps', 40,
    'Step one foot out to the side as the arms go up, step back in, alternate. No jumping.',
    ['Rushing'], null, 'jumping_jack'),
  E('mountain_climber', 'Mountain climbers', 'full', 1, 'none', ['fatloss'], 'secs', 30,
    'From a push-up position, drive the knees to the chest one at a time, fast.',
    ['Hips bouncing up'], null, null, null, ['wrist']),
  E('brisk_walk', 'Brisk walk / incline walk', 'full', 1, 'none', ['fatloss'], 'mins', 20,
    'Low-impact cardio: walk fast enough that talking takes effort. Treadmill incline works too.',
    [], null, null),
  E('cycling', 'Cycling (bike or stationary)', 'full', 1, 'gym', ['fatloss'], 'mins', 20,
    'Joint-friendly cardio at a steady, conversational pace.',
    [], null, null),
];

export const BY_ID = Object.fromEntries(LIBRARY.map((e) => [e.id, e]));

export const FILTERS = {
  goal: [['strength', 'Strength'], ['muscle', 'Muscle'], ['fatloss', 'Fat loss'], ['skills', 'Skills']],
  body: [['push', 'Push'], ['pull', 'Pull'], ['legs', 'Legs'], ['core', 'Core'], ['full', 'Full body']],
  level: [[1, 'Beginner'], [2, 'Intermediate'], [3, 'Advanced']],
  equip: [['none', 'None'], ['bar', 'Bar'], ['rings', 'Rings'], ['dip', 'Dip bars'], ['gym', 'Full gym']],
  time: [[10, '10 min'], [20, '20 min'], [30, '30 min'], [45, '45 min']],
};

/** What equipment a user with `have` can use. 'gym' includes everything; rings work as a bar. */
export function canUse(ex, have = ['none']) {
  if (ex.equip === 'none') return true;
  if (have.includes('gym')) return true;
  if (ex.equip === 'bar') return have.includes('bar') || have.includes('rings');
  if (ex.equip === 'dip') return have.includes('dip') || have.includes('rings');
  return have.includes(ex.equip);
}

/** Injuries -> movement types to avoid (matched against each exercise's `impact` list). */
export const INJURIES = {
  knee: 'Bad knee',
  shoulder: 'Shoulder',
  wrist: 'Wrist',
  back: 'Lower back',
  neck: 'Neck',
  impact: 'No jumping / running',
};

export function safeFor(ex, injuries = []) {
  return !ex.impact.some((i) => injuries.includes(i) || (i === 'impact' && injuries.includes('knee')));
}

/** The safe version of an exercise for these injuries: walks down the "easier" chain. */
export function safeVersion(ex, injuries = []) {
  let cur = ex;
  for (let i = 0; i < 6 && cur && !safeFor(cur, injuries); i++) cur = BY_ID[cur.easier];
  return cur && safeFor(cur, injuries) ? cur : null;
}

/** Filter + search the library. */
export function search(q = '', { goal, body, level, equip, injuries = [] } = {}) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return LIBRARY.filter(
    (e) =>
      (!goal || e.goals.includes(goal)) &&
      (!body || e.body === body) &&
      (!level || e.level === Number(level)) &&
      (!equip || canUse(e, [equip])) &&
      safeFor(e, injuries) &&
      words.every((w) => `${e.name} ${e.body} ${e.goals.join(' ')}`.toLowerCase().includes(w)),
  );
}

export const doseText = (ex, n = ex.dose) => (ex.unit === 'secs' ? `${n}s` : ex.unit === 'mins' ? `${n} min` : `${n} reps`);
