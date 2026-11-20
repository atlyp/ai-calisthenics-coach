import { createPoseDetector } from './pose.js';
import { drawPose, drawGuide } from './draw.js';
import { pullUpFeatures } from './features.js';
import { PullUpCounter } from './pullup.js';
import { VoiceCoach, FAULT_INFO } from './coach.js';
import { Store, MemoryStorage } from './storage.js';
import { Workout, formatRest } from './workout.js';
import { renderPlan } from './views/plan.js';
import { createSimDetector } from './sim.js';
import { MusclesSheet } from './views/muscles.js';
import { renderMuscleUp } from './views/muscleup.js';
import { liveHeat } from './muscles.js';
import { RepRecorder, frameAt, unpackImage, alignGhost, isBetterGhost } from './recorder.js';

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const video = $('video');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');
const statusEl = $('status');
const fpsEl = $('fps');
const startBtn = $('start');
const flipBtn = $('flip');
const voiceBtn = $('voice');
const fileInput = $('file');
const repsBox = document.querySelector('.reps');
const repCountEl = $('rep-count');
const setsEl = $('sets');
const feedbackEl = $('feedback');
const speedEl = $('speed');
const restEl = $('rest');
const restTimeEl = $('rest-time');
const restNextEl = $('rest-next');
const planDialog = $('plan');
const params = new URLSearchParams(location.search);
const debug = params.has('debug');
// ?sim replaces the camera with a scripted virtual athlete (demos and tests).
const simMode = params.has('sim');

// The demo athlete's sets must never mix with your real history.
const store = new Store(simMode ? new MemoryStorage() : undefined);

const state = {
  detector: null,
  stream: null,
  objectUrl: null,
  facing: 'user',
  running: false,
  lastVideoTime: -1,
  frames: 0,
  fpsWindow: [],
  counter: new PullUpCounter(),
  workout: new Workout({ store }),
  voice: new VoiceCoach(),
  highlight: { joints: [], until: 0 },
  recorder: new RepRecorder(),
  ghost: store.getGhost(), // best rep ever (clip)
  ghostOn: localStorage.getItem('ghost') !== 'off',
  ghostRun: null, // {clip, start, rep} while racing the ghost
  replay: null,
  liveBody: null, // mini 3D body in the HUD (loaded on first set)
  livePhase: null,
  feedbackTimer: 0,
};

// Exposed for debugging and the automated smoke test.
window.__coach = {
  get status() { return statusEl.textContent; },
  get frames() { return state.frames; },
  get reps() { return state.counter.reps; },
  get phase() { return state.counter.phase; },
  get noReps() { return state.counter.noReps; },
  get feedback() { return feedbackEl.textContent; },
  get clips() { return { last: !!state.recorder.last, ghost: !!state.ghost }; },
  state,
  store,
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
  setStatus(err?.userMessage ?? `Something went wrong: ${err?.message ?? err}`);
}

// ---- Video sources ------------------------------------------------------------

