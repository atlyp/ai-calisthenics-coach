import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISE_LIST, getExercise, faultInfo, GROUPS } from '../public/src/exercises.js';
import { MUSCLES } from '../public/src/muscles.js';
import { bodyFeatures } from '../public/src/features.js';
import { simPose, exerciseSet, SIM_POSE } from '../public/src/puppet.js';
import { ExerciseTracker } from '../public/src/tracker.js';
import { severity, scoreNotes } from '../public/src/counter.js';

function runSet(id, opts = {}, mode = 'strict') {
  const ex = getExercise(id);
  const script = exerciseSet(id, { hold: ex.kind === 'hold', ...opts });
  const tr = new ExerciseTracker(id, { mode });
  const events = [];
  for (let t = 0; t < script.duration; t += 33) events.push(...tr.update(script.at(t), t));
  return { events, tr, types: events.map((e) => e.type) };
}

test('library is complete: muscles exist, groups exist, ladders point at real exercises', () => {
  assert.ok(EXERCISE_LIST.length >= 30);
  for (const ex of EXERCISE_LIST) {
    assert.ok(GROUPS[ex.group], `${ex.id} group`);
    assert.ok(ex.name && ex.plural && ex.setup, `${ex.id} text`);
    for (const m of Object.keys(ex.activation)) assert.ok(MUSCLES[m], `${ex.id}: ${m}`);
    for (const k of ['easier', 'harder']) if (ex[k]) assert.ok(getExercise(ex[k]).id === ex[k], `${ex.id}.${k}`);
    for (const c of Object.values(faultInfo(ex))) {
      assert.ok(c.say !== undefined && c.show, `${ex.id}: ${c.id} text`);
      for (const m of [...Object.keys(c.effect ?? {}), ...Object.keys(c.adds ?? {})]) assert.ok(MUSCLES[m], `${ex.id}: ${m}`);
    }
    if (ex.kind !== 'pullup') assert.ok(SIM_POSE[ex.id], `${ex.id} has a simulator pose`);
  }
});

test('variants inherit detection from their base exercise', () => {
  const sumo = getExercise('sumo_squat');
  assert.equal(sumo.signal, getExercise('squat').signal);
  assert.equal(sumo.base, 'squat');
  assert.notDeepEqual(sumo.activation, getExercise('squat').activation);
  assert.equal(getExercise('nope').id, 'pullup');
});

for (const ex of EXERCISE_LIST.filter((e) => e.kind === 'reps')) {
  test(`${ex.id}: start position recognised, clean reps counted`, () => {
    assert.ok(ex.posture(bodyFeatures(simPose(ex.id, 0))), 'posture at start');
    const { events, types } = runSet(ex.id, { reps: 5, fault: null });
    assert.equal(types[0], 'set-start');
    assert.equal(types.at(-1), 'set-end');
    const reps = events.filter((e) => e.type === 'rep');
    assert.equal(reps.length, 5);
    for (const r of reps) assert.ok(r.rep.quality >= 90, `quality ${r.rep.quality} ${JSON.stringify(r.rep.notes)}`);
    assert.equal(events.at(-1).reps, 5);
  });
}

const DEPTH_SKIP = new Set(['situp']); // sim's half rep is too small to register at all
for (const ex of EXERCISE_LIST.filter((e) => e.kind === 'reps' && e.depth && !DEPTH_SKIP.has(e.id) && e.id !== 'lateral_raise')) {
  test(`${ex.id}: a half rep is a no-rep in strict mode`, () => {
    const { events } = runSet(ex.id, { reps: 4, fault: 'depth', faultRep: 4 });
    const bad = events.filter((e) => e.type === 'no-rep');
    assert.equal(bad.length, 1);
    assert.deepEqual(bad[0].faults, ['depth']);
    assert.equal(events.at(-1).reps, 3);
    assert.equal(events.at(-1).noReps, 1);
  });
}

