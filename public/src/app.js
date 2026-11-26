import { createPoseDetector } from './pose.js';
import { drawPose, drawGuide, drawBar } from './draw.js';
import { normalizeBar } from './features.js';
import { pickBar } from './views/barpicker.js';
import { VoiceCoach, VOICE_DEFAULTS } from './coach.js';
import { Store, MemoryStorage } from './storage.js';
import { Workout, formatRest } from './workout.js';
import { renderPlan } from './views/plan.js';
import { createSimDetector, scriptedSet } from './sim.js';
import { exerciseSet } from './puppet.js';
import { MusclesSheet } from './views/muscles.js';
import { renderMuscleUp } from './views/muscleup.js';
import { renderPicker } from './views/picker.js';
import { renderSettings } from './views/settings.js';
import { renderReview } from './views/review.js';
import { mountAnatomy } from './views/anatomy.js';
import { liveHeat, MUSCLES } from './muscles.js';
import { getExercise } from './exercises.js';
import { ExerciseTracker, MODES } from './tracker.js';
import { exerciseArt } from './game/art.js';
import { LIBRARY } from './game/library.js';
import { RepRecorder, frameAt, unpackImage, alignGhost, isBetterGhost } from './recorder.js';
import { GuidedSession } from './runner.js';
import { stepLabel, stepDose, PROGRAMS_BY_ID } from './programs.js';
import { renderPrograms } from './views/programs.js';
import { GymAnywhere } from './views/gym.js';
import { isoDate } from './storage.js';
import { sayRest } from './workout.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const video = $('video');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');
const statusEl = $('status');
const fpsEl = $('fps');
const startBtn = $('start');
const flipBtn = $('flip');
const fileInput = $('file');
const repsBox = document.querySelector('.reps');
const repCountEl = $('rep-count');
const repLabelEl = $('rep-label');
const setsEl = $('sets');
const feedbackEl = $('feedback');
const speedEl = $('speed');
const qualityEl = $('quality');
const scoreEl = $('rep-score');
const depthEl = $('depth');
const restEl = $('rest');
const restTimeEl = $('rest-time');
const restNextEl = $('rest-next');
const restSummaryEl = $('rest-summary');
const modeChip = $('mode-chip');
const exerciseBtn = $('exercise-btn');
const params = new URLSearchParams(location.search);
const debug = params.has('debug');
// ?sim replaces the camera with a scripted virtual athlete (demos and tests).
const simMode = params.has('sim');

// ---- Settings (one place for the whole app) -------------------------------------

const SETTINGS_KEY = 'coach.settings';
function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
  } catch {}
  const legacyGhost = localStorage.getItem('ghost');
  return {
    exercise: 'pullup',
    mode: 'strict',
    ghostOn: legacyGhost !== 'off',
    ...saved,
    voice: { ...VOICE_DEFAULTS, ...(saved.voice ?? {}) },
  };
}
const settings = loadSettings();
settings.bar = normalizeBar(settings.bar); // bar marked on the camera view, or null = estimate from the hands
if (params.get('exercise')) settings.exercise = getExercise(params.get('exercise')).id;
if (params.get('mode') in MODES) settings.mode = params.get('mode');
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

// The demo athlete's sets must never mix with your real history.
const store = new Store(simMode ? new MemoryStorage() : undefined);

const state = {
  ex: getExercise(settings.exercise),
  detector: null,
  stream: null,
  objectUrl: null,
  facing: 'user',
  running: false,
  lastVideoTime: -1,
  frames: 0,
  fpsWindow: [],
  tracker: null,
  workout: new Workout({ store, exercise: settings.exercise, style: settings.voice.style, mode: settings.mode }),
  voice: new VoiceCoach({ settings: settings.voice }),
  highlight: { joints: [], until: 0 },
  recorder: new RepRecorder({ keepBad: true }),
  clips: [], // this session's rep clips, for review
  setReps: [], // reps of the current set (quality strip, live engagement)
  ghost: null,
  ghostRun: null,
  replay: null,
  liveBody: null,
  livePhase: null,
  feedbackTimer: 0,
  scoreTimer: 0,
};
state.tracker = new ExerciseTracker(state.ex, { mode: settings.mode, bar: settings.bar });
state.ghost = store.getGhost(state.ex.id);

// Exposed for debugging and the automated smoke test.
window.__coach = {
  get status() { return statusEl.textContent; },
  get frames() { return state.frames; },
  get reps() { return state.tracker.reps; },
  get phase() { return state.tracker.phase; },
  get noReps() { return state.tracker.noReps; },
  get flagged() { return state.tracker.flagged; },
  get exercise() { return state.ex.id; },
  get feedback() { return feedbackEl.textContent; },
  get lastQuality() { return state.tracker.lastRep?.quality ?? null; },
  get clips() { return { last: !!state.recorder.last, ghost: !!state.ghost, session: state.clips.length }; },
  selectExercise: (id) => selectExercise(id),
  setMode: (m) => setMode(m),
  state,
  store,
  settings,
  error: null,
  delegate: null,
};

