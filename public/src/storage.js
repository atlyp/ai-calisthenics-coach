// Persists training history on the device (localStorage). No accounts, no server.

const KEY = 'calisthenics-coach.v1';

export function emptyData() {
  return { version: 1, sessions: [], profile: {}, ghosts: {}, programHistory: [] };
}

/** Local calendar date as YYYY-MM-DD. */
export function isoDate(ms = Date.now()) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export class Store {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.data = this.load();
  }

  load() {
    try {
      const raw = this.storage?.getItem(KEY);
      if (!raw) return emptyData();
      const data = JSON.parse(raw);
      return { ...emptyData(), ...data };
    } catch {
      return emptyData();
    }
  }

  save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.data));
    } catch (err) {
      console.warn('Could not save history', err); // e.g. private browsing quota
    }
  }

  session(date, exercise = 'pullup') {
    let s = this.data.sessions.find((x) => x.date === date && x.exercise === exercise);
    if (!s) {
      s = { date, exercise, sets: [] };
      this.data.sessions.push(s);
      this.data.sessions.sort((a, b) => a.date.localeCompare(b.date));
    }
    return s;
  }

  addSet(date, set, exercise = 'pullup') {
    this.session(date, exercise).sets.push(set);
    this.save();
  }

  sessions(exercise = 'pullup') {
    return this.data.sessions.filter((s) => s.exercise === exercise);
  }

  get profile() {
    return this.data.profile;
  }

  setProfile(patch) {
    this.data.profile = { ...this.data.profile, ...patch };
    this.save();
  }

  getGhost(exercise = 'pullup') {
    return this.data.ghosts[exercise] ?? null;
  }

  setGhost(ghost, exercise = 'pullup') {
    this.data.ghosts[exercise] = ghost;
    this.save();
  }

  clear() {
    this.data = emptyData();
    this.save();
  }
}

/** In-memory Storage-compatible object (tests, or when localStorage is blocked). */
export class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
}
