// The app shell: bottom nav with 5 tabs (Home, Train, Skills, Progress, Profile) on top
// of the original camera coach, which opens full screen from Train / Home / any exercise.
import { GameStore, dailyQuests, questProgress, weeklyBoss, buildWorkout, dayId, addDays, BADGES, streak, totalFor } from '../game/engine.js';
import { LIBRARY, BY_ID, FILTERS, search, doseText, INJURIES } from '../game/library.js';
import { TREES, treeState } from '../game/skills.js';
import { nextRank, RANKS } from '../game/levels.js';
import { allowed, nodeAllowed, proActive, trialDaysLeft } from '../game/pro.js';
import { esc, sheet, toast, celebrate } from './ui.js';
import { openGymMode } from './gymmode.js';
import { openPhysique, recheckDue, savedPhotos, deletePhotos } from './physique.js';
import { openPaywall } from './paywall.js';
import { exerciseArt } from '../game/art.js';
import { icon } from './icons.js';
import { lifetime, movedLike, kcalLike, nextMilestone, hm, DEFAULT_KG } from '../game/stats.js';
import { startTour, shouldTour } from './tour.js';
import { openMusicSheet, setupAudioSession } from './music.js';
import { bannerCard, chestCard, starterCard, duelCard, chestSheet, planSheet, duelSheet, incomingDuel } from './engage.js';
import { nearLevel } from '../game/hooks.js';

const game = new GameStore();
game.proActive = () => proActive(game.g);
window.__game = game; // tests + debugging

const TABS = [
  ['home', 'Home', '<path d="M3 11l9-7 9 7v9H14v-6h-4v6H3z"/>'],
  ['train', 'Train', '<path d="M2 12h3M19 12h3M5 8v8M19 8v8M8 6v12M16 6v12M8 12h8"/>'],
  ['skills', 'Skills', '<path d="M12 3v6M12 9l-6 5M12 9l6 5M6 14v5M18 14v5"/><circle cx="12" cy="3" r="1.5"/><circle cx="6" cy="19" r="1.5"/><circle cx="18" cy="19" r="1.5"/>'],
  ['progress', 'Stats', '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'],
  ['profile', 'Profile', '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'],
];

// Testing-only controls (free Pro preview) exist on localhost only.
const DEV = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
if (!DEV && game.g.pro.preview) (game.g.pro.preview = false), game.save();

let tab = localStorage.getItem('coach.tab') || 'home';
const filters = { q: '', goal: '', body: '', level: '', equip: '', time: 20 };
const screen = document.getElementById('screens');
const nav = document.getElementById('tabbar');
const camera = document.getElementById('app');

// ---------------------------------------------------------------- navigation
function renderNav() {
  nav.innerHTML = TABS.map(([id, label, icon]) => `<button data-tab="${id}" class="${tab === id ? 'on' : ''}" aria-label="${label}"><svg viewBox="0 0 24 24">${icon}</svg><span>${label}</span></button>`).join('');
}
function go(t) {
  tab = t;
  localStorage.setItem('coach.tab', t);
  closeCamera();
  render();
  screen.scrollTo?.(0, 0);
}
nav.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) go(b.dataset.tab);
});

export function openCamera(exId) {
  if (exId && BY_ID[exId]?.camera) window.__coach?.selectExercise?.(BY_ID[exId].camera);
  document.body.classList.add('camera-open');
  camera.hidden = false;
}
function closeCamera() {
  if (camera.hidden) return;
  window.__coach?.stop?.();
  camera.hidden = true;
  document.body.classList.remove('camera-open');
}
document.getElementById('camera-back')?.addEventListener('click', () => {
  closeCamera();
  render();
});

// Camera sets feed the game too.
window.addEventListener('coach:set', (e) => {
  const id = BY_ID[e.detail.ex] ? e.detail.ex : LIBRARY.find((x) => x.camera === e.detail.ex)?.id;
  if (id) celebrate(game.logSet(id, e.detail.value, { src: 'camera' }));
});

function gate(feature, label, fn) {
  if (allowed(game.g, feature)) return fn();
  openPaywall(game, { reason: label, onUnlock: () => (render(), fn()) });
}

// ---------------------------------------------------------------- pieces
function playerCard(compact = false) {
  const s = game.stats();
  const next = nextRank(s.level);
  return `<div class="player ${compact ? 'compact' : ''}">
    <div class="avatar" style="--rank:${s.rank.color}">${s.level}</div>
    <div class="player-main">
      <div class="player-top"><b class="rank" style="color:${s.rank.color}">${esc(s.rank.name)}</b><span class="lvl">LVL ${s.level}</span></div>
      <div class="xpbar"><i style="width:${Math.round(s.progress * 100)}%"></i></div>
      <small>${nearLevel(s) ? `<b class="near">Only ${nearLevel(s)} XP to level ${s.level + 1}</b> · one set gets you closer` : `${s.into} / ${s.need} XP${next ? ` · ${esc(next.name)} at level ${next.from}` : ''}`}</small>
    </div>
    <div class="streak ${s.streak ? 'lit' : ''}" title="Streak"><span>🔥</span><b>${s.streak}</b><small>${s.freezeLeft ? '🧊 1' : '🧊 0'}</small></div>
  </div>`;
}

