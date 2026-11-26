// Lifetime "account" stats: time trained, calories, muscle built, volume moved...
// Friendly estimates from logged sets (pure, so it's testable).
import { BY_ID } from './library.js';
import { doneCount } from './skills.js';
import { dayId, addDays } from './engine.js';

const SEC_PER_REP = 3; // ~3 s per controlled rep
const REST_SEC = 45; // average rest after a set
const LOAD = { push: 0.65, pull: 1, legs: 0.7, core: 0.4, full: 0.6 }; // share of body weight moved per rep
const CARDIO = /jump|burpee|climber|run|sprint|skip|jack|bike|row_machine|high_knee/;
export const DEFAULT_KG = 70;

function setInfo(l, kg) {
  const e = BY_ID[l.ex];
  if (!e) return null;
  const work = e.unit === 'mins' ? l.value * 60 : e.unit === 'secs' ? l.value : l.value * SEC_PER_REP;
  const cardio = e.unit === 'mins' || CARDIO.test(e.id) || (e.body === 'full' && e.goals.includes('fatloss'));
  const met = cardio ? 9 : e.unit === 'secs' ? 4.5 : 7;
  const rest = e.unit === 'mins' ? 0 : REST_SEC;
  const kcal = ((met * 3.5 * kg) / 200) * (work / 60) + ((2 * 3.5 * kg) / 200) * (rest / 60);
  const strength = !cardio && (e.goals.includes('strength') || e.goals.includes('muscle'));
  return { e, work, rest, kcal, strength, moved: e.unit === 'reps' ? l.value * kg * (LOAD[e.body] ?? 0.6) : 0, reps: e.unit === 'reps' ? l.value : 0 };
}

function longestStreak(days) {
  let best = 0, run = 0, prev = null;
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export function lifetime(g, today = dayId()) {
  const kg = g.profile?.weight || DEFAULT_KG;
  const t = { sec: 0, kcal: 0, muscleG: 0, movedKg: 0, reps: 0, sets: 0, holdSec: 0, weekSec: 0, lastWeekSec: 0 };
  const per = {};
  const hours = Array(24).fill(0);
  const weekStart = addDays(today, -6), lastStart = addDays(today, -13);
  for (const l of g.logs) {
    if (l.src === 'demo') continue;
    const s = setInfo(l, kg);
    if (!s) continue;
    const secs = s.work + s.rest;
    t.sec += secs;
    t.kcal += s.kcal;
    t.movedKg += s.moved;
    t.reps += s.reps;
    t.sets++;
    if (s.e.unit === 'secs') t.holdSec += l.value;
    // ~4 g of new muscle per hard strength set (beginner-friendly estimate)
    if (s.strength) t.muscleG += 4 * Math.min(1, s.work / 20);
    if (l.date >= weekStart) t.weekSec += secs;
    else if (l.date >= lastStart) t.lastWeekSec += secs;
    per[l.ex] = (per[l.ex] || 0) + 1;
    if (l.t) hours[new Date(l.t).getHours()]++;
  }
  const days = [...new Set(g.logs.map((l) => l.date))].sort();
  const fav = Object.entries(per).sort((a, b) => b[1] - a[1])[0];
  const peakHour = hours.some(Boolean) ? hours.indexOf(Math.max(...hours)) : null;
  return {
    ...t,
    kg,
    kcal: Math.round(t.kcal),
    muscleG: Math.round(t.muscleG),
    movedKg: Math.round(t.movedKg),
    workouts: Object.keys(g.workouts || {}).length,
    daysActive: days.length,
    bestStreak: longestStreak(days),
    since: days[0] || null,
    fav: fav ? { ex: BY_ID[fav[0]], sets: fav[1] } : null,
    peakHour,
    prs: g.prCount || 0,
    skills: doneCount(g.best || {}),
    badges: Object.keys(g.badges || {}).length,
    xp: g.xp || 0,
    weekDelta: t.lastWeekSec ? Math.round(((t.weekSec - t.lastWeekSec) / t.lastWeekSec) * 100) : null,
  };
}

// Fun comparisons for the vanity numbers.
const THINGS_KG = [[150000, 'blue whale', 'blue whales'], [6000, 'elephant', 'elephants'], [1500, 'car', 'cars'], [450, 'grand piano', 'grand pianos'], [180, 'grizzly bear', 'grizzly bears'], [25, 'golden retriever', 'golden retrievers']];
export function movedLike(kg) {
  const [w, one, many] = THINGS_KG.find(([w]) => kg >= w) || THINGS_KG[THINGS_KG.length - 1];
  const n = kg / w;
  return n < 1.05 ? `about 1 ${one}` : `${n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString()} ${many}`;
}
export function kcalLike(kcal) {
  const n = (v, one, many) => `${v.toLocaleString()} ${v === 1 ? one : many}`;
  if (kcal >= 285) return n(Math.round(kcal / 285), 'slice of pizza', 'slices of pizza');
  if (kcal >= 50) return n(Math.round(kcal / 53), 'Oreo', 'Oreos');
  return n(Math.max(1, Math.round(kcal / 4)), 'M&M', 'M&Ms');
}

/** The next round-number milestone for a value. */
export function nextMilestone(v, steps = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000]) {
  return steps.find((s) => s > v) ?? Math.ceil((v + 1) / 100000) * 100000;
}

export function hm(sec) {
  const m = Math.round(sec / 60);
  return { h: Math.floor(m / 60), m: m % 60 };
}