// ---- Status & errors ----------------------------------------------------------

function setStatus(text) {
  if (statusEl.textContent !== text) statusEl.textContent = text;
}

function fail(err) {
  console.error(err);
  window.__coach.error = String(err?.message ?? err);
  $('app').classList.remove('fresh');
  setStatus(err?.userMessage ?? `Something went wrong: ${err?.message ?? err}`);
}

// ---- Exercise & mode ------------------------------------------------------------

function simScript(ex) {
  return ex.kind === 'pullup' ? scriptedSet() : exerciseSet(ex.id, { reps: ex.kind === 'hold' ? 20 : 6, hold: ex.kind === 'hold', fault: ex.kind === 'hold' ? ex.checks?.[0]?.id ?? null : ex.depth ? 'depth' : null });
}

function selectExercise(id) {
  const ex = getExercise(id);
  if (state.tracker.inSet) state.tracker.update(null, performance.now() + 1e6); // close any open set
  state.ex = ex;
  settings.exercise = ex.id;
  saveSettings();
  state.tracker = new ExerciseTracker(ex, { mode: settings.mode, bar: settings.bar });
  state.workout.setExercise(ex.id);
  state.ghost = store.getGhost(ex.id);
  state.ghostRun = null;
  state.setReps = [];
  if (simMode && state.detector) state.detector = Object.assign(createSimDetector(simScript(ex)), { delegate: 'SIM' });
  $('exercise-name').textContent = ex.name;
  $('bar-btn').hidden = ex.kind !== 'pullup';
  repLabelEl.textContent = ex.plural;
  depthEl.hidden = ex.kind !== 'reps';
  showReps(0, false);
  renderQuality();
  renderSets();
  $('replay-btn').disabled = !state.ghost && !state.recorder.last;
  updateLiveHeat();
  if (!state.running) setStatus(`${ex.name}: ${ex.setup}`);
  $('cam-setup-name').textContent = ex.name;
  $('cam-setup-art').innerHTML = exerciseArt(LIBRARY.find((x) => x.camera === ex.id)?.id ?? ex.id) || '';
  syncIdle();
}

// Before the first rep: show a simple 3-step setup card and hide the live gauges.
function syncIdle() {
  $('app').classList.toggle('running', state.running);
  $('app').classList.toggle('fresh', !state.running && !state.setReps.length && !state.workout.todaySets().length);
}

function setMode(mode) {
  settings.mode = mode in MODES ? mode : 'strict';
  saveSettings();
  state.tracker.mode = settings.mode;
  state.workout.mode = settings.mode;
  modeChip.textContent = settings.mode === 'strict' ? 'Strict form ⇄' : 'Counting every rep ⇄';
  modeChip.classList.toggle('all', settings.mode === 'all');
}

// ---- Video sources ------------------------------------------------------------

async function ensureDetector() {
  if (!state.detector) {
    setStatus('Loading pose model…');
    state.detector = simMode ? createSimDetector(simScript(state.ex)) : await createPoseDetector();
    window.__coach.delegate = state.detector.delegate;
  }
  return state.detector;
}

function stopSource() {
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = null;
  if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
  state.objectUrl = null;
  video.pause();
  video.removeAttribute('src');
  video.srcObject = null;
  state.lastVideoTime = -1;
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    const err = new Error('Camera API unavailable');
    err.userMessage = 'Camera access needs HTTPS (or localhost). Open the app from a secure link.';
    throw err;
  }
  stopSource();
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: state.facing, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (e) {
    const err = new Error(e.message);
    err.userMessage =
      e.name === 'NotAllowedError'
        ? 'Camera access is off. iPhone: Settings → Safari → Camera → Allow. Android: tap the lock icon by the address bar → Camera → Allow. Then tap Start.'
        : e.name === 'NotFoundError' || e.name === 'OverconstrainedError'
          ? 'No camera found on this device.'
          : e.name === 'NotReadableError'
            ? 'Another app is using the camera. Close it and tap Start again.'
            : `Couldn't open the camera (${e.name}).`;
    throw err;
  }
  video.srcObject = state.stream;
  video.loop = false;
  stage.classList.toggle('mirrored', state.facing === 'user');
  await video.play();
}

async function startSim() {
  stopSource();
  stage.classList.remove('mirrored');
}

async function startFile(file) {
  stopSource();
  state.objectUrl = URL.createObjectURL(file);
  video.src = state.objectUrl;
  video.loop = true;
  stage.classList.remove('mirrored');
  await video.play();
}

// ---- HUD ----------------------------------------------------------------------

function resizeCanvas() {
  if (simMode) {
    if (canvas.width !== 720) Object.assign(canvas, { width: 720, height: 960 });
    return;
  }
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }
}

