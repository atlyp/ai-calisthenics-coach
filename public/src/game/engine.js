// The game layer: logged sets -> XP, levels, PRs, streaks (with a weekly freeze),
// daily quests, the weekly boss, badges, skill unlocks and auto-scaling targets.
// Pure logic on a plain data object, so it's easy to test; GameStore persists it.
import { BY_ID, LIBRARY, canUse, safeFor, safeVersion, doseText } from './library.js';
import { TREES, treeState, newlyUnlocked, doneCount, currentNode } from './skills.js';
import { XP, levelFromXp, rankFor } from './levels.js';

const KEY = 'coach.game.v1';

export function emptyGame() {
  return {
    version: 1,
    xp: 0,
    logs: [], // {date, ex, value, t, src: 'log'|'camera'}
    best: {}, // exercise id -> best value in one set
    targets: {}, // exercise id -> current target per set
    quests: {}, // date -> [quest ids claimed]
    boss: {}, // week id -> true when beaten
    freezes: {}, // week id -> date the freeze covered
    badges: {}, // badge id -> date earned
    workouts: {}, // date -> true when a workout was finished that day
    profile: { equip: ['none'], injuries: [], goal: 'strength', days: 3, minutes: 20, level: 1 },
    physique: null, // Dream Physique: { intake, result, checks: [...], savePhotos }
    pro: { trialStart: 0, preview: false },
    ageOk: false,
  };
}

// ---- dates ------------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
export const dayId = (ms = Date.now()) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const toMs = (date) => new Date(`${date}T12:00:00`).getTime();
export const addDays = (date, n) => dayId(toMs(date) + n * 864e5);
/** Week id = the Monday of that week. */
export const weekId = (date) => {
  const d = new Date(`${date}T12:00:00`);
  return addDays(date, -((d.getDay() + 6) % 7));
};

// ---- streak -------------------------------------------------------------------------------
const activeDays = (g) => new Set(g.logs.map((l) => l.date));

/**
 * Current streak in days. A missed day is covered by that week's free streak freeze
 * (1 per week), which is used automatically. Today doesn't break the streak until it's over.
 */
export function streak(g, today = dayId()) {
  const days = activeDays(g);
  const frozen = new Set(Object.values(g.freezes));
  let n = 0;
  let d = days.has(today) ? today : addDays(today, -1);
  for (let i = 0; i < 3650; i++) {
    if (days.has(d)) n++;
    else if (!frozen.has(d)) break;
    d = addDays(d, -1);
  }
  return n;
}

/** Uses this week's freeze on yesterday if it was missed and the day before was trained. */
export function applyFreeze(g, today = dayId()) {
  const days = activeDays(g);
  const y = addDays(today, -1);
  const wk = weekId(y);
  if (days.has(y) || g.freezes[wk] || Object.values(g.freezes).includes(y)) return null;
  if (!days.has(addDays(y, -1)) && !Object.values(g.freezes).includes(addDays(y, -1))) return null;
  g.freezes[wk] = y;
  return y;
}

export const freezeLeft = (g, today = dayId()) => !g.freezes[weekId(today)];

// ---- totals --------------------------------------------------------------------------------
export const totalFor = (g, ex, from, to = from) => g.logs.filter((l) => l.ex === ex && l.date >= from && l.date <= to).reduce((s, l) => s + l.value, 0);
const totalReps = (g) => g.logs.filter((l) => BY_ID[l.ex]?.unit === 'reps').reduce((s, l) => s + l.value, 0);

// ---- quests --------------------------------------------------------------------------------
function seeded(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0) / 4294967296);
}

/** Exercises this user can do (equipment, injuries), easiest version first. */
function usable(g) {
  return LIBRARY.filter((e) => canUse(e, g.profile.equip) && safeFor(e, g.profile.injuries) && e.unit !== 'mins');
}

