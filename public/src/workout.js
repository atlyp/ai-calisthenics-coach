// Ties a training session together: listens to rep-counter events, tracks
// fatigue within each set, saves sets, and decides what the coach should say
// (rest times, next-set targets). Pure logic: the UI renders `state` and speaks
// the returned lines.
import { FatigueTracker } from './fatigue.js';
import { nextSet, planNextWorkout } from './planner.js';
import { coachLine, FAULT_INFO } from './coach.js';
import { isoDate } from './storage.js';
import { getExercise } from './exercises.js';
import { infoFor } from './tracker.js';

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

// Joins spoken sentences, ending each with a full stop so they don't run together.
const join = (...parts) =>
  parts
    .filter(Boolean)
    .map((p, i, a) => (i < a.length - 1 && !/[.!?,]$/.test(p) ? `${p}.` : p))
    .join(' ');

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length) % arr.length];
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export class Workout {
  constructor({ store, clock = () => Date.now(), exercise = 'pullup', style = 'calm', mode = 'strict', rng = Math.random }) {
    this.store = store;
    this.clock = clock;
    this.style = style;
    this.mode = mode;
    this.rng = rng;
    this.fatigue = new FatigueTracker();
    this.setExercise(exercise);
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

  /** Switch exercise: rest/targets are per exercise. */
  setExercise(id) {
    if (this.exercise === id) return;
    this.exercise = id;
    this.ex = getExercise(id);
    this.info = this.ex.kind === 'pullup' ? { ...FAULT_INFO, ...infoFor(this.ex) } : infoFor(this.ex);
    if (this.state) Object.assign(this.state, { inSet: false, rest: null, suggestion: null, lastSet: null, speeds: [] });
  }

  get unit() {
    return this.ex.kind === 'hold' ? 'seconds' : 'reps';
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
    const hold = this.ex.kind === 'hold';
    const base = coachLine(ev, { style: this.style, rng: this.rng, info: this.info, hold });
    switch (ev.type) {
      case 'set-start': {
        this.fatigue.reset();
        Object.assign(st, { inSet: true, reps: 0, noReps: 0, flagged: 0, qualities: [], speeds: [], loss: 0, level: 'fresh', rest: null, faults: [], maxRise: 0 });
        const target = st.suggestion && !st.suggestion.done ? st.suggestion.targetReps : 0;
        const unit = hold ? ' seconds' : '';
        return target ? { say: `Go. Target ${target}${unit}.`, show: `Set started · target ${target}${unit}`, tone: 'info' } : base;
      }
      case 'rep': {
        st.reps = ev.reps;
        if (Number.isFinite(ev.rep?.quality)) st.qualities = [...(st.qualities ?? []), ev.rep.quality];
        if (ev.flagged) {
          st.flagged = (st.flagged ?? 0) + 1;
          st.faults = [...new Set([...(st.faults ?? []), ...(ev.faults ?? [])])];
        }
        if (hold) return base;
        st.maxRise = Math.max(st.maxRise ?? 0, pullHeight(ev.rep));
        if (ev.flagged && this.ex.kind === 'pullup') this.fatigue.addFailure(ev.faults ?? []);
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
        if (Number.isFinite(ev.rep?.quality)) st.qualities = [...(st.qualities ?? []), ev.rep.quality];
        // Missing the top of a pull-up is fatigue; elsewhere it's usually form.
        if (this.ex.kind !== 'pullup') return base;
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
    if (ev.log) {
      set.log = ev.log;
      set.flagged = ev.flagged ?? 0;
      set.mode = this.mode;
      set.quality = Math.round(avg(ev.log.map((r) => r.q)) ?? 100);
    }
    this.store.addSet(this.date, set, this.exercise);
    st.lastSet = set;
    if (this.guided) {
      // A guided workout decides rest and what's next.
      st.rest = null;
      const unit = this.ex.kind === 'hold' ? 'second' : 'rep';
      const n = `${set.reps} ${set.reps === 1 ? unit : `${unit}s`}`;
      const q = set.quality !== undefined ? ` · quality ${set.quality}%` : '';
      return { say: coachLine({ type: 'set-end', reps: set.reps, noReps: set.noReps }, { style: this.style, rng: this.rng, hold: unit === 'second' })?.say ?? '', show: `Set done: ${n}${q}`, tone: 'info' };
    }
    const next = nextSet(this.todaySets());
    st.suggestion = next;
    const hold = this.ex.kind === 'hold';
    const unit = hold ? 'second' : 'rep';
    const reps = `${set.reps} ${set.reps === 1 ? unit : `${unit}s`}`;
    const said = coachLine({ type: 'set-end', reps: set.reps, noReps: set.noReps }, { style: this.style, rng: this.rng, hold })?.say ?? `Set done. ${reps}.`;
    const quality = set.quality !== undefined ? ` · quality ${set.quality}%` : '';
    if (next.done) {
      st.rest = null;
      return { say: `${said} ${next.note}`, show: `Set done: ${reps}${quality}. Workout complete!`, tone: 'info' };
    }
    st.rest = { until: this.clock() + next.restSec * 1000, targetReps: next.targetReps, announced: false };
    return {
      say: `${said} Rest ${sayRest(next.restSec)}, then ${next.targetReps}.`,
      show: `Set done: ${reps}${quality} · rest ${formatRest(next.restSec)} · next ${next.targetReps}`,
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
    const unit = this.ex.kind === 'hold' ? 'seconds' : 'reps';
    const lines = {
      hype: [`Rest is over. Next set: ${r.targetReps}. Let's go!`, `Time's up. Next set: ${r.targetReps}. You've got this.`],
      calm: [`Rest is over. Next set: ${r.targetReps}.`],
      minimal: [`Next set: ${r.targetReps}.`],
    };
    return { say: pick(lines[this.style] ?? lines.calm, this.rng), show: `Go! Next set: ${r.targetReps} ${unit}`, tone: 'good' };
  }

  /** Plan for the next training day (tomorrow by default). */
  nextWorkout(days = 1) {
    return planNextWorkout(this.store.sessions(this.exercise), isoDate(this.clock() + days * 86400000));
  }
}
