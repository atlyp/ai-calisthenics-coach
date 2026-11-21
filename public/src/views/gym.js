// Gym Anywhere: photo of wherever you are → what you can train on → a workout
// that uses only what's there. "You already have a gym. You just can't see it yet."
//
// Screens: capture → (scan) → confirm equipment, time, level → (build) → workout.
// Photos are shrunk in the browser, sent once for analysis and never stored.
import { el } from './plan.js';
import { matchExercise } from '../gym/match.js';

const MAX_SIDE = 1568;
const PRESETS = ['pull-up bar', 'low bar (hip height)', 'park bench', 'sturdy chair', 'stairs', 'wall', 'low ledge or step', 'sturdy table', 'doorframe', 'dip bars', 'open floor'];
const SCAN_LINES = ['Scouting your gym…', 'Looking for bars and benches…', 'Checking what can hold your weight…', 'Measuring the floor space…'];
const BUILD_LINES = ['Building your workout…', 'Balancing push, pull, legs and core…', 'Picking the right progressions…', 'Almost ready…'];
const HEIGHT_LABEL = { floor: 'floor', knee: 'knee height', hip: 'hip height', chest: 'chest height', overhead: 'overhead' };

/** Shrink to ≤1568 px on the longest side, JPEG. Returns {base64, dataUrl, quality}. */
export async function prepareImage(source) {
  const w0 = source.videoWidth ?? source.naturalWidth ?? source.width;
  const h0 = source.videoHeight ?? source.naturalHeight ?? source.height;
  const k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * k);
  c.height = Math.round(h0 * k);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  const dataUrl = c.toDataURL('image/jpeg', 0.85);
  return { dataUrl, base64: dataUrl.split(',')[1], quality: photoQuality(c) };
}

/** Rough brightness and sharpness from a small copy: flags dark or blurry photos. */
export function photoQuality(canvas) {
  const W = 160, H = Math.max(1, Math.round((canvas.height / canvas.width) * 160));
  const s = document.createElement('canvas');
  s.width = W;
  s.height = H;
  const g = s.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0, W, H);
  const px = g.getImageData(0, 0, W, H).data;
  const lum = new Float32Array(W * H);
  let sum = 0;
  for (let i = 0; i < W * H; i++) sum += lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  const brightness = sum / (W * H);
  let lap = 0, lap2 = 0, n = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const v = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - W] - lum[i + W];
      lap += v;
      lap2 += v * v;
      n++;
    }
  }
  const sharpness = n ? lap2 / n - (lap / n) ** 2 : 0;
  return { brightness, sharpness, dark: brightness < 45, blurry: sharpness < 40 };
}

