# AI Calisthenics Coach

**A phone-camera personal trainer that runs in the browser.** Prop your phone up and it tracks your body through 35 exercises (pull-ups, push-ups, squats, lunges, glute bridges, hip thrusts, RDLs, dips, curls, presses, planks and more), scores every rep's form, coaches you out loud, maps the muscles you're training, guides you through full programs, and predicts the date of your first muscle-up.

**Live:** https://calisthenics-coach-ebon.vercel.app · **Demo (no bar needed):** https://calisthenics-coach-ebon.vercel.app/?sim

Pose detection runs on-device with [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker). Video never leaves the phone, there's no account, and history is stored on the device. No build step and no runtime dependencies: plain ES modules, with three.js loaded on demand.

## Features

| | Feature | What it does |
| --- | --- | --- |
| 1 | **Camera tracking** | On-device pose detection with a live skeleton overlay. Runs at 30–60 fps on a phone GPU. |
| 2 | **Rep counter** | A pull-up state machine over the smoothed elbow angle. A set starts when you hang and ends when you let go. |
| 3 | **Form checks + voice** | Each rep is judged when the chin clears the bar. "No rep" calls for chin short, half rep, partial pull and kipping, with the faulty joints flashed red. The rep count and cues are spoken. |
| 4 | **Fatigue-aware training** | Measures every rep's pulling speed. Warns you at ~20% slowdown and ends the set at ~35% or on a failed rep. Gives a rest timer and the next set's target, and plans tomorrow (progress / maintain / light / rest) from how tired you got. |
| 5 | **Ghost rep + 3D replay** | Your fastest rep becomes a see-through ghost that races you, anchored to your hands. Replay the last or best rep as a rotatable 3D skeleton at ¼×–1×. |
| 6 | **Muscle heat map** | A 3D body lights up live during the set. Over today / this week / 4 weeks it shows what you've trained and what you're skipping, and makes a shareable image. |
| 7 | **Muscle-up prediction** | Readiness from 12 pull-ups, 15 dips, explosive pull height and transition practice. Predicts a date from your fitted progress rate, with a range, and builds a plan around your weakest area. |
| 9 | **Every exercise** | 35 exercises across pull, push, legs, glutes, core and holds. Each has its own posture check, depth/lockout rules and form checks (hip sag, knee cave, forward lean, swinging, elbow drift, arching, rushing the lowering…). |
| 10 | **Rep quality + counting modes** | Every rep gets a 0–100% form score with the reason it lost points. *Strict*: bad reps don't count. *Count all*: they count but are flagged for review, and give less credit to the muscles the fault takes off (a shallow squat heats the glutes half as much). |
| 11 | **Review** | Every set rep by rep: what went wrong, how to fix it, muscle credit lost, % engaged per muscle, 3D replay of any rep, and coach's notes (fix this first / switch to the easier version / ready for the harder one). |
| 12 | **Programs** | 10 guided programs in Strict Calisthenics, Strict Bodybuilding, HYROX, Glutes & Legs and Beginner & Fat Loss. Set-by-set with rest timers; auto-switches to an easier version when form keeps breaking down. |
| 13 | **Coach voice** | A natural, human-sounding voice by default: every line the coach says is pre-recorded with the open-source [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) TTS model (voices *Heart* and *Michael*). The clips play instantly and work offline, and anything not recorded falls back to the phone's voice. The same picker also offers the phone's own voices, plus speed, pitch and a hype / calm / counts-only personality. |
| 14 | **Set bar** | Drag a line onto the pull-up bar in the camera view, with an end handle on each side for a tilted phone. The chin-over-bar check then uses that line instead of estimating the bar from your hands. It's saved on the device, and "Use auto" goes back to estimating. |
| 8 | **Polish** | Installable PWA that works offline after one visit, keeps the screen awake while training, has a first-run guide, data export/reset, and a demo mode. |

### Form checks

