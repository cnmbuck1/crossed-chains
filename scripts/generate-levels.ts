// Generates levels from the shared phrase dictionary and writes src/levels.gen.ts plus a review sheet.
//
// For each level: pick a board shape (src/templates.ts), fill every node with words so each arrow is a
// solution-grade phrase, then add decoy words that fit some of the arrows. A decoy is kept only if the
// board still has exactly one answer under the FULL dictionary. Difficulty is measured by a solver
// that reasons like a player (forced moves first, guessing only when stuck).
//
// Run: npm run generate [-- --count 280 --seed 7]
import { readFileSync, writeFileSync } from 'node:fs';
import { DICT } from '../src/dict.ts';
import { TEMPLATES, TEMPLATE, type Template } from '../src/templates.ts';

const arg = (name: string, def: number) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : def; };
const COUNT = arg('count', 280);
const SEED = arg('seed', 7);

// ---------- Random ----------
let rs = SEED >>> 0;
const rand = () => { rs = (rs + 0x6d2b79f5) >>> 0; let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const shuffle = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)];

// ---------- Dictionary views ----------
const ok = (a: string, b: string) => a !== b && !!DICT[`${a}+${b}`];
const tileWord = (w: string) => w.length >= 3 && w.length <= 7;
/** Open phrases ending in these read as verbs ("cool down"), not as the noun phrases the game is about. */
const PARTICLES = new Set(['UP', 'DOWN', 'OFF', 'OUT', 'OVER', 'AROUND', 'ABOUT', 'AWAY', 'BACK', 'THROUGH', 'ALONE', 'STILL', 'THRU', 'HOME', 'EVEN', 'LOST']);
/** Phrases that are real but too loose or obscure to be part of an answer. They still count as decoys. */
const NOT_ANSWERS = new Set(readFileSync('data/not-answers.txt.list', 'utf8').split('\n')
  .map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.toUpperCase().split(/\s+/).join('+')));
const good = (a: string, b: string) => {
  const d = DICT[`${a}+${b}`];
  if (!d || a === b || !tileWord(a) || !tileWord(b) || NOT_ANSWERS.has(`${a}+${b}`)) return false;
  if (d.includes(' ') && PARTICLES.has(b)) return false;
  return true;
};
const succ = new Map<string, string[]>(), pred = new Map<string, string[]>();
for (const key of Object.keys(DICT)) {
  const [a, b] = key.split('+');
  if (!good(a, b)) continue;
  if (!succ.has(a)) succ.set(a, []);
  if (!pred.has(b)) pred.set(b, []);
  succ.get(a)!.push(b); pred.get(b)!.push(a);
}
const allWords = [...new Set(Object.keys(DICT).flatMap((k) => k.split('+')))].filter(tileWord);
const degree = (w: string) => (succ.get(w)?.length ?? 0) + (pred.get(w)?.length ?? 0);

// ---------- Fill a template with words ----------
function fill(t: Template, avoid: (pair: string) => boolean, maxLen = 7): string[] | null {
  const ids = t.nodes.map((n) => n.id);
  // Visit nodes so each one after the first touches an already-filled node.
  const order: string[] = [];
  const start = t.nodes.find((n) => n.kind === 'slot')!.id;
  const seen = new Set([start]); order.push(start);
  while (order.length < ids.length) {
    const next = t.links.find((l) => seen.has(l.from) !== seen.has(l.to));
    const id = next ? (seen.has(next.from) ? next.to : next.from) : ids.find((x) => !seen.has(x))!;
    seen.add(id); order.push(id);
  }
  const words: Record<string, string> = {};
  const used = new Set<string>();
  let budget = t.nodes.length >= 9 ? 30000 : 4000;
  const go = (i: number): boolean => {
    if (i === order.length) return true;
    if (--budget < 0) return false;
    const id = order[i];
    let cands: string[] | null = null;
    for (const l of t.links) {
      if (l.to === id && words[l.from]) { const s = (succ.get(words[l.from]) ?? []).filter((w) => !avoid(`${words[l.from]}+${w}`)); cands = cands ? cands.filter((w) => s.includes(w)) : s; }
      if (l.from === id && words[l.to]) { const p = (pred.get(words[l.to]) ?? []).filter((w) => !avoid(`${w}+${words[l.to]}`)); cands = cands ? cands.filter((w) => p.includes(w)) : p; }
    }
    if (!cands) cands = allWords.filter((w) => degree(w) >= 6);
    cands = shuffle(cands.filter((w) => !used.has(w) && w.length <= maxLen)).slice(0, t.nodes.length >= 9 ? 25 : 12);
    for (const w of cands) {
      words[id] = w; used.add(w);
      if (go(i + 1)) return true;
      delete words[id]; used.delete(w);
    }
    return false;
  };
  return go(0) ? ids.map((id) => words[id]) : null;
}