function exRow(e, extra = '') {
  const best = game.g.best[e.id];
  return `<button class="ex-row" data-ex="${e.id}">
    <span class="ex-ico ${e.body}">${exerciseArt(e.id, { animate: false }) || { push: '💥', pull: '🧗', legs: '🦵', core: '🎯', full: '⚡' }[e.body]}</span>
    <span class="ex-main"><b>${esc(e.name)}</b><small>${['', 'Beginner', 'Intermediate', 'Advanced'][e.level]} · ${doseText(e, game.g.targets[e.id] ?? e.dose)}${e.camera ? ' · 📷' : ''}</small></span>
    <span class="ex-side">${extra || (best ? `<small>Best</small><b>${best}</b>` : '')}</span>
  </button>`;
}

function workoutCard(w, date = dayId()) {
  if (w.rest) return `<div class="card today"><small class="kicker">Today</small><h3>${esc(w.title)}</h3><p class="muted">Recovery day. A walk or some mobility keeps the streak alive.</p></div>`;
  return `<div class="card today">
    <div class="today-head"><div><small class="kicker">Today's workout</small><h3>${esc(w.title)}</h3></div><span class="pill">${w.minutes} min</span></div>
    <ul class="today-list">${w.items
      .map((it) => {
        const e = BY_ID[it.ex];
        const last = game.lastSession(it.ex, date);
        return `<li data-ex="${it.ex}"><span class="t-art">${exerciseArt(it.ex)}</span><b>${esc(e.name)}</b><span>${e.unit === 'mins' ? doseText(e, it.target) : `${it.sets} × ${doseText(e, it.target)}`}</span>${last ? `<small>last: ${last.values.join(' · ')}</small>` : ''}</li>`;
      })
      .join('')}</ul>
    ${game.g.workouts[date] ? '<p class="done-tag">✓ Done today</p>' : ''}
    <button class="primary big-btn" data-act="start-today">${game.g.workouts[date] ? 'Train again' : 'Start workout'}</button>
  </div>`;
}

function questsCard() {
  const today = dayId();
  const got = new Set(game.g.quests[today] || []);
  const qs = dailyQuests(game.g, today);
  return `<div class="card quests"><div class="card-head"><small class="kicker">Daily quests</small><small class="muted">resets at midnight</small></div>
    ${qs
      .map((q) => {
        const p = questProgress(game.g, q, today);
        return `<div class="quest ${got.has(q.id) ? 'done' : ''}"><span class="q-ico">${icon(got.has(q.id) ? 'check' : q.kind === 'volume' ? 'dumbbell' : q.kind === 'sets' ? 'target' : 'list')}</span><div class="q-main"><b>${esc(q.title)}</b><div class="qbar"><i style="width:${(100 * p) / q.goal}%"></i></div></div><small>${p}/${q.goal}</small></div>`;
      })
      .join('')}</div>`;
}

function bossCard() {
  const b = weeklyBoss(game.g);
  const pro = allowed(game.g, 'weekly_boss');
  return `<div class="card boss ${pro ? '' : 'locked'}" ${pro ? '' : 'data-act="paywall" data-reason="The weekly boss"'}>
    <div class="boss-head"><span class="boss-ico">${icon('crown')}</span><div><small class="kicker">Weekly boss${pro ? '' : ' · PRO'}</small><b>${esc(b.name)}</b></div>${b.beaten ? '<span class="pill win">Defeated</span>' : `<span class="pill">${b.daysLeft}d left</span>`}</div>
    <p>${esc(b.title)}</p>
    <div class="hpbar"><i style="width:${100 - (100 * b.done) / b.goal}%"></i></div>
    <small class="muted">${b.done} / ${b.goal} · beat it for +300 XP</small>
  </div>`;
}

function physiqueCard() {
  const p = game.g.physique;
  if (p?.result && recheckDue(game.g)) return `<div class="card cta" data-act="physique-recheck"><b class="phys-t">${icon('camera')} 4-week check-in is due</b><p class="muted">New photo → before/after and your updated stage.</p></div>`;
  if (p?.result) return `<div class="card cta" data-act="physique-view"><small class="kicker">Dream Physique</small><b>${esc(p.result.stage)} · ${p.result.body_fat_range.low}-${p.result.body_fat_range.high}% body fat</b><p class="muted">${esc(p.result.gap_summary)}</p></div>`;
  return `<div class="card cta glow" data-act="physique"><small class="kicker">Dream Physique · PRO</small><b class="phys-t">${icon('physique')} Show me how to get there</b><p class="muted">Upload your goal physique + a photo of you. Get your stage, gaps, timeline and a plan for your level.</p></div>`;
}