| Fault | Detected when | Cue |
| --- | --- | --- |
| Chin | Elbows bent to the top but chin stays below the bar line | "Chin didn't clear the bar" |
| Half rep | Next pull starts without straightening the arms | "Half rep. Straighten your arms at the bottom" |
| Partial | Pull stops well short of the top | "Pull higher" |
| Kipping | Knees drive up (front view) or hips flex/swing (side view) | "No kipping. Keep it strict" |

If your face isn't visible, the counter falls back to elbow angle. If your legs are out of frame, the kipping check is skipped.

## Run it

```bash
npm start          # http://localhost:5173  (add ?sim for the virtual athlete, ?debug for live angles)
npm test           # unit tests (Node's built-in runner, no dependencies)
npm run smoke      # loads the real app in headless Chrome with a fake camera at phone size
```

Smoke-test options: `SMOKE_QUERY='?sim'` runs the virtual athlete, `SMOKE_WAIT='<js>'` waits for a condition, `SMOKE_EVAL='<js>'` prints a value, and `SMOKE_SCREENSHOT=out.png` saves a screenshot.

**Natural voice clips:** `public/voices/` holds one index (`<voice>.json`) and one clip pack (`<voice>.<hash>.bin`) per voice. `scripts/voice-lines.js` lists every line the coach can say by running the app's own speech code. Lines are split into short pieces at commas and sentence ends (`public/src/speech.js`), and `scripts/build-voices.js` records each piece with Kokoro. After changing anything the coach says, rebuild:

```bash
npm i --no-save kokoro-js @breezystack/lamejs
node scripts/build-voices.js            # both voices, ~45 min each on a laptop CPU; add --cache <dir> to reuse clips
```

`npm test` fails when a pack is missing a piece the coach can now say.

**Deploy:** `public/` is a static site. `vercel deploy --prod` uses `vercel.json`. Browsers only allow camera access over HTTPS. For LAN testing, put a self-signed `certs/key.pem` + `certs/cert.pem` in place and `npm start` will serve HTTPS on your network.

## How it works

```
camera ─▶ pose.js ─▶ features.js ─▶ pullup.js ─────────▶ events ─▶ workout.js ─▶ coach.js (voice + text)
          MediaPipe   elbow angle    state machine          │        fatigue.js     planner.js (next set, tomorrow)
                      chin vs bar    off→hang→up→top→down   │        storage.js (on-device history)
                      leg length                            ├──▶ recorder.js ─▶ ghost overlay, views/replay.js (3D)
                      hip angle                             └──▶ muscles.js ─▶ views/body.js (3D heat map)
                                                                  prediction.js ─▶ views/muscleup.js
```

- **`features.js`** reduces 33 landmarks to a few numbers. The bar line is extrapolated slightly beyond the wrists along the forearm. The chin is extrapolated from nose → mouth, since MediaPipe has no chin point.
- **`pullup.js`** is a pure, testable state machine. Thresholds live in `PULLUP_DEFAULTS`. Rep speed is shoulder rise in upper-arm lengths per second, so it doesn't depend on camera distance.
- **`fatigue.js` / `planner.js`** implement velocity-based training: velocity loss within a set, then next-set and next-session rules.
- **`muscles.js`** holds activation ballparks per exercise, accumulated as effort-weighted reps per muscle.
- **`prediction.js`** combines benchmark readiness with a least-squares fit of your best set per session.
- **`sim.js`** is a synthetic athlete that drives both the unit tests and the in-browser demo, so the whole pipeline is testable without a camera.

## Known limitations

- Thresholds were set from geometry and synthetic data and haven't been calibrated on real footage yet. Use **Analyze a video** with `?debug` to tune `PULLUP_DEFAULTS` and `features.js` constants.
- Only pull-ups are tracked so far. Push-ups and dips would fill in the heat map and feed the muscle-up dips score automatically.
- Muscle activations and muscle-up benchmarks are coaching ballparks, not medical or EMG-precise values.
- Talking back to the coach (voice commands) isn't built yet.
