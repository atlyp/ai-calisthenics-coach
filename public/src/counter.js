// Generic rep counter + hold timer for every exercise in exercises.js, and the
// rep-quality scoring they share with the pull-up counter.
//
// Reps are tracked on progress p (0 = start position, 1 = full depth):
//
//   off ──in position──▶ ready ──p > beginP──▶ out ──p ≥ 1──▶ hold
//                         ▲                    │ turned early   │ turned back
//                         │                    ▼                ▼
//                         └──── p ≤ lockP ─── back ◀────────────┘
//                                              │ went again before resetting
//                                              └─▶ out  (rep judged with "reset" fault)
//
// A rep is judged when it ends (back at the start, or the next one begins), so
// the full range and the tempo are known.
import { Ema } from './geometry.js';
import { COUNTER_DEFAULTS, RUSHED } from './exercises.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));

/** 0 at `good`, 1 at `bad` (either direction). NaN/null → 0 (not measurable). */
export function severity(value, good, bad) {
  if (value === null || value === undefined || !Number.isFinite(value)) return 0;
  if (bad === good) return value >= bad ? 1 : 0;
  return clamp01((value - good) / (bad - good));
}

/**
 * Scores a finished rep from its notes ({id: severity}).
 * Returns {quality 0..100, faults: ids at severity 1 that fail the rep, factors, adds}.
 */
export function scoreNotes(notes, info, activation = {}) {
  let penalty = 0;
  const faults = [];
  const factors = Object.fromEntries(Object.keys(activation).map((m) => [m, 1]));
  const adds = {};
  for (const [id, sev] of Object.entries(notes)) {
    if (!(sev > 0)) continue;
    const c = info[id] ?? {};
    penalty += (c.penalty ?? 30) * sev;
    if (sev >= (c.fail ?? 1)) faults.push(id);
    for (const [m, e] of Object.entries(c.effect ?? {})) {
      factors[m] = (factors[m] ?? 1) * (1 + sev * (e - 1));
    }
    for (const [m, a] of Object.entries(c.adds ?? {})) adds[m] = (adds[m] ?? 0) + a * sev;
  }
  return { quality: Math.max(0, Math.round(100 - penalty)), faults, factors, adds };
}

/** Per-muscle engagement (0..1+) of one rep: activation × fault factors + extra load. */
export function repEngagement(activation, scored) {
  const out = {};
  for (const [m, a] of Object.entries(activation)) out[m] = a * (scored.factors?.[m] ?? 1);
  for (const [m, a] of Object.entries(scored.adds ?? {})) out[m] = (out[m] ?? 0) + a;
  return out;
}

function trackMetrics(checks, f, rep) {
  for (const c of checks) {
    if (!c.metric) continue;
    const v = c.metric(f);
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    const m = (rep.metrics[c.id] ??= { min: v, max: v });
    if (v < m.min) m.min = v;
    if (v > m.max) m.max = v;
  }
}

function aggValue(c, rep) {
  if (c.value) return c.value(rep);
  const m = rep.metrics[c.id];
  if (!m) return null;
  if (c.agg === 'min') return m.min;
  if (c.agg === 'range') return m.max - m.min;
  return m.max;
}

export class RepCounter {
  /** @param {object} ex exercise definition from exercises.js */
  constructor(ex, options = {}) {
    this.ex = ex;
    this.opts = { ...COUNTER_DEFAULTS, ...(ex.counter ?? {}), ...options };
    this.checks = [...(ex.checks ?? []), RUSHED];
    this.p = new Ema(this.opts.smoothing);
    this.phase = 'off';
    this.inSet = false;
    this.rep = null;
    this.reps = 0; // attempts judged in this set (the tracker decides what counts)
    this.lostSince = null;
    this.lastActive = 0;
  }

  progress(f) {
    const v = this.ex.signal(f);
    if (v === null || v === undefined || !Number.isFinite(v)) return NaN;
    return (this.ex.start - v) / (this.ex.start - this.ex.target);
  }

  /** Feed bodyFeatures at time t (ms). Returns events like the pull-up counter. */
  update(f, t) {
    const o = this.opts;
    const events = [];
    const raw = f?.visible ? this.progress(f) : NaN;
    if (!Number.isFinite(raw)) {
      this.lostSince ??= t;
      if (t - this.lostSince >= o.offMs) this.endSet(events);
      return events;
    }
    this.lostSince = null;
    const p = this.p.next(raw);

    switch (this.phase) {
      case 'off':
        if (p < o.beginP && this.ex.posture(f)) {
          this.phase = 'ready';
          this.poseAt = t;
          this.lastActive = t;
        }
        break;

      case 'ready':
        if (p <= o.beginP && this.ex.posture(f)) this.poseAt = t;
        if (p > o.beginP && t - (this.poseAt ?? -Infinity) <= 600) {
          if (!this.inSet) {
            this.inSet = true;
            this.reps = 0;
            events.push({ type: 'set-start' });
          }
          this.beginRep(t);
          this.phase = 'out';
          this.track(f, p, t);
        } else if (t - (this.poseAt ?? -Infinity) > o.offMs) {
          // Got out of position (stood up from a plank, let go of the bar…).
          this.endSet(events);
        } else if (this.inSet && t - this.lastActive > o.idleMs) {
          this.endSet(events);
          this.phase = this.ex.posture(f) ? 'ready' : 'off';
          this.lastActive = t;
        }
        break;

      case 'out':
        this.track(f, p, t);
        if (p >= 1) this.phase = 'hold';
        else if (p <= this.rep.maxP - o.reverseP) {
          if (this.rep.maxP >= o.minP) {
            this.phase = 'back';
          } else {
            this.rep = null; // a wobble, not a rep
            this.phase = 'ready';
            this.lastActive = t;
          }
        }
        break;

      case 'hold':
        this.track(f, p, t);
        if (p <= this.rep.maxP - o.reverseP) this.phase = 'back';
        break;

      case 'back':
        this.track(f, p, t);
        this.rep.minBackP = Math.min(this.rep.minBackP, p);
        if (p <= o.lockP) {
          this.judge(events, t, true);
          this.phase = 'ready';
        } else if (p >= this.rep.minBackP + o.reverseP) {
          // Went again without getting back to the start.
          this.judge(events, t, false);
          this.beginRep(t);
          this.phase = 'out';
          this.track(f, p, t);
        }
        break;
    }
    return events;
  }

