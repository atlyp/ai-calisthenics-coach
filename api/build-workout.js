// POST /api/build-workout: confirmed equipment + time + level in, workout out.
import { handler, buildWorkout } from './_lib/gym.js';

export default handler((body) => buildWorkout(body));
