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

const pills = (items) => el('div', { class: 'pill-row' }, items.map((t) => el('span', { class: 'pill' }, String(t))));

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
        el('strong', {}, `${total} ${workout.ex?.plural ?? 'reps'} in ${sets.length} ${sets.length === 1 ? 'set' : 'sets'}`),
        pills(sets.map((s, i) => `Set ${i + 1}: ${s.reps}${s.noReps ? ` (+${s.noReps}✗)` : ''} · −${Math.round((s.maxLoss ?? 0) * 100)}%`)),
        el('p', {}, 'The % is how much your slowest rep slowed down vs. your fastest.'),
      ),
    );
    if (sugg) {
      today.append(
        el(
          'div',
          { class: 'card' },
          el('strong', {}, sugg.done ? 'Done for today' : `Next set: ${sugg.targetReps} reps after ${formatRest(sugg.restSec)} rest`),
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
      tomorrow.sets.length ? pills(tomorrow.sets.map((r, i) => `Set ${i + 1}: ${r}`)) : null,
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
