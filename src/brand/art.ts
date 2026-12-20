// Wordlock brand art. The wordmark and launch screen don't use the Cnmbuck Orb: Chris keeps the Orb for
// a different line of games (2026-12-19). The app icon below still does until its replacement is chosen.
import { drawOrbIcon } from './cnmbuck-orb';

const WORD_FONT = (fs: number) => `800 ${fs}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
const BEFORE = 'WORDL', AFTER = 'CK';
/** The padlock that stands in for the second O, as a share of the font size. */
const LOCK_W = 0.74;

function layout(g: CanvasRenderingContext2D, fs: number) {
  g.font = WORD_FONT(fs);
  const spacing = fs * 0.12;
  const measure = (s: string) => [...s].reduce((w, ch) => w + g.measureText(ch).width + spacing, 0);
  return { spacing, measure, total: measure(BEFORE) + fs * LOCK_W + spacing + measure(AFTER) - spacing };
}

/** A gold padlock centred on (cx, cy), sized to sit in a line of capitals at font size fs. */
function drawLock(g: CanvasRenderingContext2D, cx: number, cy: number, fs: number) {
  const bw = fs * LOCK_W, bh = fs * 0.56, r = fs * 0.11;
  const top = cy - fs * 0.06; // body top; the shackle rises above it to cap height
  const x = cx - bw / 2;
  // Shackle
  g.lineWidth = fs * 0.12;
  g.lineCap = 'round';
  g.strokeStyle = '#ffd98a';
  g.beginPath();
  const sr = bw * 0.3;
  g.moveTo(cx - sr, top + fs * 0.02);
  g.lineTo(cx - sr, top - fs * 0.17);
  g.arc(cx, top - fs * 0.17, sr, Math.PI, 0);
  g.lineTo(cx + sr, top + fs * 0.02);
  g.stroke();
  // Body
  const grad = g.createLinearGradient(0, top, 0, top + bh);
  grad.addColorStop(0, '#ffe39a');
  grad.addColorStop(1, '#ffb23e');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(x + r, top);
  g.arcTo(x + bw, top, x + bw, top + bh, r);
  g.arcTo(x + bw, top + bh, x, top + bh, r);
  g.arcTo(x, top + bh, x, top, r);
  g.arcTo(x, top, x + bw, top, r);
  g.closePath();
  g.fill();
  // Keyhole
  g.fillStyle = '#3a2600';
  g.beginPath();
  g.arc(cx, top + bh * 0.42, fs * 0.075, 0, Math.PI * 2);
  g.fill();
  g.fillRect(cx - fs * 0.03, top + bh * 0.42, fs * 0.06, bh * 0.36);
}

/** WORDL🔒CK: white capitals with a soft indigo glow and a gold padlock as the second O, centred at (cx, cy), maxW wide. */
export function drawGameWordmark(g: CanvasRenderingContext2D, cx: number, cy: number, maxW: number) {
  g.save();
  const fs = (100 * maxW) / layout(g, 100).total;
  const { spacing, total } = layout(g, fs);
  g.textBaseline = 'middle';
  let x = cx - total / 2;
  const text = (s: string) => {
    for (const ch of s) {
      g.shadowColor = '#7a7cff'; g.shadowBlur = fs * 0.35;
      g.fillStyle = '#f2f3ff'; g.fillText(ch, x, cy);
      g.shadowBlur = 0;
      x += g.measureText(ch).width + spacing;
    }
  };
  text(BEFORE);
  g.save();
  g.shadowColor = 'rgba(255, 200, 90, 0.7)'; g.shadowBlur = fs * 0.3;
  drawLock(g, x + (fs * LOCK_W) / 2, cy, fs);
  g.restore();
  x += fs * LOCK_W + spacing;
  text(AFTER);
  g.restore();
}

/** Launch screen: the game's night indigo field with a soft glow and the Wordlock wordmark. */
export function drawLaunch(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = '#0d0f2b';
  g.fillRect(0, 0, w, h);
  const r = Math.max(w, h) * 0.35;
  const glow = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r);
  glow.addColorStop(0, 'rgba(98,92,230,0.55)');
  glow.addColorStop(1, 'rgba(13,15,43,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  drawGameWordmark(g, w / 2, h / 2, Math.min(w * 0.7, h * 1.6));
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
