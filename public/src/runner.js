// Guided workout: walks through a list of steps one set at a time with rest
// timers, like a trainer standing next to you. Used by Programs and by Gym
// Anywhere. Camera-trackable steps hand off to the rep counter; the rest get a
// "Done" button. If form keeps breaking down, it swaps in the easier version.
import { EXERCISES_BY_ID, getExercise } from './exercises.js';

const LOW_QUALITY = 60; // a set averaging below this is a struggling set
const REGRESS_AFTER = 2; // ...this many in a row on one exercise → go easier

/**
 * A step: {ex?: exercise id, manual?: string, sets, reps (number|string),
 *          rest (s), note?, hold?, easier?, harder?, cue?}
 */
export class GuidedSession {
  constructor({ title = 'Workout', steps = [], clock = () => Date.now(), source = null } = {}) {
    this.title = title;
    this.source = source; // e.g. {program, day} for history
    this.clock = clock;
    this.steps = steps.map((s) => ({ ...s, sets: Math.max(1, s.sets ?? 1) }));
    this.stepIndex = 0;
    this.setIndex = 0;
    this.rest = null; // {until, next: 'set'|'step'}
    this.results = [];
    this.struggles = 0;
    this.finished = this.steps.length === 0;
    this.startedAt = clock();
  }

  get step() {
    return this.steps[this.stepIndex] ?? null;
  }

  get nextStep() {
    return this.steps[this.stepIndex + 1] ?? null;
  }

  /** Can the camera count this step? */
  get tracked() {
    return !!this.step?.ex && !!EXERCISES_BY_ID[this.step.ex];
  }

  get exercise() {
    return this.tracked ? getExercise(this.step.ex) : null;
  }

  get target() {
    return this.step?.reps;
  }

  restLeft() {
    return this.rest ? Math.max(0, Math.ceil((this.rest.until - this.clock()) / 1000)) : null;
  }

  /**
   * Record a finished set and move on. `quality` (0..100) is the set's average
   * rep quality when the camera counted it. Returns what happened:
   *   {type: 'rest'|'next-exercise'|'finished', regress?: exerciseId}
   */
  completeSet({ reps = this.target, quality = null } = {}) {
    if (this.finished) return { type: 'finished' };
    const step = this.step;
    this.results.push({ step: this.stepIndex, name: step.ex ? getExercise(step.ex).name : step.manual, set: this.setIndex + 1, reps, quality });

    let regress = null;
    if (quality !== null && quality < LOW_QUALITY) this.struggles++;
    else if (quality !== null) this.struggles = 0;
    if (this.struggles >= REGRESS_AFTER && this.tracked && this.exercise.easier && this.setIndex + 1 < step.sets) {
      regress = this.exercise.easier;
      this.swapExercise(regress);
    }

    if (this.setIndex + 1 < step.sets) {
      this.setIndex++;
      this.startRest(step.rest, 'set');
      return { type: 'rest', regress };
    }
    return this.advance(step.rest);
  }

  advance(restSec = 0) {
    this.stepIndex++;
    this.setIndex = 0;
    this.struggles = 0;
    if (this.stepIndex >= this.steps.length) {
      this.finished = true;
      this.rest = null;
      return { type: 'finished' };
    }
    this.startRest(restSec, 'step');
    return { type: 'next-exercise' };
  }

  skipStep() {
    if (this.finished) return { type: 'finished' };
    return this.advance(0);
  }

  startRest(sec, next) {
    this.rest = sec > 0 ? { until: this.clock() + sec * 1000, next } : null;
  }

  /** Swap the current step's exercise (e.g. to an easier or harder version). */
  swapExercise(id) {
    if (!this.step) return;
    const from = this.step.ex;
    this.steps[this.stepIndex] = { ...this.step, ex: id, swappedFrom: from };
    this.struggles = 0;
  }

  summary() {
    const minutes = Math.max(1, Math.round((this.clock() - this.startedAt) / 60000));
    const qs = this.results.map((r) => r.quality).filter((q) => q !== null);
    return {
      title: this.title,
      minutes,
      sets: this.results.length,
      quality: qs.length ? Math.round(qs.reduce((a, b) => a + b, 0) / qs.length) : null,
      swaps: this.steps.filter((s) => s.swappedFrom).map((s) => ({ from: s.swappedFrom, to: s.ex })),
    };
  }
}
