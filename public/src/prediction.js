// Muscle-up readiness and a predicted date for your first strict muscle-up.
//
// Common coaching benchmarks before a first strict muscle-up:
//   ~12 strict pull-ups, ~15 dips, explosive pulls to chest height,
//   and some transition practice (negatives / band-assisted).
// Readiness blends those. The date comes from how fast your pull-ups are
// improving (fitted from tracked sessions, or a typical rate until there's data).

export const TARGETS = Object.freeze({
  pullups: 12,
  dips: 15,
  pullHeight: 1.9, // shoulder rise in upper-arm lengths ≈ pulling to upper chest
});

const WEIGHTS = { strength: 0.4, dips: 0.2, height: 0.3, transition: 0.1 };
const DAY = 86400000;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY);

/** Best single set per session (oldest first), from tracked history. */
export function bestSets(sessions) {
  return sessions
    .filter((s) => s.sets?.length)
    .map((s) => ({ date: s.date, reps: Math.max(...s.sets.map((x) => x.reps)), rise: Math.max(0, ...s.sets.map((x) => x.maxRise ?? 0)) }));
}

/** Least-squares slope of reps over time, in reps per week (null if too little data). */
export function improvementRate(points) {
  if (points.length < 3) return null;
  const xs = points.map((p) => dayNumber(p.date) / 7);
  const ys = points.map((p) => p.reps);
  const mx = xs.reduce((a, b) => a + b) / xs.length;
  const my = ys.reduce((a, b) => a + b) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i] - my);
    den += (x - mx) ** 2;
  });
  if (den < 1) return null; // all on ~the same week
  return num / den;
}

/** Typical early progress when there's no history yet (reps/week). */
export function typicalRate(maxPullups) {
  if (maxPullups < 5) return 0.6;
  if (maxPullups < 10) return 0.45;
  return 0.3;
}

/**
 * @param {object} profile  {maxPullups?, maxDips?, chestToBar?, negatives?}
 * @param {Array} sessions  pull-up sessions from the store
 * @param {string} today    ISO date
 */
export function predictMuscleUp(profile = {}, sessions = [], today) {
  const tracked = bestSets(sessions);
  const recent = tracked.filter((p) => dayNumber(today) - dayNumber(p.date) <= 28);
  const trackedMax = recent.length ? Math.max(...recent.map((p) => p.reps)) : 0;
  const pullups = Math.max(profile.maxPullups ?? 0, trackedMax);
  const dipsKnown = Number.isFinite(profile.maxDips);
  const dips = dipsKnown ? profile.maxDips : Math.round(pullups * 1.4); // rough until entered
  const trackedRise = recent.length ? Math.max(...recent.map((p) => p.rise)) : 0;

  const components = {
    strength: clamp01(pullups / TARGETS.pullups),
    dips: clamp01(dips / TARGETS.dips),
    height: profile.chestToBar ? 1 : clamp01(Math.max(trackedRise / TARGETS.pullHeight, (pullups / TARGETS.pullups) * 0.8)),
    transition: profile.negatives ? 1 : 0.3,
  };
  const readiness = Object.entries(WEIGHTS).reduce((s, [k, w]) => s + w * components[k], 0);

  const fitted = improvementRate(tracked);
  const rate = Math.max(0.1, fitted ?? typicalRate(pullups));
  const dipRate = rate * 1.3;
  const weeksStrength = Math.max(0, (TARGETS.pullups - pullups) / rate);
  const weeksDips = Math.max(0, (TARGETS.dips - dips) / dipRate);
  const weeksTransition = profile.negatives ? 0 : 2;
  const weeks = Math.max(weeksStrength, weeksDips) + (readiness >= 0.999 ? 0 : weeksTransition);

  const spread = fitted === null ? 0.5 : tracked.length < 6 ? 0.35 : 0.2;
  const toDate = (w) => new Date(Date.parse(`${today}T12:00:00Z`) + Math.round(w * 7) * DAY).toISOString().slice(0, 10);
  const ready = readiness >= 0.95;

  return {
    pullups,
    dips,
    dipsAssumed: !dipsKnown,
    components,
    readiness,
    ready,
    rate,
    rateSource: fitted === null ? 'typical' : 'tracked',
    weeks: ready ? 0 : weeks,
    date: toDate(ready ? 0 : weeks),
    range: ready ? null : [toDate(weeks * (1 - spread)), toDate(weeks * (1 + spread))],
    plan: progressionPlan(components, { pullups, dips }),
  };
}

/** Weekly plan focused on the weakest areas (most important first). */
export function progressionPlan(components, { pullups, dips }) {
  const drills = {
    strength: {
      title: 'Build pull-up strength',
      why: `You're at ${pullups}/${TARGETS.pullups} strict pull-ups.`,
      work: ['Follow the coach\'s daily pull-up sets (3×/week)', 'Slow 5-second negatives: 3 × 3'],
    },
    height: {
      title: 'Pull higher and faster',
      why: 'A muscle-up needs an explosive pull to chest height.',
      work: ['Explosive chest-to-bar pull-ups: 5 × 3', 'High pulls, pausing with the bar at your chest: 3 × 3'],
    },
    dips: {
      title: 'Strengthen the push-out',
      why: `Dips: ${dips}/${TARGETS.dips}.`,
      work: ['Parallel-bar dips: 3 × max − 2', 'Straight-bar dips: 3 × 5'],
    },
    transition: {
      title: 'Practice the transition',
      why: 'The turnover over the bar is a skill. Practise it before you have the strength.',
      work: ['False-grip hangs: 3 × 20 s', 'Muscle-up negatives from the top: 3 × 2', 'Band-assisted muscle-ups: 3 × 3'],
    },
  };
  return Object.keys(drills)
    .filter((k) => components[k] < 1)
    .sort((a, b) => components[a] - components[b])
    .map((k) => ({ area: k, score: components[k], ...drills[k] }));
}