function updateFps(now) {
  const w = state.fpsWindow;
  w.push(now);
  while (w.length && now - w[0] > 1000) w.shift();
  let text = `${w.length} fps · ${state.detector.delegate}`;
  if (debug) {
    const c = state.tracker.counter;
    const v = c.smoothedAngle ?? c.progressValue;
    if (v !== undefined) text += ` · ${c.phase} · ${c.smoothedAngle !== undefined ? `elbow ${Math.round(v)}°` : `p ${v.toFixed(2)}`}`;
  }
  fpsEl.textContent = text;
}

function showReps(n, pulse = true) {
  repCountEl.textContent = String(n);
  if (!pulse) return;
  repsBox.classList.remove('pulse');
  void repsBox.offsetWidth; // restart the animation
  repsBox.classList.add('pulse');
}

function showFeedback(text, tone) {
  feedbackEl.textContent = text;
  feedbackEl.className = `feedback show ${tone}`;
  clearTimeout(state.feedbackTimer);
  state.feedbackTimer = setTimeout(() => feedbackEl.classList.remove('show'), 2800);
}

function speak(line) {
  if (!line) return;
  state.voice.say(line.say, { throttle: !!line.throttle });
  if (line.show) showFeedback(line.show, line.tone);
}

const qClass = (q) => (q >= 85 ? 'good' : q >= 65 ? 'warn' : 'bad');

/** Big score after each rep: "92%" and the main reason it lost points. */
function showScore(rep) {
  if (state.ex.kind === 'hold') return;
  const why = state.tracker.reason(rep);
  $('rep-score-q').textContent = `${rep.quality}%`;
  $('rep-score-why').textContent = rep.quality >= 98 ? 'Perfect rep' : (why?.show ?? '');
  scoreEl.className = `rep-score ${qClass(rep.quality)}`;
  scoreEl.hidden = false;
  clearTimeout(state.scoreTimer);
  state.scoreTimer = setTimeout(() => (scoreEl.hidden = true), 2200);
}

function renderQuality() {
  if (state.ex.kind === 'hold') {
    const n = state.setReps.length;
    const good = state.setReps.filter((r) => !r.faults?.length).length;
    qualityEl.replaceChildren();
    if (n) {
      const i = document.createElement('i');
      const pct = Math.round((good / n) * 100);
      i.className = qClass(pct);
      i.textContent = `form ${pct}%`;
      qualityEl.append(i);
    }
    return;
  }
  qualityEl.replaceChildren(
    ...state.setReps.slice(-12).map((r) => {
      const i = document.createElement('i');
      i.className = `${qClass(r.quality)}${r.counted ? '' : ' rejected'}`;
      i.textContent = `${r.quality}%`;
      if (r.flagged) i.classList.add('flag');
      return i;
    }),
  );
}

function renderSpeed() {
  const { speeds, level } = state.workout.state;
  speedEl.replaceChildren(
    ...speeds.map((s, i) => {
      const bar = document.createElement('i');
      bar.style.height = `${Math.max(8, Math.round(s * 100))}%`;
      const loss = 1 - s;
      if (loss >= 0.35 || (i === speeds.length - 1 && level === 'stop')) bar.className = 'stop';
      else if (loss >= 0.2) bar.className = 'slowing';
      return bar;
    }),
  );
}

function renderDepth() {
  if (state.ex.kind !== 'reps') return;
  const p = state.tracker.counter.progressValue;
  const v = Number.isFinite(p) ? Math.max(0, Math.min(1.2, p)) : 0;
  depthEl.firstElementChild.style.height = `${(v / 1.2) * 100}%`;
  const rep = state.tracker.counter.rep;
  depthEl.classList.toggle('short', !!rep && rep.maxP < 1 && v < 0.95);
}

function renderSets() {
  const sets = state.workout.todaySets();
  const total = sets.reduce((a, s) => a + s.reps, 0);
  const unit = state.ex.kind === 'hold' ? 'sec' : total === 1 ? 'rep' : 'reps';
  setsEl.textContent = sets.length ? `Today: ${sets.length} ${sets.length === 1 ? 'set' : 'sets'} · ${total} ${unit}` : '';
}

/** Average muscle engagement of this set's counted reps (dims fault-hit muscles). */
function setEngagementLive() {
  const counted = state.setReps.filter((r) => r.counted && r.engagement);
  if (!counted.length) return null;
  const sum = {};
  for (const r of counted) for (const [m, v] of Object.entries(r.engagement)) sum[m] = (sum[m] ?? 0) + v;
  return Object.fromEntries(Object.entries(sum).map(([m, v]) => [m, v / counted.length]));
}