// ---------- Solving ----------
interface Board { t: Template; words: string[]; bank: string[] }
const slotsOf = (t: Template) => t.nodes.filter((n) => n.kind === 'slot').map((n) => n.id);
const fixedWord = (b: Board, id: string) => { const i = b.t.nodes.findIndex((n) => n.id === id); return b.t.nodes[i].kind === 'fixed' ? b.words[i] : null; };

/** Number of answers (stops at `limit`), with every phrase in the dictionary allowed. */
function countSolutions(b: Board, limit = 2): number {
  const slots = slotsOf(b.t);
  const place: Record<string, string> = {};
  const used = new Set<string>();
  let n = 0;
  const wordOf = (id: string) => fixedWord(b, id) ?? place[id];
  const fits = (id: string) => b.t.links.every((l) => {
    if (l.from !== id && l.to !== id) return true;
    const a = wordOf(l.from), c = wordOf(l.to);
    return !a || !c || ok(a, c);
  });
  const go = (i: number) => {
    if (n >= limit) return;
    if (i === slots.length) { n++; return; }
    for (const w of b.bank) {
      if (used.has(w)) continue;
      place[slots[i]] = w; used.add(w);
      if (fits(slots[i])) go(i + 1);
      delete place[slots[i]]; used.delete(w);
    }
  };
  go(0);
  return n;
}

/**
 * Plays like a careful person: a slot with only one word that fits its neighbours gets filled; a word is
 * ruled out of a slot if it would leave a neighbouring slot with nothing that fits. When nothing is
 * forced, the player has to try something (a guess). Returns the guesses needed and the starting
 * ambiguity (extra candidates across all slots, judged only against the printed clues).
 */
function humanCost(b: Board) {
  const slots = slotsOf(b.t);
  const answer: Record<string, string> = {};
  b.t.nodes.forEach((n, i) => { if (n.kind === 'slot') answer[n.id] = b.words[i]; });
  const place: Record<string, string> = {};
  const wordOf = (id: string) => fixedWord(b, id) ?? place[id];
  const fitsWith = (id: string, w: string, extra: Record<string, string> = {}) => b.t.links.every((l) => {
    const other = l.from === id ? l.to : l.to === id ? l.from : null;
    if (!other) return true;
    const o = extra[other] ?? wordOf(other);
    if (!o) return true;
    return l.from === id ? ok(w, o) : ok(o, w);
  });
  const usedWords = () => new Set(Object.values(place));
  const cands = (id: string) => b.bank.filter((w) => !usedWords().has(w) && fitsWith(id, w));
  const start = slots.map((s) => cands(s).length);
  let guesses = 0, guessWidth = 0, lookahead = 0;
  while (Object.keys(place).length < slots.length) {
    const open = slots.filter((s) => !place[s]);
    const c: Record<string, string[]> = Object.fromEntries(open.map((s) => [s, cands(s)]));
    const direct = open.find((s) => c[s].length === 1);
    if (direct) { place[direct] = c[direct][0]; continue; }
    // One round of look-ahead: drop a word if some open neighbour would then have no option.
    for (const s of open) {
      const nbrs = b.t.links.flatMap((l) => (l.from === s ? [l.to] : l.to === s ? [l.from] : [])).filter((n) => open.includes(n));
      c[s] = c[s].filter((w) => nbrs.every((n) => c[n].some((v) => v !== w && fitsWith(n, v, { [s]: w }))));
    }
    const forced = open.find((s) => c[s].length === 1);
    if (forced) { place[forced] = c[forced][0]; lookahead++; continue; }
    const s = open.sort((x, y) => c[x].length - c[y].length)[0];
    guesses++; guessWidth += Math.max(0, c[s].length - 1);
    place[s] = answer[s];
  }
  return { guesses, guessWidth, lookahead, ambiguity: start.reduce((a, n) => a + n - 1, 0) };
}

