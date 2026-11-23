// One tracker per exercise: picks the right counter, scores every rep, and
// applies the counting mode.
//
//   strict – only clean reps count. Bad reps are called out ("no rep") and give
//            no muscle credit.
//   all    – every rep counts, but bad ones are flagged for review later and
//            give less credit to the muscles the fault takes off (a shallow
//            squat heats the glutes less).
import { getExercise, faultInfo } from './exercises.js';
import { RepCounter, HoldCounter, scoreNotes, repEngagement, severity } from './counter.js';
import { PullUpCounter, PULLUP_DEFAULTS } from './pullup.js';
import { pullUpFeatures, bodyFeatures } from './features.js';
import { FAULT_INFO } from './coach.js';

export const MODES = Object.freeze({
  strict: { label: 'Strict', note: "Bad reps don't count." },
  all: { label: 'Count all', note: 'Bad reps count but are flagged, and give the muscles less credit.' },
});

/** Pull-up faults: penalties and how they shift muscle credit. */
export const PULLUP_INFO = Object.freeze({
  chin: { ...FAULT_INFO.chin, penalty: 45, effect: { lats: 0.7, biceps: 0.7, traps: 0.7 }, tip: 'Pull until your chin is clearly over the bar.' },
  partial: { ...FAULT_INFO.partial, penalty: 55, effect: { lats: 0.5, biceps: 0.5, traps: 0.5, rear_delts: 0.5 }, tip: 'Finish the pull: elbows all the way down to your sides.' },
  'no-lockout': { ...FAULT_INFO['no-lockout'], penalty: 30, effect: { lats: 0.7 }, tip: 'Straighten your arms fully between reps. The bottom stretch builds the lats.' },
  kipping: { ...FAULT_INFO.kipping, penalty: 35, effect: { lats: 0.6, biceps: 0.7 }, adds: { hip_flexors: 0.5, abs: 0.3 }, tip: 'Squeeze your glutes, keep your legs still and pull with your back.' },
});

/** Notes {fault: severity} for a pull-up rep, including partial (minor) kipping. */
export function pullupNotes(rep, faults = []) {
  const notes = Object.fromEntries(faults.map((f) => [f, 1]));
  const tuck = severity(rep.maxTuck ?? 0, PULLUP_DEFAULTS.kipTuck * 0.4, PULLUP_DEFAULTS.kipTuck);
  const hip = severity(rep.minHipAngle ?? 180, 165, PULLUP_DEFAULTS.kipHipAngle);
  const kip = Math.max(tuck, hip, notes.kipping ?? 0);
  if (kip > 0.05) notes.kipping = Math.round(kip * 100) / 100;
  return notes;
}

export function infoFor(ex) {
  return ex.kind === 'pullup' ? PULLUP_INFO : faultInfo(ex);
}

/** Scores a stored rep-log entry ({q, n, c}) or live notes against an exercise. */
export function scoreFor(ex, notes) {
  return scoreNotes(notes ?? {}, infoFor(ex), ex.activation);
}

export class ExerciseTracker {
  constructor(exercise = 'pullup', { mode = 'strict', bar = null } = {}) {
    this.ex = typeof exercise === 'string' ? getExercise(exercise) : exercise;
    this.mode = mode;
    this.bar = bar; // bar marked on the camera view ({y0, y1}) or null = estimate from the hands
    this.info = infoFor(this.ex);
    this.counter =
      this.ex.kind === 'pullup' ? new PullUpCounter() : this.ex.kind === 'hold' ? new HoldCounter(this.ex) : new RepCounter(this.ex);
    this.features = { visible: false };
    this.resetSet();
  }

  resetSet() {
    this.reps = 0;
    this.noReps = 0;
    this.flagged = 0;
    this.log = [];
    this.lastRep = null;
  }

  get phase() {
    return this.counter.phase;
  }

  get inSet() {
    return this.ex.kind === 'pullup' ? this.counter.phase !== 'off' : this.counter.inSet;
  }

  /** The rep in progress (for the recorder / ghost). */
  get currentRep() {
    return this.counter.rep;
  }

  /** "Moving through the hard part" – pulses the live muscle map. */
  get working() {
    const ph = this.counter.phase;
    return ph === 'up' || ph === 'top' || ph === 'out' || ph === 'hold';
  }

  update(landmarks, t) {
    const f = this.ex.kind === 'pullup' ? pullUpFeatures(landmarks, { bar: this.bar }) : bodyFeatures(landmarks);
    this.features = f;
    const out = [];
    for (const ev of this.counter.update(f, t)) out.push(...this.translate(ev));
    return out;
  }

  translate(ev) {
    switch (ev.type) {
      case 'set-start':
        this.resetSet();
        return [ev];
      case 'rep':
      case 'no-rep': // from the pull-up counter
        return [this.attempt(pullupNotes(ev.rep, ev.faults ?? []), ev.rep)];
      case 'attempt':
        return [this.attempt(ev.rep.notes, ev.rep)];
      case 'set-end':
        return [{ type: 'set-end', reps: this.reps, noReps: this.noReps, flagged: this.flagged, log: this.log }];
      default:
        return [];
    }
  }

  attempt(notes, rep) {
    const scored = scoreNotes(notes, this.info, this.ex.activation);
    const bad = scored.faults.length > 0;
    const counted = !bad || this.mode === 'all';
    Object.assign(rep, {
      notes,
      quality: scored.quality,
      faults: scored.faults,
      engagement: repEngagement(this.ex.activation, scored),
      counted,
      flagged: bad && counted,
    });
    if (counted) this.reps++;
    else this.noReps++;
    if (rep.flagged) this.flagged++;
    this.lastRep = rep;
    this.log.push({ q: scored.quality, n: notes, c: counted ? 1 : 0 });
    if (counted) return { type: 'rep', reps: this.reps, rep, flagged: rep.flagged, faults: scored.faults };
    return { type: 'no-rep', faults: scored.faults, rep };
  }

  /** The worst current note (for the reason shown under a rep's score). */
  reason(rep) {
    const [id] = Object.entries(rep?.notes ?? {}).sort((a, b) => b[1] - a[1])[0] ?? [];
    return id ? { id, ...this.info[id] } : null;
  }
}
