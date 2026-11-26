// Dream Physique: 18+ check → questions → goal photo + your photo(s) → Claude analysis
// → stage, body-fat range, strengths/gaps, timeline, a plan that feeds the skill tree,
// daily quests and Today's workout. Photos are kept on the phone only if the user opts
// in (for 4-week before/after), with a delete button.
import { esc, sheet, toast, shrinkPhoto, celebrate } from './ui.js';
import { BY_ID, INJURIES } from '../game/library.js';
import { TREE_BY_ID } from '../game/skills.js';
import { dayId, addDays } from '../game/engine.js';

const PHOTOS_KEY = 'coach.physique.photos'; // only written when the user opts in
const DISCLAIMER = 'Photo estimates are rough and are not medical advice.';

export function savedPhotos() {
  try {
    return JSON.parse(localStorage.getItem(PHOTOS_KEY) || '[]');
  } catch {
    return [];
  }
}
function savePhotos(list) {
  try {
    localStorage.setItem(PHOTOS_KEY, JSON.stringify(list.slice(-6)));
  } catch {
    toast('Not enough space on this phone to keep the photos.');
  }
}
export function deletePhotos() {
  localStorage.removeItem(PHOTOS_KEY);
}

export const recheckDue = (g) => {
  const last = g.physique?.checks?.at(-1)?.date;
  return !!last && dayId() >= addDays(last, 28);
};

const dataPart = (url) => ({ data: url.split(',')[1], media_type: 'image/jpeg' });

