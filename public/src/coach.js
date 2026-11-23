// What the coach says, and a wrapper around the browser's speech synthesis
// with voice choice, speed, pitch and a few coaching personalities, so it
// sounds like a person and not a counter.
import { LM } from './landmarks.js';
import { NaturalVoice, NATURAL_VOICES, DEFAULT_NATURAL } from './natural-voice.js';
import { phoneText } from './speech.js';

export const FAULT_INFO = Object.freeze({
  chin: { say: "Chin didn't clear the bar", show: "Chin didn't clear the bar", joints: [LM.NOSE] },
  partial: { say: 'Pull higher', show: 'Partial rep: pull higher', joints: [LM.LEFT_ELBOW, LM.RIGHT_ELBOW] },
  'no-lockout': {
    say: 'Half rep. Straighten your arms at the bottom',
    show: 'Half rep: straighten your arms at the bottom',
    joints: [LM.LEFT_ELBOW, LM.RIGHT_ELBOW],
  },
  kipping: {
    say: 'No kipping. Keep it strict',
    show: 'Kipping: keep your legs still',
    joints: [LM.LEFT_KNEE, LM.RIGHT_KNEE, LM.LEFT_HIP, LM.RIGHT_HIP],
  },
});

/** Coaching personalities: how much the coach talks, and how. */
export const STYLES = Object.freeze({
  hype: {
    label: 'Hype coach',
    start: ["Let's go!", "Alright, let's get it.", 'Here we go. Make every rep count.'],
    praise: ['nice', "that's it", 'beautiful', 'strong', 'perfect'],
    praiseEvery: 3,
    noRep: ["Nope, that one doesn't count.", "That one doesn't count."],
    flagged: ['Counted, but', 'Okay, but'],
    end: ['Nice set! {reps}.', 'Boom. {reps}. Shake it out.', 'Great work. {reps}.'],
  },
  calm: {
    label: 'Calm coach',
    start: ['Ready when you are.', 'Okay. Nice and controlled.'],
    praise: ['good', 'nice form'],
    praiseEvery: 5,
    noRep: ['No rep.', 'Not quite.'],
    flagged: ['Counted.'],
    end: ['Set done. {reps}.', 'Good set. {reps}.'],
  },
  minimal: {
    label: 'Counts only',
    start: ['Go.'],
    praise: [],
    praiseEvery: 0,
    noRep: ['No rep.'],
    flagged: [''],
    end: ['{reps}.'],
  },
});

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length) % arr.length];
const repsText = (n, unit = 'rep') => `${n} ${n === 1 ? unit : `${unit}s`}`;

/**
 * Maps a tracker event to {say, show, tone} for the voice and the screen, or null.
 * `info` describes faults ({id: {say, show}}), `hold` = the score is seconds.
 */
export function coachLine(ev, { style = 'calm', rng = Math.random, info = FAULT_INFO, hold = false } = {}) {
  const s = STYLES[style] ?? STYLES.calm;
  const cue = (faults) => (faults ?? []).map((f) => info[f]).filter(Boolean);
  switch (ev.type) {
    case 'set-start':
      return { say: pick(s.start, rng), show: 'Set started', tone: 'info' };
    case 'rep': {
      const n = ev.reps;
      if (hold) {
        if (n % 10 !== 0) return { say: '', show: null, tone: 'good' };
        return { say: n === 30 && style === 'hype' ? '30 seconds. Keep breathing.' : `${n} seconds`, show: null, tone: 'good' };
      }
      if (ev.flagged) {
        const c = cue(ev.faults);
        return {
          say: `${n}. ${pick(s.flagged, rng)} ${c[0]?.say ?? ''}`.replace(/\s+/g, ' ').trim(),
          show: `Rep ${n} counted · flagged: ${c.map((i) => i.show).join(' · ')}`,
          tone: 'warn',
        };
      }
      const great = (ev.rep?.quality ?? 100) >= 95;
      const praise = s.praiseEvery && great && n % s.praiseEvery === 0 && s.praise.length ? `, ${pick(s.praise, rng)}` : '';
      return { say: `${n}${praise}`, show: null, tone: 'good' };
    }
    case 'no-rep': {
      const c = cue(ev.faults);
      if (hold) return { say: c[0]?.say ?? '', show: c.map((i) => i.show).join(' · '), tone: 'bad', throttle: true };
      return {
        say: `${pick(s.noRep, rng)} ${c[0]?.say ?? ''}`.trim(),
        show: c.map((i) => i.show).join(' · '),
        tone: 'bad',
      };
    }
    case 'set-end': {
      if (ev.reps === 0 && !ev.noReps) return null;
      const reps = hold ? repsText(ev.reps, 'second') : repsText(ev.reps);
      return { say: pick(s.end, rng).replace('{reps}', reps), show: `Set done: ${reps}`, tone: 'info' };
    }
    default:
      return null;
  }
}

// ---- Voices -------------------------------------------------------------------------

const GOOD = /natural|neural|premium|enhanced|wavenet|journey|studio|siri/i;
const KNOWN = /samantha|ava|allison|zoe|evan|nathan|joelle|noelle|aria|jenny|guy|davis|emma|brian|andrew|libby|sonia|ryan|serena|karen|daniel|moira|tessa/i;
const NOVELTY = /compact|espeak|albert|bad news|bahh|bells|boing|bubbles|cellos|jester|organ|superstar|trinoids|whisper|wobble|zarvox|hysterical|junior|ralph|fred|kathy|grandma|grandpa|rocko|shelley|reed|flo|eddy|sandy/i;

