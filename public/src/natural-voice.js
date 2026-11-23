// Plays the coach's lines in a natural, human-sounding voice from clips
// pre-recorded with the open-source Kokoro-82M TTS model (see
// scripts/build-voices.js). The phone never runs the model: it downloads one
// small pack per voice (cached offline by the service worker) and plays clips
// with the Web Audio API, so a rep count is heard the moment the rep lands.
import { segments } from './speech.js';

export const NATURAL_VOICES = Object.freeze({
  af_heart: { label: 'Heart (natural, female)' },
  // am_michael: { label: 'Michael (natural, male)' }, // re-enable once its pack is built
});
export const DEFAULT_NATURAL = 'af_heart';

// Pre-decoded at load so the first reps play without any delay.
const WARM = [...Array.from({ length: 30 }, (_, i) => String(i + 1)), 'no rep', "let's go", 'go', 'nice', 'good'];

// iPhone/iPad can report Web Audio as running yet output nothing, so there the
// clips play through an <audio> element, the way browser music plays.
const isIOS = () => {
  const nav = globalThis.navigator;
  return !!nav && (/iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1));
};

/** A 50 ms silent WAV, played inside a tap to unlock the <audio> element. */
function silentWav() {
  const n = 1200, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  return new Blob([buf], { type: 'audio/wav' });
}

export class NaturalVoice {
  constructor({ id = DEFAULT_NATURAL, base = 'voices/', fetchImpl = globalThis.fetch?.bind(globalThis), AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext, AudioEl = globalThis.Audio, useElement = isIOS() } = {}) {
    this.id = id;
    this.base = base;
    this.fetch = fetchImpl;
    this.AudioCtx = AudioCtx;
    this.AudioEl = AudioEl;
    this.useElement = !!(useElement && AudioEl && globalThis.URL?.createObjectURL);
    this.supported = !!(fetchImpl && (AudioCtx || this.useElement));
    this.audio = null; // the <audio> element (element mode)
    this.urls = new Map(); // key -> blob URL (element mode)
    this.index = null; // key -> [offset, length, ms]
    this.pack = null; // ArrayBuffer with every clip
    this.decoded = new Map(); // key -> Promise<AudioBuffer>
    this.playing = []; // scheduled sources: {src, start, end}
    this.ready = null;
    this.ctx = null;
    this.failures = 0; // lines that couldn't play (blocked audio, undecodable clip)
    this.lastError = null;
  }

  /** Gave up after repeated playback failures: the phone voice takes over. */
  get broken() {
    return this.failures >= 2;
  }

  fail(err) {
    this.failures++;
    this.lastError = String(err?.message ?? err);
    console.warn('Natural voice could not play', err);
    return false;
  }

  /** Resumes the audio context (iOS can leave it 'suspended' or 'interrupted'). Resolves its state. */
  async wake() {
    if (this.ctx.state !== 'running') {
      await Promise.race([this.ctx.resume?.(), new Promise((r) => setTimeout(r, 400))]).catch(() => {});
    }
    return this.ctx.state;
  }

  /** Starts downloading the voice (once). Resolves true when it can speak. */
  load() {
    if (!this.supported) return Promise.resolve(false);
    this.ready ??= (async () => {
      const meta = await (await this.fetch(`${this.base}${this.id}.json`)).json();
      const res = await this.fetch(`${this.base}${meta.pack}`);
      if (!res.ok) throw new Error(`Voice pack ${res.status}`);
      this.pack = await res.arrayBuffer();
      this.index = meta.clips;
      if (this.ctx) this.warm();
      return true;
    })().catch((err) => {
      console.warn('Natural voice unavailable, using the built-in voice', err);
      this.ready = null; // allow a retry later (e.g. back online)
      return false;
    });
    return this.ready;
  }

  get loaded() {
    return !!this.index;
  }

  /** Must run inside a tap on iPhone, or audio stays blocked. */
  unlock() {
    if (!this.supported) return;
    if (this.useElement) {
      if (!this.audio) {
        this.audio = new this.AudioEl();
        this.audio.setAttribute?.('playsinline', '');
        this.ctx = { state: 'running', element: true }; // marks audio as unlocked
      }
      if (!this.audio.src || this.audio.paused) {
        this.audio.src = URL.createObjectURL(silentWav());
        this.audio.play()?.catch?.(() => {});
      }
      return;
    }
    if (!this.ctx) {
      this.ctx = new this.AudioCtx();
      if (this.loaded) this.warm();
    }
    if (this.ctx.state !== 'running') this.ctx.resume?.()?.catch?.(() => {});
    // A silent tick fully unlocks output on iOS.
    const b = this.ctx.createBuffer(1, 1, 22050);
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    s.connect(this.ctx.destination);
    s.start(0);
  }

