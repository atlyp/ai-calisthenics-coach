import { createPoseDetector } from './pose.js';
import { drawPose, drawGuide } from './draw.js';
import { pullUpFeatures } from './features.js';
import { PullUpCounter } from './pullup.js';
import { VoiceCoach, coachLine, FAULT_INFO } from './coach.js';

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
const setsEl = $('sets');
const feedbackEl = $('feedback');
const voiceBtn = $('voice');
const debug = new URLSearchParams(location.search).has('debug');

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
  sets: [],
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
  error: null,
  delegate: null,
};

function setStatus(text) {
  if (statusEl.textContent !== text) statusEl.textContent = text;
}

function fail(err) {
  console.error(err);
  window.__coach.error = String(err?.message ?? err);
  setStatus(err?.userMessage ?? `Something went wrong: ${err?.message ?? err}`);
}

async function ensureDetector() {
  if (!state.detector) {
    setStatus('Loading pose model…');
    state.detector = await createPoseDetector();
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

async function startFile(file) {
  stopSource();
  state.objectUrl = URL.createObjectURL(file);
  video.src = state.objectUrl;
  video.loop = true;
  stage.classList.remove('mirrored');
  await video.play();
}

function resizeCanvas() {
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
  state.feedbackTimer = setTimeout(() => feedbackEl.classList.remove('show'), 2500);
}

function handleEvent(ev, now) {
  const line = coachLine(ev);
  if (line) {
    state.voice.say(line.say);
    if (line.show) showFeedback(line.show, line.tone);
  }
  switch (ev.type) {
    case 'set-start':
      showReps(0);
      break;
    case 'rep':
      showReps(ev.reps);
      break;
    case 'no-rep':
      state.highlight = { joints: ev.faults.flatMap((f) => FAULT_INFO[f]?.joints ?? []), until: now + 1500 };
      break;
    case 'set-end':
      if (ev.reps > 0 || ev.noReps > 0) {
        state.sets.push(ev.noReps ? `${ev.reps} (+${ev.noReps} no-rep)` : String(ev.reps));
        setsEl.textContent = `Sets: ${state.sets.join(' · ')}`;
      }
      break;
  }
}

const PHASE_HINTS = {
  off: 'Grab the bar and hang with straight arms.',
  hang: 'Ready. Pull!',
  up: 'Pull!',
  top: 'Now lower all the way down.',
};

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
  if (video.readyState < 2 || video.currentTime === state.lastVideoTime) return;
  state.lastVideoTime = video.currentTime;
  try {
    processFrame(performance.now());
  } catch (err) {
    state.running = false;
    fail(err);
  }
}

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

startBtn.addEventListener('click', () => {
  state.voice.unlock(); // speech must be unlocked inside a tap on iOS
  state.running ? stop() : run(startCamera);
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
