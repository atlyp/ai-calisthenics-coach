import { SKELETON } from './landmarks.js';
import { isVisible } from './geometry.js';

/** Draws the tracked skeleton onto a canvas sized to the video frame. */
export function drawPose(ctx, landmarks, { color = '#3ee6a8', jointColor = '#ffffff', highlight = [], alpha = 1 } = {}) {
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.globalAlpha = alpha;
  const scale = Math.max(2, Math.min(w, h) / 160);
  ctx.lineCap = 'round';
  ctx.lineWidth = scale * 1.5;
  ctx.strokeStyle = color;
  for (const [i, j] of SKELETON) {
    const a = landmarks[i], b = landmarks[j];
    if (!isVisible(a) || !isVisible(b)) continue;
    ctx.beginPath();
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
    ctx.stroke();
  }
  for (const i of new Set(SKELETON.flat())) {
    const p = landmarks[i];
    if (!isVisible(p)) continue;
    ctx.beginPath();
    ctx.fillStyle = highlight.includes(i) ? '#ff5d5d' : jointColor;
    ctx.arc(p.x * w, p.y * h, scale * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The bar the user marked ({y0, y1} = height at the left / right edge of the frame). */
export function drawBar(ctx, bar, { color = 'rgba(255,255,255,0.7)' } = {}) {
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(3, Math.min(w, h) / 160);
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, bar.y0 * h);
  ctx.lineTo(w, bar.y1 * h);
  ctx.stroke();
  ctx.restore();
}

/** Horizontal dashed guide line at normalized height y (e.g. the bar). */
export function drawGuide(ctx, y, { color = 'rgba(255,255,255,0.6)' } = {}) {
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = Math.max(2, Math.min(w, h) / 250);
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, y * h);
  ctx.lineTo(w, y * h);
  ctx.stroke();
  ctx.restore();
}
