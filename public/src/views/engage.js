// Engagement cards + sheets for Home: streak-at-risk / fresh-start banner, daily chest,
// starter checklist, friend challenge, training-days plan. Logic lives in game/hooks.js.
import { chestState, openChest, freshStart, streakRisk, starter, duelOffer, encodeDuel, decodeDuel, acceptDuel, duelState, planSentence, planIcs, DAY_NAMES } from '../game/hooks.js';
import { BY_ID, doseText } from '../game/library.js';
import { esc, sheet, toast, confetti } from './ui.js';
import { icon } from './icons.js';

const exName = (id, n) => {
  const e = BY_ID[id];
  if (!e) return id;
  return e.unit === 'reps' ? `${n.toLocaleString()} ${e.name.toLowerCase()}${/s$/.test(e.name) ? '' : 's'}` : `${doseText(e, n)} of ${e.name.toLowerCase()}`;
};

// ---------------------------------------------------------------- cards
export function bannerCard(g) {
  const risk = streakRisk(g);
  if (risk)
    return `<div class="card banner risk"><span class="banner-ico">🔥</span><div><b>Your ${risk.streak}-day streak ends at midnight</b><small>${risk.hoursLeft}h left. A 10-minute workout keeps it alive.</small></div><button class="primary" data-act="quick10">Save it</button></div>`;
  const fs = freshStart(g);
  if (fs) return `<div class="card banner fresh"><span class="banner-ico">${icon('bolt')}</span><div><b>${esc(fs.title)}</b><small>${esc(fs.text)}</small></div></div>`;
  return '';
}

export function chestCard(g) {
  const c = chestState(g);
  if (c.state === 'opened')
    return `<div class="card chest opened"><span class="chest-ico">${icon('chest')}</span><div><small class="kicker">Daily chest</small><b>+${c.xp} XP · ${esc(c.label)}</b><small class="muted">A new chest unlocks tomorrow.</small></div></div>`;
  if (c.state === 'ready')
    return `<button class="card chest ready" data-act="chest"><span class="chest-ico">${icon('chest')}</span><div><small class="kicker">Daily chest</small><b>Tap to open</b><small class="muted">Could be up to 400 XP</small></div></button>`;
  return `<div class="card chest locked"><span class="chest-ico">${icon('chest')}</span><div><small class="kicker">Daily chest</small><b>Log 1 set to unlock</b><small class="muted">A surprise XP reward every day you train.</small></div></div>`;
}

export function starterCard(g) {
  const s = starter(g);
  if (s.complete || g.starterHidden) return '';
  return `<div class="card starter"><div class="card-head"><small class="kicker">Getting started</small><small class="muted">${s.done}/${s.total}</small></div>
    <div class="qbar"><i style="width:${(100 * s.done) / s.total}%"></i></div>
    <ul>${s.items.map((i) => `<li class="${i.done ? 'done' : ''}" ${!i.done && i.act ? `data-act="${i.act}"` : ''}><span>${i.done ? icon('check') : '<i></i>'}</span>${esc(i.title)}${!i.done && i.act ? icon('chevron') : ''}</li>`).join('')}</ul></div>`;
}

export function duelCard(g) {
  const d = duelState(g);
  if (!d) return '';
  const who = d.name ? esc(d.name) : 'Your friend';
  return `<div class="card duel ${d.won ? 'won' : ''}"><div class="card-head"><small class="kicker">${icon('swords')} Challenge</small><small class="muted">${d.won ? 'Won' : `${d.daysLeft}d left`}</small></div>
    <b>${d.won ? `You beat ${who}!` : `${who} did ${exName(d.ex, d.target)}. Beat it.`}</b>
    <div class="qbar"><i style="width:${Math.min(100, (100 * d.done) / d.target)}%"></i></div>
    <small class="muted">${d.done.toLocaleString()} / ${d.target.toLocaleString()}${d.won ? ' · send a challenge back' : ''}</small>
    ${d.won ? '<button class="link" data-act="duel">Challenge them back</button>' : ''}</div>`;
}

// ---------------------------------------------------------------- sheets
export function chestSheet(game, onDone) {
  const r = openChest(game.g);
  if (!r) return;
  game.save();
  const s = sheet(`<div class="chest-open"><div class="chest-big shake">${icon('chest')}</div><small class="kicker">Daily chest</small><h2 class="chest-label">Opening…</h2><p class="chest-xp"></p><button class="primary big-btn" data-x>Collect</button></div>`, { cls: 'chest-sheet', onClose: onDone });
  setTimeout(() => {
    s.body.querySelector('.chest-big').classList.replace('shake', 'pop');
    s.body.querySelector('.chest-label').textContent = r.label;
    s.body.querySelector('.chest-xp').textContent = `+${r.xp} XP`;
    confetti(r.xp >= 150 ? 220 : 90);
    navigator.vibrate?.(r.xp >= 150 ? [60, 40, 60, 40, 200] : 60);
  }, 900);
}

