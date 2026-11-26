// First-run guided tour: spotlights each part of the app, switching tabs as it goes.
// Shown once to brand-new users (no sets logged); replay from Profile.
import { icon } from './icons.js';

const KEY = 'coach.toured';

export function shouldTour(g) {
  if (localStorage.getItem(KEY)) return false;
  if (new URLSearchParams(location.search).has('sim')) return false;
  if (document.documentElement.classList.contains('install-gated')) return false;
  const used = (g.logs?.length || 0) > 0 || (g.xp || 0) > 0;
  if (used) localStorage.setItem(KEY, 'old'); // existing user: never show
  return !used;
}

const STEPS = [
  { title: 'Welcome to Coach', text: 'Your AI personal trainer. Here’s a 60-second tour of where everything is.', hero: true },
  { tab: 'home', sel: '.player', title: 'Your player card', text: 'Every set earns XP. Level up through 6 ranks from Rookie to Legend, and keep your streak alive.' },
  { tab: 'home', sel: '.card.today', title: 'Today’s workout', text: 'Built for your level and equipment. Tap <b>Start workout</b> and follow along. Tap any move to see how it’s done.' },
  { tab: 'home', sel: '.quests', title: 'Daily quests', text: 'Three small goals every day for bonus XP. They reset at midnight.' },
  { tab: 'train', sel: '.body-tiles', title: 'Pick what to train', text: 'Tap a body part. Tap any exercise below to see a moving demo.' },
  { tab: 'train', sel: '.quick', title: 'Pick a length, hit start', text: 'We build the whole session for you.' },
  { tab: 'train', sel: '.tools', title: 'Camera coach & tools', text: 'Prop up your phone and the <b>Camera coach</b> counts your reps and checks your form out loud.' },
  { tab: 'skills', sel: '.tree', title: 'Skill trees', text: 'Unlock real skills step by step: muscle-ups, handstands, levers. Hit the target to open the next move.' },
  { tab: 'progress', sel: '.lifetime', title: 'Your stats', text: 'Hours trained, calories burned, muscle built, records. Everything you’ve ever done, in one place.' },
  { tab: 'progress', sel: '.badges', title: 'Badges', text: 'Collect all 17. Tap one to see how to earn it.' },
  { tab: 'profile', sel: '.setup', title: 'Your setup', text: 'Set your goal, level, equipment and injuries. Every workout adapts to it.' },
  { title: 'You’re ready', text: 'Your first workout is waiting on Home. Every rep counts from here.', hero: true, last: true },
];

export function startTour({ go, onDone }) {
  let i = 0;
  const root = document.createElement('div');
  root.className = 'tour';
  root.innerHTML = '<div class="tour-spot"></div><div class="tour-card" role="dialog" aria-live="polite"></div>';
  document.body.appendChild(root);
  document.body.classList.add('touring'); // no entrance animations: the spotlight measures final positions
  const spot = root.firstChild, card = root.lastChild;
  let target = null;

  // Safe areas (iPhone notch / home bar) measured once from a probe element.
  const probe = document.createElement('i');
  probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  root.appendChild(probe);
  const safeTop = () => parseFloat(getComputedStyle(probe).paddingTop) || 0;
  const safeBottom = () => parseFloat(getComputedStyle(probe).paddingBottom) || 0;
  const pad = 8, gap = 12;

  // The card docks to the bottom of the screen (over the tab bar); the target is scrolled to the
  // top and the spotlight is clipped so the two never overlap. If the target can't scroll up far
  // enough, the card docks to the top instead.
  const place = () => {
    const s = STEPS[i];
    card.style.top = card.style.bottom = '';
    if (!target || s.hero) {
      spot.className = 'tour-spot none';
      card.classList.remove('dock');
      card.classList.add('center');
      return;
    }
    card.classList.remove('center');
    card.classList.add('dock');
    const r = target.getBoundingClientRect();
    const h = card.offsetHeight || 200;
    const top0 = safeTop() + 12, bot0 = safeBottom() + 12;
    const cardTopIfBottom = innerHeight - bot0 - h;
    let spotTop = r.top - pad, spotBot;
    if (spotTop + 60 < cardTopIfBottom - gap) {
      card.style.bottom = `${bot0}px`;
      spotBot = Math.min(r.bottom + pad, cardTopIfBottom - gap);
      spotTop = Math.max(spotTop, top0);
    } else {
      card.style.top = `${top0}px`;
      spotTop = Math.max(spotTop, top0 + h + gap);
      spotBot = Math.min(r.bottom + pad, innerHeight - bot0);
    }
    Object.assign(spot.style, { top: `${spotTop}px`, left: `${r.left - pad}px`, width: `${r.width + pad * 2}px`, height: `${Math.max(40, spotBot - spotTop)}px` });
    spot.className = 'tour-spot';
  };

  const scroller = () => {
    const sc = document.getElementById('screens');
    return sc && sc.scrollHeight > sc.clientHeight + 1 && getComputedStyle(sc).overflowY !== 'visible' ? sc : null;
  };
  const bringIntoView = () => {
    const r = target.getBoundingClientRect();
    const by = r.top - (safeTop() + 12 + pad + 4);
    const sc = scroller();
    if (sc) sc.scrollBy({ top: by, behavior: 'instant' });
    else window.scrollBy({ top: by, behavior: 'instant' });
  };
  // Keep the spotlight glued to the target while layout settles (fonts, images, scroll).
  let followUntil = 0;
  const follow = () => {
    followUntil = performance.now() + 800;
    const tick = () => {
      if (!root.isConnected) return;
      place();
      if (performance.now() < followUntil) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const show = () => {
    const s = STEPS[i];
    if (s.tab) go(s.tab);
    target = s.sel ? document.querySelector(s.sel) : null;
    const dots = STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
    card.innerHTML = `${s.hero ? `<img class="tour-icon" src="apple-touch-icon.png" alt="">` : ''}
      <small class="kicker">${s.hero ? (s.last ? 'All set' : 'Quick tour') : `${i} of ${STEPS.length - 2}`}</small>
      <h3>${s.title}</h3><p>${s.text}</p>
      <div class="tour-dots">${dots}</div>
      <div class="tour-btns">${s.last ? '' : `<button class="link" data-t="skip">${i ? 'Skip' : 'Not now'}</button>`}${i && !s.last ? '<button data-t="back">Back</button>' : ''}<button class="primary" data-t="next">${s.last ? `${icon('bolt')} Start training` : i ? 'Next' : 'Show me'}</button></div>`;
    card.classList.remove('in');
    void card.offsetWidth;
    if (target) {
      bringIntoView();
      requestAnimationFrame(() => (place(), card.classList.add('in')));
      follow();
    } else {
      place();
      card.classList.add('in');
    }
  };

  const end = () => {
    localStorage.setItem(KEY, '1');
    removeEventListener('resize', place);
    removeEventListener('scroll', place);
    document.getElementById('screens')?.removeEventListener('scroll', place);
    root.remove();
    document.body.classList.remove('touring');
    onDone?.();
  };

  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-t]')?.dataset.t;
    if (t === 'next') (STEPS[i].last ? end() : (i++, show()));
    if (t === 'back') (i--, show());
    if (t === 'skip') end();
  });
  addEventListener('resize', place);
  addEventListener('scroll', place, { passive: true });
  document.getElementById('screens')?.addEventListener('scroll', place, { passive: true });
  show();
}
