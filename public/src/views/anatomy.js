// Anatomical body chart (front and back) whose muscles light up with training
// heat. Plain SVG: crisp at any size, no model files, works offline.
//
// Shapes are drawn for the right half of the image (x ≥ 100) and mirrored.
import { MUSCLES, heatColor } from '../muscles.js';

const NS = 'http://www.w3.org/2000/svg';

const SILHOUETTE = `M100,50 C105,50 109,51 110,55 L111,67 C116,74 126,78 134,80
  C150,82 158,92 159,108 C162,125 164,140 164,152 C165,160 165,164 165,168
  C170,190 172,210 170,232 L168,240 C171,250 170,262 164,270 C159,273 155,266 156,256
  C156,250 156,244 156,240 C152,222 150,200 150,186 L149,170 C146,150 142,130 140,116
  L138,112 C136,135 134,150 131,170 C129,180 128,186 128,190 C129,200 133,210 136,222
  C140,235 141,250 140,262 C139,290 136,315 132,335 L131,348 C135,365 136,380 132,398
  C129,410 127,418 126,424 C130,430 131,436 122,437 L107,437 C104,432 106,426 108,422
  L108,410 C106,392 104,372 107,352 L108,340 C106,315 104,290 102,262 C101,256 100,252 100,250 Z`;

/** Muscle shapes per view: [muscle id, path]. */
const FRONT = [
  ['traps', 'M108,66 C116,72 126,77 133,80 C124,83 114,84 107,84 Z'],
  ['chest', 'M101,91 C112,87 128,86 137,90 C142,96 143,104 140,112 C134,122 120,127 108,126 C103,125 101,120 101,114 Z'],
  ['front_delts', 'M134,82 C146,82 154,89 156,100 C155,110 152,117 148,122 C145,112 141,102 136,92 Z'],
  ['side_delts', 'M150,86 C157,92 160,102 160,113 C158,118 155,121 151,123 C154,111 154,98 150,86 Z'],
  ['biceps', 'M143,124 C150,122 158,128 160,142 C162,154 160,163 156,168 C150,168 146,160 145,150 C144,142 143,132 143,124 Z'],
  ['forearms', 'M151,174 C158,172 166,180 168,196 C170,212 168,226 165,236 L158,238 C155,224 152,204 151,188 Z'],
  ['abs', 'M101.5,130 C107,129 113,129 118,131 C120,150 120,175 118,200 C116,218 110,232 104,240 L101.5,240 Z'],
  ['obliques', 'M121,133 C128,136 132,146 132,162 C131,180 129,196 127,210 C125,218 122,223 117,228 C120,206 122,180 121,133 Z'],
  ['hip_flexors', 'M113,231 C120,229 127,227 133,226 C130,237 124,246 117,253 C113,246 112,238 113,231 Z'],
  ['adductors', 'M102.5,260 C108,256 114,257 116,263 C114,282 112,300 110,317 C107,303 104,285 102.5,268 Z'],
  ['quads', 'M118,253 C128,245 137,248 139,263 C140,286 137,312 132,334 C128,342 122,344 116,342 C112,334 110,318 110,300 C110,280 112,263 118,253 Z'],
  ['calves', 'M109,356 C111,353 114,352 116,354 C116,372 115,388 113,402 C110,396 108,384 108,372 Z'],
  ['calves', 'M124,354 C129,356 132,364 131,376 C130,388 127,396 124,401 C124,386 124,370 124,354 Z'],
];

const BACK = [
  ['traps', 'M100,57 C106,64 114,70 134,80 C130,88 122,96 117,108 C111,124 105,140 100,152 Z'],
  ['rear_delts', 'M135,82 C147,82 155,89 157,101 C156,110 153,117 149,122 C145,111 140,100 135,91 Z'],
  ['side_delts', 'M150,86 C157,92 160,102 160,113 C158,118 155,121 151,123 C154,111 154,98 150,86 Z'],
  ['triceps', 'M144,120 C152,119 160,127 162,141 C164,154 162,164 157,170 C151,170 147,160 145,148 C144,138 143,128 144,120 Z'],
  ['forearms', 'M151,174 C158,172 166,180 168,196 C170,212 168,226 165,236 L158,238 C155,224 152,204 151,188 Z'],
  ['lats', 'M115,110 C125,108 134,112 139,117 C136,140 132,162 128,182 C124,196 116,206 104,214 C104,190 107,160 111,132 Z'],
  ['lower_back', 'M101.5,168 C106,170 109,174 111,180 C113,198 113,214 112,230 L101.5,232 Z'],
  ['glute_med', 'M123,212 C131,213 136,219 138,231 C138,240 135,246 129,248 C127,238 125,226 123,212 Z'],
  ['glutes', 'M101.5,234 C112,226 128,230 136,242 C141,256 138,272 128,280 C118,284 106,282 101.5,276 Z'],
  ['hamstrings', 'M104,287 C114,282 128,284 135,290 C136,310 133,330 128,342 L112,342 C108,326 105,306 104,287 Z'],
  ['calves', 'M110,350 C118,346 128,348 132,358 C135,372 132,388 126,398 C120,400 116,398 113,394 C109,380 108,364 110,350 Z'],
];

