// Small shared UI helpers for the game screens: escaping, sheets, toasts, confetti,
// the level-up animation and celebrating the events GameStore returns.
import { BY_ID } from '../game/library.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const $ = (sel, root = document) => root.querySelector(sel);

/** Full-screen sheet (dialog). Returns { el, close }. `html` is the inner content. */
export function sheet(html, { cls = '', onClose } = {}) {
  const d = document.createElement('dialog');
  d.className = `sheet game-sheet ${cls}`;
  d.innerHTML = `<button class="sheet-x" aria-label="Close" data-x>✕</button><div class="sheet-body">${html}</div>`;
  document.body.append(d);
  const close = () => d.open && d.close();
  d.addEventListener('close', () => {
    d.remove();
    onClose?.();
  });
  d.addEventListener('click', (e) => {
    if (e.target === d || e.target.closest('[data-x]')) close();
  });
  d.showModal();
  return { el: d, close, body: d.querySelector('.sheet-body') };
}

let toastBox;
export function toast(html, kind = '') {
  toastBox ??= Object.assign(document.createElement('div'), { className: 'toasts' });
  if (!toastBox.isConnected) document.body.append(toastBox);
  const t = document.createElement('div');
  t.className = `gtoast ${kind}`;
  t.innerHTML = html;
  toastBox.append(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3100);
}

export function confetti(count = 120) {
  const box = document.createElement('div');
  box.className = 'confetti';
  const colors = ['#e2c07c', '#f5e6c4', '#b08d4f', '#d7dce3', '#ffffff'];
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = colors[i % colors.length];
    p.style.animationDelay = `${Math.random() * 0.4}s`;
    p.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
    p.style.setProperty('--x', `${(Math.random() - 0.5) * 240}px`);
    p.style.setProperty('--r', `${Math.random() * 720}deg`);
    box.append(p);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3600);
}

export function buzz(pattern = [120, 80, 120]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}

function levelUp(e) {
  const d = document.createElement('div');
  d.className = 'levelup';
  d.innerHTML = `<div class="levelup-card">
    <small>${e.rankUp ? 'New rank' : 'Level up'}</small>
    <b>${e.level}</b>
    <span style="color:${e.rank.color}">${esc(e.rank.name)}</span>
    <button class="primary">Let's go</button></div>`;
  d.querySelector('button').onclick = () => d.remove();
  document.body.append(d);
  confetti(160);
  buzz([80, 60, 80, 60, 200]);
}

/** Show the events from GameStore.logSet / finishWorkout. */
export function celebrate(events = []) {
  let xp = 0;
  for (const e of events) {
    if (e.type === 'xp') xp += e.amount;
    if (e.type === 'pr') {
      toast(`⚡ <b>New PR!</b> ${esc(BY_ID[e.ex]?.name)}: ${e.value} (was ${e.prev})`, 'pr');
      confetti(140);
      buzz([60, 40, 60, 40, 160]);
    }
    if (e.type === 'skill') toast(`🌱 <b>Skill unlocked</b> ${esc(e.node.exercise.name)} · ${esc(e.tree.name)} tree`, 'skill');
    if (e.type === 'quest') toast(`📜 <b>Quest complete</b> ${esc(e.quest.title)} +60 XP`, 'quest');
    if (e.type === 'boss') {
      toast(`👹 <b>Boss defeated!</b> ${esc(e.boss.name)} +300 XP`, 'boss');
      confetti(200);
    }
    if (e.type === 'badge') toast(`${e.badge.icon} <b>Badge:</b> ${esc(e.badge.name)}`, 'badge');
    if (e.type === 'freeze') toast('🧊 Streak freeze used for yesterday. Your streak is safe!', 'freeze');
  }
  if (xp) toast(`<b>+${xp} XP</b>`, 'xp');
  const lu = events.filter((e) => e.type === 'levelup').pop();
  if (lu) setTimeout(() => levelUp(lu), 600);
}

/** Shrink a photo file to a JPEG data URL (max side `max` px). */
export function shrinkPhoto(file, max = 1024, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That photo couldn't be opened."));
    };
    img.src = url;
  });
}