  beginRep(t) {
    this.rep = { startedAt: t, maxP: -Infinity, maxPAt: t, minBackP: Infinity, nearTop: null, metrics: {} };
  }

  track(f, p, t) {
    const rep = this.rep;
    if (p > rep.maxP) {
      rep.maxP = p;
      rep.maxPAt = t;
    }
    // Time spent near the turning point (glute squeeze, pauses).
    if (p >= Math.max(0.9, rep.maxP - 0.06)) {
      rep.nearTop ??= { from: t, to: t };
      rep.nearTop.to = t;
    } else if (rep.nearTop && p < rep.maxP - 0.15) {
      rep.nearTopDone ??= rep.nearTop;
    }
    trackMetrics(this.checks, f, rep);
  }

  judge(events, t, reset) {
    const o = this.opts;
    const rep = this.rep;
    this.rep = null;
    this.lastActive = t;
    rep.endedAt = t;
    rep.outMs = Math.max(1, rep.maxPAt - rep.startedAt);
    rep.backMs = Math.max(1, t - rep.maxPAt);
    const concentricOut = this.ex.concentric === 'out';
    rep.concentricMs = concentricOut ? rep.outMs : rep.backMs;
    rep.eccentricMs = concentricOut ? rep.backMs : rep.outMs;
    const top = rep.nearTopDone ?? rep.nearTop;
    rep.topHoldMs = top ? top.to - top.from : 0;
    rep.topAt = rep.maxPAt;
    // Speed: range of motion (in units of the full range) per second of effort.
    rep.speed = Math.max(0.05, Math.min(rep.maxP, 1.2)) / (rep.concentricMs / 1000);

    const notes = {};
    if (this.ex.depth) notes.depth = severity(rep.maxP, 1, o.depthBad);
    if (this.ex.reset && !reset) notes.reset = 1;
    for (const c of this.checks) {
      const sev = severity(aggValue(c, rep), c.good, c.bad);
      if (sev > 0) notes[c.id] = sev;
    }
    rep.notes = round2(notes);
    this.reps++;
    events.push({ type: 'attempt', rep });
  }

  endSet(events) {
    if (this.rep && this.phase === 'back') this.judge(events, this.rep.maxPAt + 1, false);
    this.rep = null;
    if (this.inSet) events.push({ type: 'set-end' });
    this.inSet = false;
    this.phase = 'off';
    this.p.reset();
  }

  get progressValue() {
    return this.p.value;
  }
}

function round2(notes) {
  const out = {};
  for (const [k, v] of Object.entries(notes)) if (v > 0.005) out[k] = Math.round(v * 100) / 100;
  return out;
}

/**
 * Hold timer (plank, wall sit…): every second in position is one "rep". A
 * second where form broke has notes (and faults) like a bad rep.
 */
export class HoldCounter {
  constructor(ex, options = {}) {
    this.ex = ex;
    this.opts = { offMs: 1200, ...(ex.counter ?? {}), ...options };
    this.phase = 'off';
    this.inSet = false;
    this.lostSince = null;
    this.second = null;
    this.reps = 0;
  }

  update(f, t) {
    const events = [];
    const inPose = f?.visible && this.ex.posture(f);
    if (!inPose) {
      if (this.inSet) {
        this.lostSince ??= t;
        if (t - this.lostSince >= this.opts.offMs) {
          this.inSet = false;
          this.phase = 'off';
          this.second = null;
          events.push({ type: 'set-end' });
        }
      }
      return events;
    }
    this.lostSince = null;
    if (!this.inSet) {
      this.inSet = true;
      this.phase = 'hold';
      this.reps = 0;
      this.second = { from: t, worst: {} };
      events.push({ type: 'set-start' });
    }
    const s = this.second;
    for (const c of this.ex.checks ?? []) {
      const sev = severity(c.metric?.(f), c.good, c.bad);
      if (sev > (s.worst[c.id] ?? 0)) s.worst[c.id] = sev;
    }
    if (t - s.from >= 1000) {
      this.reps++;
      const rep = {
        startedAt: s.from, endedAt: t, hold: true, second: this.reps,
        concentricMs: 1000, notes: round2(s.worst),
      };
      events.push({ type: 'attempt', rep });
      this.second = { from: s.from + 1000, worst: {} };
    }
    return events;
  }
}
