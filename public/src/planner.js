// Adaptive programming: what to do next set, and what to do next session,
// based on how many reps you got and how much you slowed down.

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const roundTo = (x, step) => Math.round(x / step) * step;

/**
 * @param {Array<{reps: number, maxLoss: number, endedBy?: string|null}>} sets  today's sets so far
 * @returns {{done: boolean, targetReps: number, restSec: number, note: string}}
 */
export function nextSet(sets) {
  if (!sets.length) return { done: false, targetReps: 0, restSec: 0, note: 'Do a first set to find your level.' };
  const first = sets[0];
  const last = sets.at(-1);
  const best = Math.max(...sets.map((s) => s.reps));

  // Session is done when output has dropped off a cliff or volume is plenty.
  if (sets.length >= 6 || (sets.length >= 2 && last.reps <= Math.max(1, Math.floor(first.reps * 0.5)))) {
    return { done: true, targetReps: 0, restSec: 0, note: "That's enough for today. Your reps have dropped off. Recover and come back stronger." };
  }

  const loss = last.maxLoss ?? 0;
  let restSec = roundTo(clamp(90 + loss * 300, 90, 240), 15);
  if (last.endedBy === 'failure') restSec = Math.min(240, restSec + 30);

  let targetReps;
  let note;
  if (loss < 0.2 && last.endedBy !== 'failure') {
    targetReps = last.reps + 1;
    note = 'You stayed fast. Push for one more.';
  } else if (loss < 0.35 && last.endedBy !== 'failure') {
    targetReps = last.reps;
    note = 'Good set. Match it.';
  } else {
    targetReps = Math.max(1, last.reps - 1);
    note = 'You slowed down a lot. Take one off and keep the quality.';
  }
  return { done: false, targetReps: Math.min(targetReps, best + 1), restSec, note };
}

/** How tired the session made you: 0 (barely) .. 1 (wrecked). */
export function sessionFatigue(sets) {
  if (!sets.length) return 0;
  const first = sets[0].reps || 1;
  const drop = clamp(1 - sets.at(-1).reps / first, 0, 1);
  const meanLoss = sets.reduce((s, x) => s + (x.maxLoss ?? 0), 0) / sets.length;
  return clamp(0.6 * drop + 0.4 * meanLoss, 0, 1);
}

const DAY = 86400000;
const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);

/**
 * Plan the next workout from history.
 * @param {Array<{date: string, sets: Array}>} sessions  oldest first, ISO dates
 * @param {string} today ISO date (YYYY-MM-DD) the plan is for
 * @returns {{kind: 'test'|'rest'|'light'|'maintain'|'progress', sets: number[], fatigue: number, note: string}}
 */
export function planNextWorkout(sessions, today) {
  const trained = sessions.filter((s) => s.sets?.length);
  if (!trained.length) {
    return { kind: 'test', sets: [], fatigue: 0, note: 'Test day: do one set of as many strict pull-ups as you can, then follow the coach.' };
  }
  const last = trained.at(-1);
  const fatigue = sessionFatigue(last.sets);
  const best = Math.max(...last.sets.map((s) => s.reps));
  const gapDays = dayNumber(today) - dayNumber(last.date);
  const back2back = gapDays <= 1 && trained.length >= 2 && dayNumber(last.date) - dayNumber(trained.at(-2).date) <= 1;

  if (gapDays <= 1 && (fatigue >= 0.55 || back2back)) {
    return { kind: 'rest', sets: [], fatigue, note: 'Rest day. You pushed hard recently. Pulling muscles grow while you recover.' };
  }
  if (fatigue >= 0.45) {
    const reps = Math.max(1, Math.round(best * 0.5));
    return { kind: 'light', sets: [reps, reps, reps], fatigue, note: 'Light day: crisp, fast reps, nowhere near failure.' };
  }
  if (fatigue >= 0.25) {
    const reps = Math.max(1, Math.round(best * 0.7));
    return { kind: 'maintain', sets: [reps, reps, reps, reps], fatigue, note: 'Same volume as last time. Make every rep strict.' };
  }
  const reps = Math.max(1, Math.round(best * 0.8) + 1);
  return { kind: 'progress', sets: [reps, reps, reps, Math.max(1, reps - 1)], fatigue, note: 'You recovered well. Time to add volume.' };
}
