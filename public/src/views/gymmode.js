// In-gym mode: the screen you keep open between sets. Big one-tap set logging, last
// session's numbers next to today's, an automatic rest timer that vibrates when it's
// time, PR alerts with confetti, the screen kept awake, and it all works offline.
import { BY_ID, doseText } from '../game/library.js';
import { esc, celebrate, buzz, toast } from './ui.js';
import { rescale } from '../game/engine.js';
import { openMusicSheet } from './music.js';
import { exerciseArt } from '../game/art.js';

let wakeLock = null;
async function awake(on) {
  try {
    if (on && 'wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    else {
      await wakeLock?.release();
      wakeLock = null;
    }
  } catch {
    /* not allowed (e.g. low battery): fine */
  }
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Opens in-gym mode for a workout { title, items: [{ex, sets, target, rest}] }.
 * `game` is the GameStore. `onDone(summary)` runs when the user finishes or exits.
 */
export function openGymMode(game, workout, { onDone, openCamera } = {}) {
  const root = document.createElement('div');
  root.className = 'gymmode';
  document.body.append(root);
  document.body.classList.add('no-scroll');
  awake(true);
  const onVis = () => document.visibilityState === 'visible' && awake(true);
  document.addEventListener('visibilitychange', onVis);

  let idx = 0;
  let value = 0;
  let rest = null; // { left, total, timer }
  const results = {}; // ex -> [values]
  const items = workout.items.filter((it) => BY_ID[it.ex]);

  const item = () => items[idx];
  const ex = () => BY_ID[item().ex];
  const done = (i = idx) => (results[items[i].ex] || []).length;

  function setValueDefault() {
    const it = item();
    const today = results[it.ex] || [];
    value = today.length ? today[today.length - 1] : it.target;
  }

  function render() {
    if (!items.length) return finish();
    const it = item();
    const e = ex();
    const last = game.lastSession(it.ex);
    const today = results[it.ex] || [];
    const best = game.g.best[it.ex] || 0;
    const unit = e.unit === 'secs' ? 'sec' : e.unit === 'mins' ? 'min' : 'reps';
    root.innerHTML = `
      <header class="gm-top">
        <button class="gm-x" data-act="exit" aria-label="Finish">✕</button>
        <div class="gm-title"><small>${esc(workout.title)}</small><b>${idx + 1} / ${items.length}</b></div>
        <span class="gm-top-r"><button class="gm-music" data-act="music" aria-label="Music">🎵</button><button class="gm-undo" data-act="undo" ${today.length ? '' : 'disabled'}>Undo</button></span>
      </header>
      <div class="gm-progress">${items.map((x, i) => `<i class="${i < idx || done(i) >= x.sets ? 'on' : i === idx ? 'cur' : ''}"></i>`).join('')}</div>
      <section class="gm-ex">
        <h2>${esc(e.name)}</h2>
        <p class="gm-dose">Set ${Math.min(today.length + 1, it.sets)} of ${it.sets} · target <b>${doseText(e, it.target)}</b></p>
        <div class="gm-compare">
          <div><small>Last time</small><b>${last ? last.values.join(' · ') : '—'}</b></div>
          <div><small>Today</small><b class="acc">${today.length ? today.join(' · ') : '—'}</b></div>
          <div><small>Best</small><b>${best || '—'}</b></div>
        </div>
        <div class="gm-art">${exerciseArt(it.ex)}</div>
      </section>
      ${
        rest
          ? `<section class="gm-rest"><small>Rest</small><b class="gm-rest-time">${fmt(rest.left)}</b>
             <div class="gm-rest-bar"><i style="width:${(100 * rest.left) / rest.total}%"></i></div>
             <div class="gm-row"><button data-act="rest-minus">−15s</button><button class="primary" data-act="skip">Skip rest</button><button data-act="rest-plus">+15s</button></div></section>`
          : `<section class="gm-log">
             <div class="gm-stepper">
               <button data-act="minus" aria-label="Less">−</button>
               <div class="gm-value"><b>${value}</b><small>${unit}</small></div>
               <button data-act="plus" aria-label="More">+</button>
             </div>
             <button class="gm-logbtn" data-act="log">✓ Log set</button>
             <div class="gm-row">
               ${e.camera && openCamera ? '<button data-act="camera">📷 Count with camera</button>' : ''}
               <button data-act="howto">How to</button>
               <button data-act="next">${idx < items.length - 1 ? 'Next exercise ›' : 'Finish'}</button>
             </div>
           </section>`
      }`;
  }

  function startRest(sec) {
    clearInterval(rest?.timer);
    rest = { left: sec, total: sec };
    rest.timer = setInterval(() => {
      rest.left -= 1;
      if (rest.left === 3) buzz(60);
      if (rest.left <= 0) {
        endRest();
        buzz([200, 100, 200, 100, 300]);
        toast('⏱️ <b>Rest over.</b> Next set!');
        return;
      }
      const t = root.querySelector('.gm-rest-time');
      const bar = root.querySelector('.gm-rest-bar i');
      if (t) t.textContent = fmt(rest.left);
      if (bar) bar.style.width = `${(100 * rest.left) / rest.total}%`;
    }, 1000);
    render();
  }
  function endRest() {
    clearInterval(rest?.timer);
    rest = null;
    render();
  }

  function log() {
    const it = item();
    const events = game.logSet(it.ex, value);
    (results[it.ex] ||= []).push(value);
    celebrate(events);
    if (done() >= it.sets) {
      if (idx < items.length - 1) {
        idx++;
        setValueDefault();
        startRest(it.rest);
      } else finish();
    } else startRest(it.rest);
  }

  function finish() {
    clearInterval(rest?.timer);
    const any = Object.keys(results).length > 0;
    const scaled = Object.entries(results).map(([exId, vals]) => ({ ex: exId, ...rescale(game.g, exId, vals) }));
    let events = [];
    if (any) events = game.finishWorkout();
    game.save();
    root.innerHTML = `
      <section class="gm-done">
        <div class="gm-trophy">${any ? '🏆' : '👋'}</div>
        <h2>${any ? 'Workout complete!' : 'See you next time'}</h2>
        ${
          any
            ? `<ul class="gm-summary">${Object.entries(results)
                .map(([id, v]) => {
                  const s = scaled.find((x) => x.ex === id);
                  const tag = s?.change === 'up' ? `<em class="up">▲ next time ${doseText(BY_ID[id], s.target)}</em>` : s?.change === 'down' ? `<em class="down">▼ next time ${doseText(BY_ID[id], s.target)}</em>` : '';
                  const sug = s?.suggest ? `<em class="sug">Try ${esc(BY_ID[s.suggest].name)} next</em>` : '';
                  return `<li><b>${esc(BY_ID[id].name)}</b><span>${v.join(' · ')}</span>${tag}${sug}</li>`;
                })
                .join('')}</ul>`
            : ''
        }
        <button class="primary big-btn" data-act="close">Done</button>
      </section>`;
    celebrate(events);
  }

  function close() {
    clearInterval(rest?.timer);
    awake(false);
    document.removeEventListener('visibilitychange', onVis);
    document.body.classList.remove('no-scroll');
    root.remove();
    onDone?.(results);
  }

  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const step = ex()?.unit === 'secs' ? 5 : 1;
    if (act === 'plus') (value += step), render();
    if (act === 'minus') (value = Math.max(0, value - step)), render();
    if (act === 'log' && value > 0) log();
    if (act === 'skip') endRest();
    if (act === 'rest-plus' && rest) (rest.left += 15), (rest.total += 15), render();
    if (act === 'rest-minus' && rest) (rest.left = Math.max(1, rest.left - 15)), render();
    if (act === 'next') {
      if (idx < items.length - 1) {
        idx++;
        setValueDefault();
        render();
      } else finish();
    }
    if (act === 'undo') {
      const l = game.undoLast();
      if (l && results[l.ex]?.length) results[l.ex].pop();
      render();
    }
    if (act === 'howto') {
      const x = ex();
      toast(`<b>${esc(x.name)}</b><br>${esc(x.how)}`);
    }
    if (act === 'camera') {
      close();
      openCamera(item().ex);
    }
    if (act === 'exit') (Object.keys(results).length ? finish() : close());
    if (act === 'close') close();
    if (act === 'music') openMusicSheet();
  });

  setValueDefault();
  render();
  return { close };
}
