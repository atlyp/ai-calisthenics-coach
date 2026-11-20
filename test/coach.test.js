import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coachLine, VoiceCoach, FAULT_INFO } from '../public/src/coach.js';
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
  const line = coachLine({ type: 'no-rep', faults: ['chin', 'kipping'] });
  assert.equal(line.say, "No rep. Chin didn't clear the bar");
  assert.match(line.show, /Chin.*Kipping/);
  assert.equal(line.tone, 'bad');
});

test('set summary uses singular/plural and skips empty sets', () => {
  assert.equal(coachLine({ type: 'set-end', reps: 1, noReps: 0 }).say, 'Set done. 1 rep.');
  assert.equal(coachLine({ type: 'set-end', reps: 5, noReps: 2 }).say, 'Set done. 5 reps.');
  assert.equal(coachLine({ type: 'set-end', reps: 0, noReps: 0 }), null);
});

function fakeSynth() {
  const synth = { spoken: [], cancelled: 0, pending: false };
  synth.speak = (u) => synth.spoken.push(u.text);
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
