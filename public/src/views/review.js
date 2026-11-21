// "Review" sheet: every set rep by rep (quality, flagged and rejected reps,
// what went wrong and how to fix it), % muscle engagement per set, coaching
// advice, and recent history.
import { getExercise } from '../exercises.js';
import { infoFor, scoreFor } from '../tracker.js';
import { setEngagement, MUSCLES, heatCss } from '../muscles.js';
import { progressionAdvice } from '../progression.js';
import { isoDate } from '../storage.js';
import { el } from './plan.js';

const qClass = (q) => (q >= 85 ? 'good' : q >= 65 ? 'warn' : 'bad');

function repChip(r, i, ex, onShow) {
  const mark = r.c && Object.values(r.n ?? {}).some((v) => v >= 1) ? '⚑' : '';
  const chip = el('button', { class: `rep-chip ${qClass(r.q)}${r.c ? '' : ' rejected'}`, type: 'button', title: `Rep ${i + 1}` }, `${mark}${r.q}%`);
  chip.addEventListener('click', () => onShow(r, i));
  return chip;
}

function repDetail(r, i, ex, clip, onReplay) {
  const info = infoFor(ex);
  const notes = Object.entries(r.n ?? {}).sort((a, b) => b[1] - a[1]);
  const scored = scoreFor(ex, r.n);
  const status = !r.c ? "Didn't count (strict mode)" : scored.faults.length ? 'Counted, flagged' : 'Counted';
  const lost = Object.entries(scored.factors)
    .filter(([, f]) => f < 0.95)
    .map(([m, f]) => `${MUSCLES[m]?.label ?? m} −${Math.round((1 - f) * 100)}%`);
  return el(
    'div',
    { class: 'rep-detail' },
    el('strong', {}, `${ex.kind === 'hold' ? 'Second' : 'Rep'} ${i + 1}: ${r.q}% · ${status}`),
    notes.length
      ? el('ul', { class: 'drills' }, notes.map(([id, sev]) => el('li', {}, `${info[id]?.show ?? id}${sev < 1 ? ' (slight)' : ''}${info[id]?.tip ? `: ${info[id].tip}` : ''}`)))
      : el('p', {}, 'Clean rep. Nothing to fix.'),
    lost.length ? el('p', { class: 'small-left' }, `Muscle credit lost: ${lost.join(', ')}`) : null,
    clip ? el('button', { type: 'button', class: 'replay-rep' }, 'Replay this rep in 3D') : null,
  );
}

function engagementBars(set, exId) {
  const e = Object.entries(setEngagement(set, exId)).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!e.length) return null;
  return el(
    'div',
    { class: 'engage' },
    e.map(([m, v]) =>
      el(
        'div',
        { class: 'bar-row' },
        el('span', {}, MUSCLES[m]?.label ?? m),
        el('span', { class: 'bar' }, el('i', { style: `width:${Math.round(Math.min(1, v) * 100)}%;background:${heatCss(Math.min(1, v))}` })),
        el('span', { class: 'muted' }, `${Math.round(v * 100)}%`),
      ),
    ),
  );
}

/**
 * @param {object} o
 * @param {Store} o.store
 * @param {string} o.exercise   current exercise (advice shown for it first)
 * @param {Array} o.clips       this session's rep clips [{at, exercise, setAt, index, clip}]
 * @param {(clip) => void} o.onReplay
 * @param {(id) => void} o.onSwitch  switch exercise (from advice)
 */
