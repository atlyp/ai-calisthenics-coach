// Pull-up rep counter with form checks: a small state machine over the smoothed
// elbow angle, plus per-rep tracking of chin height and leg movement.
//
//   off ──grab bar, arms straight──▶ hang ──start pulling──▶ up ──chin over bar──▶ top
//                                     ▲                       │ (gave up)          │
//                                     │                       ▼                    ▼
//                                     └────arms straight──── down ◀────────────────┘
//                                                             │ pulled again before
//                                                             └─ straightening → up (half rep)
//
// A rep is judged the moment the chin clears the bar (or when you start coming
// back down without clearing it). Faults turn it into a "no rep":
//   chin        – elbows bent to the top but chin stayed below the bar
//   partial     – pull stopped well short of the top
//   no-lockout  – rep started without straightening the arms at the bottom (half rep)
//   kipping     – knees driven up / hips swung to get over the bar
// Letting go of the bar ends the set.
import { Ema } from './geometry.js';

export const PULLUP_DEFAULTS = Object.freeze({
  topAngle: 90, // elbow angle (deg) that counts as "elbows fully bent"
  bottomAngle: 150, // elbow angle that counts as "arms straight"
  startDrop: 10, // degrees below bottomAngle before a pull is considered started
  partialMinDrop: 30, // a pull must bend at least this far below bottomAngle to be called out
  reverseDeg: 20, // degrees of travel back the other way that count as changing direction
  kipTuck: 0.2, // leg shortening (fraction of hanging leg length) that counts as kipping
  kipHipAngle: 140, // shoulder-hip-knee angle below this counts as kipping (side view)
  smoothing: 0.5, // EMA alpha for the elbow angle
  offBarMs: 700, // hands below shoulders this long = set over
  minRise: 0.3, // a failed pull must lift the shoulders this far (upper-arm lengths)
});

export const FAULTS = Object.freeze(['chin', 'partial', 'no-lockout', 'kipping']);

/**
 * How fast the pull was. With body measurements: shoulder rise in upper-arm
 * lengths per second (camera-distance independent). Otherwise: 1 / duration.
 * Only ever compared within a set, so the unit doesn't matter.
 */
export function repSpeed(rep) {
  const rise = rep.startShoulderY - rep.minShoulderY;
  if (Number.isFinite(rise) && rise > 0 && rep.upperArm > 0) {
    return rise / rep.upperArm / (rep.concentricMs / 1000);
  }
  return 1000 / rep.concentricMs;
}

export class PullUpCounter {
  constructor(options = {}) {
    this.opts = { ...PULLUP_DEFAULTS, ...options };
    this.phase = 'off';
    this.reps = 0;
    this.noReps = 0;
    this.angle = new Ema(this.opts.smoothing);
    this.legBaseline = new Ema(0.2);
    this.offSince = null;
    this.rep = null;
    this.downMax = 0;
  }

  /**
   * Feed one frame of features (from pullUpFeatures) at time t (ms).
   * Returns events:
   *   {type: 'set-start'}
   *   {type: 'rep', reps, rep}
   *   {type: 'no-rep', faults: string[], rep}
   *   {type: 'set-end', reps, noReps}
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
          this.rep = null;
          events.push({ type: 'set-end', reps: this.reps, noReps: this.noReps });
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
          this.noReps = 0;
          this.legBaseline.reset();
          events.push({ type: 'set-start' });
        }
        break;

      case 'hang':
        if (f.legLength) this.legBaseline.next(f.legLength);
        if (a < o.bottomAngle - o.startDrop) {
          this.beginRep(t, true, f);
          this.phase = 'up';
          this.track(f, a);
        }
        break;

      case 'up': {
        this.track(f, a);
        const rep = this.rep;
        // If we can't see the face, fall back to elbow angle alone.
        const reachedTop = rep.chinSeen ? rep.chinCleared : a <= o.topAngle;
        if (reachedTop) {
          this.judge(events, [], t);
          this.phase = 'top';
        } else if (a >= rep.minAngle + o.reverseDeg) {
          // Coming back down without getting over the bar. Only a real attempt
          // (the body rose toward the bar) is called out; bending the arms
          // without moving the body is someone adjusting, not a failed rep.
          const rise = rep.startShoulderY - rep.minShoulderY;
          const rose = !Number.isFinite(rise) || !(rep.upperArm > 0) || rise >= o.minRise * rep.upperArm;
          if (!rose) {
            // ignore silently
          } else if (rep.minAngle <= o.topAngle) this.judge(events, ['chin'], t);
          else if (rep.minAngle <= o.bottomAngle - o.partialMinDrop) this.judge(events, ['partial'], t);
          // else: tiny movement (adjusting grip) — ignore silently.
          this.phase = 'down';
          this.downMax = a;
        }
        break;
      }

      case 'top':
        this.track(f, a);
        if (a >= this.rep.minAngle + o.reverseDeg) {
          this.phase = 'down';
          this.downMax = a;
        }
        break;

      case 'down':
        this.downMax = Math.max(this.downMax, a);
        if (a >= o.bottomAngle) {
          this.phase = 'hang';
        } else if (a <= this.downMax - o.reverseDeg) {
          // Started pulling again without straightening the arms.
          this.beginRep(t, false, f);
          this.phase = 'up';
          this.track(f, a);
        }
        break;
    }
    return events;
  }

  beginRep(t, fromLockout, f) {
    this.rep = {
      startedAt: t,
      startShoulderY: f.shoulderY,
      minShoulderY: f.shoulderY,
      upperArm: f.upperArm,
      fromLockout,
      minAngle: Infinity,
      chinSeen: false,
      chinCleared: false,
      maxTuck: 0,
      minHipAngle: 180,
      judged: false,
    };
  }

  track(f, a) {
    const rep = this.rep;
    rep.minAngle = Math.min(rep.minAngle, a);
    if (Number.isFinite(f.shoulderY)) rep.minShoulderY = Math.min(rep.minShoulderY ?? f.shoulderY, f.shoulderY);
    if (f.chinAboveBar !== null && f.chinAboveBar !== undefined) {
      rep.chinSeen = true;
      if (f.chinAboveBar) rep.chinCleared = true;
    }
    const base = this.legBaseline.value;
    if (f.legLength && base) rep.maxTuck = Math.max(rep.maxTuck, 1 - f.legLength / base);
    if (Number.isFinite(f.hipAngle)) rep.minHipAngle = Math.min(rep.minHipAngle, f.hipAngle);
  }

  judge(events, faults, t) {
    const o = this.opts;
    const rep = this.rep;
    if (rep.judged) return;
    rep.judged = true;
    rep.topAt = t;
    rep.concentricMs = Math.max(1, t - rep.startedAt);
    rep.speed = repSpeed(rep);
    const all = [...faults];
    if (!rep.fromLockout) all.push('no-lockout');
    if (rep.maxTuck >= o.kipTuck || rep.minHipAngle < o.kipHipAngle) all.push('kipping');
    rep.faults = all;
    if (all.length === 0) {
      this.reps++;
      events.push({ type: 'rep', reps: this.reps, rep });
    } else {
      this.noReps++;
      events.push({ type: 'no-rep', faults: all, rep });
    }
  }

  get smoothedAngle() {
    return this.angle.value;
  }
}
