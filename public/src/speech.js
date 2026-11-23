// Splits what the coach says into short pieces ("3", "nice", "pull higher") that
// match the pre-recorded natural-voice clips (public/voices/, built by
// scripts/build-voices.js). Any line made only of recorded pieces plays in the
// natural voice instantly and offline; anything else falls back to the
// phone's built-in voice.

/** Pause after a piece, in seconds, by the punctuation that ended it. */
const PAUSE = { ',': 0.12, '.': 0.22, '!': 0.22, '?': 0.22, '': 0 };

/** Lookup key for a piece: lower case, no punctuation, single spaces. */
export function clipKey(piece) {
  return piece
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/(?<=\d)\.(?=\d)/g, 'point')
    .replace(/[^a-z0-9'%× ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * "3, nice. Hips up!" -> [{text: '3,', key: '3', pause: 0.12}, {text: 'nice.', ...}, {text: 'Hips up!', ...}]
 * `text` keeps its punctuation so the recording gets the right intonation.
 */
export function segments(line) {
  const out = [];
  // A "." between digits (1.5 km) doesn't end a piece.
  const re = /(?:[^,.!?]|(?<=\d)\.(?=\d))+(?:[.!?]+|,|$)/g;
  for (const m of String(line ?? '').matchAll(re)) {
    const text = m[0].trim();
    const key = clipKey(text);
    if (!key) {
      // Stray punctuation (". End the set"): lengthen the previous pause instead.
      if (out.length) out.at(-1).pause = Math.max(out.at(-1).pause, PAUSE['.']);
      continue;
    }
    const end = text.match(/[,.!?]+$/)?.[0]?.slice(-1) ?? '';
    out.push({ text, key, pause: PAUSE[end] ?? 0.2 });
  }
  return out;
}

/** How a piece should be read aloud by the TTS model (build time only). */
export function spokenText(text) {
  return text
    .replace(/(\d+) × (\d+) s\b/g, '$1 sets of $2 seconds')
    .replace(/(\d+) × /g, '$1 sets of ')
    .replace(/(\d+) s\b/g, '$1 seconds')
    .replace(/(\d+) km\b/g, (_, n) => `${n} kilometer${n === '1' ? '' : 's'}`)
    .replace(/(\d+) m\b/g, '$1 meters')
    .replace(/(\d+)%/g, '$1 percent');
}

/** Text for the phone's built-in voice: iPhone reads "reps" as "representatives". */
export function phoneText(text) {
  return spokenText(text)
    .replace(/\b([Rr])eps\b/g, '$1epetitions')
    .replace(/\b([Rr])ep\b/g, '$1epetition');
}
