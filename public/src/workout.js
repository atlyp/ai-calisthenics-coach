// Ties a training session together: listens to rep-counter events, tracks
// fatigue within each set, saves sets, and decides what the coach should say
// (rest times, next-set targets). Pure logic: the UI renders `state` and speaks
// the returned lines.
import { FatigueTracker } from './fatigue.js';
import { nextSet, planNextWorkout } from './planner.js';
import { coachLine } from './coach.js';
import { isoDate } from './storage.js';

export function formatRest(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function sayRest(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  const mins = m ? `${m} minute${m === 1 ? '' : 's'}` : '';
  if (!s) return mins;
  return m ? `${mins} ${s}` : `${s} seconds`;
}

/** How high the pull went: shoulder rise in upper-arm lengths (0 if unknown). */
export function pullHeight(rep) {
  const rise = rep?.startShoulderY - rep?.minShoulderY;
  return Number.isFinite(rise) && rep.upperArm > 0 ? Math.max(0, rise / rep.upperArm) : 0;
}

const join = (...parts) => parts.filter(Boolean).join(' ');

export class Workout {
  constructor({ store, clock = () => Date.now(), exercise = 'pullup' }) {
    this.store = store;
    this.clock = clock;
    this.exercise = exercise;
    this.fatigue = new FatigueTracker();
    this.state = {
      inSet: false,
      reps: 0,
      noReps: 0,
      speeds: [], // per good rep, relative to best in set (0..1]
      loss: 0,
      level: 'fresh',
      rest: null, // {until, targetReps, announced}
      suggestion: null,
      lastSet: null,
    };
  }

  get date() {
    return isoDate(this.clock());
  }

  todaySets() {
    return this.store.sessions(this.exercise).find((s) => s.date === this.date)?.sets ?? [];
  }

  /** Handle one rep-counter event. Returns at most one {say, show, tone} line. */
  handle(ev) {
    const st = this.state;
    const base = coachLine(ev);
    switch (ev.type) {
      case 'set-start': {
        this.fatigue.reset();
        Object.assign(st, { inSet: true, reps: 0, noReps: 0, speeds: [], loss: 0, level: 'fresh', rest: null, faults: [], maxRise: 0 });
        const target = st.suggestion && !st.suggestion.done ? st.suggestion.targetReps : 0;
        return target ? { say: `Go. Target ${target}.`, show: `Set started · target ${target}`, tone: 'info' } : base;
      }
      case 'rep': {
        st.reps = ev.reps;
        st.maxRise = Math.max(st.maxRise ?? 0, pullHeight(ev.rep));
        const f = this.fatigue.addRep(ev.rep?.speed);
        this.refreshSpeeds();
        if (!f.changed) return base;
        const pct = Math.round(f.loss * 100);
        if (f.level === 'slowing') {
          return { say: join(base.say, "You're slowing down."), show: `Slowing down: ${pct}% slower`, tone: 'warn' };
        }
        return { say: join(base.say, "That's the set. Let go."), show: `${pct}% slower: end the set`, tone: 'bad' };
      }
      case 'no-rep': {
        st.noReps++;
        st.faults = [...new Set([...(st.faults ?? []), ...ev.faults])];
        const f = this.fatigue.addFailure(ev.faults);
        st.level = this.fatigue.level;
        if (f.changed && f.level === 'stop') return { ...base, say: join(base.say, '. End the set.') };
        return base;
      }
      case 'set-end':
        return this.finishSet(ev);
      default:
        return base;
    }
  }

  refreshSpeeds() {
    const { speeds, best } = this.fatigue;
    this.state.speeds = speeds.map((s) => s / best);
    this.state.loss = this.fatigue.lastLoss;
    this.state.level = this.fatigue.level;
  }

  finishSet(ev) {
    const st = this.state;
    st.inSet = false;
    if (ev.reps === 0 && !ev.noReps) return null;
    const set = {
      reps: ev.reps,
      noReps: ev.noReps ?? 0,
      speeds: this.fatigue.speeds.map((s) => Math.round(s * 1000) / 1000),
      maxLoss: Math.round(this.fatigue.maxLoss * 100) / 100,
      endedBy: this.fatigue.endedBy,
      faults: st.faults ?? [],
      maxRise: Math.round((st.maxRise ?? 0) * 100) / 100,
      at: this.clock(),
    };
    this.store.addSet(this.date, set, this.exercise);
    st.lastSet = set;
    const next = nextSet(this.todaySets());
    st.suggestion = next;
    const reps = `${set.reps} ${set.reps === 1 ? 'rep' : 'reps'}`;
    if (next.done) {
      st.rest = null;
      return { say: `Set done. ${reps}. ${next.note}`, show: `Set done: ${reps}. Workout complete!`, tone: 'info' };
    }
    st.rest = { until: this.clock() + next.restSec * 1000, targetReps: next.targetReps, announced: false };
    return {
      say: `Set done. ${reps}. Rest ${sayRest(next.restSec)}, then ${next.targetReps}.`,
      show: `Set done: ${reps} · rest ${formatRest(next.restSec)} · next ${next.targetReps}`,
      tone: 'info',
    };
  }

  /** Seconds of rest left, or null when not resting. */
  restLeft() {
    const r = this.state.rest;
    return r ? Math.max(0, Math.ceil((r.until - this.clock()) / 1000)) : null;
  }

  /** Call regularly; returns a line when the rest period ends. */
  tick() {
    const r = this.state.rest;
    if (!r || r.announced || this.clock() < r.until) return null;
    r.announced = true;
    return { say: `Rest is over. Next set: ${r.targetReps}.`, show: `Go! Next set: ${r.targetReps} reps`, tone: 'good' };
  }

  /** Plan for the next training day (tomorrow by default). */
  nextWorkout(days = 1) {
    return planNextWorkout(this.store.sessions(this.exercise), isoDate(this.clock() + days * 86400000));
  }
}
