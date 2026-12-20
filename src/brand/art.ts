// Wordlock brand art. Nothing here uses the Cnmbuck Orb: Chris keeps the Orb for
// a different line of games (2026-12-19). The app icon is the crossing padlock Chris chose (2026-12-20).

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

/** App icon: a gold padlock whose body is a plus of word tiles, two chains crossing at a gold keyhole tile. Opaque, square, no Orb. */
export function drawAppIcon(g: CanvasRenderingContext2D, size: number) {
  g.save();
  g.scale(size / 1024, size / 1024);
  // Night indigo field with a lavender glow in the corner
  const bg = g.createRadialGradient(512, 0, 0, 512, 0, 1126);
  bg.addColorStop(0, '#5a55d8'); bg.addColorStop(0.55, '#1f2160'); bg.addColorStop(1, '#0d0f2b');
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 1024);
  const glow = g.createRadialGradient(819, 1024, 0, 819, 1024, 614);
  glow.addColorStop(0, 'rgba(150,87,214,0.35)'); glow.addColorStop(1, 'rgba(150,87,214,0)');
  g.fillStyle = glow; g.fillRect(0, 0, 1024, 1024);

  // Shackle
  const t = 200, gap = 18, s = t + gap, cx = 512, cy = 600, r = s, top = 180, bot = cy - t / 2 + 40;
  const shackle = (dy: number) => {
    g.beginPath(); g.moveTo(cx - r, bot + dy); g.lineTo(cx - r, top + r + dy);
    g.arc(cx, top + r + dy, r, Math.PI, 0); g.lineTo(cx + r, bot + dy);
  };
  g.lineCap = 'round';
  g.strokeStyle = '#9a6a12'; g.lineWidth = 88; shackle(10); g.stroke();
  const gold = g.createLinearGradient(0, top - 40, 0, bot);
  gold.addColorStop(0, '#ffe29a'); gold.addColorStop(1, '#ffc14d');
  g.strokeStyle = gold; g.lineWidth = 80; shackle(0); g.stroke();
  const hr = r + 21.6;
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 14;
  g.beginPath(); g.moveTo(cx - hr, top + r + 40); g.lineTo(cx - hr, top + r);
  g.arc(cx, top + r, hr, Math.PI, Math.PI + 0.6435); g.stroke();

  // Tiles: across in white, down in lavender, the shared one gold
  const colors = {
    gold: ['#ffe29a', '#ffc14d', '#c98a1c'], white: ['#ffffff', '#e3e6fb', '#9aa0d4'], lav: ['#e2d4ff', '#b89cf0', '#7a5bc4'],
  };
  const rr = (x: number, y: number, w: number, h: number, rad: number) => { g.beginPath(); g.roundRect(x, y, w, h, rad); };
  const tile = (x: number, y: number, c: keyof typeof colors) => {
    const [hi, lo, depth] = colors[c];
    g.save();
    g.shadowColor = 'rgba(5,6,26,0.55)'; g.shadowBlur = 44 * (size / 1024); g.shadowOffsetY = 22 * (size / 1024);
    g.fillStyle = depth; rr(x, y + 18, t, t, 42); g.fill();
    g.restore();
    const face = g.createLinearGradient(0, y, 0, y + t);
    face.addColorStop(0, hi); face.addColorStop(1, lo);
    g.fillStyle = face; rr(x, y, t, t, 42); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)'; rr(x + 21, y + t * 0.06, t - 42, t * 0.1, t * 0.05); g.fill();
  };
  const x0 = cx - t / 2, y0 = cy - t / 2;
  tile(x0, y0 - s, 'lav'); tile(x0 - s, y0, 'white'); tile(x0 + s, y0, 'white'); tile(x0, y0 + s, 'lav'); tile(x0, y0, 'gold');

  // Keyhole in the shared tile
  const k = 80, ky = cy - 6;
  g.fillStyle = g.strokeStyle = '#5a3d06'; g.lineWidth = k * 0.12; g.lineJoin = 'round';
  g.beginPath(); g.arc(cx, ky - k * 0.25, k * 0.42, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(cx - k * 0.22, ky - k * 0.1); g.lineTo(cx - k * 0.34, ky + k * 0.85);
  g.lineTo(cx + k * 0.34, ky + k * 0.85); g.lineTo(cx + k * 0.22, ky - k * 0.1); g.closePath(); g.fill(); g.stroke();
  g.restore();
}

export function canvasOf(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = Math.round(w);
  cv.height = Math.round(h);
  return { cv, g: cv.getContext('2d')! };
}
