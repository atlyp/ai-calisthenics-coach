// "Set bar": drag a line onto the pull-up bar in the camera view.
// The line has a handle at each end, so it can follow a bar that looks tilted
// because the phone isn't level. Positions are saved in video coordinates
// ({y0, y1}: bar height at the frame's left and right edge, 0 = top, 1 = bottom),
// so they stay right whatever the screen size and with the mirrored front camera.

/** Where a `w`×`h` frame is drawn inside `box` with object-fit: contain. */
export function containRect(box, w, h) {
  if (!w || !h) return { left: box.left, top: box.top, width: box.width, height: box.height };
  const scale = Math.min(box.width / w, box.height / h);
  const width = w * scale, height = h * scale;
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height };
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * Opens the picker over `stage`. Resolves with {y0, y1}, 'auto' (go back to
 * estimating from the hands) or null (cancelled).
 *   frameSize() -> {w, h}   size of the video frame being shown
 *   mirrored()  -> boolean  front camera is shown mirrored
 *   initial                 {y0, y1} to start from
 */
export function pickBar(stage, { frameSize, mirrored, initial, hasManual }) {
  return new Promise((resolve) => {
    // Screen-space bar: heights at the left and right screen edge of the picture.
    let left = mirrored() ? initial.y1 : initial.y0;
    let right = mirrored() ? initial.y0 : initial.y1;

    const root = document.createElement('div');
    root.className = 'bar-picker';
    root.innerHTML = `
      <div class="bar-picker-help">
        <strong>Line up the bar</strong>
        <span>Drag the line onto the bar. Drag the end circles if the bar looks tilted.</span>
      </div>
      <svg class="bar-picker-svg" aria-hidden="true">
        <line class="bar-line-hit" />
        <line class="bar-line" />
        <circle class="bar-end" data-end="left" r="16" />
        <circle class="bar-end" data-end="right" r="16" />
      </svg>
      <div class="bar-picker-actions">
        <button type="button" data-act="auto">${hasManual ? 'Use auto' : 'Auto'}</button>
        <button type="button" data-act="cancel">Cancel</button>
        <button type="button" class="primary" data-act="save">Save bar</button>
      </div>`;
    stage.append(root);
    const svg = root.querySelector('svg');
    const lines = root.querySelectorAll('line');
    const [endL, endR] = root.querySelectorAll('.bar-end');

    const rect = () => {
      const box = stage.getBoundingClientRect();
      const { w, h } = frameSize();
      return { box, pic: containRect(box, w, h) };
    };

    function draw() {
      const { box, pic } = rect();
      svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
      const x1 = pic.left - box.left + 18, x2 = pic.left - box.left + pic.width - 18;
      const y1 = pic.top - box.top + left * pic.height, y2 = pic.top - box.top + right * pic.height;
      for (const l of lines) Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => l.setAttribute(k, v));
      endL.setAttribute('cx', x1);
      endL.setAttribute('cy', y1);
      endR.setAttribute('cx', x2);
      endR.setAttribute('cy', y2);
    }

    // ---- Dragging: an end circle moves that end, anywhere else moves the whole line.
    let drag = null;
    const toY = (clientY) => {
      const { pic } = rect();
      return clamp01((clientY - pic.top) / pic.height);
    };
    svg.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      svg.setPointerCapture(e.pointerId);
      const end = e.target.dataset?.end;
      const y = toY(e.clientY);
      if (end) drag = { end };
      else {
        // Tap away from the line: jump there first, then drag.
        const mid = (left + right) / 2;
        const { pic } = rect();
        if (Math.abs(y - mid) * pic.height > 30) {
          left += y - mid;
          right += y - mid;
        }
        drag = { end: 'both', last: y };
      }
      move(e);
    });
    function move(e) {
      if (!drag) return;
      const y = toY(e.clientY);
      if (drag.end === 'left') left = y;
      else if (drag.end === 'right') right = y;
      else {
        const d = y - drag.last;
        drag.last = y;
        // Keep the tilt while moving, and stop at the edges.
        const lo = -Math.min(left, right), hi = 1 - Math.max(left, right);
        const dd = Math.min(hi, Math.max(lo, d));
        left += dd;
        right += dd;
      }
      left = clamp01(left);
      right = clamp01(right);
      draw();
    }
    svg.addEventListener('pointermove', move);
    const endDrag = () => (drag = null);
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);

    // Arrow keys nudge the line (keyboard / accessibility).
    const onKey = (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        const d = e.key === 'ArrowUp' ? -0.005 : 0.005;
        left = clamp01(left + d);
        right = clamp01(right + d);
        draw();
        e.preventDefault();
      } else if (e.key === 'Escape') finish(null);
      else if (e.key === 'Enter') finish('save');
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', draw);

    function finish(result) {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', draw);
      root.remove();
      if (result === 'save') {
        const m = mirrored();
        const round = (v) => Math.round(v * 1000) / 1000;
        resolve({ y0: round(m ? right : left), y1: round(m ? left : right) });
      } else resolve(result);
    }
    root.querySelector('.bar-picker-actions').addEventListener('click', (e) => {
      const act = e.target.closest('button')?.dataset.act;
      if (act === 'save') finish('save');
      else if (act === 'auto') finish('auto');
      else if (act === 'cancel') finish(null);
    });

    draw();
  });
}