const FORM_CASES = [
  ['pushup', 'hip-sag'], ['pushup', 'hip-pike'], ['knee_pushup', 'hip-sag'], ['squat', 'lean'], ['lunge', 'lean'],
  ['rdl', 'squatting'], ['curl', 'swing'], ['curl', 'elbow-drift'], ['ohp', 'lean-back'], ['hanging_leg_raise', 'bent-knees'],
  ['bent_row', 'swing'], ['pike_pushup', 'hips-drop'], ['inverted_row', 'hip-sag'], ['lateral_raise', 'swing'],
];
for (const [id, fault] of FORM_CASES) {
  test(`${id}: detects "${fault}" and flags it in count-all mode`, () => {
    const { events } = runSet(id, { reps: 4, fault, faultRep: 3 }, 'all');
    const reps = events.filter((e) => e.type === 'rep');
    assert.equal(reps.length, 4, 'all reps count');
    assert.ok(reps[2].flagged, 'third rep flagged');
    assert.ok(reps[2].faults.includes(fault), JSON.stringify(reps[2].rep.notes));
    assert.ok(reps[2].rep.quality < 85);
    assert.ok(!reps[1].flagged && !reps[3].flagged);
    assert.equal(reps.filter((e) => e.flagged).length, 1);
  });
}

test('glute bridge: over-arching is penalised without splitting the rep', () => {
  const { events } = runSet('glute_bridge', { reps: 3, fault: 'arch', faultRep: 2 }, 'all');
  const reps = events.filter((e) => e.type === 'rep');
  assert.equal(reps.length, 3);
  assert.ok(reps[1].rep.notes.arch > 0.8);
});

test('holds count seconds; bad-form seconds are faults', () => {
  const strict = runSet('plank', { reps: 10, fault: 'hip-sag' });
  const good = strict.events.filter((e) => e.type === 'rep').length;
  const bad = strict.events.filter((e) => e.type === 'no-rep');
  assert.ok(good >= 10 && good <= 12, `good seconds ${good}`);
  assert.ok(bad.length >= 2 && bad.length <= 4, `sagging seconds ${bad.length}`);
  assert.ok(bad.every((e) => e.faults.includes('hip-sag')));
  const all = runSet('plank', { reps: 10, fault: 'hip-sag' }, 'all');
  assert.equal(all.events.at(-1).reps, good + bad.length, 'count-all keeps the clock running');
  assert.equal(all.events.at(-1).flagged, bad.length);
});

test('severity runs from good to bad in either direction', () => {
  assert.equal(severity(0.9, 0.9, 0.7), 0);
  assert.equal(severity(0.8, 0.9, 0.7).toFixed(2), '0.50');
  assert.equal(severity(0.5, 0.9, 0.7), 1);
  assert.equal(severity(30, 20, 40), 0.5);
  assert.equal(severity(null, 1, 2), 0);
});

test('scoreNotes: quality, faults and per-muscle credit', () => {
  const ex = getExercise('squat');
  const info = faultInfo(ex);
  const clean = scoreNotes({}, info, ex.activation);
  assert.equal(clean.quality, 100);
  assert.deepEqual(clean.faults, []);
  const shallow = scoreNotes({ depth: 1 }, info, ex.activation);
  assert.deepEqual(shallow.faults, ['depth']);
  assert.ok(shallow.quality <= 70);
  assert.equal(shallow.factors.glutes, 0.5, 'shallow squat: half the glute credit');
  assert.equal(shallow.factors.quads, 0.8);
  const slight = scoreNotes({ depth: 0.5 }, info, ex.activation);
  assert.deepEqual(slight.faults, [], 'slightly short still counts');
  assert.ok(slight.quality > shallow.quality && slight.quality < 100);
  assert.equal(slight.factors.glutes, 0.75);
  const lean = scoreNotes({ lean: 1 }, info, ex.activation);
  assert.ok(lean.adds.lower_back > 0, 'leaning loads the lower back');
});
