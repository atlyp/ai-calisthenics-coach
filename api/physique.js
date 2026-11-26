// POST /api/physique: Dream Physique analysis (photos + intake in, plan out). Nothing is stored.
import { handler } from './_lib/gym.js';
import { analyzePhysique } from './_lib/physique.js';

export default handler((body) => analyzePhysique(body));