// ---------- Decoys ----------
function decoyScore(b: Board, w: string) {
  // How many arrows into or out of a slot this word would satisfy against a clue or a solution word.
  let s = 0;
  b.t.links.forEach((l) => {
    const fi = b.t.nodes.findIndex((n) => n.id === l.from), ti = b.t.nodes.findIndex((n) => n.id === l.to);
    if (b.t.nodes[ti].kind === 'slot' && ok(b.words[fi], w)) s++;
    if (b.t.nodes[fi].kind === 'slot' && ok(w, b.words[ti])) s++;
  });
  return s;
}

function addDecoys(b: Board, want: number, greedy: number): boolean {
  const onBoard = new Set(b.words);
  // Big banks on tall boards must stay narrow enough to fit a small iPhone without shrinking the type.
  const rows = Math.max(...b.t.nodes.map((n) => n.row)) + 1;
  const size = slotsOf(b.t).length + want;
  const maxLen = size >= 9 || (rows >= 4 && size >= 8) ? 6 : 7;
  const pool = allWords.filter((w) => !onBoard.has(w) && w.length <= maxLen).map((w) => ({ w, s: decoyScore(b, w) })).filter((x) => x.s > 0);
  // Prefer words that tempt more arrows; `greedy` sharpens that preference for harder tiers.
  const ranked = shuffle(pool).sort((x, y) => (y.s - x.s) * greedy + (rand() - 0.5) * 2);
  for (const { w } of ranked) {
    if (b.bank.length >= slotsOf(b.t).length + want) break;
    b.bank.push(w);
    if (countSolutions(b) !== 1) b.bank.pop();
  }
  return b.bank.length === slotsOf(b.t).length + want;
}

// ---------- Tiers ----------
interface Tier { name: string; minDegree: number; shapes: [string, number][]; greedy: number; accept: (c: ReturnType<typeof humanCost>) => boolean }
const TIERS: Record<string, Tier> = {
  Easy: { name: 'Easy', minDegree: 12, greedy: 0.3, shapes: [['cross', 2], ['bend', 2], ['rows', 3], ['boat', 3], ['tee', 3]], accept: (c) => c.guesses === 0 && c.lookahead === 0 && c.ambiguity <= 4 },
  Medium: { name: 'Medium', minDegree: 8, greedy: 0.8, shapes: [['ladder', 3], ['meet', 3], ['funnel', 3], ['spine', 3], ['tee', 4], ['rows', 4], ['boat', 4], ['cross', 4]], accept: (c) => c.guesses === 0 && c.ambiguity >= 4 && c.ambiguity <= 12 },
  Hard: { name: 'Hard', minDegree: 5, greedy: 1.5, shapes: [['stair', 4], ['block', 4], ['column', 3]], accept: (c) => c.ambiguity >= 10 && (c.lookahead + c.guesses >= 1 || c.ambiguity >= 14) },
  Expert: { name: 'Expert', minDegree: 4, greedy: 2.5, shapes: [['grid6', 4], ['column', 5], ['block', 5]], accept: (c) => (c.ambiguity >= 20 && c.lookahead + c.guesses >= 1) || (c.ambiguity >= 13 && c.lookahead + c.guesses >= 2) },
};