function setSummary() {
  const reps = state.setReps;
  if (!reps.length) return '';
  const counted = reps.filter((r) => r.counted);
  const q = Math.round(reps.reduce((a, r) => a + r.quality, 0) / reps.length);
  const flagged = reps.filter((r) => r.flagged).length;
  const eng = Object.entries(setEngagementLive() ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const rejected = reps.length - counted.length;
  const unit = (n) => (state.ex.kind === 'hold' ? (n === 1 ? 'second' : 'seconds') : n === 1 ? 'rep' : 'reps');
  return [
    `Form score ${q}%`,
    flagged ? `${flagged} ${unit(flagged)} counted with a form issue` : null,
    rejected ? `${rejected} ${unit(rejected)} didn't count` : null,
    eng.length ? `Worked: ${eng.map(([m, v]) => `${MUSCLES[m]?.label ?? m} ${Math.round(v * 100)}%`).join(', ')}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

function renderRest() {
  const left = state.workout.restLeft();
  const resting = left !== null && left > 0 && !state.workout.state.inSet;
  restEl.hidden = !resting;
  if (resting) {
    restTimeEl.textContent = formatRest(left);
    const g = state.guided;
    restNextEl.textContent = g && !g.finished
      ? `Next: ${stepLabel(g.step)} · set ${g.setIndex + 1}/${g.step.sets}`
      : `Next: ${state.workout.state.rest.targetReps} ${state.ex.kind === 'hold' ? 'seconds' : 'reps'}`;
  }
  speak(state.workout.tick());
}

// ---- Live muscle heat ------------------------------------------------------------

const liveBodyEl = $('live-body');

/** Front or back: whichever side has more of this exercise's work. */
function mainSide(ex) {
  let front = 0, back = 0;
  for (const [m, a] of Object.entries(ex.activation)) (MUSCLES[m]?.side === 'back' ? (back += a) : (front += a));
  return back > front ? 'back' : 'front';
}

function ensureLiveBody() {
  const side = mainSide(state.ex);
  if (state.liveBody?.side === side) return;
  liveBodyEl.hidden = false;
  state.liveBody = Object.assign(mountAnatomy(liveBodyEl, { sides: [side] }), { side });
  updateLiveHeat();
}

function updateLiveHeat() {
  if (!state.liveBody) return;
  const ws = state.workout.state;
  state.liveBody.setHeat(
    liveHeat({
      reps: state.tracker.reps,
      loss: ws.loss,
      pulling: state.tracker.working ? 1 : 0,
      exercise: state.ex.id,
      engagement: setEngagementLive(),
    }),
  );
}

// ---- Events from the tracker ------------------------------------------------------

function handleEvent(ev, now) {
  speak(state.workout.handle(ev));
  switch (ev.type) {
    case 'set-start':
      ensureLiveBody();
      state.setReps = [];
      showReps(0);
      renderSpeed();
      renderQuality();
      break;
    case 'rep':
      state.setReps.push(ev.rep);
      showReps(ev.reps);
      renderSpeed();
      renderQuality();
      showScore(ev.rep);
      if (ev.flagged) highlight(ev.faults, now);
      raceResult(ev.rep);
      updateLiveHeat();
      break;
    case 'no-rep':
      state.setReps.push(ev.rep);
      highlight(ev.faults, now);
      renderSpeed();
      renderQuality();
      showScore(ev.rep);
      break;
    case 'set-end':
      // Game layer (XP, PRs, quests, skills) hears about every finished camera set.
      if (ev.reps > 0 && !simMode) window.dispatchEvent(new CustomEvent('coach:set', { detail: { ex: state.ex.id, value: ev.reps } }));
      renderSets();
      restSummaryEl.textContent = setSummary();
      if (state.guided && ev.reps + (ev.noReps ?? 0) > 0) guidedSetDone(ev);
      break;
  }
}

// ---- Guided workouts (programs, Gym Anywhere) ----------------------------------------

const guideEl = $('guide');

function startGuided(session) {
  state.guided = session;
  state.workout.guided = true;
  guideEl.hidden = false;
  $('guide-skip').hidden = false;
  enterStep(true);
  renderGuide();
}

function endGuided() {
  state.guided = null;
  state.workout.guided = false;
  state.workout.state.rest = null;
  guideEl.hidden = true;
}

/** Point the camera counter at the current step and announce it. */
function enterStep(first = false) {
  const g = state.guided;
  if (!g || g.finished) return;
  const step = g.step;
  if (g.tracked && step.ex !== state.ex.id) selectExercise(step.ex);
  state.workout.state.suggestion = typeof step.reps === 'number' ? { done: false, targetReps: step.reps, restSec: step.rest } : null;
  const dose = stepDose(step).replace('×', 'sets of').replace(/ s$/, ' seconds');
  speak({ say: `${first ? "Let's go. " : 'Next up: '}${stepLabel(step)}, ${dose}.`, show: null });
}

function guidedSetDone(ev) {
  const g = state.guided;
  if (!g || g.finished) return;
  const log = ev.log ?? [];
  const quality = log.length ? Math.round(log.reduce((a, r) => a + r.q, 0) / log.length) : null;
  const wasStep = g.stepIndex;
  afterGuidedSet(g.completeSet({ reps: ev.reps, quality }), wasStep);
}

function afterGuidedSet(r, wasStep) {
  const g = state.guided;
  if (r.regress) {
    const easier = getExercise(r.regress);
    selectExercise(easier.id);
    speak({ say: `Your form is slipping. Let's switch to ${easier.plural} so every rep counts.`, show: `Switched to ${easier.name}: form was breaking down`, tone: 'warn' });
  }
  if (r.type === 'finished') return finishGuided();
  const rest = g.restLeft();
  if (rest) {
    const next = g.step;
    state.workout.state.rest = { until: g.rest.until, targetReps: next.reps, announced: false };
    const what = r.type === 'next-exercise' ? `Next: ${stepLabel(next)}.` : `Then set ${g.setIndex + 1} of ${next.sets}.`;
    // Rounded to 5 s: sounds more natural and matches the natural voice's recordings.
    if (!r.regress) state.voice.say(`Rest ${sayRest(Math.max(5, Math.round(rest / 5) * 5))}. ${what}`);
  }
  if (g.stepIndex !== wasStep) enterStep();
  renderGuide();
}

function finishGuided() {
  const g = state.guided;
  const sum = g.summary();
  state.workout.state.rest = null;
  if (g.source?.program && !simMode) {
    store.data.programHistory = [...(store.data.programHistory ?? []), { program: g.source.program, day: g.source.day, date: isoDate() }];
    store.save();
  }
  const q = sum.quality !== null ? `, ${sum.quality} percent quality` : '';
  // Comma-separated so every piece is one of the natural voice's recordings (see speech.js).
  const sets = `${sum.sets} ${sum.sets === 1 ? 'set' : 'sets'}`;
  const mins = `${sum.minutes} ${sum.minutes === 1 ? 'minute' : 'minutes'}`;
  speak({ say: `Workout complete! ${sets}, ${mins}${q}. Great work.`, show: 'Workout complete!', tone: 'good' });
  $('guide-title').textContent = 'Workout complete';
  $('guide-step').textContent = g.title;
  $('guide-dose').textContent = `${sum.sets} sets · ${sum.minutes} min${sum.quality !== null ? ` · quality ${sum.quality}%` : ''}`;
  $('guide-note').textContent = sum.swaps.length ? `Switched: ${sum.swaps.map((x) => `${getExercise(x.from).name} → ${getExercise(x.to).name}`).join(', ')}` : '';
  $('guide-next').textContent = '';
  $('guide-done').textContent = 'Close';
  $('guide-skip').hidden = true;
}

function renderGuide() {
  const g = state.guided;
  if (!g || g.finished) return;
  const step = g.step;
  $('guide-title').textContent = `${g.title} · ${g.stepIndex + 1}/${g.steps.length}`;
  $('guide-step').textContent = stepLabel(step);
  const reps = typeof step.reps === 'number' ? (step.hold ? `${step.reps} s` : `${step.reps} reps`) : step.reps;
  $('guide-dose').textContent = `Set ${g.setIndex + 1} of ${step.sets} · ${reps}${g.tracked ? ' · camera counting' : ''}`;
  $('guide-note').textContent = step.cue ?? step.note ?? '';
  const nxt = g.nextStep;
  $('guide-next').textContent = nxt ? `Next: ${stepLabel(nxt)} ${stepDose(nxt)}` : 'Last exercise';
  $('guide-done').textContent = g.tracked ? 'Set done' : 'Done';
}

$('guide-done').addEventListener('click', () => {
  const g = state.guided;
  if (!g) return;
  state.voice.unlock();
  if (g.finished) return endGuided();
  if (g.tracked && state.tracker.inSet) {
    // Close the camera's open set: it's saved like any other.
    for (const ev of state.tracker.translate({ type: 'set-end' })) handleEvent(ev, performance.now());
    state.tracker = new ExerciseTracker(state.ex, { mode: settings.mode, bar: settings.bar });
    return;
  }
  const wasStep = g.stepIndex;
  afterGuidedSet(g.completeSet({ reps: g.target }), wasStep);
});

$('guide-skip').addEventListener('click', () => {
  const g = state.guided;
  if (!g || g.finished) return;
  const wasStep = g.stepIndex;
  afterGuidedSet(g.skipStep(), wasStep);
});

$('guide-end').addEventListener('click', () => {
  if (state.guided && !state.guided.finished && !confirm('End this workout?')) return;
  endGuided();
});

$('programs-btn').addEventListener('click', () => {
  renderPrograms($('programs-body'), {
    history: store.data.programHistory ?? [],
    onStart: (program, day) => {
      $('programs').close();
      const d = program.days[day];
      startGuided(new GuidedSession({ title: `${program.name} · ${d.name}`, steps: d.steps, source: { program: program.id, day } }));
      if (!state.running) setStatus('Tap Start to turn on the camera.');
    },
  });
  $('programs').showModal();
});

const gymDialog = $('gym');
const gym = new GymAnywhere($('gym-body'), {
  beforeCamera: () => state.running && stop(), // one camera at a time on phones
  onStart: (steps, title) => {
    gymDialog.close();
    startGuided(new GuidedSession({ title, steps }));
    if (!state.running) setStatus('Tap Start to turn on the camera, then follow the workout.');
  },
});
$('gym-btn').addEventListener('click', () => {
  gymDialog.showModal();
  gym.open();
});
gymDialog.addEventListener('close', () => gym.close());

window.__coach.startProgram = (id, day = 0) => {
  const program = PROGRAMS_BY_ID[id];
  startGuided(new GuidedSession({ title: program.name, steps: program.days[day].steps, source: { program: id, day } }));
};
window.__coach.selectExercise = (id) => selectExercise(id);
window.__coach.stop = () => state.running && stop();
window.__coach.openGym = () => { gymDialog.showModal(); gym.open(); };
window.__coach.startGuided = (steps, title = 'Workout') => startGuided(new GuidedSession({ title, steps }));
Object.defineProperty(window.__coach, 'guided', { get: () => state.guided });

function highlight(faults, now) {
  const info = state.workout.info;
  state.highlight = { joints: faults.flatMap((f) => info[f]?.joints ?? []), until: now + 1500 };
}

/** Keep this session's clips (good and bad reps) so Review can replay them. */
function onClip(clip) {
  if (!clip) return;
  state.clips.push({ exercise: state.ex.id, setAt: null, index: state.setReps.indexOf(clip.rep), clip });
  if (state.clips.length > 40) state.clips.shift();
  $('replay-btn').disabled = false;
  if (isBetterGhost(clip, state.ghost) && state.ex.kind !== 'hold') {
    const first = !state.ghost;
    state.ghost = clip;
    store.setGhost(clip, state.ex.id);
    if (!first) showFeedback("New best rep! That's your new ghost.", 'good');
  }
}

/** Clips get their set's timestamp once the set is saved. */
function stampClips() {
  const at = state.workout.state.lastSet?.at;
  if (!at) return;
  for (const c of state.clips) if (c.setAt === null && c.exercise === state.ex.id) c.setAt = at;
}

// ---- Ghost rep ----------------------------------------------------------------

function raceResult(rep) {
  const run = state.ghostRun;
  if (!run || run.rep !== rep) return;
  const diff = (rep.concentricMs - run.clip.concentricMs) / 1000;
  if (diff < -0.05) showFeedback(`Beat your ghost by ${(-diff).toFixed(2)}s!`, 'good');
  else if (diff > 0.05) showFeedback(`Ghost won by ${diff.toFixed(2)}s`, 'info');
}

function drawGhost(now, landmarks) {
  const tr = state.tracker;
  if (!settings.ghostOn || !state.ghost || !landmarks || state.ex.kind === 'hold') return;
  // Start racing when a new rep begins.
  if (tr.working && tr.currentRep && state.ghostRun?.rep !== tr.currentRep) {
    state.ghostRun = { clip: state.ghost, start: now, rep: tr.currentRep };
  }
  const run = state.ghostRun;
  if (!run || now - run.start > run.clip.durationMs) return;
  const clip = run.clip;
  const ghost = unpackImage(frameAt(clip, now - run.start).p);
  const aligned = alignGhost(ghost, unpackImage(clip.frames[0].p), landmarks, state.ex.anchor ?? 'wrists');
  if (aligned) drawPose(ctx, aligned, { color: '#b58cff', jointColor: '#e3d4ff', alpha: 0.45 });
}

const PULLUP_HINTS = {
  off: 'Grab the bar and hang with straight arms.',
  hang: 'Ready. Pull!',
  up: 'Pull!',
  top: 'Now lower all the way down.',
  down: 'All the way down…',
};

function hint(tr) {
  const ex = state.ex;
  if (ex.kind === 'pullup') return PULLUP_HINTS[tr.phase];
  if (ex.kind === 'hold') return tr.inSet ? 'Hold it! Breathe.' : ex.postureHint;
  if (tr.phase === 'off') return ex.postureHint;
  if (tr.phase === 'ready') return tr.inSet ? 'Next rep.' : 'In position. Start when you are.';
  return statusEl.textContent;
}

// ---- Main loop ------------------------------------------------------------------

function processFrame(now) {
  resizeCanvas();
  const landmarks = state.detector.detect(video, now);
  state.frames++;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const tr = state.tracker;
  for (const ev of tr.update(landmarks, now)) {
    handleEvent(ev, now);
    onClip(state.recorder.onEvent(ev, now));
    if (ev.type === 'set-end') stampClips();
  }
  onClip(state.recorder.push(now, landmarks, state.detector.world ?? null, tr.phase, tr.currentRep));
  drawGhost(now, landmarks);
  if (tr.phase !== state.livePhase) {
    state.livePhase = tr.phase;
    updateLiveHeat();
  }
  const f = tr.features;
  if (state.ex.kind === 'pullup' && settings.bar) {
    // The bar you marked: always shown, green while your chin is over it.
    drawBar(ctx, settings.bar, { color: f.visible && f.chinAboveBar ? 'rgba(62,230,168,0.95)' : 'rgba(255,255,255,0.7)' });
  } else if (state.ex.kind === 'pullup' && f.visible && f.onBar && tr.phase !== 'off') {
    drawGuide(ctx, f.barY, { color: f.chinAboveBar ? 'rgba(62,230,168,0.9)' : 'rgba(255,255,255,0.55)' });
  }
  renderDepth();
  if (landmarks) {
    const highlightJoints = now < state.highlight.until ? state.highlight.joints : [];
    drawPose(ctx, landmarks, { highlight: highlightJoints });
  }
  if (f.visible) setStatus(hint(tr));
  else if (landmarks) setStatus(state.ex.kind === 'pullup' ? "Can't see your arms. Make sure your arms and the bar are in frame." : `Can't see enough of you. ${state.ex.setup}`);
  else setStatus(`No body detected. ${state.ex.setup}`);
  updateFps(now);
}

function loop() {
  if (!state.running) return;
  requestAnimationFrame(loop);
  if (!simMode) {
    if (video.readyState < 2 || video.currentTime === state.lastVideoTime) return;
    state.lastVideoTime = video.currentTime;
  }
  try {
    processFrame(performance.now());
  } catch (err) {
    state.running = false;
    fail(err);
  }
}

// The rest timer keeps running even when the camera is off.
setInterval(renderRest, 250);

// ---- Keep the screen on while training -------------------------------------------

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    // Not supported or denied (e.g. low battery): the app still works.
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.running) keepAwake(true);
});

