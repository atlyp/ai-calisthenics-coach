// "Muscles" sheet: anatomical heat map (front + back) over a period, what
// you're skipping, and a shareable image.
import { MUSCLES, periodHeat, gapAdvice, heatCss } from '../muscles.js';
import { el } from './plan.js';
import { isoDate } from '../storage.js';
import { mountAnatomy } from './anatomy.js';

const PERIODS = { today: [1, 'Today'], week: [7, 'This week'], month: [28, 'Last 4 weeks'] };

export class MusclesSheet {
  constructor(root, store) {
    this.root = root;
    this.store = store;
    this.period = 'week';
    this.view = null;
  }

  data() {
    const [days] = PERIODS[this.period];
    return periodHeat(this.store.data.sessions, isoDate(), days);
  }

  async open() {
    const viewBox = el('div', { class: 'body-view' });
    const tabs = el(
      'div',
      { class: 'pill-row tabs' },
      Object.entries(PERIODS).map(([k, [, label]]) => {
        const b = el('button', { class: k === this.period ? 'active' : '' }, label);
        b.addEventListener('click', () => {
          this.period = k;
          tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
          this.refresh();
        });
        return b;
      }),
    );
    this.picked = el('p', { class: 'picked muted' }, 'Tap a muscle to see how much it worked.');
    const share = el('button', { class: 'primary' }, 'Share image');
    share.addEventListener('click', () => this.share().catch((e) => e?.name !== 'AbortError' && console.error(e)));

    this.listBox = el('div');
    this.root.replaceChildren(
      tabs,
      viewBox,
      this.picked,
      el('div', { class: 'legend' }, el('span', {}, 'Rested'), el('i'), el('span', {}, 'Worked hard')),
      el('div', { class: 'pill-row' }, share),
      this.listBox,
    );
    this.view = mountAnatomy(viewBox, { heat: this.data().heat });
    this.view.onPick((m, h) => {
      this.picked.textContent = `${MUSCLES[m]?.label ?? m}: ${Math.round(h * 100)}% of a full week's work`;
    });
    this.refresh();
  }

  refresh() {
    const d = this.data();
    this.view?.setHeat(d.heat);
    const rows = d.top.map((m) =>
      el(
        'div',
        { class: 'bar-row' },
        el('span', {}, MUSCLES[m].label),
        el('span', { class: 'bar' }, el('i', { style: `width:${Math.round(d.heat[m] * 100)}%;background:${heatCss(d.heat[m])}` })),
        el('span', { class: 'muted' }, `${Math.round(d.heat[m] * 100)}%`),
      ),
    );
    const advice = gapAdvice(d.skipping);
    this.listBox.replaceChildren(
      el('h3', {}, 'Worked'),
      rows.length ? el('div', { class: 'card' }, rows) : el('div', { class: 'card' }, el('p', {}, 'No training logged in this period yet.')),
      advice ? el('h3', {}, 'Skipping') : null,
      advice ? el('div', { class: 'card' }, el('p', {}, advice)) : null,
      el('p', { class: 'muted small' }, "100% = a full week of hard work for that muscle (scaled to the period). Reps with bad form give less credit to the muscles the fault takes off."),
    );
  }

  /** Composes a 1080×1350 image (front + back + top muscles) and shares or downloads it. */
  async share() {
    const d = this.data();
    const c = document.createElement('canvas');
    c.width = 1080;
    c.height = 1350;
    const g = c.getContext('2d');
    g.fillStyle = '#0b0d10';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#f2f4f7';
    g.font = '700 64px system-ui, sans-serif';
    g.fillText('Muscles trained', 70, 120);
    g.fillStyle = '#9aa4b2';
    g.font = '40px system-ui, sans-serif';
    g.fillText(PERIODS[this.period][1], 70, 180);
    const imgs = await this.view.images();
    const h = 880, w = (h * 200) / 440;
    imgs.forEach((img, i) => g.drawImage(img, c.width / 2 - w - 20 + i * (w + 40), 210, w, h));
    g.font = '600 40px system-ui, sans-serif';
    d.top.slice(0, 3).forEach((m, i) => {
      g.fillStyle = heatCss(d.heat[m]);
      g.fillText(`${MUSCLES[m].label} ${Math.round(d.heat[m] * 100)}%`, 70, 1160 + i * 56);
    });
    g.fillStyle = '#3ee6a8';
    g.font = '600 34px system-ui, sans-serif';
    g.fillText('AI Calisthenics Coach', 70, 1320);

    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const file = new File([blob], 'muscle-heat-map.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: 'My muscle heat map' });
    } else {
      const a = el('a', { href: URL.createObjectURL(blob), download: file.name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    return blob;
  }

  close() {
    this.view?.dispose();
    this.view = null;
  }
}
