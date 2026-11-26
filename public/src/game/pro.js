// Free vs Pro checks (rules live in plans.config.js). No real payments yet: the
// paywall's "Start free trial" just unlocks Pro on this device for the trial length.
import { PLANS, PRICES, EVERYTHING_FREE, FREE_SKILL_NODES } from '../plans.config.js';

export function proActive(g, now = Date.now()) {
  if (EVERYTHING_FREE || g.pro?.preview) return true;
  const start = g.pro?.trialStart || 0;
  return start > 0 && now - start < PRICES.trialDays * 864e5;
}

export const trialDaysLeft = (g, now = Date.now()) =>
  g.pro?.trialStart ? Math.max(0, Math.ceil((g.pro.trialStart + PRICES.trialDays * 864e5 - now) / 864e5)) : 0;

/** Can the user use this feature right now? */
export function allowed(g, feature) {
  if (PLANS.free.includes(feature)) return true;
  if (PLANS.pro.includes(feature)) return proActive(g);
  return true; // features not listed anywhere are free
}

/** Is this skill-tree node (index) available? */
export const nodeAllowed = (g, index) => index < FREE_SKILL_NODES || allowed(g, 'skills_full');

export { PRICES };