async function run(startSource) {
  startBtn.disabled = true;
  try {
    await ensureDetector();
    await startSource();
    state.tracker = new ExerciseTracker(state.ex, { mode: settings.mode, bar: settings.bar });
    showReps(0, false);
    state.running = true;
    keepAwake(true);
    startBtn.textContent = 'Stop';
    startBtn.classList.add('stop');
    flipBtn.disabled = !state.stream;
    requestAnimationFrame(loop);
    syncIdle();
  } catch (err) {
    fail(err);
  } finally {
    startBtn.disabled = false;
  }
}

function stop() {
  state.running = false;
  keepAwake(false);
  stopSource();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  startBtn.textContent = 'Start';
  startBtn.classList.remove('stop');
  flipBtn.disabled = true;
  fpsEl.textContent = '';
  setStatus('Paused. Tap Start to go again.');
  syncIdle();
}

// ---- Controls -------------------------------------------------------------------

startBtn.addEventListener('click', () => {
  state.voice.unlock(); // speech must be unlocked inside a tap on iOS
  state.running ? stop() : run(simMode ? startSim : startCamera);
});

flipBtn.addEventListener('click', () => {
  state.facing = state.facing === 'user' ? 'environment' : 'user';
  startCamera().catch(fail);
});

fileInput.addEventListener('change', () => {
  state.voice.unlock();
  const file = fileInput.files?.[0];
  if (file) run(() => startFile(file));
  fileInput.value = '';
});

