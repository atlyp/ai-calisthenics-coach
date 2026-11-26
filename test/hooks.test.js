import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyGame } from '../public/src/game/engine.js';
import { chestState, openChest, rollChest, freshStart, streakRisk, starter, nearLevel, encodeDuel, decodeDuel, acceptDuel, duelState, duelOffer, planIcs, planSentence } from '../public/src/game/hooks.js';

const log = (g, date, ex = 'pushup', value = 10, src = 'log') => g.logs.push({ date, ex, value, t: Date.parse(`${date}T09:00`), src });

test('daily chest: locked until a real set, opens once', () => {
  const g = emptyGame();
  assert.equal(chestState(g, '2026-11-26').state, 'locked');
  log(g, '2026-11-26', 'pushup', 5, 'demo');
  assert.equal(chestState(g, '2026-11-26').state, 'locked');
  log(g, '2026-11-26');
  assert.equal(chestState(g, '2026-11-26').state, 'ready');
  const xp = g.xp;
  const r = openChest(g, '2026-11-26', () => 0.1);
  assert.ok(r.xp >= 25 && g.xp === xp + r.xp);
  assert.equal(openChest(g, '2026-11-26'), null);
  assert.equal(chestState(g, '2026-11-26').state, 'opened');
});
test('chest odds cover jackpot', () => {
  assert.equal(rollChest(() => 0.999).label, 'JACKPOT');
  assert.equal(rollChest(() => 0).label, 'Nice');
});
test('fresh start: monday, 1st of month, new year, comeback', () => {
  const g = emptyGame();
  assert.equal(freshStart(g, '2026-11-30').kind, 'week'); // Monday
  assert.equal(freshStart(g, '2026-12-01').kind, 'month');
  assert.equal(freshStart(g, '2027-01-01').kind, 'year');
  log(g, '2026-11-20');
  assert.equal(freshStart(g, '2026-11-26').kind, 'back');
  log(g, '2026-11-26');
  assert.equal(freshStart(g, '2026-11-26'), null);
});
test('streak risk only in the evening with a live streak', () => {
  const g = emptyGame();
  log(g, '2026-11-25');
  assert.equal(streakRisk(g, '2026-11-26', 10), null);
  assert.equal(streakRisk(g, '2026-11-26', 19).streak, 1);
  log(g, '2026-11-26');
  assert.equal(streakRisk(g, '2026-11-26', 19), null);
});
test('starter checklist starts with endowed progress', () => {
  const s = starter(emptyGame());
  assert.equal(s.done, 2);
  assert.equal(s.complete, false);
});
test('near level nudge', () => {
  assert.equal(nearLevel({ into: 80, need: 100, progress: 0.8 }), 20);
  assert.equal(nearLevel({ into: 10, need: 100, progress: 0.1 }), null);
});
test('duel round trip + validation + progress', () => {
  const code = encodeDuel({ name: 'Zoë', ex: 'pushup', target: 120 });
  assert.deepEqual(decodeDuel(code), { name: 'Zoë', ex: 'pushup', target: 120 });
  assert.equal(decodeDuel('garbage!!'), null);
  assert.equal(decodeDuel(encodeDuel({ ex: 'nope', target: 5 })), null);
  assert.equal(decodeDuel(encodeDuel({ ex: 'pushup', target: -3 })), null);
  const g = emptyGame();
  log(g, '2026-11-26', 'pushup', 99);
  acceptDuel(g, { name: '', ex: 'pushup', target: 30 }, '2026-11-26', Date.parse('2026-11-26T10:00'));
  log(g, '2026-11-27', 'pushup', 20);
  log(g, '2026-11-28', 'pushup', 15);
  const d = duelState(g, '2026-11-28');
  assert.equal(d.done, 35);
  assert.ok(d.won);
  assert.equal(duelState(g, '2026-12-10'), null);
  assert.equal(duelOffer(emptyGame(), '2026-11-26').target, 50);
});
test('plan → calendar file', () => {
  const plan = { days: [0, 2, 4], time: '07:30' };
  const ics = planIcs(plan, new Date(2026, 10, 26, 12, 0)); // Thu noon
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR/);
  assert.match(ics, /DTSTART:20261127T073000/); // next Friday
  assert.match(planSentence(plan), /Mon, Wed, Fri/);
});
