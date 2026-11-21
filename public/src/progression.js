// Personal-trainer logic on top of the rep logs: what to fix first, and when
// to move to an easier or harder version of an exercise.
import { getExercise } from './exercises.js';
import { infoFor } from './tracker.js';

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Sets with per-rep logs for one exercise, newest last. */
export function recentSets(sessions, exerciseId, n = 4) {
  return sessions
    .filter((s) => s.exercise === exerciseId)
    .flatMap((s) => (s.sets ?? []).filter((x) => x.log?.length))
    .slice(-n);
}

/** How often each fault happened across sets (severity ≥ 0.5 counts as happening). */
export function faultCounts(sets) {
  const counts = {};
  let reps = 0;
  for (const s of sets) {
    for (const r of s.log ?? []) {
      reps++;
      for (const [id, sev] of Object.entries(r.n ?? {})) if (sev >= 0.5) counts[id] = (counts[id] ?? 0) + 1;
    }
  }
  return { counts, reps };
}

/**
 * Coaching advice for an exercise from its recent sets:
 *   [{kind: 'fix'|'regress'|'progress'|'keep', title, text, exercise?}]
 */
export function progressionAdvice(sessions, exerciseId) {
  const ex = getExercise(exerciseId);
  const sets = recentSets(sessions, ex.id);
  if (!sets.length) return [];
  const info = infoFor(ex);
  const quality = Math.round(avg(sets.flatMap((s) => s.log.map((r) => r.q))));
  const best = Math.max(...sets.map((s) => s.reps));
  const { counts, reps } = faultCounts(sets);
  const out = [];

  const [worst, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? [];
  if (worst && n / reps >= 0.2) {
    const c = info[worst] ?? {};
    out.push({
      kind: 'fix',
      title: `Fix first: ${(c.show ?? worst).toLowerCase()}`,
      text: `${c.tip ?? c.say ?? ''} It happened on ${n} of your last ${reps} ${ex.kind === 'hold' ? 'seconds' : 'reps'}.`.trim(),
    });
  }
  if (sets.length >= 2 && quality < 65 && ex.easier) {
    const easier = getExercise(ex.easier);
    out.push({
      kind: 'regress',
      exercise: easier.id,
      title: `Switch to ${easier.name.toLowerCase()}s for now`,
      text: `Your form is averaging ${quality}%. ${easier.name}s train the same muscles at a level where every rep is clean, and you'll build the strength to come back.`,
    });
  } else if (quality >= 88 && best >= (ex.kind === 'hold' ? 60 : 12) && ex.harder) {
    const harder = getExercise(ex.harder);
    out.push({
      kind: 'progress',
      exercise: harder.id,
      title: `Ready for ${harder.name.toLowerCase()}s`,
      text: `${best} ${ex.kind === 'hold' ? 'seconds' : 'clean reps'} at ${quality}% quality. Time for a harder version.`,
    });
  } else if (quality >= 80) {
    out.push({ kind: 'keep', title: 'Form looks solid', text: `Averaging ${quality}% quality. Keep adding reps.` });
  }
  return out;
}
