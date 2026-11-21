// End-to-end smoke test: serves the app, opens it in headless Chrome/Edge with a
// fake camera, clicks Start, and checks that the MediaPipe model loads and frames
// are processed without errors. Uses the Chrome DevTools Protocol directly
// (Node 22+ has a global WebSocket), so no extra dependencies are needed.
//
//   npm run smoke            (set CHROME_PATH to override the browser,
//                             SMOKE_SCREENSHOT=out.png to save a phone screenshot,
//                             SMOKE_QUERY='?sim' to load with a query string,
//                             SMOKE_WAIT='js expr' to wait until it's truthy)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP_PORT = 5199;
const DEBUG_PORT = 9339;
const TIMEOUT_MS = 90_000;

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const browserPath = candidates.find((p) => fs.existsSync(p));
if (!browserPath) {
  console.error('No Chrome/Edge found. Set CHROME_PATH.');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const children = [];
const cleanup = () => children.forEach((c) => c.kill());
process.on('exit', cleanup);

async function waitFor(fn, label, timeout = 15_000) {
  const end = Date.now() + timeout;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    if (Date.now() > end) throw new Error(`Timed out waiting for ${label}`);
    await sleep(250);
  }
}

const server = spawn(process.execPath, [path.join(here, '..', 'server.js')], {
  env: { ...process.env, PORT: String(APP_PORT), HOST: '127.0.0.1' },
  stdio: 'ignore',
});
children.push(server);
await waitFor(() => fetch(`http://127.0.0.1:${APP_PORT}/`).then((r) => r.ok), 'app server');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'coach-smoke-'));
const browser = spawn(
  browserPath,
  [
    // SMOKE_HEADED=1 opens a visible window so you can watch the test.
    ...(process.env.SMOKE_HEADED ? ['--window-size=430,932'] : ['--headless=new']),
    // Silent unless SMOKE_SOUND=1 (the coach talks).
    ...(process.env.SMOKE_SOUND ? [] : ['--mute-audio']),
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`,
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--no-default-browser-check',
    `http://localhost:${APP_PORT}/${process.env.SMOKE_QUERY ?? ''}`,
  ],
  { stdio: 'ignore' },
);
children.push(browser);

const targets = await waitFor(
  () =>
    fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)
      .then((r) => r.json())
      .then((t) => t.filter((x) => x.type === 'page' && x.url.includes(String(APP_PORT)))),
  'browser page',
);
const target = targets[0];
if (!target) throw new Error('App page not found in browser');

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});
let nextId = 1;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (msg) => {
  const data = JSON.parse(msg.data);
  if (data.id && pending.has(data.id)) {
    pending.get(data.id)(data);
    pending.delete(data.id);
  } else if (data.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(data.params.exceptionDetails?.exception?.description ?? data.params.exceptionDetails?.text);
  } else if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
    consoleErrors.push(data.params.args.map((a) => a.value ?? a.description).join(' '));
  }
};
const send = (method, params = {}) =>
  new Promise((res) => {
    const id = nextId++;
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
  return r.result?.result?.value;
};

await send('Runtime.enable');
// Emulate a phone viewport (iPhone 14-ish) so layout issues show up.
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.reload');
await sleep(500);
await waitFor(() => evaluate('!!window.__coach'), 'app script to load');
await evaluate("document.getElementById('start').click()");

let snapshot;
const end = Date.now() + TIMEOUT_MS;
while (Date.now() < end) {
  snapshot = await evaluate('JSON.stringify({status: __coach.status, frames: __coach.frames, error: __coach.error, delegate: __coach.delegate})').then(JSON.parse);
  if (snapshot.error) break;
  if (snapshot.frames >= 30 && (!process.env.SMOKE_WAIT || (await evaluate(process.env.SMOKE_WAIT)))) break;
  await sleep(500);
}

const waitOk = !process.env.SMOKE_WAIT || !!(await evaluate(process.env.SMOKE_WAIT));
if (!waitOk) console.log('SMOKE_WAIT condition never became true');
const extra = process.env.SMOKE_EVAL ? await evaluate(process.env.SMOKE_EVAL) : undefined;
// SMOKE_SCREENSHOT=path.png saves what the phone screen looks like.
if (process.env.SMOKE_SCREENSHOT) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(process.env.SMOKE_SCREENSHOT, Buffer.from(shot.result.data, 'base64'));
  console.log('Screenshot saved to', process.env.SMOKE_SCREENSHOT);
}
ws.close();
const browserExited = new Promise((r) => browser.once('exit', r));
cleanup();
await Promise.race([browserExited, sleep(5000)]);
try {
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
} catch {
  // Windows can keep a lock on the temp profile briefly; it's in the OS temp dir anyway.
}

console.log('Result:', snapshot);
if (extra !== undefined) console.log('Extra:', extra);
if (consoleErrors.length) console.log('Console errors:', consoleErrors);
const ok = snapshot && !snapshot.error && snapshot.frames >= 30 && waitOk && consoleErrors.length === 0;
console.log(ok ? 'SMOKE TEST PASSED' : 'SMOKE TEST FAILED');
process.exit(ok ? 0 : 1);