// ---- Set bar: mark where the pull-up bar is on the camera view -----------------------

$('bar-btn').addEventListener('click', async () => {
  state.voice.unlock();
  if (!state.running) {
    await run(simMode ? startSim : startCamera);
    if (!state.running) return; // camera failed: the error is already shown
  }
  const f = state.tracker.features;
  const guess = f.visible && f.barY !== undefined ? f.barY : 0.3;
  const result = await pickBar(stage, {
    frameSize: () => ({ w: simMode ? canvas.width : video.videoWidth, h: simMode ? canvas.height : video.videoHeight }),
    mirrored: () => stage.classList.contains('mirrored'),
    initial: settings.bar ?? { y0: guess, y1: guess },
    hasManual: !!settings.bar,
  });
  if (result === null) return;
  settings.bar = result === 'auto' ? null : result;
  state.tracker.bar = settings.bar;
  saveSettings();
  showFeedback(settings.bar ? 'Bar saved. Your chin has to clear this line.' : 'Bar: finding it from your hands again.', 'info');
});

$('more-btn').addEventListener('click', (e) => {
  const t = e.currentTarget.parentElement;
  t.classList.toggle('open');
  e.currentTarget.querySelector('span').textContent = t.classList.contains('open') ? 'Less' : 'More';
});