/** Today's three quests: a volume quest, a skill quest and a habit quest. Same all day. */
export function dailyQuests(g, date = dayId()) {
  const rnd = seeded(date + (g.profile.goal || ''));
  const lvl = levelFromXp(g.xp).level;
  const scale = lvl < 5 ? 1 : lvl < 10 ? 1.5 : lvl < 20 ? 2 : 3;
  const focus = g.physique?.result?.plan?.focus_areas || [];
  const pool = usable(g).filter((e) => e.level <= Math.max(1, g.profile.level) && ['pushup', 'squat', 'plank', 'pullup', 'lunge', 'glute_bridge', 'incline_pushup', 'knee_pushup', 'situp', 'hollow_hold', 'dip', 'inverted_row', 'calf_raise', 'step_jack'].includes(e.id));
  const pref = pool.filter((e) => focus.some((f) => e.body === f || e.goals.includes(f)));
  const pick = (pref.length ? pref : pool)[Math.floor(rnd() * (pref.length || pool.length))] || BY_ID.squat;
  const amount = pick.unit === 'secs' ? Math.round(60 * scale / 10) * 10 : Math.round((pick.id === 'pullup' || pick.id === 'dip' ? 15 : 40) * scale / 5) * 5;
  const quests = [
    { id: `vol-${pick.id}`, kind: 'volume', ex: pick.id, goal: amount, title: `${amount}${pick.unit === 'secs' ? 's' : ''} ${pick.unit === 'secs' ? pick.name.toLowerCase() : pick.name.toLowerCase() + 's'} today`.replace(/ss today/, 's today') },
  ];
  // skill quest: practice the next node of a tree (focus tree first)
  const trees = TREES.filter((t) => treeState(t, g.best).some((n) => n.open && !n.done && canUse(n.exercise, g.profile.equip) && safeFor(n.exercise, g.profile.injuries)));
  const tree = trees[Math.floor(rnd() * trees.length)];
  const node = tree && currentNode(tree, g.best);
  if (node) quests.push({ id: `skill-${node.ex}`, kind: 'sets', ex: node.ex, goal: 3, title: `Practice ${node.exercise.name}: 3 sets` });
  quests.push({ id: 'habit-sets', kind: 'anysets', goal: 5, title: 'Log 5 sets of anything' });
  return quests;
}

export function questProgress(g, q, date = dayId()) {
  const today = g.logs.filter((l) => l.date === date);
  if (q.kind === 'volume') return Math.min(q.goal, today.filter((l) => l.ex === q.ex).reduce((s, l) => s + l.value, 0));
  if (q.kind === 'sets') return Math.min(q.goal, today.filter((l) => l.ex === q.ex).length);
  if (q.kind === 'anysets') return Math.min(q.goal, today.length);
  return 0;
}

/** The weekly boss (Pro): one big target for the week. */
export function weeklyBoss(g, date = dayId()) {
  const wk = weekId(date);
  const rnd = seeded('boss' + wk);
  const lvl = levelFromXp(g.xp).level;
  const m = lvl < 5 ? 1 : lvl < 10 ? 1.6 : lvl < 20 ? 2.4 : 3.5;
  const options = [
    { ex: 'pushup', goal: 150, name: 'The Push-up Titan' },
    { ex: 'squat', goal: 250, name: 'Leg Day Leviathan' },
    { ex: 'plank', goal: 600, name: 'The Iron Plank' },
    { ex: 'pullup', goal: 50, name: 'Bar Overlord' },
    { ex: 'lunge', goal: 200, name: 'The Lunge Hydra' },
  ].filter((o) => canUse(BY_ID[o.ex], g.profile.equip) && safeFor(BY_ID[o.ex], g.profile.injuries));
  const o = options[Math.floor(rnd() * options.length)] || { ex: 'glute_bridge', goal: 200, name: 'The Bridge Troll' };
  const goal = Math.round((o.goal * m) / 10) * 10;
  const done = totalFor(g, o.ex, wk, addDays(wk, 6));
  const ex = BY_ID[o.ex];
  return { id: `boss-${wk}`, week: wk, ex: o.ex, goal, done: Math.min(goal, done), name: o.name, title: `${goal}${ex.unit === 'secs' ? 's' : ''} ${ex.name.toLowerCase()}${ex.unit === 'secs' ? '' : 's'} this week`, beaten: !!g.boss[wk], daysLeft: 6 - Math.round((toMs(date) - toMs(wk)) / 864e5) };
}

