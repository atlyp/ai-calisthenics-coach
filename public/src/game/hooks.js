// Engagement features grounded in peer-reviewed research (pure, so they're testable):
// - Daily chest: an uncertain reward revealed immediately after effort (uncertain rewards motivate
//   more than certain ones when resolved right away; Shen, Fishbach & Hsee 2015, J Consumer Research).
// - Fresh start: new week/month/year or coming back after a gap (Dai, Milkman & Riis 2014, Mgmt Science).
// - Streak at risk: people work to keep an intact streak (Silverman & Barasch, J Consumer Research).
// - Starter checklist with progress already given (endowed progress; Nunes & Drèze 2006, JCR) and
//   "almost there" nudges (goal gradient; Kivetz, Urminsky & Zheng 2006, J Marketing Research).
// - Workout plan as an if-then plan + calendar reminder (implementation intentions, d = .65;
//   Gollwitzer & Sheeran 2006).
// - Friend challenge: competition was the strongest social incentive in the STEP UP trial
//   (Patel et al. 2019, JAMA Internal Medicine).
import { dayId, addDays, streak } from './engine.js';
import { BY_ID } from './library.js';

const real = (g) => g.logs.filter((l) => l.src !== 'demo');
const trainedOn = (g, d) => real(g).some((l) => l.date === d);

// ---------------------------------------------------------------- daily chest
const CHEST = [
  [0.55, 25, 50, 'Nice'],
  [0.3, 60, 100, 'Big haul'],
  [0.12, 150, 150, 'Epic'],
  [0.03, 400, 400, 'JACKPOT'],
];
export function chestState(g, today = dayId()) {
  if (g.chests?.[today]) return { state: 'opened', ...g.chests[today] };
  return { state: trainedOn(g, today) ? 'ready' : 'locked' };
}
export function rollChest(rand = Math.random) {
  let r = rand();
  for (const [p, lo, hi, label] of CHEST) {
    if (r < p) return { xp: Math.round(lo + (hi - lo) * rand()), label };
    r -= p;
  }
  return { xp: 25, label: 'Nice' };
}
export function openChest(g, today = dayId(), rand = Math.random) {
  if (chestState(g, today).state !== 'ready') return null;
  const reward = rollChest(rand);
  g.chests = { ...(g.chests || {}), [today]: reward };
  g.xp += reward.xp;
  return reward;
}

// ---------------------------------------------------------------- fresh start + streak risk
export function freshStart(g, today = dayId()) {
  if (trainedOn(g, today)) return null;
  const days = [...new Set(real(g).map((l) => l.date))].sort();
  const last = days[days.length - 1];
  if (last && last < addDays(today, -3)) return { kind: 'back', title: 'Welcome back', text: 'Clean slate. One set today restarts everything.' };
  const d = new Date(`${today}T12:00`);
  if (d.getMonth() === 0 && d.getDate() === 1) return { kind: 'year', title: 'New year, new you', text: 'Day 1 of the year. Start it with one workout.' };
  if (d.getDate() === 1) return { kind: 'month', title: 'New month', text: `Make ${d.toLocaleDateString(undefined, { month: 'long' })} your strongest month yet.` };
  if (d.getDay() === 1) return { kind: 'week', title: 'New week, clean slate', text: 'Mondays are the best day to start. Your plan is ready.' };
  return null;
}
export function streakRisk(g, today = dayId(), hour = new Date().getHours()) {
  if (hour < 17 || trainedOn(g, today)) return null;
  const s = streak(g, today);
  return s > 0 ? { streak: s, hoursLeft: 24 - hour } : null;
}

