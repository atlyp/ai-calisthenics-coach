import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RepRecorder, packFrame, unpackImage, unpackWorld, frameAt, alignGhost, isBetterGhost, CLIP_POINTS } from '../public/src/recorder.js';
import { scriptedSet, hangingPose } from '../public/src/sim.js';
import { pullUpFeatures } from '../public/src/features.js';
import { PullUpCounter } from '../public/src/pullup.js';
import { LM } from '../public/src/landmarks.js';

function recordScript(script, fps = 30) {
  const counter = new PullUpCounter();
  const rec = new RepRecorder();
  const clips = [];
  for (let t = 0; t <= script.duration; t += 1000 / fps) {
    const lm = script.at(t);
    for (const ev of counter.update(pullUpFeatures(lm), t)) {
      const c = rec.onEvent(ev, t);
      if (c) clips.push(c);
    }
    const c = rec.push(t, lm, null, counter.phase, counter.rep);
    if (c) clips.push(c);
  }
  return clips;
}

test('pack/unpack round trip keeps clip points', () => {
  const lm = hangingPose(90);
  const back = unpackImage(packFrame(lm, null).p);
  for (const i of CLIP_POINTS) {
    assert.ok(Math.abs(back[i].x - lm[i].x) < 1e-4);
    assert.ok(Math.abs(back[i].y - lm[i].y) < 1e-4);
  }
  assert.equal(back[LM.LEFT_EYE + 30], undefined);
});

test('unpackWorld flips y up and falls back to image coords', () => {
  const lm = hangingPose(170);
  const world = lm.map((p) => ({ x: p.x - 0.5, y: p.y - 0.5, z: 0.1 }));
  const w = unpackWorld(packFrame(lm, world));
  assert.ok(w[LM.LEFT_WRIST].y > w[LM.LEFT_HIP].y, 'wrists above hips in world space');
  assert.equal(w[LM.NOSE].z, -0.1);
  const flat = unpackWorld(packFrame(lm, null));
  assert.ok(flat[LM.LEFT_WRIST].y > flat[LM.LEFT_ANKLE].y);
});

test('one clip per good rep, each covering pull and descent', () => {
  const clips = recordScript(scriptedSet());
  assert.equal(clips.length, 6);
  for (const c of clips) {
    assert.ok(c.topMs > 400 && c.topMs < c.durationMs, `top ${c.topMs} / ${c.durationMs}`);
    assert.ok(c.durationMs > 1000 && c.durationMs < 3500, String(c.durationMs));
    assert.ok(c.frames.length > 20);
  }
  // First rep is the fastest in the scripted (fatiguing) set.
  const best = clips.reduce((a, b) => (isBetterGhost(b, a) ? b : a));
  assert.equal(best, clips[0]);
});

test('frameAt clamps and finds the nearest earlier frame', () => {
  const clip = { frames: [{ t: 0 }, { t: 30 }, { t: 60 }] };
  assert.equal(frameAt(clip, -5).t, 0);
  assert.equal(frameAt(clip, 45).t, 30);
  assert.equal(frameAt(clip, 999).t, 60);
});

test('alignGhost puts the ghost hands on the user hands', () => {
  const ghost = hangingPose(120);
  const user = hangingPose(120).map((p) => ({ ...p, x: p.x * 0.5 + 0.1, y: p.y * 0.5 + 0.2 }));
  const aligned = alignGhost(ghost, ghost, user);
  for (const i of [LM.LEFT_WRIST, LM.RIGHT_WRIST, LM.LEFT_ELBOW, LM.NOSE]) {
    assert.ok(Math.abs(aligned[i].x - user[i].x) < 1e-9 && Math.abs(aligned[i].y - user[i].y) < 1e-9);
  }
  const hidden = user.map((p) => ({ ...p, visibility: 0.1 }));
  assert.equal(alignGhost(ghost, ghost, hidden), null);
});

test('isBetterGhost prefers faster reps', () => {
  assert.equal(isBetterGhost({ speed: 1 }, null), true);
  assert.equal(isBetterGhost({ speed: 1 }, { speed: 2 }), false);
  assert.equal(isBetterGhost(null, null), false);
});
