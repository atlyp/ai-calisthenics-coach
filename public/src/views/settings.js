// Settings sheet: counting mode, the coach's voice (one picker for the whole
// app), personality, ghost.
import { MODES } from '../tracker.js';
import { STYLES } from '../coach.js';
import { NATURAL_VOICES } from '../natural-voice.js';
import { el } from './plan.js';

const isApple = () => /iPhone|iPad|Macintosh/.test(navigator.userAgent);

/**
 * @param {object} o
 * @param {object} o.settings  current settings ({mode, ghostOn, voice: {...}})
 * @param {VoiceCoach} o.voice
 * @param {(patch) => void} o.onChange
 */
export function renderSettings(root, { settings, voice, onChange }) {
  const v = settings.voice;

  // ---- Counting mode
  const modeCards = Object.entries(MODES).map(([k, m]) => {
    const b = el('button', { class: `card option${settings.mode === k ? ' active' : ''}`, type: 'button' }, el('strong', {}, m.label), el('p', {}, m.note));
    b.addEventListener('click', () => {
      onChange({ mode: k });
      modeCards.forEach((x) => x.classList.toggle('active', x === b));
    });
    return b;
  });

  // ---- Voice
  const voiceOn = el('input', { type: 'checkbox' });
  voiceOn.checked = v.enabled;
  voiceOn.disabled = !voice.supported;
  voiceOn.addEventListener('change', () => onChange({ voice: { enabled: voiceOn.checked } }));

  // Natural voices (recorded with an AI voice model, play offline) first, then the phone's own voices.
  const select = el('select', { class: 'select', 'aria-label': 'Voice' });
  const fillVoices = () => {
    const natural = el('optgroup', { label: 'Natural voices (recommended)' },
      ...Object.entries(NATURAL_VOICES).map(([id, nv]) => {
        const o = el('option', { value: `natural:${id}` }, nv.label);
        if (v.engine === 'natural' && v.natural === id) o.selected = true;
        return o;
      }),
    );
    const voices = voice.voices();
    const chosen = voice.voice?.voiceURI;
    const system = el('optgroup', { label: "Your phone's voices" },
      ...voices.slice(0, 40).map((x, i) => {
        const o = el('option', { value: `system:${x.voiceURI}` }, `${x.name}${i === 0 ? ' (best match)' : ''} · ${x.lang}`);
        if (v.engine === 'system' && x.voiceURI === chosen) o.selected = true;
        return o;
      }),
    );
    if (!voices.length) system.append(el('option', { disabled: '' }, voice.systemSupported ? 'Loading voices…' : 'Not available in this browser'));
    select.replaceChildren(natural, system);
  };
  fillVoices();
  globalThis.speechSynthesis?.addEventListener?.('voiceschanged', fillVoices, { once: true });
  select.addEventListener('change', () => {
    const [engine, ...rest] = select.value.split(':');
    const id = rest.join(':');
    onChange({ voice: engine === 'natural' ? { engine, natural: id } : { engine: 'system', voiceURI: id } });
  });

  const slider = (label, key, min, max) => {
    const input = el('input', { type: 'range', min: String(min), max: String(max), step: '0.05', value: String(v[key]) });
    const out = el('span', { class: 'muted' }, `${Number(v[key]).toFixed(2)}×`);
    input.addEventListener('input', () => {
      out.textContent = `${Number(input.value).toFixed(2)}×`;
      onChange({ voice: { [key]: Number(input.value) } });
    });
    return el('label', { class: 'field slider' }, el('span', {}, label), input, out);
  };

  const style = el('select', { class: 'select', 'aria-label': 'Coaching style' });
  for (const [k, s] of Object.entries(STYLES)) {
    const o = el('option', { value: k }, s.label);
    if (k === v.style) o.selected = true;
    style.append(o);
  }
  style.addEventListener('change', () => onChange({ voice: { style: style.value } }));

  const test = el('button', { type: 'button', class: 'primary' }, 'Test voice');
  test.addEventListener('click', () => {
    voice.unlock();
    const lines = {
      hype: "Let's go! 1. 2. 3, nice. Hips up, squeeze your glutes. Boom. 8 reps.",
      calm: 'Ready when you are. 1. 2. 3. Hips up. Set done. 8 reps.',
      minimal: '1. 2. 3. No rep. 8 reps.',
    };
    // Wait for the natural voice to finish downloading (first time only) so the test uses it.
    const ready = voice.natural ? voice.natural.load() : Promise.resolve();
    test.textContent = voice.natural && !voice.usingNatural ? 'Loading voice…' : 'Test voice';
    testStatus.textContent = '';
    ready.then(() => {
      test.textContent = 'Test voice';
      voice.say(lines[style.value] ?? lines.calm, { force: true });
      // Show what actually played, so a silent phone can be diagnosed.
      setTimeout(() => {
        const n = voice.natural;
        testStatus.textContent = !n
          ? 'Playing with the phone voice.'
          : n.lastError
            ? `Natural voice couldn't play here (${n.lastError}), so the phone voice was used. Check your volume.`
            : n.loaded
              ? `Playing the natural voice (${n.useElement ? 'iPhone mode' : 'audio ' + (n.ctx?.state ?? 'off')}). Can't hear it? Turn the volume up.`
              : 'Natural voice failed to download, so the phone voice was used.';
      }, 1500);
    });
  });
  const testStatus = el('p', { class: 'small-left muted', role: 'status' });

  const natTip = 'Natural voices are recorded with Kokoro, an open-source AI voice model. They download once (about 9 MB) and then work offline. Pitch only changes phone voices.' +
    (isApple() ? ' On iPhone they follow the silent switch: flip it off to hear the coach.' : '');
  const tip = isApple()
    ? 'Prefer a phone voice? For a better one, on iPhone go to Settings → Accessibility → Spoken Content → Voices → English, download an "Enhanced" or "Premium" voice (e.g. Ava or Zoe), then reopen this app and pick it here.'
    : 'Prefer a phone voice? On Android install "Speech Services by Google" and its high-quality voice data (Settings → Accessibility → Text-to-speech). On a computer, Edge has very natural "Online (Natural)" voices.';
  // ---- Ghost
  const ghostOn = el('input', { type: 'checkbox' });
  ghostOn.checked = settings.ghostOn;
  ghostOn.addEventListener('change', () => onChange({ ghostOn: ghostOn.checked }));

  root.replaceChildren(
    el('h3', {}, 'Counting mode'),
    el('div', { class: 'options' }, modeCards),
    el('h3', {}, 'Coach voice'),
    el('div', { class: 'card form' },
      el('label', { class: 'check' }, voiceOn, el('span', {}, 'Speak counts and form cues')),
      el('label', { class: 'field wide' }, el('span', {}, 'Voice'), select),
      el('label', { class: 'field wide' }, el('span', {}, 'Personality'), style),
      slider('Speed', 'rate', 0.7, 1.4),
      slider('Pitch', 'pitch', 0.6, 1.4),
      test,
      testStatus,
      el('p', { class: 'small-left muted' }, natTip),
      el('p', { class: 'small-left muted' }, tip),
    ),
    el('h3', {}, 'Ghost rep'),
    el('div', { class: 'card' }, el('label', { class: 'check' }, ghostOn, el('span', {}, 'Race a see-through replay of your best rep'))),
  );
}