/** Opens the flow. `recheck` = 4-week re-check with the saved intake. */
export function openPhysique(game, { recheck = false, onDone } = {}) {
  const g = game.g;
  const s = sheet('', { cls: 'physique', onClose: onDone });
  const body = s.body;
  const st = { intake: g.physique?.intake || { age: '', height_cm: '', weight_kg: '', experience: 'under_6_months', days_per_week: g.profile.days || 3, equipment: g.profile.equip, injuries: g.profile.injuries, injury_notes: '', sex: 'unsaid' }, photos: {}, keep: g.physique?.savePhotos ?? false };

  // ---- 1. age gate ----
  function ageGate() {
    body.innerHTML = `
      <div class="hero-banner"><span class="kicker">Pro · Dream Physique</span><strong>See where you are.<br>Map the way there.</strong></div>
      <p>Upload a goal physique and a photo of yourself. Your AI coach estimates your stage and body-fat range, shows what's developed and what needs work, and builds a plan for <b>your</b> level.</p>
      <p class="muted small">${DISCLAIMER} For adults 18+ only.</p>
      <label class="check big"><input type="checkbox" id="adult"> I am 18 or older</label>
      <button class="primary big-btn" id="go" disabled>Continue</button>`;
    const box = body.querySelector('#adult');
    box.checked = !!g.ageOk;
    body.querySelector('#go').disabled = !box.checked;
    box.onchange = () => (body.querySelector('#go').disabled = !box.checked);
    body.querySelector('#go').onclick = () => {
      g.ageOk = true;
      game.save();
      recheck ? photos() : questions();
    };
  }

  // ---- 2. questions ----
  function questions() {
    const i = st.intake;
    const chips = (name, opts, sel, multi) =>
      `<div class="chips" data-name="${name}" data-multi="${multi ? 1 : 0}">${opts.map(([v, l]) => `<button type="button" class="chip ${(multi ? sel.includes(v) : sel === v) ? 'on' : ''}" data-v="${v}">${esc(l)}</button>`).join('')}</div>`;
    body.innerHTML = `
      <h2>About you</h2>
      <form class="intake">
        <div class="grid3">
          <label>Age<input name="age" type="number" inputmode="numeric" min="18" max="100" value="${esc(i.age)}" required></label>
          <label>Height (cm)<input name="height_cm" type="number" inputmode="numeric" min="120" max="230" value="${esc(i.height_cm)}" required></label>
          <label>Weight (kg)<input name="weight_kg" type="number" inputmode="decimal" min="35" max="250" value="${esc(i.weight_kg)}" required></label>
        </div>
        <p class="muted small">Tip: 5'10" ≈ 178 cm · 180 lb ≈ 82 kg</p>
        <h4>Training experience</h4>${chips('experience', [['none', 'None yet'], ['under_6_months', '< 6 months'], ['6_to_24_months', '6-24 months'], ['over_2_years', '2+ years']], i.experience)}
        <h4>Days per week</h4>${chips('days_per_week', [[2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], i.days_per_week)}
        <h4>Equipment</h4>${chips('equipment', [['none', 'None'], ['bar', 'Pull-up bar'], ['rings', 'Rings'], ['dip', 'Dip bars'], ['gym', 'Full gym']], i.equipment, true)}
        <h4>Injuries</h4>${chips('injuries', Object.entries(INJURIES), i.injuries, true)}
        <label>Anything else about injuries? <input name="injury_notes" maxlength="300" value="${esc(i.injury_notes)}" placeholder="e.g. old ACL repair, left knee"></label>
        <h4>Sex (helps the body-fat estimate)</h4>${chips('sex', [['male', 'Male'], ['female', 'Female'], ['other', 'Other'], ['unsaid', 'Prefer not to say']], i.sex)}
        <button class="primary big-btn">Next: photos</button>
      </form>`;
    body.querySelectorAll('.chips').forEach((c) =>
      c.addEventListener('click', (e) => {
        const b = e.target.closest('.chip');
        if (!b) return;
        if (c.dataset.multi === '1') b.classList.toggle('on');
        else c.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === b));
      }),
    );
    body.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const pick = (n) => [...body.querySelectorAll(`[data-name="${n}"] .chip.on`)].map((x) => x.dataset.v);
      const age = Number(f.get('age'));
      if (age < 18) return toast('Dream Physique is for adults 18 and over.');
      st.intake = {
        age,
        height_cm: Number(f.get('height_cm')),
        weight_kg: Number(f.get('weight_kg')),
        experience: pick('experience')[0] || 'none',
        days_per_week: Number(pick('days_per_week')[0] || 3),
        equipment: pick('equipment').length ? pick('equipment') : ['none'],
        injuries: pick('injuries'),
        injury_notes: String(f.get('injury_notes') || ''),
        sex: pick('sex')[0] || 'unsaid',
      };
      photos();
    };
  }

  // ---- 3. photos ----
  function photos() {
    const slot = (key, title, hint, required) => `
      <label class="photo-slot ${st.photos[key] ? 'has' : ''}">
        ${st.photos[key] ? `<img src="${st.photos[key]}" alt="">` : `<span class="ph-icon">＋</span>`}
        <b>${title}${required ? '' : ' <small>(optional)</small>'}</b><small>${hint}</small>
        <input type="file" accept="image/*" data-k="${key}" hidden>
      </label>`;
    body.innerHTML = `
      <h2>${recheck ? '4-week check-in' : 'Your photos'}</h2>
      <div class="photo-grid">
        ${slot('goal', 'Dream physique', 'A photo of the physique you want', true)}
        ${slot('front', 'You · front', 'Good light, relaxed, fitted clothes', true)}
        ${slot('side', 'You · side', 'Same light, side-on', false)}
      </div>
      <label class="check"><input type="checkbox" id="keep" ${st.keep ? 'checked' : ''}> Keep my photos on this phone for before/after progress (you can delete them any time). Off = photos are used once and thrown away.</label>
      <p class="muted small">Photos are sent once to the AI coach for this analysis and aren't stored on our servers. ${DISCLAIMER}</p>
      <button class="primary big-btn" id="analyze" ${st.photos.goal && st.photos.front ? '' : 'disabled'}>Analyze</button>`;
    body.querySelectorAll('input[type=file]').forEach((inp) =>
      inp.addEventListener('change', async () => {
        const f = inp.files?.[0];
        if (!f) return;
        try {
          st.photos[inp.dataset.k] = await shrinkPhoto(f);
          photos();
        } catch (err) {
          toast(esc(err.message));
        }
      }),
    );
    body.querySelector('#keep').onchange = (e) => (st.keep = e.target.checked);
    body.querySelector('#analyze').onclick = analyze;
  }

  // ---- 4. analyze ----
  async function analyze() {
    body.innerHTML = `<div class="gym-loading"><div class="spinner"></div><p class="loading-msg">Your coach is studying your photos…</p><p class="muted small">This takes about 20-40 seconds.</p></div>`;
    const prev = g.physique?.checks?.at(-1);
    const prevPhoto = recheck ? savedPhotos().at(-1)?.front : null;
    const payload = {
      intake: st.intake,
      current_front: dataPart(st.photos.front),
      ...(st.photos.side ? { current_side: dataPart(st.photos.side) } : {}),
      goal: dataPart(st.photos.goal),
      ...(recheck && prev ? { previous: { date: prev.date, stage: prev.stage, body_fat: prev.body_fat, summary: prev.summary, ...(prevPhoto ? { photo: dataPart(prevPhoto) } : {}) } } : {}),
    };
    try {
      if (!navigator.onLine) throw new Error("You're offline. Dream Physique needs a connection.");
      const r = await fetch('/api/physique', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'The coach could not finish. Please try again.');
      apply(j);
      results(j);
    } catch (err) {
      body.innerHTML = `<div class="card warn-card"><b>Couldn't analyze</b><p>${esc(err.message)}</p></div><button class="primary big-btn" id="retry">Try again</button>`;
      body.querySelector('#retry').onclick = photos;
    }
  }

  function apply(r) {
    const date = dayId();
    const p = (g.physique ||= { checks: [] });
    p.checks ||= [];
    p.intake = st.intake;
    p.result = r;
    p.savePhotos = st.keep;
    p.checks.push({ date, stage: r.stage, body_fat: `${r.body_fat_range.low}-${r.body_fat_range.high}%`, summary: r.gap_summary });
    // The plan feeds the rest of the app: profile, today's workout, quests and skills.
    g.profile.equip = st.intake.equipment;
    g.profile.injuries = st.intake.injuries;
    g.profile.days = st.intake.days_per_week;
    g.profile.level = { Beginner: 1, Novice: 1, Intermediate: 2, Advanced: 3, Elite: 3 }[r.stage] || 1;
    g.profile.goal = r.plan.nutrition.calories === 'deficit' ? 'fatloss' : r.plan.focus_areas.includes('skills') ? 'skills' : 'muscle';
    for (const k of r.plan.key_exercises) {
      const n = parseInt(k.reps, 10);
      if (n > 0 && BY_ID[k.id]) g.targets[k.id] ??= n;
    }
    if (st.keep) savePhotos([...savedPhotos(), { date, front: st.photos.front, side: st.photos.side || null, goal: st.photos.goal }]);
    celebrate(game.checkBadges());
    game.save();
  }

  function results(r) {
    const bars = r.areas
      .map((a) => `<div class="area"><span>${esc(a.area.replace('_', ' '))}</span><div class="area-bar"><i style="width:${a.current * 20}%"></i><em style="left:${a.goal * 20}%"></em></div><small>${esc(a.note)}</small></div>`)
      .join('');
    const split = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => `<div class="day ${r.plan.weekly_split[i].focus === 'rest' ? 'rest' : ''}"><b>${d}</b><small>${esc(r.plan.weekly_split[i].label)}</small></div>`).join('');
    const photosNow = savedPhotos();
    const before = recheck && photosNow.length >= 2 ? photosNow.at(-2) : null;
    body.innerHTML = `
      ${!r.photo_check.usable ? `<div class="card warn-card"><b>Photo issue</b><p>${esc(r.photo_check.issue)}</p></div>` : ''}
      ${before ? `<h3>Before / after</h3><div class="ba"><figure><img src="${before.front}"><figcaption>${esc(before.date)}</figcaption></figure><figure><img src="${st.photos.front}"><figcaption>Today</figcaption></figure></div>` : ''}
      ${r.progress_note ? `<div class="card"><b>Since last time</b><p>${esc(r.progress_note)}</p></div>` : ''}
      <div class="stage-card"><small>Current stage</small><b>${esc(r.stage)}</b><span>Body fat ≈ ${r.body_fat_range.low}-${r.body_fat_range.high}%</span></div>
      <p class="encourage">${esc(r.encouragement)}</p>
      ${r.goal_realism.looks_edited_or_unrealistic ? `<div class="card warn-card"><b>About the goal photo</b><p>${esc(r.goal_realism.note)}</p></div>` : r.goal_realism.note ? `<p class="muted">${esc(r.goal_realism.note)}</p>` : ''}
      <h3>Developed vs. needs work</h3><p class="muted small">Bar = you now · line = your goal</p>${bars}
      <div class="card"><b>What your goal emphasizes</b><p>${esc(r.goal_emphasis)}</p><b>The gap to close</b><p>${esc(r.gap_summary)}</p></div>
      <div class="card"><b>Realistic timeline: ${r.timeline.min_months}-${r.timeline.max_months} months</b><p>${esc(r.timeline.note)}</p></div>
      <h3>Your week</h3><div class="week">${split}</div>
      <h3>Key exercises</h3><ul class="plain-list">${r.plan.key_exercises.map((k) => `<li><b>${esc(BY_ID[k.id]?.name || k.id)}</b> ${k.sets}×${esc(k.reps)}<small>${esc(k.why)}</small></li>`).join('')}</ul>
      <h3>Skill focus</h3><ul class="plain-list">${r.plan.skill_focus.map((s) => `<li><b>${esc(TREE_BY_ID[s.tree]?.name || s.tree)} tree</b><small>${esc(s.note)}</small></li>`).join('')}</ul>
      <h3>Low-impact cardio</h3><ul class="plain-list">${r.plan.cardio.map((c) => `<li><b>${esc(c.name)}</b> ${c.minutes} min × ${c.per_week}/week</li>`).join('')}</ul>
      <h3>Nutrition direction</h3><div class="card"><p>Protein: <b>${r.plan.nutrition.protein_g_per_kg_low}-${r.plan.nutrition.protein_g_per_kg_high} g per kg</b> of body weight a day (≈ ${Math.round(r.plan.nutrition.protein_g_per_kg_low * st.intake.weight_kg)}-${Math.round(r.plan.nutrition.protein_g_per_kg_high * st.intake.weight_kg)} g). Calories: <b>${esc(r.plan.nutrition.calories)}</b>.</p><p>${esc(r.plan.nutrition.note)}</p></div>
      ${r.plan.avoid.length ? `<div class="card"><b>Skipping for your injuries</b><p>${esc(r.plan.avoid.join(', '))}</p></div>` : ''}
      <p class="muted small">${esc(r.disclaimer || DISCLAIMER)}</p>
      <p class="muted small">Your plan now drives Today's workout, your daily quests and the skill trees. Next check-in: ${addDays(dayId(), 28)}.</p>
      <button class="primary big-btn" data-x>Start training</button>`;
  }

  ageGate();
}