export function renderReview(root, { store, exercise, clips = [], onReplay, onSwitch }) {
  const sessions = store.data.sessions;
  const today = isoDate();
  const todays = sessions.filter((s) => s.date === today && s.sets?.length);

  const adviceFor = (id) =>
    progressionAdvice(sessions, id).map((a) => {
      const card = el('div', { class: `card advice ${a.kind}` }, el('strong', {}, a.title), el('p', {}, a.text));
      if (a.exercise) {
        const b = el('button', { type: 'button', class: 'primary' }, `Switch to ${getExercise(a.exercise).name}`);
        b.addEventListener('click', () => onSwitch(a.exercise));
        card.append(el('div', { class: 'pill-row' }, b));
      }
      return card;
    });

  const sections = [];
  const coach = adviceFor(exercise);
  if (coach.length) sections.push(el('h3', {}, `Coach's notes: ${getExercise(exercise).name}`), ...coach);

  sections.push(el('h3', {}, 'Today'));
  if (!todays.length) sections.push(el('div', { class: 'card' }, el('p', {}, 'No sets yet today. Every rep you do shows up here with its quality score.')));
  for (const s of todays) {
    const ex = getExercise(s.exercise);
    s.sets.forEach((set, k) => {
      const log = set.log ?? [];
      const detail = el('div');
      const show = (r, i) => {
        const c = clips.find((x) => x.exercise === s.exercise && x.setAt === set.at && x.index === i);
        const d = repDetail(r, i, ex, c);
        d.querySelector('button')?.addEventListener('click', () => onReplay(c.clip));
        detail.replaceChildren(d);
      };
      const unit = ex.kind === 'hold' ? 's' : '';
      sections.push(
        el(
          'div',
          { class: 'card' },
          el('strong', {}, `${ex.name} · set ${k + 1}: ${set.reps}${unit}`),
          el(
            'p',
            {},
            [
              set.quality !== undefined ? `Form score ${set.quality}%` : null,
              set.flagged ? `${set.flagged} counted with a form issue` : null,
              set.noReps ? `${set.noReps} didn't count` : null,
            ]
              .filter(Boolean)
              .join(' · '),
          ),
          log.length && ex.kind !== 'hold' ? el('p', { class: 'small-left muted' }, 'Each box is one rep and its form score. Tap one to see what to fix.') : null,
          log.length && ex.kind !== 'hold' ? el('div', { class: 'rep-chips' }, log.map((r, i) => repChip(r, i, ex, show))) : null,
          log.length && ex.kind !== 'hold' && log.some((r) => !r.c || r.q < 85) ? el('p', { class: 'small-left muted' }, '⚑ counted, with a form issue · crossed out = didn\'t count') : null,
          log.length && ex.kind === 'hold' ? holdStrip(log) : null,
          detail,
          el('p', { class: 'small-left muted' }, '% engaged per muscle on this set (bad form lowers it):'),
          engagementBars(set, s.exercise),
        ),
      );
    });
  }

  // History: last 14 days.
  const past = sessions.filter((s) => s.date !== today && s.sets?.length).slice(-30).reverse();
  if (past.length) {
    sections.push(el('h3', {}, 'History'));
    const byDay = new Map();
    for (const s of past) byDay.set(s.date, [...(byDay.get(s.date) ?? []), s]);
    for (const [date, list] of [...byDay].slice(0, 14)) {
      sections.push(
        el(
          'div',
          { class: 'card history' },
          el('strong', {}, new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })),
          el(
            'p',
            {},
            list
              .map((s) => {
                const ex = getExercise(s.exercise);
                const total = s.sets.reduce((a, x) => a + x.reps, 0);
                const qs = s.sets.filter((x) => x.quality !== undefined).map((x) => x.quality);
                const q = qs.length ? ` (${Math.round(qs.reduce((a, b) => a + b) / qs.length)}%)` : '';
                return `${ex.name}: ${total}${ex.kind === 'hold' ? 's' : ''} in ${s.sets.length} sets${q}`;
              })
              .join(' · '),
          ),
        ),
      );
    }
  }
  root.replaceChildren(...sections);
}

/** Holds: a strip of seconds, red where form broke. */
function holdStrip(log) {
  return el(
    'div',
    { class: 'hold-strip' },
    log.map((r) => el('i', { class: qClass(r.q), title: `${r.q}%` })),
  );
}