/** Non-muscle anatomy lines that make it read as a body. */
const DETAILS = {
  front: [
    'M104,86 C114,84 126,84 134,82', // collarbone
    'M106,124 C116,122 128,118 138,110', // lower pec line
    'M138,92 C143,100 146,110 147,120', // delt / pec groove
    'M151,132 C153,144 154,156 154,164', // biceps
    'M126,258 C123,282 122,308 123,334', 'M113,312 C118,322 121,332 119,342', // quad heads
    'M125,138 C127,142 128,146 129,148 M125,150 C127,154 128,158 129,160', // serratus
    'M102,152 C108,150 114,150 119,152', 'M102,174 C108,172 114,172 119,174', 'M103,196 C108,194 113,194 117,196', // ab rows
    'M112,342 C116,338 124,338 128,344 C128,352 122,356 118,355 C113,352 112,348 112,342', // kneecap
  ],
  back: [
    'M100,58 L100,236', // spine
    'M108,100 C118,98 126,104 128,116 C124,128 116,133 108,131', // shoulder blade
    'M104,282 C112,286 124,286 134,282', // glute fold
    'M114,344 C118,348 124,348 128,344', // back of the knee
    'M120,290 C120,306 120,324 120,340', // hamstring heads
    'M121,352 C121,366 121,380 120,392', // calf heads
    'M118,112 C126,116 133,120 138,124', // teres
    'M152,130 C154,142 155,154 154,164', // triceps
    'M106,150 C112,170 116,190 118,206', // lat edge
  ],
};

const css = (h) => `rgb(${heatColor(h).map((v) => Math.round(v * 255)).join(',')})`;

/** SVG markup for one view. `heat` is {muscle: 0..1}. */
export function anatomySvg(side = 'front', heat = {}, { id = side } = {}) {
  const shapes = side === 'back' ? BACK : FRONT;
  const muscle = ([m, d]) => {
    const h = heat[m] ?? 0;
    const glow = h > 0.55 ? ` filter="url(#glow-${id})"` : '';
    return `<path data-muscle="${m}" d="${d}" fill="${css(h)}"${glow}><title>${MUSCLES[m]?.label ?? m}</title></path>`;
  };
  const half = shapes.map(muscle).join('');
  const lines = DETAILS[side].map((d) => `<path d="${d}"/>`).join('');
  const face = side === 'front'
    ? '<path d="M93,36 Q96,34 99,36 M101,36 Q104,34 107,36 M97,46 Q100,48 103,46" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1"/>'
    : '<path d="M86,30 C90,16 110,16 114,30" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1.2"/>';
  return `<svg xmlns="${NS}" viewBox="0 0 200 440" class="anatomy ${side}" role="img" aria-label="Muscle map, ${side}">
  <defs>
    <linearGradient id="skin-${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#232a34"/><stop offset="1" stop-color="#141820"/>
    </linearGradient>
    <linearGradient id="sheen-${id}" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity="0.16"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.3"/>
    </linearGradient>
    <filter id="glow-${id}" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <ellipse cx="100" cy="30" rx="18" ry="23" fill="url(#skin-${id})"/>
  ${face}
  <g class="half"><path d="${SILHOUETTE}" fill="url(#skin-${id})"/>
    <g class="muscles" stroke="rgba(0,0,0,0.45)" stroke-width="0.8" stroke-linejoin="round">${half}</g>
    <g fill="url(#sheen-${id})" pointer-events="none">${shapes.map(([, d]) => `<path d="${d}"/>`).join('')}</g>
    <g fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="0.9" stroke-linecap="round" pointer-events="none">${lines}</g>
  </g>
  <g class="half" transform="matrix(-1 0 0 1 200 0)"><path d="${SILHOUETTE}" fill="url(#skin-${id})"/>
    <g class="muscles" stroke="rgba(0,0,0,0.45)" stroke-width="0.8" stroke-linejoin="round">${half}</g>
    <g fill="url(#sheen-${id})" pointer-events="none">${shapes.map(([, d]) => `<path d="${d}"/>`).join('')}</g>
    <g fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="0.9" stroke-linecap="round" pointer-events="none">${lines}</g>
  </g>
</svg>`;
}

let uid = 0;

/**
 * Mounts front and/or back views into `container`.
 * Returns {setHeat(heat), svgs, onPick(fn), toImage(width) → Promise<HTMLImageElement>}.
 */
export function mountAnatomy(container, { heat = {}, sides = ['front', 'back'] } = {}) {
  const prefix = `a${++uid}`;
  const wrap = document.createElement('div');
  wrap.className = `anatomy-wrap n${sides.length}`;
  wrap.innerHTML = sides
    .map((s) => `<figure>${anatomySvg(s, heat, { id: `${prefix}-${s}` })}${sides.length > 1 ? `<figcaption>${s === 'front' ? 'Front' : 'Back'}</figcaption>` : ''}</figure>`)
    .join('');
  container.replaceChildren(wrap);
  let current = heat;
  let pick = null;
  wrap.addEventListener('click', (e) => {
    const m = e.target.closest?.('[data-muscle]')?.dataset.muscle;
    if (m && pick) pick(m, current[m] ?? 0);
  });

  return {
    el: wrap,
    get svgs() {
      return [...wrap.querySelectorAll('svg')];
    },
    setHeat(h) {
      current = h;
      for (const svg of wrap.querySelectorAll('svg')) {
        const id = svg.querySelector('filter').id;
        for (const p of svg.querySelectorAll('[data-muscle]')) {
          const v = h[p.dataset.muscle] ?? 0;
          p.setAttribute('fill', css(v));
          if (v > 0.55) p.setAttribute('filter', `url(#${id})`);
          else p.removeAttribute('filter');
        }
      }
    },
    onPick(fn) {
      pick = fn;
    },
    /** Each view as an <img>, for compositing a share image. */
    images() {
      return Promise.all(
        [...wrap.querySelectorAll('svg')].map(
          (svg) =>
            new Promise((resolve, reject) => {
              const img = new Image();
              img.onload = () => resolve(img);
              img.onerror = reject;
              img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
            }),
        ),
      );
    },
    dispose() {
      container.replaceChildren();
    },
  };
}
