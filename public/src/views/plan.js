// Renders the "Training plan" sheet: today's sets, next set, next workout.
import { formatRest } from '../workout.js';

const KIND_TITLES = {
  test: 'Test day',
  rest: 'Rest day',
  light: 'Light day',
  maintain: 'Maintain',
  progress: 'Progress day',
};

/** Tiny DOM builder: el('div', {class: 'x'}, child, 'text', ...) */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const unitWord = (workout, n) => (workout.ex?.kind === 'hold' ? (n === 1 ? 'second' : 'seconds') : n === 1 ? 'rep' : 'reps');

/** "3 sets of 8 reps" or "8, 7 and 6 reps". */
function planText(sets, workout) {
  const same = sets.every((r) => r === sets[0]);
  if (same) return `${sets.length} ${sets.length === 1 ? 'set' : 'sets'} of ${sets[0]} ${unitWord(workout, sets[0])}`;
  return `${sets.length} sets: ${sets.slice(0, -1).join(', ')} and ${sets.at(-1)} ${unitWord(workout, 2)}`;
}

/** One set in plain words: "Set 1: 8 good reps" + what else happened. */
function setRow(s, i, workout) {
  const extra = [];
  if (s.noReps) extra.push(`${s.noReps} didn't count (form)`);
  if (s.flagged) extra.push(`${s.flagged} counted with a form issue`);
  const slow = Math.round((s.maxLoss ?? 0) * 100);
  if (slow >= 10) extra.push(`slowed down ${slow}% by the end`);
  if (s.quality !== undefined) extra.push(`form score ${s.quality}%`);
  return el(
    'div',
    { class: 'set-row' },
    el('b', {}, `Set ${i + 1}`),
    el('span', {}, `${s.reps} ${s.noReps || s.flagged ? 'good ' : ''}${unitWord(workout, s.reps)}`),
    extra.length ? el('small', {}, extra.join(' · ')) : null,
  );
}

export function renderPlan(root, workout) {
  const sets = workout.todaySets();
  const sugg = workout.state.suggestion;
  const tomorrow = workout.nextWorkout(1);

  const today = el('section', {}, el('h3', {}, `Today: ${workout.ex?.name ?? ''}`));
  if (!sets.length) {
    today.append(el('div', { class: 'card' }, el('strong', {}, `No ${workout.ex?.name.toLowerCase() ?? ''} sets yet`), el('p', {}, `${workout.ex?.setup ?? ''} Sets are saved automatically.`)));
  } else {
    const total = sets.reduce((s, x) => s + x.reps, 0);
    today.append(
      el(
        'div',
        { class: 'card' },
        el('strong', {}, `${total} ${unitWord(workout, total)} in ${sets.length} ${sets.length === 1 ? 'set' : 'sets'}`),
        el('div', { class: 'set-list' }, sets.map((s, i) => setRow(s, i, workout))),
      ),
    );
    if (sugg) {
      today.append(
        el(
          'div',
          { class: 'card' },
          el('strong', {}, sugg.done ? 'Done for today' : `Next set: ${sugg.targetReps} ${unitWord(workout, sugg.targetReps)} after ${formatRest(sugg.restSec)} rest`),
          el('p', {}, sugg.note),
        ),
      );
    }
  }

  const next = el(
    'section',
    {},
    el('h3', {}, 'Next workout'),
    el(
      'div',
      { class: 'card' },
      el('strong', {}, KIND_TITLES[tomorrow.kind] ?? tomorrow.kind),
      tomorrow.sets.length ? el('p', { class: 'plain' }, planText(tomorrow.sets, workout)) : null,
      el('p', {}, tomorrow.note),
    ),
  );

  const exportBtn = el('button', {}, 'Export data');
  exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(workout.store.data, null, 2)], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `coach-history-${workout.date}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  const resetBtn = el('button', { class: 'danger' }, 'Reset all data');
  resetBtn.addEventListener('click', () => {
    if (!confirm('Delete all saved sets, your ghost rep and your profile from this device?')) return;
    workout.store.clear();
    location.reload();
  });
  const data = el('section', {}, el('h3', {}, 'Your data'), el('p', { class: 'muted' }, 'Saved only on this device.'), el('div', { class: 'pill-row' }, exportBtn, resetBtn));

  root.replaceChildren(today, next, data);
}
