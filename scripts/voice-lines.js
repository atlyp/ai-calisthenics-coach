// Every line the coach can say, built by calling the app's own speech code over
// every exercise, fault, style, count and program step. scripts/build-voices.js
// records each distinct piece (see public/src/speech.js) in the natural voices,
// and test/voice.test.js checks that the lines are all covered.
import { coachLine, FAULT_INFO, STYLES } from '../public/src/coach.js';
import { EXERCISE_LIST, getExercise } from '../public/src/exercises.js';
import { infoFor } from '../public/src/tracker.js';
import { sayRest } from '../public/src/workout.js';
import { PROGRAMS, stepLabel, stepDose } from '../public/src/programs.js';
import { segments } from '../public/src/speech.js';

export const MAX_REPS = 100; // rep counts recorded up to here
export const MAX_SECONDS = 180; // hold timers / targets recorded up to here

const range = (a, b, step = 1) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);
/** rng values that make `pick` return every item of arrays up to 12 long. */
const RNGS = range(0, 11).map((k) => () => (k + 0.5) / 12);

export function allLines() {
  const lines = new Set();
  const add = (s) => s && lines.add(s);
  const infos = [FAULT_INFO, ...EXERCISE_LIST.map((ex) => infoFor(ex))];
  const faultIds = (info) => Object.keys(info);

  for (const style of Object.keys(STYLES)) {
    for (const rng of RNGS) {
      const o = { style, rng };
      add(coachLine({ type: 'set-start' }, o)?.say);
      for (const n of range(1, MAX_REPS)) {
        add(coachLine({ type: 'rep', reps: n, rep: { quality: 100 } }, o)?.say);
        add(coachLine({ type: 'rep', reps: n, rep: { quality: 80 } }, o)?.say);
      }
      for (const info of infos) {
        for (const f of faultIds(info)) {
          add(coachLine({ type: 'rep', reps: 1, flagged: true, faults: [f] }, { ...o, info })?.say);
          add(coachLine({ type: 'no-rep', faults: [f] }, { ...o, info })?.say);
          add(coachLine({ type: 'no-rep', faults: [f] }, { ...o, info, hold: true })?.say);
        }
      }
      for (const n of range(0, MAX_REPS)) add(coachLine({ type: 'set-end', reps: n, noReps: 1 }, o)?.say);
      for (const n of range(0, MAX_SECONDS)) {
        add(coachLine({ type: 'set-end', reps: n, noReps: 1 }, { ...o, hold: true })?.say);
        add(coachLine({ type: 'rep', reps: n }, { ...o, hold: true })?.say);
      }
    }
  }

  // Workout (workout.js): targets, fatigue calls, rest + next set, rest over.
  for (const n of range(1, MAX_REPS)) {
    add(`Go. Target ${n}.`);
    add(`Rest is over. Next set: ${n}. Let's go!`);
    add(`Time's up. Next set: ${n}. You've got this.`);
    add(`then ${n}.`);
  }
  for (const n of range(1, MAX_SECONDS)) add(`Go. Target ${n} seconds.`);
  add("You're slowing down.");
  add("That's the set. Let go.");
  add('. End the set.');
  for (const sec of range(5, 600, 5)) add(`Rest ${sayRest(sec)},`);
  for (const note of [
    'Do a first set to find your level.',
    "That's enough for today. Your reps have dropped off. Recover and come back stronger.",
    'You stayed fast. Push for one more.',
    'Good set. Match it.',
    'You slowed down a lot. Take one off and keep the quality.',
  ])
    add(note);

  // Guided programs (app.js): step announcements, swaps, rests, finish.
  const steps = PROGRAMS.flatMap((p) => p.days.flatMap((d) => d.steps));
  for (const step of steps) {
    const dose = stepDose(step).replace('×', 'sets of').replace(/ s$/, ' seconds');
    add(`Let's go. ${stepLabel(step)}, ${dose}.`);
    add(`Next up: ${stepLabel(step)}, ${dose}.`);
    add(`Next: ${stepLabel(step)}.`);
  }
  for (const ex of EXERCISE_LIST) {
    add(`Your form is slipping. Let's switch to ${getExercise(ex.id).plural} so every rep counts.`);
    add(`Next: ${ex.name}.`);
  }
  for (const n of range(1, 10)) for (const k of range(1, n)) add(`Then set ${k} of ${n}.`);
  for (const sec of range(5, 600, 5)) add(`Rest ${sayRest(sec)}.`);
  for (const n of range(1, 60)) add(`Workout complete! ${n} ${n === 1 ? 'set' : 'sets'},`);
  for (const n of range(1, 180)) add(`${n} ${n === 1 ? 'minute' : 'minutes'},`);
  for (const q of range(0, 100)) add(`, ${q} percent quality.`);
  add('Great work.');

  // Settings "Test voice" samples.
  add("Let's go! 1. 2. 3, nice. Hips up, squeeze your glutes. Boom. 8 reps.");
  add('Ready when you are. 1. 2. 3. Hips up. Set done. 8 reps.');
  add('1. 2. 3. No rep. 8 reps.');
  return lines;
}

/** Distinct pieces to record: key -> text as first seen (keeps its punctuation). */
export function allPieces() {
  const pieces = new Map();
  for (const line of allLines()) for (const s of segments(line)) if (!pieces.has(s.key)) pieces.set(s.key, s.text);
  return pieces;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/').replace(/^([A-Z]):/, '/$1:')}` || process.argv[1]?.endsWith('voice-lines.js')) {
  const pieces = allPieces();
  console.log(`${allLines().size} lines, ${pieces.size} pieces to record`);
  if (process.argv.includes('--list')) for (const [k, t] of pieces) console.log(`${k}\t${t}`);
}