// ---- badges ----------------------------------------------------------------------------------
export const BADGES = [
  { id: 'first_set', icon: '🎯', name: 'First Blood', desc: 'Log your first set', test: (g) => g.logs.length >= 1 },
  { id: 'first_workout', icon: '🏁', name: 'Finisher', desc: 'Finish a workout', test: (g) => Object.keys(g.workouts).length >= 1 },
  { id: 'streak3', icon: '🔥', name: 'Warming Up', desc: '3-day streak', test: (g, s) => s.streak >= 3 },
  { id: 'streak7', icon: '🔥', name: 'On Fire', desc: '7-day streak', test: (g, s) => s.streak >= 7 },
  { id: 'streak30', icon: '☄️', name: 'Unstoppable', desc: '30-day streak', test: (g, s) => s.streak >= 30 },
  { id: 'pr1', icon: '⚡', name: 'Record Breaker', desc: 'Set a personal record', test: (g) => (g.prCount || 0) >= 1 },
  { id: 'pr10', icon: '🏆', name: 'PR Machine', desc: '10 personal records', test: (g) => (g.prCount || 0) >= 10 },
  { id: 'reps1000', icon: '💯', name: 'Thousand Club', desc: '1,000 total reps', test: (g) => totalReps(g) >= 1000 },
  { id: 'pushup100', icon: '💥', name: 'Push Pro', desc: '100 push-ups in a day', test: (g) => Object.values(byDay(g, 'pushup')).some((v) => v >= 100) },
  { id: 'first_pullup', icon: '🧗', name: 'Above the Bar', desc: 'Your first pull-up', test: (g) => (g.best.pullup || 0) >= 1 },
  { id: 'skill1', icon: '🌱', name: 'Skill Unlocked', desc: 'Complete a skill node', test: (g) => doneCount(g.best) >= 1 },
  { id: 'tree', icon: '🌳', name: 'Tree Master', desc: 'Finish a whole skill tree', test: (g) => TREES.some((t) => treeState(t, g.best).every((n) => n.done)) },
  { id: 'quests10', icon: '📜', name: 'Quest Hunter', desc: 'Complete 10 daily quests', test: (g) => Object.values(g.quests).flat().length >= 10 },
  { id: 'boss', icon: '👹', name: 'Boss Slayer', desc: 'Beat a weekly boss', test: (g) => Object.keys(g.boss).length >= 1 },
  { id: 'level10', icon: '⭐', name: 'Intermediate', desc: 'Reach level 10', test: (g) => levelFromXp(g.xp).level >= 10 },
  { id: 'camera', icon: '📷', name: 'Watched', desc: 'Train with the camera coach', test: (g) => g.logs.some((l) => l.src === 'camera') },
  { id: 'physique', icon: '🪞', name: 'Know Thyself', desc: 'Get your Dream Physique plan', test: (g) => !!g.physique?.result },
];
function byDay(g, ex) {
  const out = {};
  for (const l of g.logs) if (l.ex === ex) out[l.date] = (out[l.date] || 0) + l.value;
  return out;
}

// ---- auto-scaling -------------------------------------------------------------------------------
/** Target per set for an exercise: last target adjusted by how the last session went. */
export function targetFor(g, exId) {
  const ex = BY_ID[exId];
  return g.targets[exId] ?? ex?.dose ?? 10;
}

/**
 * After a session of sets on one exercise: crushed it (every set at target, and the
 * best set 2+ over) -> harder next time; missed (average 2+ under, or 20% under) -> easier.
 * Returns { target, change: 'up'|'down'|'same', suggest?: harder/easier exercise id }.
 */
export function rescale(g, exId, values) {
  const ex = BY_ID[exId];
  if (!ex || !values.length) return { target: targetFor(g, exId), change: 'same' };
  const t = targetFor(g, exId);
  const step = ex.unit === 'secs' ? 5 : ex.unit === 'mins' ? 5 : 1;
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  let target = t;
  let change = 'same';
  let suggest;
  if (values.every((v) => v >= t) && Math.max(...values) >= t + 2 * step) {
    target = t + step;
    change = 'up';
    if (target >= (ex.dose || t) * 2 && ex.harder && safeFor(BY_ID[ex.harder], g.profile.injuries)) suggest = ex.harder;
  } else if (avg <= t - 2 * step || avg < t * 0.8) {
    target = Math.max(step, t - step);
    change = 'down';
    if (avg < (ex.dose || t) * 0.5 && ex.easier) suggest = ex.easier;
  }
  g.targets[exId] = target;
  return { target, change, suggest };
}

// ---- today's workout ---------------------------------------------------------------------------
const ROTATION = ['full', 'push', 'pull', 'legs', 'core', 'push', 'legs']; // by weekday (Sun..Sat)
const SIZE = { 10: [3, 2], 20: [4, 3], 30: [5, 3], 45: [6, 4] };

