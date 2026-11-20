// Velocity-based fatigue tracking within a set.
//
// Each rep's concentric (pulling) speed is compared with the fastest rep so far
// in the set. "Velocity loss" is how much slower the latest rep is. Strength
// coaches use velocity loss to stop sets before grinding to failure: ~20%
// means fatigue is building, ~35%+ means you're close to failing.

export const FATIGUE_DEFAULTS = Object.freeze({
  warnLoss: 0.2, // tell the athlete they're slowing down
  stopLoss: 0.35, // tell them to end the set
});

export class FatigueTracker {
  constructor(options = {}) {
    this.opts = { ...FATIGUE_DEFAULTS, ...options };
    this.reset();
  }

  reset() {
    this.speeds = [];
    this.best = 0;
    this.maxLoss = 0;
    this.level = 'fresh';
    this.endedBy = null; // 'velocity' | 'failure' | null
  }

  get lastLoss() {
    const last = this.speeds.at(-1);
    return last && this.best ? Math.max(0, 1 - last / this.best) : 0;
  }

  /**
   * Record a completed rep's speed. Returns {loss, level, changed} where
   * `changed` is true the first time the set reaches a new fatigue level.
   */
  addRep(speed) {
    if (!(speed > 0)) return { loss: this.lastLoss, level: this.level, changed: false };
    this.speeds.push(speed);
    this.best = Math.max(this.best, speed);
    const loss = this.lastLoss;
    this.maxLoss = Math.max(this.maxLoss, loss);
    const level = loss >= this.opts.stopLoss ? 'stop' : loss >= this.opts.warnLoss ? 'slowing' : 'fresh';
    return this.raise(level, loss, 'velocity');
  }

  /** A failed rep (chin short / partial) is the clearest fatigue signal there is. */
  addFailure(faults) {
    if (faults.includes('chin') || faults.includes('partial')) return this.raise('stop', this.lastLoss, 'failure');
    return { loss: this.lastLoss, level: this.level, changed: false };
  }

  raise(level, loss, reason) {
    const rank = { fresh: 0, slowing: 1, stop: 2 };
    const changed = rank[level] > rank[this.level];
    if (changed) {
      this.level = level;
      if (level === 'stop') this.endedBy = reason;
    }
    return { loss, level: this.level, changed };
  }
}