  warm() {
    if (this.useElement) return;
    for (const k of WARM) if (this.index[k]) this.decode(k).catch(() => {});
  }

  /** True if every piece of `text` has a recording. */
  covers(text) {
    if (!this.loaded) return false;
    const segs = segments(text);
    return segs.length > 0 && segs.every((s) => this.index[s.key]);
  }

  decode(key) {
    if (!this.decoded.has(key)) {
      const [off, len] = this.index[key];
      // decodeAudioData detaches its input, so give it a copy of the slice.
      const p = this.ctx.decodeAudioData(this.pack.slice(off, off + len));
      this.decoded.set(key, p);
      p.catch(() => this.decoded.delete(key));
    }
    return this.decoded.get(key);
  }

  /** Stops anything still waiting to play (keeps the word being said now). */
  cancelQueued() {
    if (this.useElement) {
      this.token = {}; // the running line stops after its current piece
      return;
    }
    const now = this.ctx?.currentTime ?? 0;
    this.playing = this.playing.filter((p) => {
      if (p.start > now + 0.01) {
        try {
          p.src.stop();
        } catch {}
        return false;
      }
      return p.end > now;
    });
  }

  stop() {
    if (this.useElement) {
      this.token = {};
      this.audio?.pause();
      return;
    }
    for (const p of this.playing) {
      try {
        p.src.stop();
      } catch {}
    }
    this.playing = [];
  }

  /** Speaks `text`. Returns false if it isn't fully recorded or audio isn't ready. */
  async say(text, { rate = 1 } = {}) {
    if (!this.ctx || !this.covers(text)) return false;
    const segs = segments(text);
    if (this.useElement) return this.sayElement(segs, rate);
    this.cancelQueued();
    const token = (this.token = {});
    let buffers;
    try {
      const [state, decoded] = await Promise.all([this.wake(), Promise.all(segs.map((s) => this.decode(s.key)))]);
      if (state !== 'running') throw new Error(`audio is ${state}`);
      buffers = decoded;
    } catch (err) {
      return this.token === token ? this.fail(err) : true;
    }
    if (this.token !== token) return true; // a newer line replaced this one
    this.failures = 0;
    this.lastError = null;
    const now = this.ctx.currentTime;
    let t = Math.max(now + 0.01, ...this.playing.map((p) => p.end));
    segs.forEach((s, i) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buffers[i];
      src.playbackRate.value = rate;
      src.connect(this.ctx.destination);
      src.start(t);
      const end = t + buffers[i].duration / rate;
      this.playing.push({ src, start: t, end });
      t = end + (i < segs.length - 1 ? s.pause / rate : 0);
    });
    return true;
  }

  url(key) {
    if (!this.urls.has(key)) {
      const [off, len] = this.index[key];
      this.urls.set(key, URL.createObjectURL(new Blob([this.pack.slice(off, off + len)], { type: 'audio/mpeg' })));
    }
    return this.urls.get(key);
  }

  /** Element mode: plays the pieces one after another. Resolves once the first is audible (or failed). */
  sayElement(segs, rate) {
    const token = (this.token = {});
    const a = this.audio;
    return new Promise((resolve) => {
      let first = true;
      const run = async () => {
        for (const [i, s] of segs.entries()) {
          if (this.token !== token) break;
          a.src = this.url(s.key);
          a.playbackRate = rate;
          try {
            await a.play();
          } catch (err) {
            if (first) resolve(this.token === token ? this.fail(err) : true);
            return;
          }
          if (first) {
            first = false;
            this.failures = 0;
            this.lastError = null;
            resolve(true);
          }
          await new Promise((r) => {
            a.onended = a.onerror = r;
            a.onpause = r;
          });
          if (i < segs.length - 1 && s.pause) await new Promise((r) => setTimeout(r, (s.pause / rate) * 1000));
        }
        if (first) resolve(true);
      };
      run();
    });
  }
}
