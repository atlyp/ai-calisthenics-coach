// "Programs" sheet: training plans by category (Strict Calisthenics, Strict
// Bodybuilding, HYROX, Glutes & Legs, Beginner & Fat Loss), and each program's
// days with a Start button.
import { CATEGORIES, PROGRAMS, PROGRAMS_BY_ID, stepLabel, stepDose, nextDayIndex } from '../programs.js';
import { getExercise } from '../exercises.js';
import { muscleChips } from './picker.js';
import { el } from './plan.js';

function programMuscles(p) {
  const sum = {};
  for (const d of p.days) {
    for (const s of d.steps) {
      if (!s.ex) continue;
      for (const [m, a] of Object.entries(getExercise(s.ex).activation)) sum[m] = (sum[m] ?? 0) + a * s.sets;
    }
  }
  const max = Math.max(1e-9, ...Object.values(sum));
  return Object.entries(sum)
    .map(([m, v]) => [m, v / max])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
}

/**
 * @param {object} o
 * @param {Array} o.history   [{program, day, date}]
 * @param {(program, dayIndex) => void} o.onStart
 */
export function renderPrograms(root, { history = [], onStart, programId = null }) {
  if (programId) return renderProgram(root, PROGRAMS_BY_ID[programId], { history, onStart, onBack: () => renderPrograms(root, { history, onStart }) });
  const sections = Object.entries(CATEGORIES).map(([c, cat]) =>
    el(
      'section',
      {},
      el('h3', {}, cat.label),
      el('p', { class: 'muted small-left cat-blurb' }, cat.blurb),
      PROGRAMS.filter((p) => p.category === c).map((p) => {
        const card = el(
          'button',
          { type: 'button', class: 'card pick program' },
          el('span', { class: 'kicker' }, `${p.level} · ${p.daysPerWeek}×/week · ${p.weeks} weeks`),
          el('strong', {}, p.name),
          el('p', {}, p.goal),
        );
        card.addEventListener('click', () => renderPrograms(root, { history, onStart, programId: p.id }));
        return card;
      }),
    ),
  );
  root.replaceChildren(...sections);
}

function renderProgram(root, p, { history, onStart, onBack }) {
  const next = nextDayIndex(p, history);
  const back = el('button', { type: 'button', class: 'back' }, '‹ All programs');
  back.addEventListener('click', onBack);
  const days = p.days.map((d, i) => {
    const start = el('button', { type: 'button', class: i === next ? 'primary' : '' }, i === next ? `Start ${d.name}` : `Do ${d.name} instead`);
    start.addEventListener('click', () => onStart(p, i));
    return el(
      'div',
      { class: `card day${i === next ? ' next' : ''}` },
      el('span', { class: 'kicker' }, i === next ? 'Up next' : `Day ${i + 1}`),
      el('strong', {}, d.name),
      el(
        'ol',
        { class: 'steps' },
        d.steps.map((s) =>
          el(
            'li',
            {},
            el('span', {}, stepLabel(s), s.ex ? el('i', { class: 'cam', title: 'Counted by the camera' }, ' ●') : null),
            el('b', {}, stepDose(s)),
            s.note ? el('small', {}, s.note) : null,
          ),
        ),
      ),
      el('div', { class: 'pill-row' }, start),
    );
  });
  root.replaceChildren(
    back,
    el('div', { class: 'hero-banner' }, el('span', { class: 'kicker' }, `${p.level} · ${p.daysPerWeek}×/week · ${p.weeks} weeks`), el('strong', {}, p.name), el('p', { class: 'muted' }, p.goal)),
    el('p', { class: 'muted small-left' }, 'Muscles this program trains most:'),
    muscleChips(programMuscles(p)),
    el('p', { class: 'muted small-left' }, '● = counted and form-checked by the camera. Other steps get a Done button.'),
    ...days,
  );
}