async function post(path, body) {
  if (navigator.onLine === false) throw new Error("You're offline. Gym Anywhere needs internet to scout your space.");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  let res;
  try {
    res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
  } catch {
    throw new Error("Couldn't reach the coach. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.');
  return data;
}

/** Turns the AI workout into guided-session steps. */
export function toSteps(workout, choice = {}) {
  const steps = [];
  workout.blocks.forEach((b, bi) =>
    b.exercises.forEach((x, xi) => {
      const pickName = choice[`${bi}.${xi}`] === 'easier' ? x.easier : choice[`${bi}.${xi}`] === 'harder' ? x.harder : x.name;
      const id = pickName === x.name ? x.exercise_id : matchExercise(pickName);
      const n = /^\s*(\d+)\s*$/.exec(x.reps);
      const secs = /^\s*(\d+)\s*s(ec(onds?)?)?\s*$/i.exec(x.reps);
      const step = { label: pickName, sets: x.sets, rest: x.rest_seconds, cue: x.cue, note: `${b.name} · ${x.equipment}` };
      if (id && (n || secs)) Object.assign(step, { ex: id, reps: Number((n ?? secs)[1]), hold: !!secs });
      else Object.assign(step, { manual: pickName, reps: x.reps });
      steps.push(step);
    }),
  );
  return steps;
}

export class GymAnywhere {
  /** @param {HTMLElement} root  @param {{onStart(steps, title), beforeCamera()}} hooks */
  constructor(root, hooks) {
    this.root = root;
    this.hooks = hooks;
    this.stream = null;
    this.photo = null;
    this.scan = null;
    this.workout = null;
    this.choice = {};
    this.level = localStorage.getItem('gym.level') ?? 'beginner';
    this.minutes = 20;
  }

  open() {
    this.capture();
  }

  close() {
    this.stopCamera();
    this.photo = null; // the photo is never kept
    clearInterval(this.ticker);
  }

  stopCamera() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  loading(lines) {
    const msg = el('p', { class: 'loading-msg' }, lines[0]);
    let i = 0;
    clearInterval(this.ticker);
    this.ticker = setInterval(() => (msg.textContent = lines[++i % lines.length]), 1800);
    this.root.replaceChildren(el('div', { class: 'gym-loading' }, el('div', { class: 'spinner' }), msg));
  }

  error(message, retry) {
    clearInterval(this.ticker);
    const again = el('button', { class: 'primary', type: 'button' }, 'Try again');
    again.addEventListener('click', retry);
    const back = el('button', { type: 'button' }, 'New photo');
    back.addEventListener('click', () => this.capture());
    this.root.replaceChildren(el('div', { class: 'card warn-card' }, el('strong', {}, 'Hmm.'), el('p', {}, message)), el('div', { class: 'pill-row' }, again, back));
  }

  // ---- Step 1: capture -------------------------------------------------------------

  async capture() {
    this.stopCamera();
    this.photo = null;
    const video = el('video', { class: 'gym-video', playsinline: '', muted: '', autoplay: '' });
    const shutter = el('button', { class: 'shutter', type: 'button', 'aria-label': 'Take photo' });
    const file = el('input', { type: 'file', accept: 'image/*' });
    const upload = el('label', { class: 'button upload' }, 'Upload photo', file);
    const hint = el('p', { class: 'muted small-left' }, 'Point at the whole area: bars, benches, walls, steps and the floor.');
    this.root.replaceChildren(
      el('div', { class: 'hero-banner' }, el('span', { class: 'kicker' }, 'Gym Anywhere'), el('strong', {}, 'You already have a gym.'), el('p', { class: 'muted' }, "You just can't see it yet. Snap a photo of wherever you are.")),
      el('div', { class: 'gym-cam' }, video, shutter),
      hint,
      el('div', { class: 'pill-row' }, upload),
    );
    file.addEventListener('change', () => file.files?.[0] && this.fromFile(file.files[0]));
    try {
      await this.hooks.beforeCamera?.();
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
      video.srcObject = this.stream;
      await video.play();
      shutter.addEventListener('click', async () => {
        const img = await prepareImage(video);
        this.stopCamera();
        this.review(img);
      });
    } catch {
      shutter.disabled = true;
      hint.textContent = "Camera isn't available (permission denied?). Upload a photo instead.";
    }
  }

  async fromFile(f) {
    this.stopCamera();
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
      this.review(await prepareImage(img));
    } catch {
      this.error("That file couldn't be opened as a photo.", () => this.capture());
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  review(img) {
    this.photo = img;
    const use = el('button', { class: 'primary', type: 'button' }, 'Use this photo');
    const retake = el('button', { type: 'button' }, 'Retake');
    use.addEventListener('click', () => this.doScan());
    retake.addEventListener('click', () => this.capture());
    const q = img.quality;
    const warn = q.dark ? "This photo looks quite dark. A brighter photo gives better results. Retake?" : q.blurry ? 'This photo looks blurry. Hold still and retake for better results?' : null;
    this.root.replaceChildren(
      el('img', { class: 'gym-photo', src: img.dataUrl, alt: 'Your photo' }),
      warn ? el('div', { class: 'card warn-card' }, el('p', {}, `⚠️ ${warn}`)) : null,
      el('div', { class: 'pill-row' }, retake, use),
    );
  }

  // ---- Step 2: scan ----------------------------------------------------------------

  async doScan() {
    const photo = this.photo;
    if (!photo) return this.capture();
    this.loading(SCAN_LINES);
    try {
      this.scan = await post('/api/scan-space', { image: photo.base64, media_type: 'image/jpeg' });
      this.photo = null; // done with it: not kept anywhere
      this.selected = new Set(this.scan.equipment.filter((e) => e.load_bearing).map((e) => e.name));
      this.confirm();
    } catch (err) {
      this.error(err.message, () => this.doScan());
    } finally {
      clearInterval(this.ticker);
    }
  }

  // ---- Step 3: confirm ----------------------------------------------------------------

  confirm() {
    const scan = this.scan;
    const chips = el('div', { class: 'eq-chips' });
    const draw = () => {
      chips.replaceChildren(
        ...scan.equipment.map((e) => {
          const on = this.selected.has(e.name);
          const label = `${e.load_bearing ? '' : '⚠️ '}${e.name}${e.height && e.height !== 'floor' ? ` (${HEIGHT_LABEL[e.height]})` : ''}`;
          const chip = el('button', { type: 'button', class: `eq-chip${on ? ' on' : ''}${e.load_bearing ? '' : ' unsafe'}`, title: e.safety_note || '' }, label);
          chip.addEventListener('click', () => {
            on ? this.selected.delete(e.name) : this.selected.add(e.name);
            draw();
          });
          return chip;
        }),
      );
    };
    draw();
    const add = el('select', { class: 'select' }, el('option', { value: '' }, '+ Add something it missed'), PRESETS.map((p) => el('option', { value: p }, p)));
    add.addEventListener('change', () => {
      const name = add.value;
      if (!name) return;
      if (!scan.equipment.some((e) => e.name === name)) scan.equipment.push({ name, height: '', load_bearing: true, supports: [], safety_note: '' });
      this.selected.add(name);
      add.value = '';
      draw();
    });
    const notes = scan.equipment.filter((e) => !e.load_bearing && e.safety_note).map((e) => `${e.name}: ${e.safety_note}`);
    const choose = (opts, current, onPick, fmt = (x) => x) => {
      const row = el('div', { class: 'seg' });
      for (const o of opts) {
        const b = el('button', { type: 'button', class: o === current ? 'active' : '' }, fmt(o));
        b.addEventListener('click', () => {
          onPick(o);
          row.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
        });
        row.append(b);
      }
      return row;
    };
    const go = el('button', { class: 'primary big-btn', type: 'button' }, 'Build my workout');
    go.addEventListener('click', () => this.build());
    this.root.replaceChildren(
      el('h3', {}, scan.nothing_usable ? 'Nothing to hang from or push on: floor workout it is' : `Found at your ${scan.location_type}`),
      el('p', { class: 'muted small-left' }, 'Tap to remove anything wrong. ⚠️ = might not hold your weight (off by default).'),
      chips,
      add,
      notes.length ? el('p', { class: 'small-left warn-text' }, notes.join(' · ')) : null,
      el('p', { class: 'safety' }, 'Check that anything you hang from or stand on is solid.'),
      el('h3', {}, 'How much time?'),
      choose([10, 20, 30, 45], this.minutes, (m) => (this.minutes = m), (m) => `${m} min`),
      el('h3', {}, 'Your level'),
      choose(['beginner', 'intermediate', 'advanced'], this.level, (l) => {
        this.level = l;
        localStorage.setItem('gym.level', l);
      }, (l) => l[0].toUpperCase() + l.slice(1)),
      go,
    );
  }

  // ---- Step 4/5: build + workout ---------------------------------------------------------

  async build() {
    this.loading(BUILD_LINES);
    try {
      this.workout = await post('/api/build-workout', { equipment: [...this.selected], minutes: this.minutes, level: this.level });
      this.choice = {};
      this.showWorkout();
    } catch (err) {
      this.error(err.message, () => this.build());
    } finally {
      clearInterval(this.ticker);
    }
  }

  showWorkout() {
    const w = this.workout;
    const start = el('button', { class: 'primary big-btn', type: 'button' }, 'Start');
    start.addEventListener('click', () => this.hooks.onStart(toSteps(w, this.choice), w.title));
    const regen = el('button', { type: 'button' }, 'Regenerate');
    regen.addEventListener('click', () => this.build());
    const blocks = w.blocks.map((b, bi) =>
      el(
        'div',
        { class: 'card' },
        el('span', { class: 'kicker' }, b.name),
        b.exercises.map((x, xi) => {
          const key = `${bi}.${xi}`;
          const nameEl = el('strong', {}, x.name);
          const cam = el('small', { class: 'cam-tag' });
          const setCam = (name) => (cam.textContent = matchExercise(name) ? '● camera counts this' : '');
          setCam(x.name);
          const toggle = (kind, label) => {
            const b2 = el('button', { type: 'button', class: 'mini' }, label);
            b2.addEventListener('click', () => {
              const now = this.choice[key] === kind ? null : kind;
              this.choice[key] = now;
              const name = now === 'easier' ? x.easier : now === 'harder' ? x.harder : x.name;
              nameEl.textContent = name;
              setCam(name);
              b2.parentElement.querySelectorAll('button').forEach((y) => y.classList.toggle('active', y === b2 && !!now));
            });
            return b2;
          };
          return el(
            'div',
            { class: 'gym-ex' },
            nameEl,
            el('span', { class: 'dose' }, `${x.sets} × ${x.reps} · rest ${x.rest_seconds}s`),
            x.cue ? el('p', {}, x.cue) : null,
            cam,
            el('div', { class: 'pill-row' }, toggle('easier', 'Easier'), toggle('harder', 'Harder')),
          );
        }),
      ),
    );
    this.root.replaceChildren(
      el('div', { class: 'hero-banner' }, el('span', { class: 'kicker' }, `${w.total_minutes} min · ${this.level}`), el('strong', {}, w.title)),
      ...blocks,
      el('div', { class: 'pill-row' }, regen, start),
    );
  }
}
