// Settings sheet: counting mode, the coach's voice (one picker for the whole
// app), personality, ghost.
import { MODES } from '../tracker.js';
import { STYLES } from '../coach.js';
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

  const select = el('select', { class: 'select', 'aria-label': 'Voice' });
  const fillVoices = () => {
    const voices = voice.voices();
    const chosen = voice.voice?.voiceURI;
    select.replaceChildren(
      ...voices.slice(0, 40).map((x, i) => {
        const o = el('option', { value: x.voiceURI }, `${x.name}${i === 0 ? ' (best match)' : ''} · ${x.lang}`);
        if (x.voiceURI === chosen) o.selected = true;
        return o;
      }),
    );
    if (!voices.length) select.append(el('option', {}, voice.supported ? 'Loading voices…' : 'Voice not supported in this browser'));
  };
  fillVoices();
  globalThis.speechSynthesis?.addEventListener?.('voiceschanged', fillVoices, { once: true });
  select.addEventListener('change', () => onChange({ voice: { voiceURI: select.value } }));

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
    voice.say(lines[style.value] ?? lines.calm, { force: true });
  });

  const tip = isApple()
    ? 'Want a more natural voice? On iPhone go to Settings → Accessibility → Spoken Content → Voices → English, download an "Enhanced" or "Premium" voice (e.g. Ava or Zoe), then reopen this app and pick it here.'
    : 'Want a more natural voice? On Android install "Speech Services by Google" and its high-quality voice data (Settings → Accessibility → Text-to-speech). On a computer, Edge has very natural "Online (Natural)" voices.';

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
      el('p', { class: 'small-left muted' }, tip),
    ),
    el('h3', {}, 'Ghost rep'),
    el('div', { class: 'card' }, el('label', { class: 'check' }, ghostOn, el('span', {}, 'Race a see-through replay of your best rep'))),
  );
}