// ---------------------------------------------------------------- screens
/** Today's workout stays the same all day (it's saved once built). */
function todayWorkout() {
  const d = dayId();
  const key = JSON.stringify([game.g.profile, !!game.g.physique?.result]);
  if (game.g.today?.date !== d || game.g.today.key !== key) {
    game.g.today = { date: d, key, workout: buildWorkout(game.g) };
    game.save();
  }
  return game.g.today.workout;
}

function home() {
  const w = todayWorkout();
  const hr = new Date().getHours();
  const hi = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  // One job per screen: Home = do today's workout. Primary action first, progress feedback next,
  // optional extras last (see research notes in the README / Telegram report).
  return `<header class="screen-head has-act"><div><small class="kicker">${hi} · ${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</small><h1>Home</h1></div><button class="head-btn" data-act="music" aria-label="Music">${icon('music')}</button></header>
    ${bannerCard(game.g)}
    ${playerCard(true)}
    ${workoutCard(w)}
    ${starterCard(game.g)}
    ${chestCard(game.g)}
    ${duelCard(game.g)}
    ${weekStrip()}
    ${questsCard()}
    ${bossCard()}
    ${physiqueCard()}`;
}

/** This week at a glance: self-monitoring + "don't break the chain", with a kind note that one miss is fine. */
function weekStrip() {
  const today = dayId();
  const start = addDays(today, -((new Date(`${today}T12:00`).getDay() + 6) % 7)); // Monday
  const days = [...Array(7)].map((_, i) => addDays(start, i));
  const trained = new Set(game.g.logs.filter((l) => l.src !== 'demo').map((l) => l.date));
  const n = days.filter((d) => trained.has(d)).length;
  const goal = game.g.plan?.days.length || Math.max(3, Math.min(6, game.g.profile.days || 3));
  return `<div class="card week"><div class="card-head"><small class="kicker">This week</small><small class="muted">${n}/${goal} days${n >= goal ? ' · goal hit' : ''}</small></div>
    <div class="week-days">${days.map((d) => `<span class="${trained.has(d) ? 'on' : ''} ${d === today ? 'today' : ''} ${d > today ? 'future' : ''}"><small>${'MTWTFSS'[days.indexOf(d)]}</small><i>${trained.has(d) ? icon('check') : ''}</i></span>`).join('')}</div>
    ${trained.size && !trained.has(today) && !trained.has(addDays(today, -1)) ? '<small class="muted week-note">Missed a day? It barely affects a habit. Just show up for the next one.</small>' : ''}</div>`;
}

function chipRow(key, opts) {
  return `<div class="chips scroll" data-filter="${key}"><button class="chip ${!filters[key] ? 'on' : ''}" data-v="">All</button>${opts.map(([v, l]) => `<button class="chip ${String(filters[key]) === String(v) ? 'on' : ''}" data-v="${v}">${l}</button>`).join('')}</div>`;
}

const BODY_ART = { '': 'jumping_jack', push: 'pushup', pull: 'pullup', legs: 'squat', core: 'l_sit', full: 'mountain_climber' };
function train() {
  const list = search(filters.q, { goal: filters.goal, body: filters.body, level: filters.level, equip: filters.equip, injuries: game.g.profile.injuries });
  const nf = ['goal', 'level', 'equip'].filter((k) => filters[k]).length;
  const bodyName = filters.body ? FILTERS.body.find((b) => b[0] === filters.body)[1].toLowerCase() : 'full body';
  // Train reads top-down as one decision path: what → how long → go. Tools and the library come after.
  return `<header class="screen-head"><h1>Train</h1></header>
    <small class="step-label">1 · What to train</small>
    <div class="body-tiles" data-filter="body">${[['', 'All'], ...FILTERS.body].map(([v, l]) => `<button class="body-tile ${filters.body === v ? 'on' : ''}" data-v="${v}"><span>${exerciseArt(BODY_ART[v], { animate: false })}</span><b>${l}</b></button>`).join('')}</div>
    <small class="step-label">2 · How long</small>
    <div class="card quick">
      <div class="seg" data-filter="time">${FILTERS.time.map(([v]) => `<button class="seg-b ${filters.time === v ? 'on' : ''}" data-v="${v}">${v} min</button>`).join('')}</div>
      <button class="primary big-btn" data-act="build">${icon('bolt')} Start ${filters.time}-min ${bodyName}</button>
    </div>
    <small class="step-label">Coaching tools</small>
    <div class="tools">
      <button data-act="camera">${icon('camera')}<b>Camera coach</b></button>
      <button data-act="gym">${icon('scan')}<b>Gym Anywhere</b>${allowed(game.g, 'gym_anywhere') ? '' : '<em>PRO</em>'}</button>
      <button data-act="programs">${icon('programs')}<b>Programs</b></button>
      <button data-open="review-btn">${icon('list')}<b>Rep review</b></button>
      <button data-open="muscles-btn">${icon('muscle')}<b>Muscle map</b></button>
      <button data-open="plan-btn">${icon('target')}<b>Camera plan</b></button>
    </div>
    <small class="step-label">Exercise library</small>
    <div class="search-row"><input class="search" type="search" placeholder="Search exercises" value="${esc(filters.q)}" data-act="search"><button class="filter-btn ${nf ? 'on' : ''}" data-act="filters" aria-label="Filters">${icon('filter')}${nf ? `<i>${nf}</i>` : ''}</button></div>
    <p class="muted small">${list.length} exercise${list.length === 1 ? '' : 's'}${game.g.profile.injuries.length ? ' · hiding moves that load your injuries' : ''}</p>
    <div class="ex-list">${list.map((e) => exRow(e)).join('') || '<p class="muted">Nothing matches. Clear a filter.</p>'}</div>`;
}