modeChip.addEventListener('click', () => {
  setMode(settings.mode === 'strict' ? 'all' : 'strict');
  showFeedback(`${MODES[settings.mode].label}: ${MODES[settings.mode].note}`, 'info');
});

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
  });
}

// ---- Sheets -----------------------------------------------------------------------

exerciseBtn.addEventListener('click', () => {
  renderPicker($('exercise-body'), {
    current: state.ex.id,
    onPick: (id) => {
      selectExercise(id);
      $('exercise').close();
    },
  });
  $('exercise').showModal();
});

$('settings-btn').addEventListener('click', () => {
  renderSettings($('settings-body'), {
    settings,
    voice: state.voice,
    onChange: (patch) => {
      if (patch.mode) setMode(patch.mode);
      if ('ghostOn' in patch) settings.ghostOn = patch.ghostOn;
      if (patch.voice) {
        Object.assign(settings.voice, patch.voice);
        state.voice.configure(patch.voice);
        state.workout.style = settings.voice.style;
      }
      saveSettings();
    },
  });
  $('settings').showModal();
});

$('review-btn').addEventListener('click', () => {
  renderReview($('review-body'), {
    store,
    exercise: state.ex.id,
    clips: state.clips,
    onReplay: (clip) => {
      $('review').close();
      openReplay('clip', clip);
    },
    onSwitch: (id) => {
      selectExercise(id);
      $('review').close();
      showFeedback(`Switched to ${state.ex.name}`, 'info');
    },
  });
  $('review').showModal();
});

