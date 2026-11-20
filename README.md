# AI Calisthenics Coach

A phone-camera personal trainer that runs in the browser. Prop your phone up, hang from a bar, and it tracks your body, counts your pull-ups, calls out bad reps, and coaches you out loud.

Pose detection runs on-device with [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker). Your video never leaves the phone. There's no build step and no dependencies.

## Status

| Step | Feature | State |
| --- | --- | --- |
| 1 | Camera + pose detection with skeleton overlay | ✅ |
| 2 | Pull-up rep counter | ✅ |
| 3 | Form checks + voice feedback | ✅ |
| 4 | Rep speed / fatigue tracking, adaptive sets | — |
| 5 | Ghost rep overlay + 3D replay | — |
| 6 | Muscle heat map | — |
| 7 | Muscle-up prediction | — |

### Form checks

A rep is judged the moment your chin clears the bar. Faults turn it into a **no rep**, with a spoken cue and the offending joints flashed red:

| Fault | Detected when | Cue |
| --- | --- | --- |
| Chin | Elbows bent to the top but chin stays below the bar line | "Chin didn't clear the bar" |
| Half rep | You start the next pull without straightening your arms | "Half rep. Straighten your arms at the bottom" |
| Partial | Pull stops well short of the top | "Pull higher" |
| Kipping | Knees drive up (front view) or hips flex/swing (side view) | "No kipping. Keep it strict" |

If your face isn't visible, the counter falls back to elbow angle alone. If your legs are out of frame, the kipping check is skipped.

## Run it

```bash
npm start          # http://localhost:5173
```

Open it, tap **Start camera**, and allow camera access. You can also tap **Analyze a video** to run it on a recorded set. Add `?debug` to the URL to see the live elbow angle and state.

### On your phone

Browsers only allow camera access over HTTPS. You have two options:

- **Deploy it** (recommended): `public/` is a static site. `vercel.json` is set up, so `vercel deploy --prod` publishes it. GitHub Pages, Netlify, and Cloudflare Pages work too.
- **Local network**: create a self-signed cert, and the dev server switches to HTTPS on all interfaces and prints your LAN address:
  ```bash
  mkdir certs && openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
    -keyout certs/key.pem -out certs/cert.pem -subj "/CN=coach"
  npm start
  ```
  Your phone will warn about the certificate. Accept it to continue.

**Camera placement:** put the phone 2–3 m in front of the bar, angled up, so the bar, your face, and ideally your legs are all in frame.

## Tests

```bash
npm test           # unit tests (Node's built-in runner)
npm run smoke      # loads the real app in headless Chrome with a fake camera
```

The unit tests drive the rep counter with synthetic feature streams and with synthetic MediaPipe landmark skeletons (`test/pose-fixtures.js`). That covers clean reps, each fault, jitter, tracking dropouts, and set start/end. The smoke test checks that the model downloads, the camera starts, and frames get processed in a phone-sized viewport without errors. Set `SMOKE_SCREENSHOT=out.png` to save a screenshot.

## How it works

```
camera ─▶ pose.js (MediaPipe) ─▶ features.js ─▶ pullup.js (state machine) ─▶ events ─▶ coach.js (voice + text)
                                  elbow angle      off → hang → up → top → down        app.js (HUD, overlay)
                                  chin vs bar
                                  leg length / hip angle
```

- **`features.js`** reduces 33 landmarks to a few numbers. The bar line is estimated slightly beyond the wrists along the forearm. The chin is extrapolated from nose → mouth, since MediaPipe has no chin point.
- **`pullup.js`** is a pure, testable state machine over the smoothed elbow angle. Thresholds live in `PULLUP_DEFAULTS`.
- **`coach.js`** maps events to spoken and on-screen cues. Speech never queues up behind the action: stale lines are dropped.

## Known limitations / next tuning

- Thresholds were set from geometry and synthetic data and haven't been calibrated on real footage yet. Expect to tune `topAngle`, `bottomAngle`, `kipTuck`, and the chin/bar extrapolation once real sets are recorded (use **Analyze a video** with `?debug`).
- The chin estimate is approximate. If it misjudges you, adjust `CHIN_EXTENSION` / `HAND_EXTENSION` in `features.js`.
- Talking back to the coach (voice commands) is part of the "Live Voice Coach" idea but isn't built yet.
- On iOS, speech only works after a tap, so the Start button unlocks it.
