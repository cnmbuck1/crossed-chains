// Crossed Chains brand art built on the Cnmbuck Orb kit (the kit files in this folder are unchanged copies).
import { drawOrbIcon } from './cnmbuck-orb';
import { drawOrbWordmark } from './orb-wordmark';

const WORD_FONT = (fs: number) => `800 ${fs}px -apple-system, "Helvetica Neue", Arial, sans-serif`;

/** Width drawOrbWordmark will use for before + Orb + after at font size fs (mirrors its spacing). */
function wordmarkWidth(g: CanvasRenderingContext2D, before: string, after: string, fs: number) {
  g.save();
  g.font = WORD_FONT(fs);
  const spacing = fs * 0.12;
  const measure = (s: string) => [...s].reduce((w, ch) => w + g.measureText(ch).width + spacing, 0);
  const w = measure(before) + fs * 1.5 * 0.8 + measure(after) - spacing;
  g.restore();
  return w;
}

/** CR(O)SSED CHAINS centred in a w×h area, as wide as `fill` of the width allows. */
export function drawCrossedChainsWordmark(g: CanvasRenderingContext2D, cx: number, cy: number, maxW: number) {
  const fs = (100 * maxW) / wordmarkWidth(g, 'CR', 'SSED CHAINS', 100);
  drawOrbWordmark(g, 'CR', 'SSED CHAINS', cx, cy, fs);
}

/** Launch screen: Gravitor's dark field and glow, with the Crossed Chains wordmark. */
export function drawLaunch(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#05070d';
  g.fillRect(0, 0, w, h);
  const r = Math.max(w, h) * 0.35;
  const glow = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r);
  glow.addColorStop(0, 'rgba(10,30,80,0.9)');
  glow.addColorStop(1, 'rgba(5,7,13,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  drawCrossedChainsWordmark(g, w / 2, h / 2, Math.min(w * 0.84, h * 1.6));
}

/** App icon: two chains crossing, with the Orb as the shared tile where they meet. Opaque, square. */
export function drawAppIcon(g: CanvasRenderingContext2D, size: number) {
  g.fillStyle = '#05070d';
  g.fillRect(0, 0, size, size);
  const glow = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.6);
  glow.addColorStop(0, 'rgba(10,30,80,0.95)');
  glow.addColorStop(1, 'rgba(5,7,13,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, size, size);

  // The two chains: cream rules with arrowheads, reading left→right and top→bottom.
  const c = size / 2;
  const lw = size * 0.05;
  const a = size * 0.1; // start inset
  const b = size * 0.9; // arrow tip
  const head = size * 0.075;
  g.strokeStyle = '#f5f0e6';
  g.fillStyle = '#f5f0e6';
  g.lineWidth = lw;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(a, c); g.lineTo(b - head, c); g.stroke();
  g.beginPath(); g.moveTo(c, a); g.lineTo(c, b - head); g.stroke();
  g.beginPath(); g.moveTo(b, c); g.lineTo(b - head * 1.3, c - head); g.lineTo(b - head * 1.3, c + head); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(c, b); g.lineTo(c - head, b - head * 1.3); g.lineTo(c + head, b - head * 1.3); g.closePath(); g.fill();

  const orb = size * 0.7;
  drawOrbIcon(g, orb, c - orb / 2, c - orb / 2);
}

export function canvasOf(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = Math.round(w);
  cv.height = Math.round(h);
  return { cv, g: cv.getContext('2d')! };
}

/** Small flat Orb for the header, crisp at the device's pixel ratio. */
export function orbCanvas(cssPx: number) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const { cv, g } = canvasOf(cssPx * dpr, cssPx * dpr);
  drawOrbIcon(g, cssPx * dpr, 0, 0);
  cv.style.width = cv.style.height = `${cssPx}px`;
  return cv;
}
