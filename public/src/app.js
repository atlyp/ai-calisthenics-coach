import { createPoseDetector } from './pose.js';
import { drawPose } from './draw.js';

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

const state = {
  detector: null,
  stream: null,
  objectUrl: null,
  facing: 'user',
  running: false,
  lastVideoTime: -1,
  frames: 0,
  fpsWindow: [],
};

// Exposed for debugging and the automated smoke test.
window.__coach = { get status() { return statusEl.textContent; }, get frames() { return state.frames; }, error: null, delegate: null };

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
  fpsEl.textContent = `${w.length} fps · ${state.detector.delegate}`;
}

function processFrame(now) {
  resizeCanvas();
  const landmarks = state.detector.detect(video, now);
  state.frames++;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (landmarks) {
    drawPose(ctx, landmarks);
    setStatus('Tracking');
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

startBtn.addEventListener('click', () => (state.running ? stop() : run(startCamera)));

flipBtn.addEventListener('click', () => {
  state.facing = state.facing === 'user' ? 'environment' : 'user';
  startCamera().catch(fail);
});

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) run(() => startFile(file));
  fileInput.value = '';
});
