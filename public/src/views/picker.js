// "Choose exercise" sheet: every exercise by body area, with camera setup and
// the muscles it works (% engaged on a perfect rep).
import { EXERCISE_LIST, GROUPS, getExercise } from '../exercises.js';
import { MUSCLES, heatCss } from '../muscles.js';
import { el } from './plan.js';

export function topMuscles(ex, n = 4) {
  return Object.entries(ex.activation)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);
}

export const muscleChips = (pairs) =>
  el(
    'div',
    { class: 'chips' },
    pairs.map(([m, v]) =>
      el('span', { class: 'chip', style: `--c:${heatCss(Math.min(1, v))}` }, `${MUSCLES[m]?.label ?? m} ${Math.round(v * 100)}%`),
    ),
  );

/** Renders the picker. `onPick(id)` is called with the chosen exercise. */
export function renderPicker(root, { current, onPick }) {
  const search = el('input', { type: 'search', class: 'search', placeholder: 'Search exercises or muscles…', 'aria-label': 'Search' });
  const list = el('div');
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const match = (ex) =>
      !q || ex.name.toLowerCase().includes(q) || Object.keys(ex.activation).some((m) => MUSCLES[m]?.label.toLowerCase().includes(q)) || ex.tags?.some((t) => t.includes(q));
    const sections = Object.entries(GROUPS).map(([g, label]) => {
      const items = EXERCISE_LIST.filter((ex) => ex.group === g && match(ex));
      if (!items.length) return null;
      return el(
        'section',
        {},
        el('h3', {}, label),
        items.map((ex) => {
          const card = el(
            'button',
            { class: `card pick${ex.id === current ? ' active' : ''}`, type: 'button' },
            el('strong', {}, ex.name, ex.kind === 'hold' ? el('small', { class: 'muted' }, ' · hold') : null),
            muscleChips(topMuscles(ex)),
            el('p', {}, ex.setup),
            ex.easier ? el('p', { class: 'small-left' }, `Too hard? Start with ${getExercise(ex.easier).name.toLowerCase()}s.`) : null,
          );
          card.addEventListener('click', () => onPick(ex.id));
          return card;
        }),
      );
    });
    list.replaceChildren(...sections.filter(Boolean));
    if (!list.children.length) list.append(el('p', { class: 'muted' }, 'No exercise matches that.'));
  };
  search.addEventListener('input', draw);
  draw();
  root.replaceChildren(search, list);
}
