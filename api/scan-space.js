// POST /api/scan-space: photo in, detected training equipment out.
import { handler, scanSpace } from './_lib/gym.js';

export default handler((body) => scanSpace(body));