function openFilters() {
  const s = sheet(
    `<h2>Filters</h2>
    <small class="filter-label">Goal</small>${chipRow('goal', FILTERS.goal)}
    <small class="filter-label">Level</small>${chipRow('level', FILTERS.level)}
    <small class="filter-label">Equipment</small>${chipRow('equip', FILTERS.equip)}
    <div class="gm-row"><button data-f="clear">Clear all</button><button class="primary" data-f="done">Show exercises</button></div>`,
    { cls: 'filters', onClose: render },
  );
  s.body.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) {
      filters[chip.parentElement.dataset.filter] = chip.dataset.v;
      chip.parentElement.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === chip));
    }
    const f = e.target.closest('[data-f]')?.dataset.f;
    if (f === 'clear') (filters.goal = filters.level = filters.equip = ''), s.close();
    if (f === 'done') s.close();
  });
}

function skills() {
  return `<header class="screen-head"><h1>Skills</h1></header>
    <p class="muted">Hit the target in one set to unlock the next move. ${allowed(game.g, 'skills_full') ? '' : 'The first 3 moves of every tree are free.'}</p>
    ${TREES.map((t) => {
      const nodes = treeState(t, game.g.best);
      const done = nodes.filter((n) => n.done).length;
      return `<section class="tree"><div class="tree-head"><span class="tree-art">${exerciseArt(t.nodes[t.nodes.length - 1].ex, { animate: false })}</span><b>${esc(t.name)}</b><small>${done}/${nodes.length}</small></div>
        <div class="nodes">${nodes
          .map((n, i) => {
            const pro = !nodeAllowed(game.g, i);
            const cls = n.done ? 'done' : pro ? 'pro' : n.open ? 'open' : 'locked';
            return `${i ? `<i class="nlink ${nodes[i - 1].done ? 'lit' : ''}"></i>` : ''}<button class="node ${cls}" data-node="${t.id}:${i}">
              <span class="node-ring" style="--p:${Math.round(n.progress * 100)}"><span>${n.done ? '✓' : pro ? '★' : n.open ? i + 1 : icon('lock')}</span></span>
              <b>${esc(n.exercise.name)}</b><small>${pro ? 'PRO' : `${n.score}/${doseText(n.exercise, n.target)}`}</small></button>`;
          })
          .join('')}</div></section>`;
    }).join('')}`;
}

