// Music while you train (Nike Run Club style): your Spotify / Apple Music keeps playing
// in the background and the coach's voice gently lowers it while talking.
// - Audio session "transient": on iPhone (Safari 16.4+) the coach's voice ducks other
//   apps' music instead of stopping it, and the music comes back up afterwards.
// - A saved playlist link opens in Spotify or Apple Music with one tap.
import { esc, sheet, toast } from './ui.js';

const KEY = 'coach.music';
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
};

export function setupAudioSession() {
  try {
    if ('audioSession' in navigator) navigator.audioSession.type = 'transient';
  } catch {
    /* older browsers: the system decides */
  }
}

const APPS = {
  spotify: { name: 'Spotify', open: 'spotify:', web: 'https://open.spotify.com/' },
  apple: { name: 'Apple Music', open: 'music://', web: 'https://music.apple.com/' },
};

function appFor(url = '') {
  if (/spotify\.com|^spotify:/i.test(url)) return 'spotify';
  if (/music\.apple\.com|^music:/i.test(url)) return 'apple';
  return null;
}

export function openMusicSheet() {
  const m = load();
  const s = sheet(
    `<div class="music-sheet" style="display:grid;gap:12px">
      <h2>🎵 Your music</h2>
      <p class="muted">Start your playlist, then come back. It keeps playing while you train, and the coach's voice lowers it while talking.</p>
      ${m.url ? `<button class="primary big-btn" data-m="mine">▶ Play my ${esc(APPS[appFor(m.url)]?.name || '')} playlist</button>` : ''}
      <div class="music-apps"><button data-m="spotify">Open Spotify</button><button data-m="apple">Open Apple Music</button></div>
      <label class="muted small" style="display:grid;gap:6px">Save a playlist link (Share → Copy link in Spotify or Apple Music)
        <input type="url" placeholder="https://open.spotify.com/playlist/…" value="${esc(m.url || '')}" data-m="url"></label>
      <button class="big-btn" data-m="save">Save playlist</button>
    </div>`,
    { cls: 'music' },
  );
  s.body.addEventListener('click', (e) => {
    const a = e.target.closest('[data-m]')?.dataset.m;
    if (a === 'mine') location.href = m.url;
    if (a === 'spotify' || a === 'apple') location.href = APPS[a].open;
    if (a === 'save') {
      const url = s.body.querySelector('[data-m=url]').value.trim();
      if (url && !appFor(url)) return toast('Paste a Spotify or Apple Music link.');
      localStorage.setItem(KEY, JSON.stringify({ url }));
      toast(url ? '🎵 Playlist saved' : 'Playlist removed');
      s.close();
    }
  });
}