async function ensureDetector() {
  if (!state.detector) {
    setStatus('Loading pose model…');
    state.detector = simMode ? createSimDetector() : await createPoseDetector();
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
        ? 'Camera permission was denied. Allow camera access in your browser settings and try again.'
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
  const a = state.counter.smoothedAngle;
  if (debug && a !== undefined) text += ` · ${state.counter.phase} · elbow ${Math.round(a)}°`;
  fpsEl.textContent = text;
}

function showReps(n) {
  repCountEl.textContent = String(n);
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
  state.voice.say(line.say);
  if (line.show) showFeedback(line.show, line.tone);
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

function renderSets() {
  const sets = state.workout.todaySets();
  setsEl.textContent = sets.length
    ? `Today: ${sets.map((s) => (s.noReps ? `${s.reps}(+${s.noReps}✗)` : s.reps)).join(' · ')}`
    : '';
}

function renderRest() {
  const left = state.workout.restLeft();
  const resting = left !== null && left > 0 && !state.workout.state.inSet;
  restEl.hidden = !resting;
  if (resting) {
    restTimeEl.textContent = formatRest(left);
    restNextEl.textContent = `Next: ${state.workout.state.rest.targetReps} reps`;
  }
  speak(state.workout.tick());
}

// ---- Events from the rep counter ------------------------------------------------

// ---- Live muscle heat ------------------------------------------------------------

const liveBodyEl = $('live-body');

async function ensureLiveBody() {
  if (state.liveBody || state.liveBodyLoading) return;
  state.liveBodyLoading = true;
  liveBodyEl.hidden = false;
  try {
    const { mountBodyView } = await import('./views/body.js');
    state.liveBody = await mountBodyView(liveBodyEl, { interactive: false, autoRotate: true, maxFps: 15 });
    updateLiveHeat();
  } catch (err) {
    console.warn('Live muscle view unavailable', err);
    liveBodyEl.hidden = true;
  }
}

function updateLiveHeat() {
  const ws = state.workout.state;
  const pulling = state.counter.phase === 'up' || state.counter.phase === 'top' ? 1 : 0;
  state.liveBody?.setHeat(liveHeat({ reps: ws.reps, loss: ws.loss, pulling }));
}

function handleEvent(ev, now) {
  speak(state.workout.handle(ev));
  if (ev.type === 'set-start') ensureLiveBody();
  switch (ev.type) {
    case 'set-start':
      showReps(0);
      renderSpeed();
      break;
    case 'rep':
      showReps(ev.reps);
      renderSpeed();
      raceResult(ev.rep);
      break;
    case 'no-rep':
      state.highlight = { joints: ev.faults.flatMap((f) => FAULT_INFO[f]?.joints ?? []), until: now + 1500 };
      renderSpeed();
      break;
    case 'set-end':
      renderSets();
      break;
  }
}

// ---- Ghost rep ----------------------------------------------------------------

function raceResult(rep) {
  const run = state.ghostRun;
  if (!run || run.rep !== rep) return;
  const diff = (rep.concentricMs - run.clip.concentricMs) / 1000;
  if (diff < -0.05) showFeedback(`Beat your ghost by ${(-diff).toFixed(2)}s!`, 'good');
  else if (diff > 0.05) showFeedback(`Ghost won by ${diff.toFixed(2)}s`, 'info');
}

function onClip(clip) {
  if (!clip) return;
  $('replay-btn').disabled = false;
  if (isBetterGhost(clip, state.ghost)) {
    const first = !state.ghost;
    state.ghost = clip;
    store.setGhost(clip);
    if (!first) showFeedback("New best rep! That's your new ghost.", 'good');
  }
}

function drawGhost(now, landmarks) {
  const { counter } = state;
  if (!state.ghostOn || !state.ghost || !landmarks) return;
  // Start racing when a new pull begins.
  if (counter.phase === 'up' && counter.rep && state.ghostRun?.rep !== counter.rep) {
    state.ghostRun = { clip: state.ghost, start: now, rep: counter.rep };
  }
  const run = state.ghostRun;
  if (!run || now - run.start > run.clip.durationMs) return;
  const clip = run.clip;
  const ghost = unpackImage(frameAt(clip, now - run.start).p);
  const aligned = alignGhost(ghost, unpackImage(clip.frames[0].p), landmarks);
  if (aligned) drawPose(ctx, aligned, { color: '#b58cff', jointColor: '#e3d4ff', alpha: 0.45 });
}

const PHASE_HINTS = {
  off: 'Grab the bar and hang with straight arms.',
  hang: 'Ready. Pull!',
  up: 'Pull!',
  top: 'Now lower all the way down.',
  down: 'All the way down…',
};

// ---- Main loop ------------------------------------------------------------------

function processFrame(now) {
  resizeCanvas();
  const landmarks = state.detector.detect(video, now);
  state.frames++;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const features = pullUpFeatures(landmarks);
  for (const ev of state.counter.update(features, now)) {
    handleEvent(ev, now);
    onClip(state.recorder.onEvent(ev, now));
  }
  onClip(state.recorder.push(now, landmarks, state.detector.world ?? null, state.counter.phase, state.counter.rep));
  drawGhost(now, landmarks);
  if (state.counter.phase !== state.livePhase) {
    state.livePhase = state.counter.phase;
    updateLiveHeat();
  }
  if (features.visible && features.onBar && state.counter.phase !== 'off') {
    drawGuide(ctx, features.barY, {
      color: features.chinAboveBar ? 'rgba(62,230,168,0.9)' : 'rgba(255,255,255,0.55)',
    });
  }
  if (landmarks) {
    const highlight = now < state.highlight.until ? state.highlight.joints : [];
    drawPose(ctx, landmarks, { highlight });
  }
  if (features.visible) {
    setStatus(PHASE_HINTS[state.counter.phase]);
  } else if (landmarks) {
    setStatus("Can't see your arms. Make sure your arms and the bar are in frame.");
  } else {
    setStatus('No body detected. Step back so your whole body is in frame.');
  }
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
    state.counter = new PullUpCounter();
    showReps(0);
    state.running = true;
    keepAwake(true);
    startBtn.textContent = 'Stop';
    flipBtn.disabled = !state.stream;
    requestAnimationFrame(loop);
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
  startBtn.textContent = 'Start camera';
  flipBtn.disabled = true;
  fpsEl.textContent = '';
  setStatus('Stopped.');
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

function renderVoiceButton() {
  voiceBtn.textContent = !state.voice.supported ? 'Voice: n/a' : state.voice.enabled ? 'Voice: on' : 'Voice: off';
  voiceBtn.disabled = !state.voice.supported;
}
renderVoiceButton();

voiceBtn.addEventListener('click', () => {
  state.voice.unlock();
  state.voice.setEnabled(!state.voice.enabled);
  renderVoiceButton();
});

fileInput.addEventListener('change', () => {
  state.voice.unlock();
  const file = fileInput.files?.[0];
  if (file) run(() => startFile(file));
  fileInput.value = '';
});

$('plan-btn').addEventListener('click', () => {
  renderPlan($('plan-body'), state.workout);
  planDialog.showModal();
});

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
  });
}