// ---------- Run ----------
const phraseUse = new Map<string, number>();
const wordUse = new Map<string, number>();
const titles = new Set<string>();
const titleCase = (w: string) => w[0] + w.slice(1).toLowerCase();

function linkPhrases(t: Template, words: string[]) {
  const at = (id: string) => words[t.nodes.findIndex((n) => n.id === id)];
  return t.links.map((l) => `${at(l.from)}+${at(l.to)}`);
}

export const why: Record<string, number> = {};
const fail = (r: string) => { why[r] = (why[r] ?? 0) + 1; };
const shapeUse = new Map<string, number>();
function makeLevel(tier: Tier) {
  // Try the tier's least-used shapes first so a tier doesn't settle on one easy-to-fill shape.
  const order = shuffle([...tier.shapes]).sort((x, y) => (shapeUse.get(tier.name + x[0]) ?? 0) - (shapeUse.get(tier.name + y[0]) ?? 0));
  for (let attempt = 0; attempt < 2500; attempt++) {
    const [shape, decoys] = attempt < 1500 ? order[Math.floor(attempt / (1500 / order.length))] : pick(tier.shapes);
    const t = TEMPLATE[shape];
    // Tall boards with big banks need short words to fit a small phone.
    const tall = Math.max(...t.nodes.map((n) => n.row)) >= 3 && t.nodes.filter((n) => n.kind === 'slot').length + decoys >= 9;
    const words = fill(t, (p) => (phraseUse.get(p) ?? 0) >= (tier.name === 'Expert' ? 3 : tier.name === 'Hard' ? 2 : 1), tall ? 6 : 7);
    if (!words) { fail('fill ' + shape); continue; }
    if (words.some((w) => degree(w) < tier.minDegree)) { fail('rare'); continue; }
    if (words.some((w) => (wordUse.get(w) ?? 0) >= (tier.name === 'Expert' ? 12 : 8))) { fail('reuse'); continue; }
    const slotWords = t.nodes.flatMap((n, i) => (n.kind === 'slot' ? [words[i]] : []));
    const b: Board = { t, words, bank: [...slotWords] };
    if (countSolutions(b) !== 1) { fail('multi ' + shape); continue; }
    if (!addDecoys(b, decoys, tier.greedy)) { fail('decoys ' + shape); continue; }
    const cost = humanCost(b);
    if (!tier.accept(cost)) { fail(`accept ${tier.name} ${shape} g${cost.guesses} l${cost.lookahead} a${cost.ambiguity}`); continue; }
    const fixed = t.nodes.flatMap((n, i) => (n.kind === 'fixed' ? [words[i]] : []));
    const title = `${titleCase(fixed[0])} to ${titleCase(fixed[fixed.length - 1])}`;
    if (titles.has(title)) continue;
    titles.add(title);
    for (const p of linkPhrases(t, words)) phraseUse.set(p, (phraseUse.get(p) ?? 0) + 1);
    for (const w of words) wordUse.set(w, (wordUse.get(w) ?? 0) + 1);
    shuffle(b.bank);
    shapeUse.set(tier.name + shape, (shapeUse.get(tier.name + shape) ?? 0) + 1);
    return { shape, words, bank: b.bank, cost, title, tier: tier.name };
  }
  return null;
}

// Levels come in blocks of ten. Early blocks are mostly medium; later blocks bring in more expert boards.
const blocks = Math.ceil(COUNT / 10);
const plan: string[] = [];
for (let k = 0; k < blocks; k++) {
  const p = blocks > 1 ? k / (blocks - 1) : 1;
  const expert = Math.round(1 + 2 * p), hard = 3 + Math.round(p), easy = Math.round(2 * (1 - p));
  const medium = 10 - expert - hard - easy;
  // Easy first in the block, then rising, with a breather before the last expert board.
  const block = [...Array(easy).fill('Easy'), ...Array(medium).fill('Medium'), ...Array(hard).fill('Hard'), ...Array(expert).fill('Expert')];
  if (block.length > 3) block.splice(block.length - 1, 0, 'Medium'), block.splice(block.indexOf('Medium'), 1);
  plan.push(...block);
}
plan.length = COUNT;

