// Records every piece the coach can say (scripts/voice-lines.js) with the
// Kokoro-82M open-source TTS model (https://huggingface.co/hexgrad/Kokoro-82M,
// via the kokoro-js library) and packs them for the app:
//
//   public/voices/<voice>.json        index: piece -> [byte offset, length, ms]
//   public/voices/<voice>.<hash>.bin  the clips, each a small standalone MP3
//
// The phone never runs the model: it downloads the pack once (cached offline by
// the service worker) and plays clips instantly. Run after changing anything
// the coach says:
//
//   npm i --no-save kokoro-js @breezystack/lamejs   (or point TTS_MODULES at a folder that has them)
//   node scripts/build-voices.js [af_heart am_michael] [--cache <dir>]
//
// The first run downloads the model (~330 MB) and takes ~15 minutes per voice.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { allPieces } from './voice-lines.js';
import { spokenText } from '../public/src/speech.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'public', 'voices');
const args = process.argv.slice(2);
const cacheIdx = args.indexOf('--cache');
const cacheDir = cacheIdx >= 0 ? args.splice(cacheIdx, 2)[1] : null;
const voices = args.length ? args : ['af_heart', 'am_michael'];

// Load the TTS libraries from this project or from TTS_MODULES.
async function load(name) {
  if (!process.env.TTS_MODULES) return import(name);
  const dir = path.join(process.env.TTS_MODULES, 'node_modules', name);
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  // The ESM entry from package.json "exports" (conditions node / import / default).
  const pick = (e) => {
    if (typeof e === 'string') return e;
    for (const c of ['node', 'import', 'default']) if (e?.[c]) return pick(e[c]);
    return null;
  };
  const file = pick(pkg.exports?.['.'] ?? pkg.exports) ?? pkg.module ?? createRequire(path.join(dir, 'x.js')).resolve(name);
  return import(pathToFileURL(path.resolve(dir, file)).href);
}
const { KokoroTTS } = await load('kokoro-js');
const lame = await load('@breezystack/lamejs');
const Mp3Encoder = lame.Mp3Encoder ?? lame.default?.Mp3Encoder;

const SR = 24000;
// lamejs outputs pure silence for 24 kHz below 40 kbps (checked by decoding in Chrome), so stay at 48.
const KBPS = 48;

/** Cut leading/trailing silence, keeping a little air, with short fades. */
function trim(samples) {
  const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
  const th = peak * 0.02;
  let a = 0, b = samples.length - 1;
  while (a < b && Math.abs(samples[a]) < th) a++;
  while (b > a && Math.abs(samples[b]) < th) b--;
  a = Math.max(0, a - Math.round(SR * 0.02));
  b = Math.min(samples.length - 1, b + Math.round(SR * 0.06));
  const out = samples.slice(a, b + 1);
  const fade = Math.min(Math.round(SR * 0.006), out.length >> 2);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[out.length - 1 - i] *= i / fade;
  }
  return out;
}

function mp3(samples) {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-1, Math.min(1, samples[i] * 0.95)) * 32767;
  const enc = new Mp3Encoder(1, SR, KBPS);
  const parts = [];
  for (let i = 0; i < pcm.length; i += 1152) {
    const b = enc.encodeBuffer(pcm.subarray(i, i + 1152));
    if (b.length) parts.push(Buffer.from(b.buffer, b.byteOffset, b.length));
  }
  const end = enc.flush();
  if (end.length) parts.push(Buffer.from(end.buffer, end.byteOffset, end.length));
  return Buffer.concat(parts);
}

const pieces = [...allPieces()];
console.log(`${pieces.length} pieces × ${voices.length} voice(s)`);
const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' });
fs.mkdirSync(outDir, { recursive: true });

for (const voice of voices) {
  const started = Date.now();
  const clips = {};
  const blobs = [];
  let offset = 0;
  for (const [i, [key, text]] of pieces.entries()) {
    const say = spokenText(text);
    const cacheFile = cacheDir && path.join(cacheDir, voice, crypto.createHash('sha1').update(say).digest('hex') + '.mp3');
    let data;
    let ms;
    if (cacheFile && fs.existsSync(cacheFile)) {
      data = fs.readFileSync(cacheFile);
      ms = Number(fs.readFileSync(cacheFile + '.ms', 'utf8'));
    } else {
      const audio = await tts.generate(say, { voice });
      const samples = trim(audio.audio);
      ms = Math.round((samples.length / SR) * 1000);
      data = mp3(samples);
      if (cacheFile) {
        fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
        fs.writeFileSync(cacheFile, data);
        fs.writeFileSync(cacheFile + '.ms', String(ms));
      }
    }
    clips[key] = [offset, data.length, ms];
    blobs.push(data);
    offset += data.length;
    if (i % 100 === 0) console.log(`${voice}: ${i}/${pieces.length} (${Math.round((Date.now() - started) / 1000)} s)`);
  }
  const pack = Buffer.concat(blobs);
  const hash = crypto.createHash('sha1').update(pack).digest('hex').slice(0, 10);
  for (const f of fs.readdirSync(outDir)) if (f.startsWith(`${voice}.`) && f.endsWith('.bin')) fs.unlinkSync(path.join(outDir, f));
  fs.writeFileSync(path.join(outDir, `${voice}.${hash}.bin`), pack);
  fs.writeFileSync(
    path.join(outDir, `${voice}.json`),
    JSON.stringify({ voice, model: 'Kokoro-82M v1.0', format: 'mp3', sampleRate: SR, pack: `${voice}.${hash}.bin`, clips }),
  );
  console.log(`${voice}: ${pieces.length} clips, ${(pack.length / 1e6).toFixed(1)} MB, ${Math.round((Date.now() - started) / 1000)} s`);
}