/**
 * Builds a workout from the library for a focus ("push", "pull", "legs", "core", "full"),
 * time and the user's equipment/injuries/level. Uses the Dream Physique plan's split when
 * there is one. Each item: { ex, sets, target, rest }.
 */
export function buildWorkout(g, { date = dayId(), minutes = g.profile.minutes || 20, focus, goal = g.profile.goal } = {}) {
  const planDay = g.physique?.result?.plan?.weekly_split?.[new Date(`${date}T12:00:00`).getDay()];
  focus ||= planDay?.focus || ROTATION[new Date(`${date}T12:00:00`).getDay()];
  if (focus === 'rest') return { focus, title: planDay?.label || 'Rest day', items: [], minutes: 0, rest: true };
  const [count, sets] = SIZE[minutes] || SIZE[20];
  const lvl = Math.max(1, Math.min(3, g.profile.level || 1));
  const ok = (e) => canUse(e, g.profile.equip) && safeFor(e, g.profile.injuries) && e.unit !== 'mins' && e.level <= lvl;
  const bodies = focus === 'full' ? ['push', 'pull', 'legs', 'core'] : focus === 'upper' ? ['push', 'pull'] : focus === 'lower' ? ['legs', 'core'] : [focus, focus === 'core' ? 'full' : 'core'];
  const rnd = seeded(date + focus);
  const picks = [];
  // skill work first: the current node of matching trees
  for (const t of TREES) {
    const n = currentNode(t, g.best);
    if (n && ok(n.exercise) && bodies.includes(n.exercise.body) && picks.length < Math.ceil(count / 3)) picks.push(n.exercise);
  }
  const pool = LIBRARY.filter((e) => ok(e) && bodies.includes(e.body) && !picks.includes(e) && (!goal || e.goals.includes(goal) || rnd() > 0.5));
  while (picks.length < count && pool.length) {
    const b = bodies[picks.length % bodies.length];
    const cands = pool.filter((e) => e.body === b);
    const e = (cands.length ? cands : pool)[Math.floor(rnd() * (cands.length || pool.length))];
    picks.push(e);
    pool.splice(pool.indexOf(e), 1);
  }
  const extra = g.physique?.result?.plan?.cardio && goal === 'fatloss' ? [BY_ID[g.profile.injuries.includes('knee') ? 'cycling' : 'brisk_walk']] : [];
  const items = [...picks, ...extra].filter(Boolean).map((e) => {
    const safe = safeVersion(e, g.profile.injuries) || e;
    return { ex: safe.id, sets: safe.unit === 'mins' ? 1 : sets, target: targetFor(g, safe.id), rest: safe.unit === 'secs' ? 60 : safe.level >= 2 ? 90 : 60 };
  });
  const names = { full: 'Full body', push: 'Push day', pull: 'Pull day', legs: 'Leg day', core: 'Core', upper: 'Upper body', lower: 'Lower body' };
  return { focus, title: planDay?.label || names[focus] || 'Workout', items, minutes };
}