/** Scores how human a voice is likely to sound (higher = better). */
export function voiceScore(v, lang = 'en') {
  const name = `${v.name} ${v.voiceURI ?? ''}`;
  let score = 0;
  if (GOOD.test(name)) score += 5;
  if (/google/i.test(name)) score += 3;
  if (KNOWN.test(name)) score += 2;
  if (NOVELTY.test(name)) score -= 8;
  const vl = (v.lang ?? '').toLowerCase().replace('_', '-');
  if (vl.startsWith(lang.toLowerCase().slice(0, 2))) score += 3;
  if (vl === 'en-us') score += 1;
  if (v.localService) score += 0.5; // works offline
  return score;
}

/** Voices best-first, limited to the user's language when there are any. */
export function rankVoices(voices, lang = 'en') {
  const base = lang.slice(0, 2).toLowerCase();
  const same = voices.filter((v) => (v.lang ?? '').toLowerCase().startsWith(base));
  return [...(same.length ? same : voices)].sort((a, b) => voiceScore(b, lang) - voiceScore(a, lang));
}

// `engine`: 'natural' = pre-recorded human-sounding voice (natural-voice.js),
// falling back to the system voice for anything not recorded; 'system' = the
// phone's built-in speech voices only.
export const VOICE_DEFAULTS = Object.freeze({ enabled: true, engine: 'natural', natural: DEFAULT_NATURAL, voiceURI: null, rate: 1, pitch: 1, style: 'hype' });

export class VoiceCoach {
  constructor({
    synth = globalThis.speechSynthesis,
    Utterance = globalThis.SpeechSynthesisUtterance,
    settings = {},
    now = () => Date.now(),
    makeNatural = (id) => new NaturalVoice({ id }),
  } = {}) {
    this.synth = synth;
    this.Utterance = Utterance;
    this.now = now;
    this.makeNatural = makeNatural;
    this.systemSupported = !!(synth && Utterance);
    this.settings = { ...VOICE_DEFAULTS, ...settings };
    if (!NATURAL_VOICES[this.settings.natural]) this.settings.natural = DEFAULT_NATURAL;
    this.natural = null;
    this.setupNatural();
    this.supported = this.systemSupported || !!this.natural?.supported;
    this.enabled = this.supported && this.settings.enabled;
    this.lastSaid = { text: '', at: 0 };
  }

  setupNatural() {
    const want = this.settings.engine === 'natural' ? this.settings.natural : null;
    if (this.natural?.id === want) return;
    const ctx = this.natural?.ctx;
    this.natural?.stop();
    this.natural = want ? this.makeNatural(want) : null;
    if (this.natural && ctx) this.natural.ctx = ctx; // keep an already-unlocked audio context
    this.natural?.load();
  }

  /** True when lines are being played in the natural voice. */
  get usingNatural() {
    return !!this.natural?.loaded;
  }

  /** All system voices, best first. May be empty until the browser loads them. */
  voices(lang = globalThis.navigator?.language ?? 'en') {
    if (!this.systemSupported) return [];
    return rankVoices(this.synth.getVoices?.() ?? [], lang);
  }

  get voice() {
    const all = this.voices();
    return all.find((v) => v.voiceURI === this.settings.voiceURI) ?? all[0] ?? null;
  }

  configure(patch) {
    this.settings = { ...this.settings, ...patch };
    if ('engine' in patch || 'natural' in patch) {
      this.setupNatural();
      this.supported = this.systemSupported || !!this.natural?.supported;
    }
    if ('enabled' in patch) this.setEnabled(patch.enabled);
  }

  /** iOS only allows speech after a user gesture: call this from a tap handler. */
  unlock() {
    this.natural?.unlock();
    if (!this.systemSupported || this.unlocked) return;
    this.unlocked = true;
    const u = new this.Utterance('');
    u.volume = 0;
    this.synth.speak(u);
  }

  /** Speak now. `throttle` skips a line identical to one said in the last 4 s. */
  say(text, { throttle = false, force = false } = {}) {
    if ((!this.enabled && !force) || !this.supported || !text) return;
    const t = this.now();
    if (throttle && text === this.lastSaid.text && t - this.lastSaid.at < 4000) return;
    this.lastSaid = { text, at: t };

    // Natural voice when every piece of the line is recorded and audio is unlocked.
    // If it can't play (e.g. iPhone blocks the audio), say the line with the phone voice instead.
    if (this.natural?.ctx && !this.natural.broken && this.natural.covers(text)) {
      if (this.systemSupported && (this.synth.speaking || this.synth.pending)) this.synth.cancel();
      const said = this.lastSaid;
      Promise.resolve(this.natural.say(text, { rate: this.settings.rate }))
        .catch(() => false)
        .then((ok) => {
          if (!ok && this.lastSaid === said) this.speakSystem(text);
        });
      return;
    }
    this.speakSystem(text);
  }

  speakSystem(text) {
    if (!this.systemSupported) return;
    this.natural?.cancelQueued();
    // Never let feedback pile up behind the action: drop anything still queued.
    if (this.synth.pending) this.synth.cancel();
    const u = new this.Utterance(phoneText(text));
    const v = this.voice;
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    } else {
      u.lang = 'en-US';
    }
    u.rate = this.settings.rate;
    u.pitch = this.settings.pitch;
    this.synth.speak(u);
  }

  setEnabled(on) {
    this.enabled = !!on && this.supported;
    this.settings.enabled = !!on;
    if (!this.enabled) {
      this.natural?.stop();
      if (this.systemSupported) this.synth.cancel();
    }
  }
}
