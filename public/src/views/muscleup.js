// "Muscle-up" sheet: your numbers, readiness, predicted date and plan.
import { predictMuscleUp, TARGETS } from '../prediction.js';
import { isoDate } from '../storage.js';
import { el } from './plan.js';

const LABELS = {
  strength: 'Pull-up strength',
  height: 'Explosive pull height',
  dips: 'Dip strength',
  transition: 'Transition practice',
};

const fmtDate = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function numberField(label, value, onChange) {
  const input = el('input', { type: 'number', min: '0', max: '100', inputmode: 'numeric', placeholder: '–' });
  if (Number.isFinite(value)) input.value = String(value);
  input.addEventListener('change', () => onChange(input.value === '' ? undefined : Math.max(0, Math.round(Number(input.value)))));
  return el('label', { class: 'field' }, el('span', {}, label), input);
}

function checkField(label, checked, onChange) {
  const input = el('input', { type: 'checkbox' });
  input.checked = !!checked;
  input.addEventListener('change', () => onChange(input.checked));
  return el('label', { class: 'check' }, input, el('span', {}, label));
}

export function renderMuscleUp(root, store) {
  const draw = () => {
    const profile = store.profile;
    // Dips tracked with the camera count too (best set in the last 4 weeks).
    const cutoff = isoDate(Date.now() - 28 * 86400000);
    const dipSets = store.sessions('dip').filter((s) => s.date >= cutoff).flatMap((s) => s.sets ?? []);
    const trackedDips = dipSets.length ? Math.max(...dipSets.map((s) => s.reps)) : 0;
    const merged = trackedDips > (profile.maxDips ?? -1) ? { ...profile, maxDips: trackedDips } : profile;
    const p = predictMuscleUp(merged, store.sessions(), isoDate());
    const set = (k) => (v) => {
      store.setProfile({ [k]: v });
      draw();
    };

    const pct = Math.round(p.readiness * 100);
    const headline = p.ready
      ? el('div', { class: 'card hero' }, el('strong', {}, "You're ready. Go try it!"), el('p', {}, 'Use a false grip, pull explosively to your chest, then lean over the bar fast.'))
      : el(
          'div',
          { class: 'card hero' },
          el('p', { class: 'muted' }, 'Predicted first muscle-up'),
          el('strong', { class: 'big' }, fmtDate(p.date)),
          el('p', {}, `Likely between ${fmtDate(p.range[0])} and ${fmtDate(p.range[1])}`),
          el(
            'p',
            { class: 'muted small-left' },
            p.rateSource === 'tracked'
              ? `Based on your tracked progress: +${p.rate.toFixed(2)} pull-ups/week.`
              : `Based on typical progress (+${p.rate.toFixed(2)} pull-ups/week). Track a few sessions to personalise it.`,
          ),
        );

    const ring = el(
      'div',
      { class: 'ring', style: `--p:${pct}` },
      el('span', {}, `${pct}%`),
      el('small', {}, 'ready'),
    );

    const bars = Object.entries(p.components).map(([k, v]) =>
      el(
        'div',
        { class: 'bar-row' },
        el('span', {}, LABELS[k]),
        el('span', { class: 'bar' }, el('i', { style: `width:${Math.round(v * 100)}%;background:${v >= 1 ? 'var(--accent)' : v >= 0.6 ? 'var(--warn)' : 'var(--bad)'}` })),
        el('span', { class: 'muted' }, `${Math.round(v * 100)}%`),
      ),
    );

    const plan = p.plan.map((d, i) =>
      el(
        'div',
        { class: 'card' },
        el('strong', {}, `${i + 1}. ${d.title}`),
        el('p', {}, d.why),
        el('ul', { class: 'drills' }, d.work.map((w) => el('li', {}, w))),
      ),
    );

    root.replaceChildren(
      el('div', { class: 'mu-top' }, ring, headline),
      el('h3', {}, 'Your numbers'),
      el(
        'div',
        { class: 'card form' },
        numberField(`Max strict pull-ups (goal ${TARGETS.pullups})`, profile.maxPullups, set('maxPullups')),
        numberField(`Max dips (goal ${TARGETS.dips})`, profile.maxDips, set('maxDips')),
        checkField('I can do chest-to-bar pull-ups', profile.chestToBar, set('chestToBar')),
        checkField("I've practised muscle-up negatives / transitions", profile.negatives, set('negatives')),
        el(
          'p',
          { class: 'muted' },
          `Using ${p.pullups} pull-ups${p.pullups > (profile.maxPullups ?? 0) ? ' (from your tracked sets)' : ''} and ${p.dips} dips${p.dipsAssumed ? ' (estimated; enter yours)' : ''}.`,
        ),
      ),
      el('h3', {}, 'Readiness'),
      el('div', { class: 'card' }, bars),
      el('h3', {}, p.plan.length ? 'Your progression plan · 3×/week' : 'Plan'),
      ...(plan.length ? plan : [el('div', { class: 'card' }, el('p', {}, 'Nothing left to build. Go get it!'))]),
    );
  };
  draw();
}
