// Paywall placeholder: shows the Pro features and plans. No payment is taken: the
// trial button unlocks Pro on this phone for the trial length (see plans.config.js).
import { PRICES } from '../plans.config.js';
import { sheet, toast } from './ui.js';

const FEATURES = [
  ['🪞', 'Dream Physique', 'AI photo analysis + your personal plan'],
  ['📸', '4-week check-ins', 'Before / after photos and an updated stage'],
  ['🌳', 'Full skill trees', 'Every progression up to muscle-ups and front levers'],
  ['🧠', 'AI plans', 'Workouts that adapt to every session'],
  ['🏞️', 'Gym Anywhere', 'Photo of your surroundings → a workout'],
  ['👹', 'Weekly boss', 'A big challenge every week for bonus XP'],
];

export function openPaywall(game, { reason = '', onUnlock } = {}) {
  let plan = 'yearly';
  const s = sheet(
    `<div class="paywall">
      <div class="pw-badge">PRO</div>
      <h2>Level up with Pro</h2>
      ${reason ? `<p class="muted">${reason} is a Pro feature.</p>` : ''}
      <ul class="pw-list">${FEATURES.map(([i, t, d]) => `<li><span>${i}</span><b>${t}</b><small>${d}</small></li>`).join('')}</ul>
      <div class="pw-plans">
        <button class="pw-plan" data-plan="monthly"><b>${PRICES.monthly.label}</b><span>${PRICES.monthly.price}<small>${PRICES.monthly.per}</small></span></button>
        <button class="pw-plan on" data-plan="yearly"><em>${PRICES.yearly.note}</em><b>${PRICES.yearly.label}</b><span>${PRICES.yearly.price}<small>${PRICES.yearly.per}</small></span></button>
      </div>
      <button class="primary big-btn" data-act="trial">Start ${PRICES.trialDays}-day free trial</button>
      <p class="muted small center">Preview: payments aren't switched on yet, so nothing is charged. The trial unlocks Pro on this phone for ${PRICES.trialDays} days.</p>
    </div>`,
    { cls: 'pw' },
  );
  s.body.addEventListener('click', (e) => {
    const p = e.target.closest('[data-plan]');
    if (p) {
      plan = p.dataset.plan;
      s.body.querySelectorAll('.pw-plan').forEach((x) => x.classList.toggle('on', x === p));
    }
    if (e.target.closest('[data-act=trial]')) {
      game.g.pro.trialStart = Date.now();
      game.g.pro.plan = plan;
      game.save();
      s.close();
      toast(`✨ <b>Pro unlocked</b> for ${PRICES.trialDays} days`);
      onUnlock?.();
    }
  });
  return s;
}