const US = /^en-US/.test(navigator.language || '');
const wt = (kg) => (US ? `${Math.round(kg * 2.20462).toLocaleString()} lb` : `${Math.round(kg).toLocaleString()} kg`);
const hourName = (h) => (h < 5 ? 'Night owl' : h < 9 ? 'Early bird' : h < 12 ? 'Morning grinder' : h < 17 ? 'Afternoon athlete' : h < 21 ? 'Evening warrior' : 'Night owl');
function lifetimeCard() {
  const L = lifetime(game.g);
  const t = hm(L.sec);
  const tile = (ico, val, unit, label, sub = '', cls = '') => `<div class="lt-tile ${cls}"><span class="lt-ico">${icon(ico)}</span><b class="lt-v"><span data-count="${val}">${val.toLocaleString()}</span>${unit ? `<em>${unit}</em>` : ''}</b><small>${label}</small>${sub ? `<i>${sub}</i>` : ''}</div>`;
  const nextReps = nextMilestone(L.reps);
  const empty = !L.sets;
  return `<section class="lifetime ${empty ? 'empty' : ''}">
    <div class="lt-hero">
      <small class="kicker">Time invested</small>
      <div class="lt-time"><b data-count="${t.h}">${t.h}</b><em>h</em><b data-count="${t.m}">${t.m}</b><em>m</em></div>
      <small class="muted">${empty ? 'Your first set starts the clock.' : `${L.daysActive} active day${L.daysActive === 1 ? '' : 's'} · member since ${new Date(`${L.since}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`}${L.weekDelta != null ? ` · <span class="${L.weekDelta >= 0 ? 'up' : 'down'}">${L.weekDelta >= 0 ? '▲' : '▼'} ${Math.abs(L.weekDelta)}% this week</span>` : ''}</small>
    </div>
    <div class="lt-grid">
      ${tile('flame', L.kcal, 'kcal', 'Calories burned', L.kcal ? `≈ ${kcalLike(L.kcal)}` : '')}
      ${tile('muscle', L.muscleG, 'g', 'Muscle built', L.muscleG ? 'est. from hard sets' : '')}
      ${tile('weight', US ? Math.round(L.movedKg * 2.20462) : L.movedKg, US ? 'lb' : 'kg', 'Body weight lifted', L.movedKg ? `every rep lifts you · = ${movedLike(L.movedKg)}` : '')}
      ${tile('repeat', L.reps, '', 'Lifetime reps', `${(nextReps - L.reps).toLocaleString()} to the ${nextReps.toLocaleString()} club`)}
      ${tile('timer', Math.round(L.holdSec / 60), 'min', 'Time under tension', L.holdSec ? `${L.holdSec}s of holds` : '')}
      ${tile('trophy', L.prs, '', 'Personal records')}
      ${tile('flame', L.bestStreak, 'days', 'Longest streak')}
      ${tile('tree', L.skills, '', 'Skills unlocked', `${L.badges} badge${L.badges === 1 ? '' : 's'} · ${L.xp.toLocaleString()} XP`)}
    </div>
    ${L.fav || L.peakHour != null ? `<div class="lt-ids">${L.fav ? `<span><small>Signature move</small><b>${esc(L.fav.ex.name)}</b></span>` : ''}${L.peakHour != null ? `<span><small>Training type</small><b>${hourName(L.peakHour)}</b></span>` : ''}</div>` : ''}
    <label class="lt-weight">Estimates use your body weight <input type="number" inputmode="decimal" min="${US ? 70 : 30}" max="${US ? 500 : 230}" value="${US ? Math.round(L.kg * 2.20462) : Math.round(L.kg)}" data-act="weight"> ${US ? 'lb' : 'kg'}</label>
  </section>`;
}

function progress() {
  const g = game.g;
  const days = [...new Set(g.logs.map((l) => l.date))].sort().reverse();
  const totalSets = g.logs.length;
  const L = lifetime(g);
  const week = [...Array(7)].map((_, i) => addDays(dayId(), i - 6));
  const vol = week.map((d) => g.logs.filter((l) => l.date === d).length);
  const max = Math.max(1, ...vol);
  const prs = Object.entries(g.best).sort((a, b) => b[1] - a[1]).slice(0, 12);
  const photos = savedPhotos();
  return `<header class="screen-head"><small class="kicker">All-time account</small><h1>Your stats</h1></header>
    ${lifetimeCard()}
    <div class="stats">
      <div><b data-count="${Object.keys(g.workouts).length}">${Object.keys(g.workouts).length}</b><small>workouts</small></div>
      <div><b data-count="${totalSets}">${totalSets}</b><small>sets</small></div>
      <div><b data-count="${L.daysActive}">${L.daysActive}</b><small>active days</small></div>
      <div><b data-count="${streak(g)}">${streak(g)}</b><small>day streak</small></div>
    </div>
    <div class="card"><small class="kicker">Last 7 days · sets</small><div class="bars">${vol.map((v, i) => `<div><i style="height:${(100 * v) / max}%"></i><small>${'SMTWTFS'[new Date(`${week[i]}T12:00`).getDay()]}</small></div>`).join('')}</div></div>
    <h3 class="sec-h">Badges <small class="muted">${Object.keys(g.badges).length}/${BADGES.length}</small></h3>
    <div class="badges">${BADGES.map((b) => `<button class="badge ${g.badges[b.id] ? 'got' : ''}" data-badge="${b.id}"><span>${b.icon}</span><b>${esc(b.name)}</b><small>${esc(b.desc)}</small></button>`).join('')}</div>
    <div class="card"><small class="kicker">Personal records</small>${prs.length ? `<ul class="pr-list">${prs.map(([id, v]) => `<li><span>${esc(BY_ID[id]?.name || id)}</span><b>${doseText(BY_ID[id] || { unit: 'reps' }, v)}</b></li>`).join('')}</ul>` : '<p class="muted">Log a set to start your records.</p>'}</div>
    <button class="card cta cam-cta" data-open="mu-btn"><span class="ico-wrap">${icon('trophy')}</span><div><b>Muscle-up date</b><small class="muted">When you'll hit your first muscle-up, from your pull and dip numbers</small></div></button>
    <div class="card"><small class="kicker">History</small>${
      days.length
        ? days
            .slice(0, 14)
            .map((d) => {
              const by = {};
              for (const l of g.logs.filter((x) => x.date === d)) (by[l.ex] ||= []).push(l.value);
              return `<div class="hist-day"><b>${d === dayId() ? 'Today' : d}</b>${Object.entries(by).map(([id, v]) => `<span>${esc(BY_ID[id]?.name)} <small>${v.join(' · ')}</small></span>`).join('')}</div>`;
            })
            .join('')
        : '<p class="muted">No workouts yet.</p>'
    }</div>
    <div class="card"><small class="kicker">Progress photos</small>${
      photos.length
        ? `<div class="ba">${photos.slice(-2).map((p) => `<figure><img src="${p.front}" alt=""><figcaption>${esc(p.date)}</figcaption></figure>`).join('')}</div><button class="link danger" data-act="delete-photos">Delete my photos</button>`
        : `<p class="muted">Photos from Dream Physique show here if you choose to keep them.</p>`
    }</div>
`;
}

function profile() {
  const g = game.g;
  const pro = proActive(g);
  const chips = (name, opts, sel, multi) => `<div class="chips" data-pref="${name}" data-multi="${multi ? 1 : 0}">${opts.map(([v, l]) => `<button class="chip ${(multi ? sel.includes(v) : String(sel) === String(v)) ? 'on' : ''}" data-v="${v}">${esc(l)}</button>`).join('')}</div>`;
  return `<header class="screen-head"><h1>Profile</h1></header>
    ${playerCard()}
    <div class="ranks">${RANKS.map((r) => `<span style="--c:${r.color}" class="${game.stats().level >= r.from ? 'got' : ''}">${r.name}<small>L${r.from}</small></span>`).join('')}</div>
    <div class="card pro-card ${pro ? 'on' : ''}" ${pro ? '' : 'data-act="paywall"'}>
      <b>${pro ? `✨ Pro${g.pro.preview ? ' (preview)' : ` · ${trialDaysLeft(g)} trial days left`}` : '✨ Go Pro'}</b>
      <small class="muted">${pro ? 'Dream Physique, full skill trees, AI plans, Gym Anywhere, weekly boss' : '7-day free trial · Dream Physique, full skill trees, Gym Anywhere…'}</small>
    </div>
    <h3>Dream Physique</h3>${physiqueCard()}
    <section class="setup"><h3>Training setup</h3>
    <small class="filter-label">Main goal</small>${chips('goal', FILTERS.goal, g.profile.goal)}
    <small class="filter-label">Level</small>${chips('level', FILTERS.level, g.profile.level)}
    <small class="filter-label">Equipment I have</small>${chips('equip', FILTERS.equip, g.profile.equip, true)}
    <small class="filter-label">Injuries (we skip moves that load them)</small>${chips('injuries', Object.entries(INJURIES), g.profile.injuries, true)}
    <small class="filter-label">Workout length</small>${chips('minutes', FILTERS.time, g.profile.minutes)}</section>
    <div class="tile-grid"><button data-open="settings-btn">🔊 Voice & camera settings</button><button data-act="export">⬇️ Export my data</button><button data-act="tour">🧭 Replay app tour</button><button data-act="plan-days">📅 Training days & reminder</button><button data-act="duel">⚔️ Challenge a friend</button></div>
    <button class="link danger" data-act="reset">Reset game progress</button>
    ${DEV ? `<label class="check tiny"><input type="checkbox" data-act="preview" ${g.pro.preview ? 'checked' : ''}> Preview all Pro features (for testing)</label>` : ''}`;
}

const SCREENS = { home, train, skills, progress, profile };
function render() {
  renderNav();
  const enter = tab !== lastTab;
  lastTab = tab;
  screen.innerHTML = `<div class="screen screen-${tab}${enter ? ' enter' : ''}">${SCREENS[tab]()}</div>`;
  if (enter) countUp(screen);
}
let lastTab = null;
// Numbers roll up the first time a screen shows them.
function countUp(root) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('[data-count]').forEach((el) => {
    const to = Number(el.dataset.count);
    if (!to) return;
    const t0 = performance.now(), dur = 900;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))).toLocaleString();
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
game.on(() => !camera.hidden || document.querySelector('.gymmode') || render());

// ---------------------------------------------------------------- exercise detail
function exerciseSheet(id) {
  const e = BY_ID[id];
  const last = game.lastSession(id);
  const link = (x, label) => (x ? `<button class="ex-link" data-ex="${x}"><small>${label}</small><b>${esc(BY_ID[x].name)}</b></button>` : '');
  const s = sheet(`
    <h2>${esc(e.name)}</h2>
    ${exerciseArt(id) ? `<div class="sheet-art">${exerciseArt(id)}</div>` : ''}
    <div class="tags"><span>${['', 'Beginner', 'Intermediate', 'Advanced'][e.level]}</span><span>${esc(FILTERS.body.find((b) => b[0] === e.body)[1])}</span><span>${esc(FILTERS.equip.find((b) => b[0] === e.equip)[1])} equipment</span>${e.camera ? '<span class="acc">📷 Camera tracked</span>' : ''}</div>
    <div class="card"><b>How to</b><p>${esc(e.how)}</p></div>
    ${e.mistakes.length ? `<div class="card"><b>Common mistakes</b><ul>${e.mistakes.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
    <div class="ex-links">${link(e.easier, 'Easier')}${link(e.harder, 'Harder')}</div>
    <p class="muted">Target: ${doseText(e, game.g.targets[id] ?? e.dose)} · Best: ${game.g.best[id] || '—'}${last ? ` · Last: ${last.values.join(' · ')}` : ''}</p>
    <button class="primary big-btn" data-go="log">Log sets (in-gym mode)</button>
    ${e.camera ? '<button class="big-btn" data-go="camera">📷 Train with camera coach</button>' : ''}`);
  s.body.addEventListener('click', (ev) => {
    const l = ev.target.closest('[data-ex]');
    if (l) {
      s.close();
      return exerciseSheet(l.dataset.ex);
    }
    const goTo = ev.target.closest('[data-go]')?.dataset.go;
    if (goTo === 'log') {
      s.close();
      startWorkout({ title: e.name, items: [{ ex: id, sets: 3, target: game.g.targets[id] ?? e.dose, rest: e.unit === 'secs' ? 60 : 90 }] });
    }
    if (goTo === 'camera') {
      s.close();
      openCamera(id);
    }
  });
}

function startWorkout(w) {
  if (!w.items.length) return toast('Nothing to train with these settings. Change a filter or your equipment.');
  openGymMode(game, w, { onDone: () => render(), openCamera });
}

// ---------------------------------------------------------------- events
screen.addEventListener('click', (e) => {
  const t = e.target;
  const fv = t.closest('.body-tile, .seg-b');
  if (fv) {
    const k = fv.parentElement.dataset.filter;
    filters[k] = k === 'time' ? Number(fv.dataset.v) : fv.dataset.v;
    return render();
  }
  const chip = t.closest('.chips .chip');
  if (chip) {
    const row = chip.parentElement;
    if (row.dataset.filter) {
      const k = row.dataset.filter;
      filters[k] = k === 'time' ? Number(chip.dataset.v) : chip.dataset.v;
      return render();
    }
    if (row.dataset.pref) {
      const k = row.dataset.pref;
      if (row.dataset.multi === '1') {
        const set = new Set(game.g.profile[k]);
        set.has(chip.dataset.v) ? set.delete(chip.dataset.v) : set.add(chip.dataset.v);
        if (k === 'equip' && !set.size) set.add('none');
        game.g.profile[k] = [...set];
      } else game.g.profile[k] = ['level', 'minutes'].includes(k) ? Number(chip.dataset.v) : chip.dataset.v;
      return game.save();
    }
  }
  const ex = t.closest('[data-ex]');
  if (ex && !t.closest('.today-list')) return exerciseSheet(ex.dataset.ex);
  if (ex) return exerciseSheet(ex.dataset.ex);
  const bd = t.closest('[data-badge]');
  if (bd) return badgeSheet(bd.dataset.badge);
  const node = t.closest('[data-node]');
  if (node) {
    const [tid, i] = node.dataset.node.split(':');
    if (!nodeAllowed(game.g, Number(i))) return openPaywall(game, { reason: 'The full skill tree', onUnlock: render });
    return exerciseSheet(TREES.find((x) => x.id === tid).nodes[i].ex);
  }
  const open = t.closest('[data-open]');
  if (open) return document.getElementById(open.dataset.open)?.click();
  const act = t.closest('[data-act]')?.dataset.act;
  if (!act) return;
  if (act === 'start-today') startWorkout(todayWorkout());
  if (act === 'camera') openCamera();
  if (act === 'tour') return runTour();
  if (act === 'chest') return chestSheet(game, render);
  if (act === 'plan-days') return planSheet(game, render);
  if (act === 'duel') return duelSheet(game, render);
  if (act === 'quick10') startWorkout(buildWorkout(game.g, { minutes: 10 }));
  if (act === 'music') openMusicSheet();
  if (act === 'programs') document.getElementById('programs-btn').click();
  if (act === 'gym') gate('gym_anywhere', 'Gym Anywhere', () => window.__coach.openGym());
  if (act === 'filters') return openFilters();
  if (act === 'build') startWorkout(buildWorkout(game.g, { minutes: filters.time, focus: filters.body || 'full', goal: filters.goal || undefined }));
  if (act === 'paywall') openPaywall(game, { reason: t.closest('[data-reason]')?.dataset.reason || '', onUnlock: render });
  if (act === 'physique') gate('dream_physique', 'Dream Physique', () => openPhysique(game, { onDone: render }));
  if (act === 'physique-recheck') gate('checkins', '4-week check-ins', () => openPhysique(game, { recheck: true, onDone: render }));
  if (act === 'physique-view') gate('dream_physique', 'Dream Physique', () => openPhysique(game, { onDone: render }));
  if (act === 'delete-photos' && confirm('Delete your saved progress photos from this phone?')) {
    deletePhotos();
    if (game.g.physique) game.g.physique.savePhotos = false;
    game.save();
    toast('Photos deleted');
  }
  if (act === 'reset' && confirm('Reset XP, levels, streaks, quests and badges? Camera history stays.')) {
    localStorage.removeItem('coach.game.v1');
    location.reload();
  }
  if (act === 'export') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(game.g, null, 2)], { type: 'application/json' }));
    a.download = 'coach-progress.json';
    a.click();
  }
});
screen.addEventListener('change', (e) => {
  if (e.target.dataset.act === 'weight') {
    const v = parseFloat(e.target.value);
    if (v > 0) game.g.profile.weight = Math.round((US ? v / 2.20462 : v) * 10) / 10;
    game.save();
    toast('Body weight saved');
  }
  if (e.target.dataset.act === 'preview') {
    game.g.pro.preview = e.target.checked;
    game.save();
  }
});
screen.addEventListener('input', (e) => {
  if (e.target.dataset.act === 'search') {
    filters.q = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const s = screen.querySelector('.search');
    s.focus();
    s.setSelectionRange(pos, pos);
  }
});