export function planSheet(game, onDone) {
  const plan = { days: [0, 2, 4], time: '18:00', ...(game.g.plan || {}) };
  const s = sheet(
    `<h2>Your training days</h2>
    <p class="muted">People who decide <b>when and where</b> they'll train are far more likely to follow through.</p>
    <small class="filter-label">Days</small>
    <div class="chips plan-days">${DAY_NAMES.map((d, i) => `<button class="chip ${plan.days.includes(i) ? 'on' : ''}" data-d="${i}">${d}</button>`).join('')}</div>
    <small class="filter-label">Time</small>
    <input type="time" class="plan-time" value="${plan.time}">
    <blockquote class="plan-sentence"></blockquote>
    <button class="primary big-btn" data-p="save">${icon('calendar')} Save + add to my calendar</button>
    <button class="link" data-p="only">Just save</button>`,
    { cls: 'plan-sheet', onClose: onDone },
  );
  const sync = () => {
    s.body.querySelector('.plan-sentence').textContent = plan.days.length ? `“${planSentence(plan)}”` : 'Pick at least one day.';
  };
  sync();
  s.body.querySelector('.plan-time').addEventListener('input', (e) => ((plan.time = e.target.value || '18:00'), sync()));
  s.body.addEventListener('click', (e) => {
    const d = e.target.closest('[data-d]');
    if (d) {
      const i = Number(d.dataset.d);
      plan.days = plan.days.includes(i) ? plan.days.filter((x) => x !== i) : [...plan.days, i].sort();
      d.classList.toggle('on');
      return sync();
    }
    const p = e.target.closest('[data-p]')?.dataset.p;
    if (!p || !plan.days.length) return;
    game.g.plan = { days: plan.days, time: plan.time };
    game.save();
    if (p === 'save') downloadIcs(planIcs(game.g.plan));
    toast(`${icon('calendar')} Training days saved`);
    s.close();
  });
}

async function downloadIcs(text) {
  const file = new File([text], 'coach-workouts.ics', { type: 'text/calendar' });
  if (navigator.canShare?.({ files: [file] }) && /iPhone|iPad|Android/.test(navigator.userAgent)) {
    try {
      return await navigator.share({ files: [file], title: 'Coach workouts' });
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function duelSheet(game, onDone) {
  const offer = duelOffer(game.g);
  const s = sheet(
    `<h2>${icon('swords')} Challenge a friend</h2>
    <p class="muted">Friendly competition is the strongest motivator in a 600-person trial. They get 7 days to beat your number.</p>
    <div class="duel-offer"><small class="kicker">Your challenge</small><b>${exName(offer.ex, offer.target)} in 7 days</b></div>
    <small class="filter-label">Your name (so they know who it's from)</small>
    <input class="duel-name" maxlength="24" placeholder="e.g. Alex" value="${esc(game.g.name || '')}">
    <button class="primary big-btn" data-s="send">Send challenge</button>`,
    { cls: 'duel-sheet', onClose: onDone },
  );
  s.body.querySelector('[data-s=send]').addEventListener('click', async () => {
    const name = s.body.querySelector('.duel-name').value.trim();
    game.g.name = name;
    const url = `${location.origin}${location.pathname}?duel=${encodeDuel({ name, ...offer })}`;
    const text = `${name || 'I'} challenge${name ? 's' : ''} you: ${exName(offer.ex, offer.target)} in 7 days on Coach. Think you can beat it?`;
    let sent = false;
    try {
      if (navigator.share) (await navigator.share({ title: 'Coach challenge', text, url }), (sent = true));
      else (await navigator.clipboard.writeText(`${text} ${url}`), (sent = true), toast('Challenge link copied. Paste it to a friend.'));
    } catch (e) {
      if (e?.name !== 'AbortError') {
        try {
          await navigator.clipboard.writeText(`${text} ${url}`);
          sent = true;
          toast('Challenge link copied. Paste it to a friend.');
        } catch {}
      }
    }
    if (sent) {
      game.g.duelSent = true;
      game.save();
      s.close();
    }
  });
}

/** Someone opened a ?duel= link: offer to accept it. */
export function incomingDuel(game, onDone) {
  const params = new URLSearchParams(location.search);
  const code = params.get('duel');
  if (!code) return false;
  params.delete('duel');
  history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
  const d = decodeDuel(code);
  if (!d) return false;
  const s = sheet(
    `<div class="duel-in"><span class="duel-big">${icon('swords')}</span><small class="kicker">You've been challenged</small>
    <h2>${d.name ? esc(d.name) : 'A friend'} did ${exName(d.ex, d.target)}</h2>
    <p class="muted">Beat it within 7 days. Every set you log counts.</p>
    <button class="primary big-btn" data-c="yes">Accept challenge</button><button class="link" data-x>Not now</button></div>`,
    { cls: 'duel-sheet', onClose: onDone },
  );
  s.body.querySelector('[data-c=yes]').addEventListener('click', () => {
    acceptDuel(game.g, d);
    game.save();
    toast(`${icon('swords')} Challenge accepted. It's on your Home screen.`);
    s.close();
  });
  return true;
}