// ---------------------------------------------------------------- starter checklist
export function starter(g) {
  const logs = real(g);
  const items = [
    { id: 'join', title: 'Join Coach', done: true },
    { id: 'setup', title: 'Get your plan', done: true },
    { id: 'set', title: 'Log your first set', done: logs.length > 0 },
    { id: 'workout', title: 'Finish a workout', done: Object.keys(g.workouts || {}).length > 0, act: 'start-today' },
    { id: 'camera', title: 'Try the camera coach', done: logs.some((l) => l.src === 'camera'), act: 'camera' },
    { id: 'plan', title: 'Pick your training days', done: !!g.plan, act: 'plan-days' },
    { id: 'duel', title: 'Challenge a friend', done: !!g.duelSent, act: 'duel' },
  ];
  const done = items.filter((i) => i.done).length;
  return { items, done, total: items.length, complete: done === items.length };
}

/** "Almost there" line when close to the next level. */
export function nearLevel(stats) {
  if (!stats.need) return null;
  const left = stats.need - stats.into;
  return stats.progress >= 0.7 && left > 0 ? left : null;
}

// ---------------------------------------------------------------- friend challenge
export function duelOffer(g, today = dayId()) {
  const from = addDays(today, -6);
  const per = {};
  for (const l of real(g)) if (l.date >= from && BY_ID[l.ex]?.unit === 'reps') per[l.ex] = (per[l.ex] || 0) + l.value;
  const [ex, total] = Object.entries(per).sort((a, b) => b[1] - a[1])[0] || ['pushup', 0];
  return { ex, target: Math.max(total, 50) };
}
const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
export function encodeDuel({ name = '', ex, target }) {
  return b64(JSON.stringify({ n: String(name).slice(0, 24), e: ex, t: target }));
}
export function decodeDuel(code) {
  try {
    const o = JSON.parse(unb64(String(code)));
    const target = Math.round(Number(o.t));
    if (!BY_ID[o.e] || !(target > 0 && target <= 100000)) return null;
    return { name: String(o.n || '').slice(0, 24), ex: o.e, target };
  } catch {
    return null;
  }
}
export function acceptDuel(g, duel, today = dayId(), now = Date.now()) {
  g.duel = { ...duel, start: today, end: addDays(today, 6), since: now };
}
export function duelState(g, today = dayId()) {
  const d = g.duel;
  if (!d || today > addDays(d.end, 1)) return null;
  const done = real(g).filter((l) => l.ex === d.ex && l.date >= d.start && l.date <= d.end && !(d.since && l.t && l.t < d.since)).reduce((s, l) => s + l.value, 0);
  return { ...d, done, won: done >= d.target, daysLeft: Math.max(0, Math.round((new Date(`${d.end}T12:00`) - new Date(`${today}T12:00`)) / 864e5) + 1) };
}

// ---------------------------------------------------------------- training-days plan → calendar
const ICS_DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export function planSentence(plan) {
  const [h, m] = plan.time.split(':').map(Number);
  const t = new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `When it's ${t} on ${plan.days.map((i) => DAY_NAMES[i]).join(', ')}, I open Coach and do my workout.`;
}
export function planIcs(plan, now = new Date(), url = 'https://calisthenics-coach-ebon.vercel.app/') {
  const [h, m] = plan.time.split(':').map(Number);
  const start = new Date(now);
  start.setHours(h, m, 0, 0);
  while (!plan.days.includes((start.getDay() + 6) % 7) || start < now) start.setDate(start.getDate() + 1);
  const p = (n) => String(n).padStart(2, '0');
  const local = `${start.getFullYear()}${p(start.getMonth() + 1)}${p(start.getDate())}T${p(h)}${p(m)}00`;
  const end = new Date(start.getTime() + 30 * 60000);
  const localEnd = `${end.getFullYear()}${p(end.getMonth() + 1)}${p(end.getDate())}T${p(end.getHours())}${p(end.getMinutes())}00`;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Coach//Workout plan//EN', 'BEGIN:VEVENT',
    `UID:coach-plan-${stamp}@coach`, `DTSTAMP:${stamp}`, `DTSTART:${local}`, `DTEND:${localEnd}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${plan.days.map((i) => ICS_DAYS[i]).join(',')}`,
    'SUMMARY:💪 Coach workout', `DESCRIPTION:${planSentence(plan).replace(/,/g, '\\,')} ${url}`, `URL:${url}`,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Time to train', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}