// ---- Muscle-up prediction ---------------------------------------------------------

$('mu-btn').addEventListener('click', () => {
  renderMuscleUp($('mu-body'), store);
  $('mu').showModal();
});

// ---- Muscles sheet -------------------------------------------------------------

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

async function openReplay(which = replayWhich) {
  const clip = which === 'best' ? state.ghost : state.recorder.last ?? state.ghost;
  if (!clip) return;
  replayWhich = which;
  state.replay?.dispose();
  $('replay-title').textContent = which === 'best' ? 'Best rep (your ghost)' : 'Last rep';
  $('replay-which').textContent = which === 'best' ? 'Show last' : 'Show best';
  $('replay-which').disabled = !state.ghost || !state.recorder.last;
  if (!replayDialog.open) replayDialog.showModal();
  try {
    const { mountReplay } = await import('./views/replay.js');
    state.replay = await mountReplay($('replay-view'), clip, {
      onTime: (f) => ($('replay-scrub').value = String(Math.round(f * 1000))),
    });
    window.__coach.replayReady = true;
  } catch (err) {
    fail(err);
  }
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

const ghostBtn = $('ghost-btn');
const renderGhostBtn = () => (ghostBtn.textContent = state.ghostOn ? 'Ghost: on' : 'Ghost: off');
renderGhostBtn();
ghostBtn.addEventListener('click', () => {
  state.ghostOn = !state.ghostOn;
  localStorage.setItem('ghost', state.ghostOn ? 'on' : 'off');
  renderGhostBtn();
});

// ---- First run & offline -----------------------------------------------------------

if (!simMode && !localStorage.getItem('welcomed')) {
  localStorage.setItem('welcomed', '1');
  $('welcome').showModal();
}
if (simMode) setStatus('Demo mode: tap Start to watch a virtual athlete do a set.');

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
if ('serviceWorker' in navigator && location.protocol === 'https:' && !isLocal) {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline mode unavailable', err));
}

renderSets();
