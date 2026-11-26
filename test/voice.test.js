import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { segments, clipKey, spokenText } from '../public/src/speech.js';
import { VoiceCoach } from '../public/src/coach.js';
import { NATURAL_VOICES } from '../public/src/natural-voice.js';
import { allLines, allPieces } from '../scripts/voice-lines.js';
import { Workout } from '../public/src/workout.js';
import { Store, MemoryStorage } from '../public/src/storage.js';
import { ExerciseTracker } from '../public/src/tracker.js';
import { scriptedSet, createSimDetector } from '../public/src/sim.js';
import { exerciseSet } from '../public/src/puppet.js';
import { getExercise } from '../public/src/exercises.js';

test('lines split into recorded pieces at commas and sentence ends', () => {
  assert.deepEqual(segments('3, nice. Hips up!').map((s) => s.key), ['3', 'nice', 'hips up']);
  assert.deepEqual(segments("Nope, that one doesn't count. Chin didn't clear the bar").map((s) => s.key), ['nope', "that one doesn't count", "chin didn't clear the bar"]);
  assert.deepEqual(segments('Run 1.5 km.').map((s) => s.key), ['run 1point5 km']);
  // Stray punctuation just lengthens the pause.
  const s = segments('No rep. . End the set.');
  assert.deepEqual(s.map((x) => x.key), ['no rep', 'end the set']);
  assert.ok(s[0].pause >= 0.2);
  assert.equal(clipKey('Let’s go!'), "let's go");
});

test('spoken text reads units and doses naturally', () => {
  assert.equal(spokenText('3 × 12'), '3 sets of 12');
  assert.equal(spokenText('3 × 30 s'), '3 sets of 30 seconds');
  assert.equal(spokenText('1 km'), '1 kilometer');
  assert.equal(spokenText('85%'), '85 percent');
});

test('every line of a real workout is made of recorded pieces', () => {
  const pieces = allPieces();
  const covered = (line) => segments(line).every((s) => pieces.has(s.key));
  for (const style of ['hype', 'calm', 'minimal']) {
    const store = new Store(new MemoryStorage());
    let t = 0;
    const w = new Workout({ store, clock: () => t, style, rng: () => 0.42 });
    const tr = new ExerciseTracker('pullup');
    const det = createSimDetector(scriptedSet());
    const said = [];
    for (let i = 0; i < 1200; i++, t += 33) {
      for (const ev of tr.update(det.detect(null, t), t)) said.push(w.handle(ev)?.say);
      said.push(w.tick()?.say);
    }
    const lines = said.filter(Boolean);
    assert.ok(lines.length > 3, `coach spoke (${style})`);
    for (const line of lines) assert.ok(covered(line), `not recorded: "${line}"`);
  }
});

test('every line of other exercises (with form faults) is recorded too', () => {
  const pieces = allPieces();
  for (const id of ['squat', 'pushup', 'glute_bridge', 'plank', 'dip']) {
    const ex = getExercise(id);
    const hold = ex.kind === 'hold';
    const script = exerciseSet(id, { reps: hold ? 20 : 6, hold, fault: hold ? ex.checks?.[0]?.id ?? null : ex.depth ? 'depth' : null });
    for (const style of ['hype', 'calm']) {
      const store = new Store(new MemoryStorage());
      let t = 0;
      const w = new Workout({ store, clock: () => t, style, exercise: id, rng: () => 0.7 });
      const tr = new ExerciseTracker(id, { mode: 'all' });
      const det = createSimDetector(script);
      const said = [];
      for (let i = 0; i < 1500; i++, t += 33) for (const ev of tr.update(det.detect(null, t), t)) said.push(w.handle(ev)?.say);
      for (const line of said.filter(Boolean)) assert.ok(segments(line).every((s) => pieces.has(s.key)), `${id}: not recorded: "${line}"`);
    }
  }
});

test('the recorded voice packs are up to date with what the coach says', (t) => {
  const pieces = allPieces();
  for (const id of Object.keys(NATURAL_VOICES)) {
    const file = new URL(`../public/voices/${id}.json`, import.meta.url);
    if (!fs.existsSync(file)) {
      t.skip(`no pack for ${id}: run scripts/build-voices.js`);
      continue;
    }
    const meta = JSON.parse(fs.readFileSync(file, 'utf8'));
    const missing = [...pieces.keys()].filter((k) => !meta.clips[k]);
    assert.deepEqual(missing.slice(0, 10), [], `${id} is missing ${missing.length} pieces: rerun scripts/build-voices.js`);
    assert.ok(fs.existsSync(new URL(`../public/voices/${meta.pack}`, import.meta.url)), `${meta.pack} exists`);
    assert.ok(allLines().size > 1000);
  }
});

