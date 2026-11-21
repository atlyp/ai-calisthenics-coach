import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coachLine, VoiceCoach, FAULT_INFO, STYLES, rankVoices, voiceScore } from '../public/src/coach.js';
import { FAULTS } from '../public/src/pullup.js';

test('every fault has coaching text', () => {
  for (const f of FAULTS) {
    assert.ok(FAULT_INFO[f]?.say && FAULT_INFO[f]?.show, f);
  }
});

test('rep events speak the count', () => {
  assert.equal(coachLine({ type: 'rep', reps: 7 }).say, '7');
});

test('no-rep speaks the first fault and shows all', () => {
  const line = coachLine({ type: 'no-rep', faults: ['chin', 'kipping'] }, { rng: () => 0 });
  assert.equal(line.say, "No rep. Chin didn't clear the bar");
  assert.match(line.show, /Chin.*Kipping/);
  assert.equal(line.tone, 'bad');
});

test('set summary uses singular/plural and skips empty sets', () => {
  const o = { rng: () => 0 };
  assert.equal(coachLine({ type: 'set-end', reps: 1, noReps: 0 }, o).say, 'Set done. 1 rep.');
  assert.equal(coachLine({ type: 'set-end', reps: 5, noReps: 2 }, o).say, 'Set done. 5 reps.');
  assert.equal(coachLine({ type: 'set-end', reps: 45 }, { ...o, hold: true }).say, 'Set done. 45 seconds.');
  assert.equal(coachLine({ type: 'set-end', reps: 0, noReps: 0 }), null);
});

test('every style has lines for every event', () => {
  for (const [name, s] of Object.entries(STYLES)) {
    for (const k of ['start', 'noRep', 'flagged', 'end']) assert.ok(s[k].length, `${name}.${k}`);
    for (const ev of [{ type: 'set-start' }, { type: 'rep', reps: 3 }, { type: 'no-rep', faults: ['chin'] }, { type: 'set-end', reps: 3 }]) {
      assert.ok(coachLine(ev, { style: name }), `${name} ${ev.type}`);
    }
  }
});

test('the hype coach praises great reps now and then; flagged reps name the fault', () => {
  const o = { style: 'hype', rng: () => 0 };
  assert.equal(coachLine({ type: 'rep', reps: 2, rep: { quality: 100 } }, o).say, '2');
  assert.equal(coachLine({ type: 'rep', reps: 3, rep: { quality: 100 } }, o).say, '3, nice');
  assert.equal(coachLine({ type: 'rep', reps: 3, rep: { quality: 70 } }, o).say, '3');
  const flagged = coachLine({ type: 'rep', reps: 4, flagged: true, faults: ['chin'] }, o);
  assert.equal(flagged.say, "4. Counted, but Chin didn't clear the bar");
  assert.equal(flagged.tone, 'warn');
  assert.match(flagged.show, /Rep 4 counted · flagged/);
});

test('holds only speak every 10 seconds', () => {
  assert.equal(coachLine({ type: 'rep', reps: 7 }, { hold: true }).say, '');
  assert.equal(coachLine({ type: 'rep', reps: 20 }, { hold: true }).say, '20 seconds');
});

test('rankVoices prefers natural-sounding voices in your language', () => {
  const voices = [
    { name: 'Zarvox', lang: 'en-US', voiceURI: 'Zarvox' },
    { name: 'Microsoft David', lang: 'en-US', voiceURI: 'david' },
    { name: 'Google español', lang: 'es-ES', voiceURI: 'g-es' },
    { name: 'Microsoft Aria Online (Natural)', lang: 'en-US', voiceURI: 'aria' },
    { name: 'Google UK English Female', lang: 'en-GB', voiceURI: 'g-uk' },
  ];
  const ranked = rankVoices(voices, 'en-US').map((v) => v.voiceURI);
  assert.equal(ranked[0], 'aria');
  assert.equal(ranked.at(-1), 'Zarvox');
  assert.ok(!ranked.includes('g-es'));
  assert.ok(voiceScore(voices[4], 'en') > voiceScore(voices[1], 'en'));
});

function fakeSynth() {
  const synth = { spoken: [], cancelled: 0, pending: false, utterances: [] };
  synth.speak = (u) => (synth.spoken.push(u.text), synth.utterances.push(u));
  synth.cancel = () => synth.cancelled++;
  class Utterance {
    constructor(text) {
      this.text = text;
    }
  }
  return { synth, Utterance };
}

test('VoiceCoach speaks, and drops queued speech so feedback stays current', () => {
  const { synth, Utterance } = fakeSynth();
  const v = new VoiceCoach({ synth, Utterance });
  v.say('1');
  assert.equal(synth.cancelled, 0);
  synth.pending = true;
  v.say('2');
  assert.equal(synth.cancelled, 1);
  assert.deepEqual(synth.spoken, ['1', '2']);
});

test('VoiceCoach can be muted', () => {
  const { synth, Utterance } = fakeSynth();
  const v = new VoiceCoach({ synth, Utterance });
  v.setEnabled(false);
  v.say('hello');
  assert.deepEqual(synth.spoken, []);
});

test('VoiceCoach is a no-op where speech is unsupported', () => {
  const v = new VoiceCoach({ synth: undefined, Utterance: undefined });
  assert.equal(v.supported, false);
  v.unlock();
  v.say('hello'); // must not throw
});

test('VoiceCoach uses the chosen voice, speed and pitch, and throttles repeats', () => {
  const { synth, Utterance } = fakeSynth();
  const voices = [{ name: 'A', lang: 'en-US', voiceURI: 'a' }, { name: 'Samantha', lang: 'en-US', voiceURI: 's' }];
  synth.getVoices = () => voices;
  let now = 0;
  const v = new VoiceCoach({ synth, Utterance, settings: { voiceURI: 'a', rate: 0.9, pitch: 1.1 }, now: () => now });
  v.say('Hips up');
  assert.equal(synth.utterances[0].voice.voiceURI, 'a');
  assert.equal(synth.utterances[0].rate, 0.9);
  assert.equal(synth.utterances[0].pitch, 1.1);
  v.say('Hips up', { throttle: true });
  assert.equal(synth.spoken.length, 1);
  now = 5000;
  v.say('Hips up', { throttle: true });
  assert.equal(synth.spoken.length, 2);
  v.configure({ voiceURI: 'missing' });
  v.say('x');
  assert.equal(synth.utterances.at(-1).voice.voiceURI, 's', 'falls back to the best voice');
});
