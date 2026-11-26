// XP, levels and ranks.

export const XP = {
  set: 10, // any logged set
  workout: 50, // finishing a workout (3+ sets in a day... awarded once per workout)
  pr: 40, // beating a personal record
  streakDay: 15, // first workout of the day while on a streak (x streak bonus, capped)
  quest: 60, // daily quest
  boss: 300, // weekly boss
  skill: 120, // unlocking a skill-tree node
  badge: 50,
};

/** Total XP needed to reach `level` (level 1 = 0 XP). Grows gently: 100, 250, 450, 700… */
export const xpForLevel = (level) => (level <= 1 ? 0 : 25 * (level - 1) * (level + 2));

export function levelFromXp(xp) {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, xp, into: xp - floor, need: next - floor, progress: (xp - floor) / (next - floor) };
}

export const RANKS = [
  { name: 'Rookie', from: 1, color: '#8e959f' },
  { name: 'Beginner', from: 5, color: '#c48a5c' },
  { name: 'Intermediate', from: 10, color: '#d7dce3' },
  { name: 'Advanced', from: 20, color: '#e2c07c' },
  { name: 'Elite', from: 35, color: '#e9c2b4' },
  { name: 'Legend', from: 50, color: '#bfe9ff' },
];

export const rankFor = (level) => [...RANKS].reverse().find((r) => level >= r.from);
export const nextRank = (level) => RANKS.find((r) => r.from > level) || null;