// A stand-in for the natural voice (no Web Audio in Node).
function fakeNatural(recorded) {
  return (id) => ({
    id,
    supported: true,
    loaded: true,
    ctx: {},
    said: [],
    load: () => Promise.resolve(true),
    unlock() {},
    stop() {},
    cancelQueued() {},
    covers: (text) => segments(text).every((s) => recorded.has(s.key)),
    say(text) {
      this.said.push(text);
      return Promise.resolve(true);
    },
  });
}
function fakeSynth() {
  const spoken = [];
  return {
    spoken,
    synth: { speaking: false, pending: false, speak: (u) => spoken.push(u.text), cancel() {}, getVoices: () => [] },
    Utterance: class {
      constructor(text) {
        this.text = text;
      }
    },
  };
}

test('VoiceCoach uses the natural voice by default, and the phone voice for anything not recorded', () => {
  const s = fakeSynth();
  const v = new VoiceCoach({ synth: s.synth, Utterance: s.Utterance, makeNatural: fakeNatural(new Set(['3', 'nice'])) });
  assert.equal(v.settings.engine, 'natural');
  v.say('3, nice');
  assert.deepEqual(v.natural.said, ['3, nice']);
  assert.deepEqual(s.spoken, []);
  v.say('Something never recorded');
  assert.deepEqual(s.spoken, ['Something never recorded']);
});

test('VoiceCoach can switch to phone voices and back', () => {
  const s = fakeSynth();
  const v = new VoiceCoach({ synth: s.synth, Utterance: s.Utterance, makeNatural: fakeNatural(new Set(['3'])) });
  v.configure({ engine: 'system' });
  assert.equal(v.natural, null);
  v.say('3');
  assert.deepEqual(s.spoken, ['3']);
  v.configure({ engine: 'natural', natural: 'am_michael' });
  assert.equal(v.natural.id, 'am_michael');
  v.say('3');
  assert.deepEqual(v.natural.said, ['3']);
});

test('VoiceCoach falls back to the phone voice when the natural voice cannot play', async () => {
  const s = fakeSynth();
  const make = (id) => ({ ...fakeNatural(new Set(['3']))(id), say: () => Promise.resolve(false) });
  const v = new VoiceCoach({ synth: s.synth, Utterance: s.Utterance, makeNatural: make });
  v.say('3');
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(s.spoken, ['3']);
});

test('NaturalVoice reports blocked audio instead of staying silent', async () => {
  const { NaturalVoice } = await import('../public/src/natural-voice.js');
  const n = new NaturalVoice({ fetchImpl: () => {}, AudioCtx: class {} });
  n.index = { 3: [0, 1, 100] };
  n.pack = new ArrayBuffer(1);
  n.ctx = { state: 'interrupted', currentTime: 0, resume: () => Promise.resolve(), decodeAudioData: () => Promise.resolve({ duration: 0.1, getChannelData: () => new Float32Array(8).fill(0.5) }) };
  assert.equal(await n.say('3'), false);
  assert.match(n.lastError, /interrupted/);
  assert.equal(await n.say('3'), false);
  assert.equal(n.broken, true);
});

test('phone voice says repetitions, not "representatives"', async () => {
  const { phoneText } = await import('../public/src/speech.js');
  assert.equal(phoneText('Set done. 8 reps. No rep.'), 'Set done. 8 repetitions. No repetition.');
  assert.equal(phoneText('Reps: 5'), 'Repetitions: 5');
});

test('NaturalVoice refuses a pack whose clips decode to silence', async () => {
  const { NaturalVoice } = await import('../public/src/natural-voice.js');
  const n = new NaturalVoice({ fetchImpl: () => {}, AudioCtx: class {} });
  n.index = { 3: [0, 1, 100] };
  n.pack = new ArrayBuffer(1);
  n.ctx = { state: 'running', currentTime: 0, decodeAudioData: () => Promise.resolve({ duration: 0.1, getChannelData: () => new Float32Array(400) }) };
  assert.equal(await n.say('3'), false);
  assert.match(n.lastError, /silent/);
});