type Gen = { id: string; title: string; d: string; t: string; w: string; b: string };
const out: Gen[] = [];
const review: string[] = ['# Generated levels: review sheet', '', 'Each level lists its answer phrases (and the decoys in its bank). To cut a level, add its weak phrase to data/not-answers.txt.list and run `npm run generate -- --replace <level numbers>`.', ''];
const reviewLine = (n: number, g: Gen, cost?: ReturnType<typeof humanCost>) => {
  const t = TEMPLATE[g.t], words = g.w.split(' '), bank = g.b.split(' ');
  const slotWords = new Set(t.nodes.flatMap((nd, k) => (nd.kind === 'slot' ? [words[k]] : [])));
  const c = cost ?? humanCost({ t, words, bank });
  return `${n}. ${g.title} · ${g.d} (${g.t}, look-ahead ${c.lookahead + c.guesses}, ambiguity ${c.ambiguity}) — ${linkPhrases(t, words).map((p) => DICT[p]).join(', ')} · decoys: ${bank.filter((w) => !slotWords.has(w)).join(', ')}`;
};
const t0 = Date.now();
function build(tierName: string, n: number): Gen & { cost: ReturnType<typeof humanCost> } {
  let lv = makeLevel(TIERS[tierName]);
  // If a tier has run dry, fall back one step rather than stop.
  if (!lv) { console.error(`level ${n}: no ${tierName} board left, using an easier tier`); lv = makeLevel(TIERS[tierName === 'Expert' ? 'Hard' : 'Medium']); }
  if (!lv) throw new Error(`could not make level ${n}`);
  return { id: 'g' + hash(lv.shape + lv.words.join('')), title: lv.title, d: lv.tier, t: lv.shape, w: lv.words.join(' '), b: lv.bank.join(' '), cost: lv.cost };
}
const replaceArg = process.argv.indexOf('--replace');
if (replaceArg > 0) {
  // Swap out only the listed levels (numbers as shown in the game), keeping every other level as it is.
  const { GENERATED } = await import('../src/levels.gen.ts');
  const targets = new Set(process.argv[replaceArg + 1].split(',').map(Number));
  for (const g of GENERATED) {
    titles.add(g.title);
    const words = g.w.split(' ');
    for (const p of linkPhrases(TEMPLATE[g.t], words)) phraseUse.set(p, (phraseUse.get(p) ?? 0) + 1);
    for (const w of words) wordUse.set(w, (wordUse.get(w) ?? 0) + 1);
  }
  GENERATED.forEach((g, i) => {
    const n = 21 + i;
    if (!targets.has(n)) { out.push(g); review.push(reviewLine(n, g)); return; }
    const { cost, ...lv } = build(g.d, n);
    out.push(lv); review.push(reviewLine(n, lv, cost));
    console.log(`level ${n}: ${g.title} → ${lv.title}`);
  });
} else {
  plan.forEach((tierName, i) => {
    const { cost, ...lv } = build(tierName, 21 + i);
    out.push(lv); review.push(reviewLine(21 + i, lv, cost));
  });
}

function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36); }

writeFileSync('src/levels.gen.ts', `// Generated by scripts/generate-levels.ts (seed ${SEED}). Do not edit by hand; regenerate instead.\n// t = board shape (src/templates.ts), w = one word per shape node, b = the word bank.\nexport const GENERATED: { id: string; title: string; d: string; t: string; w: string; b: string }[] = [\n${out.map((o) => '  ' + JSON.stringify(o)).join(',\n')},\n];\n`);
writeFileSync('levels-review.md', review.join('\n') + '\n');
const tally = out.reduce((m, o) => ({ ...m, [o.d]: (m[o.d] ?? 0) + 1 }), {} as Record<string, number>);
console.log(`${out.length} levels in ${((Date.now() - t0) / 1000).toFixed(1)}s`, tally);
