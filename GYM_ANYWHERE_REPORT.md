# Gym Anywhere: report

> "You already have a gym. You just can't see it yet."

You take a photo of wherever you are. Claude finds what you can train on, you confirm the list, and you get a workout that uses only what's there. Exercises the camera can count hand off to the existing rep counter and form checker.

## What was built

| Step | What | Where |
| --- | --- | --- |
| 1 Capture | "Gym Anywhere" tile → live back-camera preview with a big shutter, an "Upload photo" fallback (also used when camera permission is denied), photo review with "Use this photo" / "Retake" | `public/src/views/gym.js` (`capture`, `review`) |
| 2 Detection | `POST /api/scan-space` sends the photo to Claude with the spec's system prompt, a Zod schema that enforces the spec's JSON shape, validation, one retry, a friendly error, and "open floor" always added | `api/scan-space.js`, `api/_lib/gym.js` |
| 3 Confirm | Tappable chips such as "horizontal bar (overhead)". Items that may not be load-bearing show ⚠️ and start unselected. Add missing items from a preset list. The safety line, 10/20/30/45 min, and the level (remembered) | `gym.js` (`confirm`) |
| 4 Generator | `POST /api/build-workout` uses the spec's system prompt and schema. Exercises with unlisted equipment are dropped. `rep_counter_supported` is set by the app (true only when the camera counter really tracks the exercise), and `exercise_id` is attached | `api/build-workout.js`, `api/_lib/gym.js`, `public/src/gym/match.js` |
| 5 Workout | Title, time, block cards, sets × reps, rest, cue, Easier/Harder toggles, Start (a guided set-by-set run with rest timers, camera hand-off or a Done button) and Regenerate (same equipment) | `gym.js` (`showWorkout`), `public/src/runner.js` |
| 6 Polish | Rotating loading lines ("Scouting your gym…"), offline check, API and network errors with retry, dark/blurry photo warning, floor workout fallback, large tap targets | `gym.js`, `api/_lib/gym.js` |
| 7 Tests | 11 endpoint tests with a fake Claude client (park, bedroom and empty room scans, JSON retry, refusal, empty-equipment fallback, equipment check, no-key 503, handler). There's also a mocked end-to-end browser run of the whole flow | `test/gym.test.js`, `scripts/gym-e2e.js` |

Privacy: the photo is shrunk in the browser (≤1568 px, JPEG), sent once and then discarded. Nothing is saved on the server, in local storage or in logs.

## How to run it

```bash
npm install
npm test                                   # all unit tests, including test/gym.test.js
SMOKE_QUERY='?sim' SMOKE_EVAL="$(cat scripts/gym-e2e.js)" npm run smoke   # full flow in a real browser, AI mocked
vercel dev                                 # runs the site + /api functions locally (needs .env with the key)
```

## Setting the API key

The key lives only on the server, in `ANTHROPIC_API_KEY`:

```bash
vercel env add ANTHROPIC_API_KEY production   # and/or preview
vercel deploy --prod
```

For local use, copy `.env.example` to `.env` and fill it in (`.env` is git-ignored). Without a key, both endpoints return a clear 503: "Gym Anywhere isn't switched on yet".

The model is set in one constant: `MODEL` in `api/_lib/gym.js` (currently `claude-opus-5-5`).

## Known issues

- **No live AI run yet.** There is no API key on the project, so real photos haven't been scanned. The endpoints are verified with a fake client, and the deployed preview responds correctly (the no-key 503). The first real run should use a park photo, a bedroom photo and an empty-room photo.
- Equipment matching between scan and workout is by name, so a creatively renamed item can be dropped. The retry and the floor fallback stop that from producing an empty workout.
- The dark/blurry thresholds are rough guesses. They only warn and never block.
- Opening Gym Anywhere turns off the training camera, because phones generally allow one camera at a time. You tap Start again to train.

## What I'd improve next

1. Run the three real test photos once the key is set, and tune the prompts on the results.
2. Turn on the server-side refusal fallback, and add per-IP rate limiting on the endpoints to cap costs.
3. Save generated workouts (as text, never the photo) so a favourite spot can be re-run.
4. Let the generator know the user's history (weak muscles from the heat map, progression levels from Programs).
5. Step-ups, box jumps and similar moves can't be tracked by the camera yet. Adding them to the exercise library would mark more steps "camera counts this".