$('plan-btn').addEventListener('click', () => {
  renderPlan($('plan-body'), state.workout);
  $('plan').showModal();
});

$('mu-btn').addEventListener('click', () => {
  renderMuscleUp($('mu-body'), store);
  $('mu').showModal();
});

const musclesDialog = $('muscles');
const musclesSheet = new MusclesSheet($('muscles-body'), store);
$('muscles-btn').addEventListener('click', () => {
  musclesDialog.showModal();
  musclesSheet.open().then(() => (window.__coach.musclesReady = true), fail);
});
musclesDialog.addEventListener('close', () => musclesSheet.close());

// ---- 3D replay ------------------------------------------------------------------

const replayDialog = $('replay');
let replayWhich = 'last';
let replayClip = null;

async function openReplay(which = replayWhich, clipArg = null) {
  const clip = which === 'clip' ? clipArg : which === 'best' ? state.ghost : state.recorder.last ?? state.ghost;
  if (!clip) return;
  replayWhich = which;
  replayClip = clip;
  state.replay?.dispose();
  const q = clip.quality !== undefined ? ` · ${clip.quality}%` : '';
  $('replay-title').textContent = (which === 'best' ? 'Best rep (your ghost)' : which === 'clip' ? 'Rep replay' : 'Last rep') + q;
  $('replay-which').textContent = which === 'best' ? 'Show last' : 'Show best';
  $('replay-which').disabled = !state.ghost || !state.recorder.last;
  if (!replayDialog.open) replayDialog.showModal();
  try {
    const { mountReplay } = await import('./views/replay.js');
    const showBar = state.ex.kind === 'pullup' || /hang|inverted|l_sit/.test(state.ex.id);
    state.replay = await mountReplay($('replay-view'), clip, {
      showBar,
      onTime: (f) => ($('replay-scrub').value = String(Math.round(f * 1000))),
    });
    window.__coach.replayReady = true;
  } catch (err) {
    fail(err);
  }
  void replayClip;
}

$('replay-btn').addEventListener('click', () => openReplay(state.recorder.last ? 'last' : 'best'));
$('replay-btn').disabled = !state.ghost;
$('replay-which').addEventListener('click', () => openReplay(replayWhich === 'best' ? 'last' : 'best'));
$('replay-play').addEventListener('click', (e) => {
  if (state.replay) e.target.textContent = state.replay.toggle() ? 'Pause' : 'Play';
});
$('replay-scrub').addEventListener('input', (e) => state.replay?.seek(Number(e.target.value) / 1000));
for (const b of document.querySelectorAll('[data-speed]')) {
  b.addEventListener('click', () => {
    state.replay?.setSpeed(Number(b.dataset.speed));
    document.querySelectorAll('[data-speed]').forEach((x) => x.classList.toggle('active', x === b));
  });
}
replayDialog.addEventListener('close', () => {
  state.replay?.dispose();
  state.replay = null;
});

// ---- First run & offline -----------------------------------------------------------

// First run is handled by the app tour (views/tour.js); the old welcome sheet stays for the camera's ? button.
localStorage.setItem('welcomed', '1');

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
if ('serviceWorker' in navigator && location.protocol === 'https:' && !isLocal) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline mode unavailable', err));
}

setMode(settings.mode);
selectExercise(state.ex.id);
if (simMode) setStatus(`Demo mode: tap Start to watch a virtual athlete do ${state.ex.plural}. Demo reps don’t count toward your stats.`);
