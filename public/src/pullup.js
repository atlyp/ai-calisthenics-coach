// Pull-up rep counter: a small state machine over the (smoothed) elbow angle.
//
//   off ──grab bar, arms straight──▶ hang ──start pulling──▶ up ──elbows bent past top──▶ top
//                                     ▲                       │                          │
//                                     └────arms straight──────┴──────────────────────────┘
//
// A rep is counted when you reach the top, and the next one can't start until
// you've come back down to a hang. Letting go of the bar ends the set.
import { Ema } from './geometry.js';

export const PULLUP_DEFAULTS = Object.freeze({
  topAngle: 90, // elbow angle (deg) that counts as "at the top"
  bottomAngle: 150, // elbow angle that counts as "arms straight"
  startDrop: 10, // degrees below bottomAngle before a pull is considered started
  smoothing: 0.5, // EMA alpha for the elbow angle
  offBarMs: 700, // hands below shoulders this long = set over
});

export class PullUpCounter {
  constructor(options = {}) {
    this.opts = { ...PULLUP_DEFAULTS, ...options };
    this.phase = 'off';
    this.reps = 0;
    this.angle = new Ema(this.opts.smoothing);
    this.offSince = null;
  }

  /**
   * Feed one frame of features (from pullUpFeatures) at time t (ms).
   * Returns a list of events: {type: 'set-start'} | {type: 'rep', reps} |
   * {type: 'set-end', reps}.
   */
  update(f, t) {
    const o = this.opts;
    const events = [];
    if (!f?.visible) return events;
    const a = this.angle.next(f.elbowAngle);

    if (this.phase !== 'off') {
      if (!f.onBar) {
        this.offSince ??= t;
        if (t - this.offSince >= o.offBarMs) {
          this.phase = 'off';
          this.offSince = null;
          events.push({ type: 'set-end', reps: this.reps });
        }
        return events;
      }
      this.offSince = null;
    }

    switch (this.phase) {
      case 'off':
        if (f.onBar && a >= o.bottomAngle) {
          this.phase = 'hang';
          this.reps = 0;
          events.push({ type: 'set-start' });
        }
        break;
      case 'hang':
        if (a < o.bottomAngle - o.startDrop) this.phase = 'up';
        break;
      case 'up':
        if (a <= o.topAngle) {
          this.phase = 'top';
          this.reps++;
          events.push({ type: 'rep', reps: this.reps });
        } else if (a >= o.bottomAngle) {
          this.phase = 'hang';
        }
        break;
      case 'top':
        if (a >= o.bottomAngle) this.phase = 'hang';
        break;
    }
    return events;
  }

  get smoothedAngle() {
    return this.angle.value;
  }
}
