import { createPoseDetector } from './pose.js';
import { drawPose, drawGuide } from './draw.js';
import { pullUpFeatures } from './features.js';
import { PullUpCounter } from './pullup.js';
import { VoiceCoach, FAULT_INFO } from './coach.js';
import { Store } from './storage.js';
import { Workout, formatRest } from './workout.js';
import { renderPlan } from './views/plan.js';
import { createSimDetector } from './sim.js';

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

const store = new Store();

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

function handleEvent(ev, now) {
  speak(state.workout.handle(ev));
  switch (ev.type) {
    case 'set-start':
      showReps(0);
      renderSpeed();
      break;
    case 'rep':
      showReps(ev.reps);
      renderSpeed();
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
  state.counter.update(features, now).forEach((ev) => handleEvent(ev, now));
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

async function run(startSource) {
  startBtn.disabled = true;
  try {
    await ensureDetector();
    await startSource();
    state.counter = new PullUpCounter();
    showReps(0);
    state.running = true;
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

renderSets();
