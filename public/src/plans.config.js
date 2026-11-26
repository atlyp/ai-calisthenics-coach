// FREE vs PRO: the one place to decide what's paid. Flip a feature by moving it
// between the lists. Nothing is charged yet: the paywall is a placeholder and the
// "free trial" button just unlocks Pro on this phone for 7 days.

export const PLANS = {
  // Features anyone can use.
  free: [
    'workouts', // workout library, filters, search, how-tos
    'logging', // in-gym mode: one-tap sets, rest timer, PRs
    'camera', // camera rep counter + form checks (the original app)
    'streaks', // streaks, daily quests, XP, levels, badges
    'skills_basic', // the first part of every skill tree
    'programs', // guided programs
  ],
  // Features behind the paywall.
  pro: [
    'dream_physique', // photo analysis + personal plan
    'checkins', // 4-week photo re-checks with before/after
    'skills_full', // every node of every skill tree
    'ai_plans', // AI-generated weekly plans, auto-scaling targets
    'gym_anywhere', // photo of your surroundings -> workout
    'weekly_boss', // the weekly boss challenge
  ],
};

/** How many nodes of each skill tree are free (counted from the start of the tree). */
export const FREE_SKILL_NODES = 3;

/** Paywall placeholder prices (shown only; no payments are taken). */
export const PRICES = {
  trialDays: 7,
  monthly: { label: 'Monthly', price: '$9.99', per: '/month' },
  yearly: { label: 'Yearly', price: '$59.99', per: '/year', note: 'Save 50%' },
};

/** Set to true to make everything free while testing. */
export const EVERYTHING_FREE = false;