// ---- the store -------------------------------------------------------------------------------------
export class GameStore {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.g = this.load();
    this.listeners = new Set();
  }
  load() {
    try {
      const raw = this.storage?.getItem(KEY);
      const base = emptyGame();
      if (!raw) return base;
      const g = JSON.parse(raw);
      return { ...base, ...g, profile: { ...base.profile, ...(g.profile || {}) }, pro: { ...base.pro, ...(g.pro || {}) } };
    } catch {
      return emptyGame();
    }
  }
  save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.g));
    } catch (e) {
      console.warn('could not save game', e);
    }
    this.listeners.forEach((fn) => fn(this.g));
  }
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  stats(today = dayId()) {
    const lv = levelFromXp(this.g.xp);
    return { ...lv, rank: rankFor(lv.level), streak: streak(this.g, today), freezeLeft: freezeLeft(this.g, today) };
  }

  /**
   * Log one set. Returns the events it caused, in order, for the UI to celebrate:
   * {type:'xp', amount, why}, {type:'pr', ex, value, prev}, {type:'skill', tree, node},
   * {type:'quest', quest}, {type:'boss', boss}, {type:'badge', badge}, {type:'levelup', level, rank}, {type:'freeze', date}
   */
  logSet(exId, value, { date = dayId(), src = 'log', claimQuests = true } = {}) {
    const g = this.g;
    value = Math.max(0, Math.round(Number(value) || 0));
    if (!BY_ID[exId] || !value) return [];
    const events = [];
    const before = levelFromXp(g.xp);
    const firstToday = !g.logs.some((l) => l.date === date);
    if (firstToday) {
      const froze = applyFreeze(g, date);
      if (froze) events.push({ type: 'freeze', date: froze });
    }
    const bestBefore = { ...g.best };
    g.logs.push({ date, ex: exId, value, t: Date.now(), src });
    let xp = XP.set;
    const prev = g.best[exId] || 0;
    if (value > prev) {
      g.best[exId] = value;
      if (prev > 0) {
        g.prCount = (g.prCount || 0) + 1;
        xp += XP.pr;
        events.push({ type: 'pr', ex: exId, value, prev });
      }
    }
    if (firstToday) {
      const s = streak(g, date);
      if (s > 1) {
        const bonus = Math.min(XP.streakDay * Math.min(s, 10), 150);
        xp += bonus;
        events.push({ type: 'xp', amount: bonus, why: `${s}-day streak` });
      }
    }
    for (const u of newlyUnlocked(bestBefore, g.best)) {
      xp += XP.skill;
      events.push({ type: 'skill', tree: u.tree, node: u.node });
    }
    g.xp += xp;
    events.unshift({ type: 'xp', amount: XP.set + (events.some((e) => e.type === 'pr') ? XP.pr : 0), why: 'Set logged' });
    if (claimQuests) events.push(...this.claim(date));
    events.push(...this.checkBadges(date));
    const after = levelFromXp(g.xp);
    if (after.level > before.level) events.push({ type: 'levelup', level: after.level, rank: rankFor(after.level), rankUp: rankFor(after.level).name !== rankFor(before.level).name });
    this.save();
    return events;
  }

  /** Mark today's workout finished (+XP once a day). */
  finishWorkout(date = dayId()) {
    if (this.g.workouts[date]) return [];
    this.g.workouts[date] = true;
    const before = levelFromXp(this.g.xp).level;
    this.g.xp += XP.workout;
    const ev = [{ type: 'xp', amount: XP.workout, why: 'Workout complete' }, ...this.checkBadges(date)];
    const lv = levelFromXp(this.g.xp).level;
    if (lv > before) ev.push({ type: 'levelup', level: lv, rank: rankFor(lv), rankUp: rankFor(lv).name !== rankFor(before).name });
    this.save();
    return ev;
  }

  claim(date = dayId(), { pro = false } = {}) {
    const g = this.g;
    const ev = [];
    const got = new Set(g.quests[date] || []);
    for (const q of dailyQuests(g, date)) {
      if (!got.has(q.id) && questProgress(g, q, date) >= q.goal) {
        got.add(q.id);
        g.xp += XP.quest;
        ev.push({ type: 'quest', quest: q });
      }
    }
    g.quests[date] = [...got];
    if (pro || this.proActive?.()) {
      const b = weeklyBoss(g, date);
      if (!b.beaten && b.done >= b.goal) {
        g.boss[b.week] = true;
        g.xp += XP.boss;
        ev.push({ type: 'boss', boss: b });
      }
    }
    return ev;
  }

  checkBadges(date = dayId()) {
    const ev = [];
    const s = { streak: streak(this.g, date) };
    for (const b of BADGES) {
      if (!this.g.badges[b.id] && b.test(this.g, s)) {
        this.g.badges[b.id] = date;
        this.g.xp += XP.badge;
        ev.push({ type: 'badge', badge: b });
      }
    }
    return ev;
  }

  /** Last session's sets for an exercise before `date`: [values]. */
  lastSession(exId, date = dayId()) {
    const past = this.g.logs.filter((l) => l.ex === exId && l.date < date);
    if (!past.length) return null;
    const d = past[past.length - 1].date;
    return { date: d, values: past.filter((l) => l.date === d).map((l) => l.value) };
  }

  todaySets(exId, date = dayId()) {
    return this.g.logs.filter((l) => l.ex === exId && l.date === date).map((l) => l.value);
  }

  undoLast() {
    const l = this.g.logs.pop();
    if (!l) return null;
    this.g.xp = Math.max(0, this.g.xp - XP.set);
    this.g.best[l.ex] = Math.max(0, ...this.g.logs.filter((x) => x.ex === l.ex).map((x) => x.value));
    this.save();
    return l;
  }
}

export { doseText };