// Gym Anywhere tile inside the camera screen is Pro too.
document.getElementById('gym-btn')?.addEventListener(
  'click',
  (e) => {
    if (allowed(game.g, 'gym_anywhere')) return;
    e.stopImmediatePropagation();
    openPaywall(game, { reason: 'Gym Anywhere', onUnlock: () => window.__coach.openGym() });
  },
  true,
);

// ---------------------------------------------------------------- start
setupAudioSession();
camera.hidden = true;
if (new URLSearchParams(location.search).has('sim')) openCamera(); // demo mode opens on the camera
render();
celebrate(game.claim());

// First-time users get the guided tour.
function runTour() {
  startTour({ go, onDone: () => go('home') });
}
const maybeTour = () => shouldTour(game.g) && setTimeout(runTour, 600);
if (!incomingDuel(game, () => (render(), maybeTour()))) maybeTour();

// ---------------------------------------------------------------- badge details
const BADGE_INFO = {
  first_set: ['Log any set: in-gym mode, the camera coach or the exercise list.', (g) => [g.logs.length, 1]],
  first_workout: ['Start today’s workout on Home and finish every exercise.', (g) => [Object.keys(g.workouts).length, 1]],
  streak3: ['Train 3 days in a row. A streak freeze can save one missed day.', (g, s) => [s.streak, 3]],
  streak7: ['Keep your streak going for a full week.', (g, s) => [s.streak, 7]],
  streak30: ['30 days in a row. The rarest badge in the app.', (g, s) => [s.streak, 30]],
  pr1: ['Beat your best ever set on any exercise.', (g) => [g.prCount || 0, 1]],
  pr10: ['Set 10 personal records in total.', (g) => [g.prCount || 0, 10]],
  reps1000: ['Every rep you log counts toward 1,000.', (g) => [g.logs.filter((l) => BY_ID[l.ex]?.unit === 'reps').reduce((a, l) => a + l.value, 0), 1000]],
  pushup100: ['Log 100 push-ups in one day, across as many sets as you need.', (g) => { const d = {}; for (const l of g.logs) if (l.ex === 'pushup') d[l.date] = (d[l.date] || 0) + l.value; return [Math.max(0, ...Object.values(d)), 100]; }],
  first_pullup: ['One clean pull-up. Work the Pull tree in Skills to get there.', (g) => [g.best.pullup || 0, 1]],
  skill1: ['Hit the target of any skill node in one set.', null],
  tree: ['Complete every move in one skill tree.', null],
  quests10: ['Finish the daily quests on Home. 3 new ones every day.', (g) => [Object.values(g.quests).flat().length, 10]],
  boss: ['Beat the weekly boss on Home before Sunday ends.', (g) => [Object.keys(g.boss).length, 1]],
  level10: ['Earn XP from sets, quests and badges until level 10.', (g, s) => [s.level, 10]],
  camera: ['Do a set with the camera coach counting your reps.', (g) => [g.logs.some((l) => l.src === 'camera') ? 1 : 0, 1]],
  physique: ['Run a Dream Physique check from Home.', (g) => [g.physique?.result ? 1 : 0, 1]],
};
function badgeSheet(id) {
  const g = game.g;
  const b = BADGES.find((x) => x.id === id);
  if (!b) return;
  const [how, prog] = BADGE_INFO[id] || [b.desc, null];
  const got = g.badges[id];
  const owners = Object.keys(g.badges).length;
  let bar = '';
  if (!got && prog) {
    const [have, need] = prog(g, game.stats());
    const v = Math.min(have, need);
    bar = `<div class="bd-prog"><div class="qbar"><i style="width:${Math.round((v / need) * 100)}%"></i></div><small class="muted">${v.toLocaleString()} / ${need.toLocaleString()}</small></div>`;
  }
  sheet(
    `<div class="badge-detail ${got ? 'got' : ''}">
      <div class="bd-medal"><span>${b.icon}</span></div>
      <small class="kicker">${got ? 'Unlocked' : 'Locked'}</small>
      <h2>${esc(b.name)}</h2>
      <p class="bd-desc">${esc(b.desc)}</p>
      ${bar}
      <div class="bd-rows">
        <div><small>How to earn</small><span>${esc(how)}</span></div>
        <div><small>Reward</small><span>+50 XP</span></div>
        <div><small>${got ? 'Earned' : 'Collection'}</small><span>${got ? esc(new Date(got + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })) : `${owners} of ${BADGES.length} collected`}</span></div>
      </div>
    </div>`,
    { cls: 'bd' },
  );
}
