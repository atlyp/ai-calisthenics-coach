import test from 'node:test';
import assert from 'node:assert/strict';
import { GameStore, streak, applyFreeze, emptyGame, dailyQuests, questProgress, weeklyBoss, rescale, buildWorkout, addDays, weekId } from '../public/src/game/engine.js';
import { MemoryStorage } from '../public/src/storage.js';
import { levelFromXp, xpForLevel, rankFor } from '../public/src/game/levels.js';
import { TREES, treeState } from '../public/src/game/skills.js';
import { LIBRARY, BY_ID, search, safeFor, safeVersion } from '../public/src/game/library.js';
import { allowed, nodeAllowed, proActive } from '../public/src/game/pro.js';

const D = '2026-11-25'; // a Wednesday
const store = () => new GameStore(new MemoryStorage());

test('library: every easier/harder link points at a real exercise', () => {
  for (const e of LIBRARY) {
    if (e.easier) assert.ok(BY_ID[e.easier], `${e.id}.easier -> ${e.easier}`);
    if (e.harder) assert.ok(BY_ID[e.harder], `${e.id}.harder -> ${e.harder}`);
    assert.ok(e.how && Array.isArray(e.mistakes), e.id);
  }
  for (const t of TREES) for (const n of t.nodes) assert.ok(BY_ID[n.ex], `${t.id} node ${n.ex}`);
});

test('library: filters, search and injuries', () => {
  assert.ok(search('', { body: 'pull', equip: 'none' }).every((e) => e.equip === 'none' && e.body === 'pull'));
  assert.ok(search('pistol').some((e) => e.id === 'pistol_squat'));
  assert.equal(safeFor(BY_ID.jump_squat, ['knee']), false); // bad knee -> no jumping
  assert.equal(safeFor(BY_ID.burpee, ['knee']), false);
  assert.equal(safeVersion(BY_ID.jumping_jack, ['impact']).id, 'step_jack');
  assert.ok(search('', { injuries: ['knee'] }).every((e) => !e.impact.includes('knee')));
});

test('levels and ranks', () => {
  assert.equal(levelFromXp(0).level, 1);
  assert.equal(levelFromXp(xpForLevel(5)).level, 5);
  assert.equal(levelFromXp(xpForLevel(5) - 1).level, 4);
  assert.equal(rankFor(1).name, 'Rookie');
  assert.equal(rankFor(10).name, 'Intermediate');
  assert.equal(rankFor(60).name, 'Legend');
});

test('logging a set gives XP, a PR on the second better set, and quests/badges', () => {
  const s = store();
  let ev = s.logSet('pushup', 10, { date: D });
  assert.ok(s.g.xp > 0);
  assert.ok(ev.some((e) => e.type === 'badge' && e.badge.id === 'first_set'));
  assert.ok(!ev.some((e) => e.type === 'pr')); // first ever set is not a "PR"
  ev = s.logSet('pushup', 12, { date: D });
  assert.ok(ev.some((e) => e.type === 'pr' && e.value === 12 && e.prev === 10));
  assert.equal(s.g.best.pushup, 12);
});

test('streak counts consecutive days and the weekly freeze covers one missed day', () => {
  const g = emptyGame();
  for (const d of ['2026-11-20', '2026-11-21', '2026-11-22']) g.logs.push({ date: d, ex: 'squat', value: 10 });
  assert.equal(streak(g, '2026-11-22'), 3);
  assert.equal(streak(g, '2026-11-23'), 3); // today not trained yet: still alive
  // missed the 23rd, training on the 24th: freeze covers the 23rd
  assert.equal(applyFreeze(g, '2026-11-24'), '2026-11-23');
  g.logs.push({ date: '2026-11-24', ex: 'squat', value: 10 });
  assert.equal(streak(g, '2026-11-24'), 4 + 0); // 20,21,22,(23 frozen),24 -> 4 trained days
  // second miss in the same week: no freeze left
  assert.equal(applyFreeze(g, '2026-11-26'), null);
  assert.equal(weekId('2026-11-25'), '2026-11-23');
});

test('daily quests are stable for a day, progress from logs, and claim once', () => {
  const s = store();
  const q1 = dailyQuests(s.g, D);
  assert.deepEqual(q1.map((q) => q.id), dailyQuests(s.g, D).map((q) => q.id));
  assert.equal(q1.length, 3);
  const habit = q1.find((q) => q.kind === 'anysets');
  for (let i = 0; i < 5; i++) s.logSet('squat', 5, { date: D });
  assert.equal(questProgress(s.g, habit, D), 5);
  assert.ok(s.g.quests[D].includes('habit-sets'));
  const xp = s.g.xp;
  s.claim(D);
  assert.equal(s.g.xp, xp); // not paid twice
});

test('weekly boss tracks the week total', () => {
  const s = store();
  const b = weeklyBoss(s.g, D);
  assert.ok(b.goal > 0 && b.done === 0);
  s.logSet(b.ex, b.goal, { date: D });
  assert.equal(weeklyBoss(s.g, D).done, b.goal);
  const ev = s.claim(D, { pro: true });
  assert.ok(ev.some((e) => e.type === 'boss'));
});

test('skill tree nodes unlock in order', () => {
  const s = store();
  const pull = TREES.find((t) => t.id === 'pull');
  assert.equal(treeState(pull, {})[0].open, true);
  assert.equal(treeState(pull, {})[1].open, false);
  const ev = s.logSet('dead_hang', 30, { date: D });
  assert.ok(ev.some((e) => e.type === 'skill' && e.node.ex === 'dead_hang'));
  assert.equal(treeState(pull, s.g.best)[1].open, true);
  // doing a later node first doesn't skip the chain
  s.logSet('muscle_up', 5, { date: D });
  assert.equal(treeState(pull, s.g.best)[5].done, false);
});

test('auto-scaling: crush it -> harder, miss -> easier', () => {
  const g = emptyGame();
  assert.equal(rescale(g, 'pushup', [10, 10, 13]).change, 'up');
  assert.equal(g.targets.pushup, 11);
  assert.equal(rescale(g, 'pushup', [6, 5, 4]).change, 'down');
  assert.equal(g.targets.pushup, 10);
  g.targets.pushup = 19;
  assert.equal(rescale(g, 'pushup', [20, 20, 22]).suggest, 'diamond_pushup');
});

test('workout builder respects equipment and injuries', () => {
  const g = emptyGame();
  g.profile.injuries = ['knee'];
  g.profile.equip = ['none'];
  for (const date of ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']) {
    const w = buildWorkout(g, { date, minutes: 30 });
    for (const it of w.items) {
      const e = BY_ID[it.ex];
      assert.ok(e.equip === 'none', `${it.ex} needs ${e.equip}`);
      assert.ok(!e.impact.includes('knee') && !e.impact.includes('impact'), `${it.ex} not knee-safe`);
    }
  }
  assert.ok(buildWorkout(g, { date: D, minutes: 45 }).items.length >= 5);
});

test('free vs pro', () => {
  const g = emptyGame();
  assert.equal(allowed(g, 'logging'), true);
  assert.equal(allowed(g, 'dream_physique'), false);
  assert.equal(nodeAllowed(g, 0), true);
  assert.equal(nodeAllowed(g, 4), false);
  g.pro.trialStart = Date.now();
  assert.equal(proActive(g), true);
  assert.equal(allowed(g, 'dream_physique'), true);
  g.pro.trialStart = Date.now() - 8 * 864e5;
  assert.equal(proActive(g), false);
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
});
