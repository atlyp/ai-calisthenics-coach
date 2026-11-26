// Skill trees: each tree is a chain of nodes. A node unlocks when you log its target
// (reps in one set, or seconds held) on the exercise before it, so the next one opens.
import { BY_ID } from './library.js';

const N = (ex, target) => ({ ex, target });

export const TREES = [
  { id: 'pull', name: 'Pull-up', icon: '🧗', nodes: [N('dead_hang', 30), N('scap_pull', 10), N('negative_pullup', 5), N('pullup', 8), N('chest_to_bar', 5), N('muscle_up', 3)] },
  { id: 'push', name: 'Push-up', icon: '💥', nodes: [N('incline_pushup', 15), N('knee_pushup', 15), N('pushup', 20), N('diamond_pushup', 12), N('archer_pushup', 6), N('one_arm_pushup', 3)] },
  { id: 'dip', name: 'Dip', icon: '🔱', nodes: [N('bench_dip', 15), N('support_hold', 30), N('negative_dip', 6), N('dip', 10), N('straight_bar_dip', 6), N('weighted_dip', 5)] },
  { id: 'handstand', name: 'Handstand', icon: '🤸', nodes: [N('pike_pushup', 10), N('elevated_pike_pushup', 8), N('wall_handstand', 45), N('freestanding_handstand', 15), N('handstand_pushup', 3)] },
  { id: 'lsit', name: 'L-sit', icon: '🪑', nodes: [N('hollow_hold', 30), N('tuck_l_sit', 20), N('one_leg_l_sit', 15), N('l_sit', 15), N('v_sit', 5)] },
  { id: 'lever', name: 'Front lever', icon: '🦅', nodes: [N('hanging_knee_raise', 12), N('hanging_leg_raise', 10), N('tuck_front_lever', 15), N('adv_tuck_front_lever', 10), N('front_lever', 5)] },
  { id: 'pistol', name: 'Pistol squat', icon: '🦵', nodes: [N('squat', 25), N('bulgarian_split_squat', 10), N('assisted_pistol', 8), N('box_pistol', 6), N('pistol_squat', 5)] },
];

export const TREE_BY_ID = Object.fromEntries(TREES.map((t) => [t.id, t]));

/**
 * State of every node from the best result per exercise (`best[exId]` = best reps or
 * seconds in one set). Node 0 is always open. A node is "done" when its target is hit,
 * and "open" when the node before it is done.
 */
export function treeState(tree, best = {}) {
  let prevDone = true;
  return tree.nodes.map((n, i) => {
    const score = best[n.ex] || 0;
    const done = score >= n.target;
    const open = i === 0 || prevDone;
    const node = { ...n, i, exercise: BY_ID[n.ex], score, done: done && open, open, progress: Math.min(1, score / n.target) };
    prevDone = node.done;
    return node;
  });
}

/** The node to work on next (first open, not done). */
export const currentNode = (tree, best) => treeState(tree, best).find((n) => n.open && !n.done) || null;

/** Every node newly completed by going from `before` to `after` bests. */
export function newlyUnlocked(before, after) {
  const out = [];
  for (const t of TREES) {
    const a = treeState(t, before);
    const b = treeState(t, after);
    b.forEach((n, i) => n.done && !a[i].done && out.push({ tree: t, node: n }));
  }
  return out;
}

export const doneCount = (best) => TREES.reduce((s, t) => s + treeState(t, best).filter((n) => n.done).length, 0);
