import './style.css';
import { PUZZLES, DAILY_PUZZLES, type Link, type Puzzle } from './puzzles';
import { evalBoard, evalLink, slotIds, type Placements } from './logic';
import { canvasOf, drawAppIcon, drawLaunch, drawGameWordmark } from './brand/art';
import {
  challengeLink, dailyById, dailyState, formatTime, initClock, isOpen, now, prettyDate, recentBoards, resultLines, shareText, streak, todaysBoard, windowEnd,
  type DailyBoard, type DailyRecord,
} from './daily';
import { earnForSolve, earnFromAd, freshWallet, requestMoreHints, type HintWallet } from './hints';
import { INTERSTITIAL_EVERY, initAds, lastAdError, showInterstitial, watchRewardedAd } from './ads';

// ---------- Saved state ----------

type Mark = 'ok' | 'bad' | null;
interface BoardState {
  placements: Placements;
  history: Placements[];
  /** Check results per link. A link's mark is cleared when a word on it changes. */
  feedback?: Mark[] | null;
  /** Slots filled by a hint. Their words are locked in place. */
  hinted?: string[];
  /** Wrong Checks on a level board (Daily Chain boards don't count misses). */
  misses?: number;
  /** Extra Checks bought with an ad or a hint after running out. */
  extra?: number;
  /** Wrong combinations already checked on this level. Checking one again costs no miss. */
  tried?: string[];
}
interface Save {
  v: 1; level: number; boards: Record<string, BoardState>; solved: Record<string, boolean>; hints: HintWallet;
  /** Which board is open: a level, or a Daily Chain board by its daily id. */
  mode?: 'level' | 'daily'; dailyId?: string;
  dailies: Record<string, DailyRecord>;
  prefs: { showTime: boolean };
  /** "Next puzzle" taps since the last between-levels ad. */
  sinceAd?: number;
}

const KEY = 'crossed-chains:v1';
const freshSave = (): Save => ({ v: 1, level: 0, boards: {}, solved: {}, hints: freshWallet(), dailies: {}, prefs: { showTime: false } });

function load(): Save {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && s.v === 1 && typeof s.level === 'number') {
      s.level = Math.max(0, Math.min(PUZZLES.length - 1, s.level));
      if (!s.hints) s.hints = freshWallet();
      if (!s.dailies) s.dailies = {};
      if (!s.prefs) s.prefs = { showTime: false };
      if (s.mode === 'daily' && !DAILY_PUZZLES.some((q) => q.id === s.dailyId)) s.mode = 'level';
      return s;
    }
  } catch { /* storage unavailable or corrupt: start fresh */ }
  return freshSave();
}
let save = load();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode */ } };

const isDaily = () => save.mode === 'daily' && !!save.dailyId;
const puzzle = (): Puzzle => (isDaily() ? DAILY_PUZZLES.find((q) => q.id === save.dailyId)! : PUZZLES[save.level]);
const currentDaily = (): DailyBoard | null => (isDaily() ? dailyById(save.dailyId!) : null);
/** The record for the open daily (created on demand). */
function dailyRec(id = save.dailyId!): DailyRecord {
  if (!save.dailies[id]) save.dailies[id] = {};
  return save.dailies[id];
}
const dailyStarted = (id: string) => !!save.dailies[id]?.started || Object.keys(save.boards[id]?.placements ?? {}).length > 0;
function board(): BoardState {
  const p = puzzle();
  if (!save.boards[p.id]) save.boards[p.id] = { placements: {}, history: [] };
  const b = save.boards[p.id];
  for (const [s, w] of Object.entries(b.placements)) if (!slotIds(p).includes(s) || !p.bank.includes(w)) delete b.placements[s];
  if (b.feedback && b.feedback.length !== p.links.length) b.feedback = null;
  if (b.hinted) b.hinted = b.hinted.filter((s) => b.placements[s] === p.solution[s]);
  return b;
}
const slotOf = (pl: Placements, word: string) => Object.keys(pl).find((s) => pl[s] === word) ?? null;
const allSolved = () => PUZZLES.every((q) => save.solved[q.id]);
const firstUnsolved = () => PUZZLES.findIndex((q) => !save.solved[q.id]);
/** Prototype tester setting: every level open, for random testing. Turn off to restore the unlock order. */
const TESTER_UNLOCK_ALL = true;
/** Each level allows two wrong Checks for free (`?freemiss=N` changes it for testing). The third miss locks the board until the player watches an ad, uses a hint, or starts over. */
const FREE_MISSES = Math.max(0, Number(new URLSearchParams(location.search).get('freemiss') ?? 2) || 0);
/** Wrong Checks the open board can still take before it locks (0 = the next miss locks it). Null on a Daily Chain. */
function missesLeft(b = board()): number | null {
  if (isDaily()) return null;
  return Math.max(0, FREE_MISSES + (b.extra ?? 0) - (b.misses ?? 0));
}
/** Out of Checks: the board is locked until the player continues. */
const isOut = (b = board()) => !isDaily() && (b.misses ?? 0) > FREE_MISSES + (b.extra ?? 0);
/** No moves allowed: solving, solved, or out of Checks. */
const frozen = () => showPanel || solving || isOut();
const isUnlocked = (i: number) => TESTER_UNLOCK_ALL || allSolved() || i <= firstUnsolved() || !!save.solved[PUZZLES[i].id] || i === save.level;

// ---------- Transient UI state ----------

/** A word picked up by tapping. `from` is its slot, or null if it is in the bank. */
let selected: { word: string; from: string | null } | null = null;
let hintLink: number | null = null;
let hintCursor = 0;
let rulesShown = false;
let showRules = false;
/** A checked link the player tapped to read its pair. */
let focusLink: number | null = null;
let seenMarkerTip = false;
let solving = false;
let showPanel = false;
/** Full screens shown over the game after a solve. With none, a solved board is in read-only review. */
let screen: 'results' | 'daily' | 'links' | null = null;
/** The home screen (Continue, Daily Chain, past dailies) or the board. */
let view: 'home' | 'game' | 'dailyhub' | 'levels' = 'home';
/** Level grid: where it was opened from, the 20-level range on show, and a solved level's detail sheet. */
let levelsFrom: 'home' | 'game' = 'home';
let levelsRange = 0;
let levelDetail: number | null = null;
let showRulesSheet = false;
/** One confetti burst when a results screen first opens after a solve. */
let celebrate = false;
let showHintSheet = false;
/** Solved again after the first result was saved: a practice run. */
let practiceSolve = false;
let toast = '';
let showHintShop = false;
/** Levels are listed in packs of this many. */
const PACK = 20;
/** One-off line after a hint is used, bought or earned. */
let hintMsg = '';
let earnedHint = false;
/** The "Out of checks" sheet and the Clear-board confirm. */
let showOutSheet = false;
let showClearConfirm = false;
/** An ad is playing: the sheets' buttons wait for it. */
let adBusy = false;
/** Why the last ad didn't play, shown under the ad buttons. */
let adNote = '';

// ---------- Moves (each one is a single undo step) ----------

/** Clear the marks of links touching any slot whose word differs between two placements. */
function clearTouchedFeedback(b: BoardState, before: Placements, after: Placements) {
  if (!b.feedback) return;
  const p = puzzle();
  const changed = new Set(slotIds(p).filter((s) => before[s] !== after[s]));
  p.links.forEach((l, i) => { if (changed.has(l.from) || changed.has(l.to)) b.feedback![i] = null; });
  if (b.feedback.every((m) => m === null)) b.feedback = null;
}

function commit(next: Placements) {
  const b = board();
  b.history.push({ ...b.placements });
  if (b.history.length > 100) b.history.shift();
  clearTouchedFeedback(b, b.placements, next);
  b.placements = next;
  selected = null; hintLink = null; focusLink = null; showRules = false; hintMsg = '';
  persist();
  render();
}

/** Put a word in a slot. From another slot it swaps; from the bank it sends any occupant back to the bank. */
const isHinted = (slot: string | null) => !!slot && !!board().hinted?.includes(slot);

/** Puts hinted words back where the hint put them (after Undo or Reset). */
function withHints(pl: Placements): Placements {
  const b = board(), p = puzzle();
  const next = { ...pl };
  for (const s of b.hinted ?? []) {
    const w = p.solution[s];
    const at = slotOf(next, w);
    if (at && at !== s) delete next[at];
    next[s] = w;
  }
  return next;
}

function placeWord(word: string, slot: string) {
  const cur = board().placements;
  const from = slotOf(cur, word);
  if (isHinted(slot) || isHinted(from)) { selected = null; render(); return; }
  if (from === slot) { selected = null; render(); return; }
  const next = { ...cur };
  const occupant = cur[slot];
  if (from) delete next[from];
  if (occupant && from) next[from] = occupant;
  next[slot] = word;
  commit(next);
}

function returnWord(word: string) {
  const cur = board().placements;
  const from = slotOf(cur, word);
  if (!from || isHinted(from)) { selected = null; render(); return; }
  const next = { ...cur };
  delete next[from];
  commit(next);
}

function undo() {
  const b = board();
  const popped = b.history.pop();
  if (!popped) return;
  const prev = withHints(popped);
  clearTouchedFeedback(b, b.placements, prev);
  b.placements = prev;
  selected = null; hintLink = null; focusLink = null; showRules = false;
  persist();
  render();
}

function resetPuzzle() {
  const kept = withHints({});
  if (Object.keys(board().placements).length === Object.keys(kept).length) return;
  commit(kept);
}

// ---------- Check, help, levels ----------

function check() {
  const p = puzzle();
  const b = board();
  if (isOut(b)) { showOutSheet = true; render(); return; }
  const { results, solved } = evalBoard(p, b.placements);
  if (!isDaily() && !solved) {
    // The same words in the same slots as a Check that already missed: say so, and don't charge a miss.
    const key = slotIds(p).map((s) => `${s}=${b.placements[s] ?? ''}`).join('|');
    if (b.tried?.includes(key)) {
      b.feedback = results.map((r) => (r.status === 'empty' ? null : r.status));
      persist();
      selected = null; hintLink = null; focusLink = null; showRules = false;
      hintMsg = '<span class="bad">Already tried.</span> <span class="soft">No miss charged.</span>';
      shakeBoard();
      render();
      return;
    }
    b.tried = [...(b.tried ?? []), key];
    b.misses = (b.misses ?? 0) + 1;
    if (isOut(b)) {
      // The miss that runs out shows no marks: what to fix is what the ad, hint or restart pays for.
      selected = null; hintLink = null; focusLink = null; showRules = false; hintMsg = '';
      showOutSheet = true;
      persist();
      render();
      return;
    }
  }
  b.feedback = results.map((r) => (r.status === 'empty' ? null : r.status));
  selected = null; hintLink = null; focusLink = null; showRules = false; hintMsg = '';
  if (isDaily()) {
    const rec = dailyRec();
    rec.started = true;
    // Only the first Check made with every slot filled counts, and it is never rewritten.
    const full = slotIds(p).every((s) => b.placements[s]);
    if (!rec.result && full && !rec.firstCheck) rec.firstCheck = solved ? 'pass' : 'fail';
    if (solved) {
      if (!rec.result) {
        syncTimer(true);
        const d = currentDaily()!;
        rec.result = { firstCheck: rec.firstCheck === 'pass', helped: !!rec.helped, hints: rec.hints ?? 0, ms: rec.activeMs ?? 0, onTime: now() < windowEnd(d.date), completedAt: now() };
        practiceSolve = false;
      } else practiceSolve = true;
      persist();
      solving = true;
      render();
      setTimeout(() => { solving = false; showPanel = true; screen = 'daily'; celebrate = true; render(); }, 1100 + p.links.length * 90);
      return;
    }
    persist();
    render();
    return;
  }
  if (solved) {
    if (!save.solved[p.id]) {
      save.solved[p.id] = true;
      if (earnForSolve(save.hints, Object.keys(save.solved).length)) earnedHint = true;
    }
    persist();
    solving = true;
    render();
    // The arrows light up on the visible board, then the panel slides in.
    // Let the player see the whole chain turn green, then open the results screen.
    setTimeout(() => { solving = false; showPanel = true; screen = 'results'; celebrate = true; render(); }, 1100 + p.links.length * 90);
    return;
  }
  persist();
  render();
}

const RULES = 'Each arrow reads as a phrase. Crossing words fit every chain.';

/** Help explains the rules in a sheet. It never touches the board, so it doesn't count as help on a daily. */
function help() {
  selected = null; hintLink = null; focusLink = null; showRules = false; hintMsg = '';
  showRulesSheet = true;
  render();
}

/** Which slot a hint fills: a wrong word first, then the empty slot with the most links (the hardest to reason out). */
function hintSlot(): string | null {
  const p = puzzle(), pl = board().placements;
  const open = slotIds(p).filter((s) => pl[s] !== p.solution[s]);
  if (!open.length) return null;
  const degree = (s: string) => p.links.filter((l) => l.from === s || l.to === s).length;
  const fixedNbrs = (s: string) => p.links.filter((l) => (l.from === s || l.to === s) && p.nodes.find((n) => n.id === (l.from === s ? l.to : l.from))!.kind === 'fixed').length;
  return open.sort((a, b) => Number(!pl[a]) - Number(!pl[b]) || degree(b) - degree(a) || fixedNbrs(a) - fixedNbrs(b))[0];
}

/** A Hint on a daily before its first result is recorded as help. */
function noteHelp(hints: number) {
  if (!isDaily()) return;
  const rec = dailyRec();
  if (rec.result) return;
  rec.started = true; rec.helped = true; rec.hints = (rec.hints ?? 0) + hints;
  persist();
}

/** The first touch on a daily board starts its clock. */
function markStarted() {
  if (!isDaily()) return;
  const rec = dailyRec();
  if (!rec.started && !rec.result) { rec.started = true; persist(); syncTimer(); }
}

// ---------- Active solve time (dailies) ----------
// Runs only while a started, unfinished daily is on screen with the app in front. Saved every few seconds.
let runSince: number | null = null;
let runFor: string | null = null;
function timerShouldRun() {
  if (view !== 'game' || !isDaily() || document.hidden) return false;
  if (screen || showPanel || solving || showHintShop || showRulesSheet) return false;
  const rec = save.dailies[save.dailyId!];
  return !!rec?.started && !rec.result;
}
function syncTimer(stop = false) {
  const t = Date.now();
  if (runSince != null && runFor) {
    const rec = dailyRec(runFor);
    if (!rec.result) rec.activeMs = (rec.activeMs ?? 0) + (t - runSince);
    runSince = null; runFor = null;
    persist();
  }
  if (!stop && timerShouldRun()) { runSince = t; runFor = save.dailyId!; }
}
document.addEventListener('visibilitychange', () => syncTimer());
window.addEventListener('pagehide', () => syncTimer(true));
setInterval(() => { if (runSince != null) syncTimer(); }, 5000);

function hint() {
  if (showPanel || solving) return;
  if (isOut()) { showOutSheet = true; render(); return; }
  const p = puzzle(), b = board();
  const s = hintSlot();
  selected = null; hintLink = null; focusLink = null; showRules = false;
  if (!s) { hintMsg = 'Every word is already right. Tap Check.'; render(); return; }
  if (save.hints.balance <= 0) { showHintShop = true; render(); return; }
  save.hints.balance--; save.hints.used++;
  noteHelp(1);
  const w = p.solution[s];
  const next = { ...b.placements };
  const at = slotOf(next, w);
  if (at) delete next[at];
  next[s] = w;
  commit(next);
  b.hinted = [...(b.hinted ?? []), s];
  persist();
  hintMsg = `Hint: <span class="pair">${esc(w)}</span> is locked in place.`;
  render();
}

async function buyHints() {
  const added = await requestMoreHints(save.hints);
  persist();
  showHintShop = false;
  hintMsg = added ? `${added} hints added.` : '';
  render();
}

function shakeBoard() {
  panel.classList.remove('shake');
  void panel.offsetWidth; // restart the animation
  panel.classList.add('shake');
  setTimeout(() => panel.classList.remove('shake'), 500);
}

/** Out of Checks → watch an ad for one more Check. */
async function continueWithAd() {
  if (adBusy) return;
  adBusy = true; adNote = ''; render();
  const ok = await watchRewardedAd();
  adBusy = false; adNote = lastAdError;
  if (ok) {
    const b = board();
    b.extra = (b.extra ?? 0) + 1;
    showOutSheet = false;
    hintMsg = 'One more Check. Make it count.';
    persist();
  }
  render();
}

/** Out of Checks → spend a hint: it locks a word and buys one more Check. */
function continueWithHint() {
  if (save.hints.balance <= 0) return;
  const b = board();
  b.extra = (b.extra ?? 0) + 1;
  showOutSheet = false;
  hint();
  if (hintMsg.startsWith('Hint:')) hintMsg += ' One more Check.';
  persist();
  render();
}

/** Out of Checks → start the level over: every word back to the tray, misses reset. Hinted words stay. */
function startOver() {
  const b = board();
  b.misses = 0; b.extra = 0; b.feedback = null;
  showOutSheet = false;
  const kept = withHints({});
  b.history = [];
  b.placements = kept;
  selected = null; hintLink = null; focusLink = null; showRules = false; hintMsg = '';
  persist();
  render();
}

/** Watch an ad for a free hint (Hints sheet and Out of hints). */
async function adForHint() {
  if (adBusy) return;
  adBusy = true; adNote = ''; render();
  const ok = await watchRewardedAd();
  adBusy = false; adNote = lastAdError;
  if (ok) { earnFromAd(save.hints); persist(); hintMsg = 'You earned a hint.'; showHintShop = false; }
  render();
}

/** Clear board (after the confirm). Hinted words stay; misses carry on. */
function clearBoard() {
  showClearConfirm = false;
  resetPuzzle();
  render();
}

function goLevel(i: number, fresh = false) {
  syncTimer(true);
  save.level = i;
  save.mode = 'level';
  view = 'game';
  practiceSolve = false; toast = '';
  if (fresh) delete save.boards[PUZZLES[i].id];
  persist();
  selected = null; hintLink = null; focusLink = null; hintCursor = 0; rulesShown = false; showRules = false; hintMsg = ''; earnedHint = false;
  showPanel = false; screen = null; solving = false; showOutSheet = false; showClearConfirm = false;
  // Reopening a board that is already solved shows it solved.
  if (save.solved[puzzle().id] && evalBoard(puzzle(), board().placements).solved) {
    board().feedback = evalBoard(puzzle(), board().placements).results.map(() => 'ok');
    showPanel = true;
    screen = 'results';
  }
  render();
}

/** Open a Daily Chain board. A finished one opens on its result; `fresh` starts a practice replay. */
function openDaily(id: string, fresh = false) {
  syncTimer(true);
  save.mode = 'daily'; save.dailyId = id;
  if (fresh) delete save.boards[id];
  persist();
  view = 'game';
  selected = null; hintLink = null; focusLink = null; hintCursor = 0; rulesShown = false; showRules = false; hintMsg = ''; earnedHint = false;
  showPanel = false; screen = null; solving = false; practiceSolve = false; toast = ''; showOutSheet = false; showClearConfirm = false;
  if (save.dailies[id]?.result && evalBoard(puzzle(), board().placements).solved) {
    board().feedback = evalBoard(puzzle(), board().placements).results.map(() => 'ok');
    showPanel = true;
    screen = 'daily';
  }
  render();
}

function goHome() {
  syncTimer(true);
  view = 'home';
  showHintShop = false; showRulesSheet = false; showOutSheet = false; showClearConfirm = false; screen = null; toast = '';
  render();
}

/** The campaign target: the first unsolved level (or the last one opened, once all are solved). */
const campaignIndex = () => { const i = firstUnsolved(); return i < 0 ? save.level : i; };
const hasProgress = (id: string) => Object.keys(save.boards[id]?.placements ?? {}).length > (save.boards[id]?.hinted?.length ?? 0) || !!save.boards[id]?.hinted?.length;

function openLevels(from: 'home' | 'game') {
  syncTimer(true);
  levelsFrom = from;
  levelsRange = Math.floor(campaignIndex() / PACK);
  levelDetail = null;
  view = 'levels';
  if (from === 'home') { screen = null; toast = ''; }
  render();
}

function openDailyHub() {
  syncTimer(true);
  view = 'dailyhub';
  screen = null; toast = '';
  render();
}

/** Start the open board over (from the Levels sheet). */
function restartCurrent() {
  if (isDaily()) openDaily(save.dailyId!, true);
  else goLevel(save.level, true);
}

/** Every INTERSTITIAL_EVERY-th "Next puzzle" plays an ad first (the count is saved, so reopening the app doesn't reset it). */
async function nextPuzzle() {
  save.sinceAd = (save.sinceAd ?? 0) + 1;
  if (save.sinceAd >= INTERSTITIAL_EVERY) {
    save.sinceAd = 0;
    persist();
    await showInterstitial();
  }
  for (let k = 1; k <= PUZZLES.length; k++) {
    const i = (save.level + k) % PUZZLES.length;
    if (!save.solved[PUZZLES[i].id]) return goLevel(i);
  }
  openLevels('home');
}


// ---------- Layout ----------

/**
 * Width of a word as a tile will draw it. Measured in the page itself (same font stack, weight and
 * letter-spacing as .tile), because canvas text on iOS Safari doesn't resolve the system font the same
 * way and came out narrower than the real tiles.
 */
const measureEl = (() => {
  const m = document.createElement('span');
  m.className = 'measure';
  m.setAttribute('aria-hidden', 'true');
  document.body.append(m);
  return m;
})();
const widthCache = new Map<string, number>();
function textW(word: string, fs: number) {
  const key = `${fs}|${word}`;
  let w = widthCache.get(key);
  if (w == null) {
    measureEl.style.fontSize = `${fs}px`;
    measureEl.textContent = word;
    w = measureEl.getBoundingClientRect().width;
    // Fonts still loading give a fallback width; only keep a real measurement.
    if (document.fonts?.status !== 'loading') widthCache.set(key, w);
  }
  return w;
}

interface Layout {
  fs: number; tileH: number; slotW: number; w: number; h: number;
  box: Record<string, { x: number; y: number; w: number }>;
}

/** Board geometry at one font and tile size. Gaps and connectors shorten before anything else. */
function layoutAt(p: Puzzle, fs: number, tileH: number, W: number, H: number, grow = false): Layout {
  const cols = Math.max(...p.nodes.map((n) => n.col)) + 1;
  const rows = Math.max(...p.nodes.map((n) => n.row)) + 1;
  // Same minimum padding on every tile (clue, slot, bank), plus the border, measured in the tile font.
  const tileW = (w: string) => Math.ceil(textW(w, fs) + 2 * (PAD_X + TILE_BORDER) + 1);
  const slotW = Math.max(...p.bank.map(tileW));
  const colW: number[] = Array(cols).fill(0);
  for (const n of p.nodes) colW[n.col] = Math.max(colW[n.col], n.kind === 'fixed' ? tileW(n.word!) : slotW);
  const sumW = colW.reduce((a, b) => a + b, 0);
  let gapX = 30;
  while (gapX > 18 && sumW + gapX * (cols - 1) > W) gapX -= 1;
  let gapY = 30;
  const needH = () => rows * tileH + (rows - 1) * gapY;
  while (gapY > 24 && needH() > H) gapY -= 1;
  // On tall screens, open the rows up so the board fills its panel instead of huddling in the middle.
  const maxGapY = Math.round(tileH * 1.5);
  while (grow && rows > 1 && gapY < maxGapY && needH() + (rows - 1) <= H) gapY += 1;
  const colX: number[] = [];
  colW.reduce((x, w, c) => ((colX[c] = x), x + w + gapX), 0);
  const box: Layout['box'] = {};
  for (const n of p.nodes) box[n.id] = { x: colX[n.col], y: n.row * (tileH + gapY), w: colW[n.col] };
  return { fs, tileH, slotW, w: sumW + gapX * (cols - 1), h: needH(), box };
}

/** Largest lettering and tile height; tall phones can use them, short screens step down. */
const FS_MAX = 20;
const TILE_H_MAX = 54;
/** Height of the row of miss X's at the top of the board panel. */
const MISS_ROW_H = 20;
const BANK_GAP = 6;
const BANK_PAD = 16;
const PAD_X = 10;
const TILE_BORDER = 1.5;
/** Padding of the periwinkle board panel. */
const PANEL_PAD = 8;
/** Room above and below the board so markers beside the top and bottom connectors stay inside it. */
const BOARD_PAD_Y = 10;

interface Arrangement { L: Layout; perRow: number; bankH: number; fits: boolean }

/**
 * Fit the board and the word bank below it into the height between the status line and the action bar.
 * Tries the largest lettering first (about 30% under the old 18px tiles) and steps down until the whole
 * board, every arrow and marker included, fits with the bank in rows (six words make two rows of three).
 */
function arrange(p: Puzzle, W: number, Htot: number): Arrangement {
  const n = p.bank.length;
  let last: Arrangement | null = null;
  for (let fs = FS_MAX; fs >= 11; fs -= 0.5) {
    const tileH = Math.round(Math.min(TILE_H_MAX, Math.max(31, fs * 2.75)));
    const slotW = layoutAt(p, fs, tileH, W, 9999).slotW;
    let perRow = n <= 4 ? n : Math.ceil(n / 2);
    while (perRow > 1 && perRow * slotW + (perRow - 1) * BANK_GAP > W) perRow--;
    const bankRows = Math.ceil(n / perRow);
    const bankH = bankRows * tileH + (bankRows - 1) * BANK_GAP + BANK_PAD;
    const room = Htot - bankH - 2 * BOARD_PAD_Y;
    const L = layoutAt(p, fs, tileH, W, room);
    last = { L, perRow, bankH, fits: L.w <= W && L.h <= room };
    if (last.fits) return { ...last, L: layoutAt(p, fs, tileH, W, room, true) };
  }
  // Too tall even at 11px: the board scrolls, but it must never be wider than the screen
  // (very narrow or zoomed views), so keep shrinking until it fits across.
  for (let fs = 10.5; fs >= 8 && last!.L.w > W; fs -= 0.5) {
    const tileH = Math.round(Math.max(28, fs * 2.75));
    const slotW = layoutAt(p, fs, tileH, W, 9999).slotW;
    let perRow = n <= 4 ? n : Math.ceil(n / 2);
    while (perRow > 1 && perRow * slotW + (perRow - 1) * BANK_GAP > W) perRow--;
    const bankRows = Math.ceil(n / perRow);
    const bankH = bankRows * tileH + (bankRows - 1) * BANK_GAP + BANK_PAD;
    const room = Htot - bankH - 2 * BOARD_PAD_Y;
    const L = layoutAt(p, fs, tileH, W, room);
    last = { L, perRow, bankH, fits: L.w <= W && L.h <= room };
  }
  return last!;
}

type Pt = { x: number; y: number };

/** Connector polyline from edge to edge; the arrowhead sits on the last point. */
function linkPoints(L: Layout, link: Link): Pt[] {
  const a = L.box[link.from], b = L.box[link.to];
  const ca = { x: a.x + a.w / 2, y: a.y + L.tileH / 2 };
  const cb = { x: b.x + b.w / 2, y: b.y + L.tileH / 2 };
  const pad = 3;
  const sx = Math.sign(cb.x - ca.x), sy = Math.sign(cb.y - ca.y);
  if (link.route === 'hv') {
    return [{ x: ca.x + sx * (a.w / 2 + pad), y: ca.y }, { x: cb.x, y: ca.y }, { x: cb.x, y: cb.y - sy * (L.tileH / 2 + pad) }];
  }
  if (link.route === 'vh') {
    // Out of the top/bottom, down/up to the target's row, then into its side.
    return [{ x: ca.x, y: ca.y + sy * (L.tileH / 2 + pad) }, { x: ca.x, y: cb.y }, { x: cb.x - sx * (b.w / 2 + pad), y: cb.y }];
  }
  if (link.route === 'hvh') {
    // Out of the side, along the channel between the columns, then into the target's side.
    const edgeA = ca.x + sx * (a.w / 2), edgeB = cb.x - sx * (b.w / 2);
    const ch = edgeA + (edgeB - edgeA) * 0.35;
    return [{ x: edgeA + sx * pad, y: ca.y }, { x: ch, y: ca.y }, { x: ch, y: cb.y }, { x: edgeB - sx * pad, y: cb.y }];
  }
  if (Math.abs(cb.x - ca.x) >= Math.abs(cb.y - ca.y)) {
    return [{ x: ca.x + sx * (a.w / 2 + pad), y: ca.y }, { x: cb.x - sx * (b.w / 2 + pad), y: cb.y }];
  }
  return [{ x: ca.x, y: ca.y + sy * (L.tileH / 2 + pad) }, { x: cb.x, y: cb.y - sy * (L.tileH / 2 + pad) }];
}

/**
 * Where a check/X marker goes: beside the middle of the connector's longest leg, never on the arrow
 * itself, on whichever side is clear of tiles.
 */
function markerPos(L: Layout, pts: Pt[]): Pt {
  let a = pts[0], b = pts[1];
  for (let k = 1; k < pts.length; k++) {
    const len = Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
    if (len >= Math.hypot(b.x - a.x, b.y - a.y) - 0.5) { a = pts[k - 1]; b = pts[k]; }
  }
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const vertical = Math.abs(a.x - b.x) < 0.5;
  const options = vertical ? [{ x: m.x + 13, y: m.y }, { x: m.x - 13, y: m.y }] : [{ x: m.x, y: m.y - 13 }, { x: m.x, y: m.y + 13 }];
  const r = 8.5;
  const clear = (pt: Pt) => Object.values(L.box).every((bx) => pt.x + r <= bx.x || pt.x - r >= bx.x + bx.w || pt.y + r <= bx.y || pt.y - r >= bx.y + L.tileH);
  return options.find(clear) ?? options[0];
}

/** A point on the connector's longest leg, a little before its middle so it stays clear of the arrowhead. */
function alongLine(L: Layout, pts: Pt[]): Pt {
  let a = pts[0], b = pts[1];
  for (let k = 1; k < pts.length; k++) {
    if (Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y) >= Math.hypot(b.x - a.x, b.y - a.y) - 0.5) { a = pts[k - 1]; b = pts[k]; }
  }
  if (Math.hypot(b.x - a.x, b.y - a.y) < 40) {
    const p = markerPos(L, pts);
    const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // Pull the beside-the-line spot in close: 10px from the line.
    return { x: m.x + Math.sign(p.x - m.x) * 10, y: m.y + Math.sign(p.y - m.y) * 10 };
  }
  const t = 0.4;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Slots that more than one chain passes through. */
function sharedSlots(p: Puzzle) {
  const chains: Record<string, Set<number>> = {};
  for (const l of p.links) for (const id of [l.from, l.to]) (chains[id] ??= new Set()).add(l.chain ?? 0);
  return chains;
}

// ---------- DOM helpers ----------

const app = document.getElementById('app')!;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const SVGNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&${({ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' } as Record<string, string>)[c]};`);
const ICONS = {
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  reset: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M9.3 9a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.5-2.7 4"/><path d="M12 17.5h.01"/></svg>',
  hint: '<svg viewBox="0 0 24 24"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z"/></svg>',
};

// Static shell
const top = el('header', 'top');
const levelsBtn = el('button', 'levels-btn', 'Levels');
const homeBtn = el('button', 'home-btn');
homeBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
homeBtn.setAttribute('aria-label', 'Home');
homeBtn.onclick = goHome;
// The level's name sits small in the middle of the header; the board gets the room.
const head = el('div', 'puzzle-head');
const nameEl = el('h2', 'puzzle-name');
const metaEl = el('div', 'puzzle-meta');
head.append(nameEl, metaEl);
top.append(homeBtn, head, levelsBtn);
const status = el('p', 'status');
status.setAttribute('aria-live', 'polite');
const main = el('div', 'main');
const panel = el('div', 'panel');
const boardEl = el('div', 'board');
// Misses as a row of X's at the top of the board: grey until a miss turns one red.
const missRow = el('div', 'miss-row');
panel.append(missRow, boardEl);
const bank = el('div', 'bank');
const reviewBar = el('div', 'review-bar');
const actions = el('div', 'actions');
const tool = (label: string, _icon: string, fn: () => void) => {
  const b = el('button', 'tool');
  b.innerHTML = `<span>${label}</span>`;
  b.onclick = fn;
  return b;
};
const undoBtn = tool('Undo', ICONS.undo, undo);
const clearBtn = tool('Clear', ICONS.reset, () => { if (!frozen()) { showClearConfirm = true; render(); } });
clearBtn.setAttribute('aria-label', 'Clear board');
const helpBtn = tool('Help', ICONS.help, help);
const hintBtn = tool('Hint', ICONS.hint, hint);
hintBtn.classList.add('hint-btn');
const hintCount = el('b', 'count');
hintBtn.append(hintCount);
const checkBtn = el('button', 'btn primary', 'Check');
checkBtn.onclick = check;
actions.append(undoBtn, clearBtn, helpBtn, hintBtn, checkBtn);
main.append(panel, bank);
const overlay = el('div');
// Takes whatever height is left, so the toolbar sits right under the bank on short boards.
const spacer = el('div', 'spacer');
app.append(top, status, main, actions, reviewBar, spacer, overlay);
const homeEl = el('div', 'home');
document.body.append(homeEl);

levelsBtn.onclick = () => openLevels('game');
bank.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('.tile')) return;
  if (selected?.from) returnWord(selected.word);
});
boardEl.addEventListener('click', (e) => {
  // Tapping empty board space drops a selection or closes a marker readout.
  const t = e.target as HTMLElement;
  if (t.closest('.node, .marker')) return;
  if (selected || focusLink != null) { selected = null; focusLink = null; render(); }
});

// ---------- Rendering ----------

/** One reserved line (two on Level 1, which teaches the rule), so feedback never moves the board. */
function setStatus(html: string, intro = false) {
  status.className = 'status' + (intro ? ' intro' : '') + (puzzle().intro ? ' two' : '');
  status.innerHTML = html ? `<span>${html}</span>` : '';
}

function renderStatus(p: Puzzle, b: BoardState) {
  const results = evalBoard(p, b.placements).results;
  if (focusLink != null && b.feedback?.[focusLink]) {
    const r = results[focusLink];
    return b.feedback[focusLink] === 'ok'
      ? setStatus(`<span class="good">✓ ${esc(r.display ?? '')}</span>`)
      : setStatus(`<span class="pair">${esc(r.left!)} → ${esc(r.right!)}</span> <span class="bad">doesn’t link</span>`);
  }
  if (showRules) return setStatus(RULES);
  if (hintMsg) return setStatus(hintMsg);
  if (hintLink != null) {
    const r = results[hintLink];
    return setStatus(`Read in arrow order: <span class="pair">${esc(r.left ?? '___')} + ${esc(r.right ?? '___')}</span>`);
  }
  if (selected) {
    return setStatus(selected.from
      ? `Move <span class="pair">${esc(selected.word)}</span> to a slot, or tap the bank to return it`
      : `Tap a highlighted slot for <span class="pair">${esc(selected.word)}</span>`);
  }
  if (solving || showPanel) return setStatus('<span class="good">Every link holds.</span>');
  if (isOut(b)) return setStatus('<span class="bad">Out of checks.</span> <span class="soft">Tap Continue.</span>');
  if (b.feedback) {
    const ok = b.feedback.filter((m) => m === 'ok').length;
    const bad = b.feedback.filter((m) => m === 'bad').length;
    const empty = slotIds(p).filter((s) => !b.placements[s]).length;
    const parts: string[] = [];
    if (ok) parts.push(`<span class="good">${ok} link${ok > 1 ? 's' : ''} hold${ok > 1 ? '' : 's'}</span>`);
    if (bad) parts.push(`<span class="bad">${bad} to revisit</span>`);
    if (empty) parts.push(`${empty} empty`);
    return setStatus(parts.join(' · ') + (bad && !seenMarkerTip && p.intro ? '<br><span class="soft">Tap a dashed arrow to see the pair.</span>' : ''));
  }
  // Level 1 teaches the rule on screen; later levels keep this line for feedback and Help.
  if (p.intro) return setStatus(`Every arrow reads as a phrase.<br>${esc(p.intro)}`, true);
  const filled = Object.keys(b.placements).length;
  return setStatus(filled && filled === slotIds(p).length ? '<span class="soft">Tap Check when you’re ready.</span>' : '');
}

function render() {
  const p = puzzle();
  const b = board();
  const placements = b.placements;

  renderFull();
  const d = currentDaily();
  nameEl.textContent = d ? 'Daily Chain' : p.title;
  metaEl.textContent = d
    ? `#${d.n} · ${prettyDate(d.date)}${dailyRec(d.id).result && !showPanel && !solving ? ' · Practice' : ''}`
    : `Level ${save.level + 1} · ${p.difficulty}`;
  renderMisses(b);
  renderStatus(p, b);

  // The board panel and the bank tray share the space between the feedback line and the action bar.
  // The spacer below the toolbar holds the rest, so count it as room the board may use.
  // Tall phones: Check gets its own full-width row under the tools.
  // Set the toolbar's shape before measuring: review mode swaps the toolbar for the review bar.
  app.classList.toggle('review', showPanel && !screen);
  app.classList.toggle('roomy', app.clientHeight >= 640);
  // Measure the free height with the panel collapsed, so the last board's panel height can't inflate it.
  panel.style.height = '0px';
  const avail = main.offsetHeight + spacer.offsetHeight;
  const Htot = avail - 2 * PANEL_PAD - 8 - (missRow.hidden ? 0 : MISS_ROW_H);
  const A = arrange(p, main.clientWidth - 2 * PANEL_PAD, Htot);
  const L = A.L;
  applyTileVars(L);
  bank.style.gridTemplateColumns = `repeat(${A.perRow}, var(--bank-w))`;
  bank.style.height = `${A.bankH}px`;
  main.classList.toggle('scroll', !A.fits);
  main.style.maxHeight = A.fits ? '' : `${avail}px`;
  // The board panel takes all the height the tray leaves, so the toolbar sits at the bottom of the screen.
  panel.style.height = A.fits ? `${Math.floor(avail - A.bankH - 8)}px` : '';
  renderBank(p, placements);
  renderBoard(p, b, L);
  renderReviewBar();

  const filled = Object.keys(placements).length;
  const out = isOut(b);
  undoBtn.disabled = !b.history.length || frozen();
  clearBtn.disabled = Object.keys(placements).length <= (b.hinted?.length ?? 0) || frozen();
  helpBtn.disabled = showPanel || solving;
  hintBtn.disabled = showPanel || solving;
  hintCount.textContent = String(save.hints.balance);
  hintCount.classList.toggle('empty', save.hints.balance <= 0);
  hintBtn.setAttribute('aria-label', `Hint, ${save.hints.balance} left`);
  checkBtn.disabled = (!filled && !out) || showPanel || solving;
  checkBtn.textContent = out ? 'Continue' : 'Check';
  app.classList.toggle('out', out);

  renderOverlay(p);
  syncTimer();
}

/** One X per Check the level allows to go wrong (the free misses, plus any extra Checks, plus the one that ends the try). */
function renderMisses(b: BoardState) {
  const show = !isDaily() && !showPanel && !solving;
  missRow.hidden = !show;
  if (!show) return;
  const total = FREE_MISSES + 1 + (b.extra ?? 0);
  const used = Math.min(total, b.misses ?? 0);
  const left = Math.max(0, total - used);
  missRow.replaceChildren();
  for (let i = 0; i < total; i++) {
    const x = el('span', 'miss-x' + (i < used ? ' used' : '') + (i === used && left === 1 ? ' last' : ''), '✕');
    x.setAttribute('aria-hidden', 'true');
    missRow.append(x);
  }
  missRow.setAttribute('role', 'img');
  missRow.setAttribute('aria-label', isOut(b) ? 'Out of checks' : left === 1 ? 'Last check' : `${left - 1} free miss${left - 1 === 1 ? '' : 'es'} left`);
}

function applyTileVars(L: Layout) {
  app.style.setProperty('--tile-h', `${L.tileH}px`);
  app.style.setProperty('--tile-fs', `${L.fs}px`);
  app.style.setProperty('--bank-w', `${L.slotW}px`);
}

function renderBank(p: Puzzle, placements: Placements) {
  bank.replaceChildren();
  bank.classList.toggle('return-target', !!selected?.from);
  for (const w of p.bank) {
    if (slotOf(placements, w)) { const u = el('div', 'used'); u.setAttribute('aria-hidden', 'true'); bank.append(u); continue; }
    bank.append(tileEl(w, null));
  }
}

function renderBoard(p: Puzzle, b: BoardState, L: Layout) {
  const placements = b.placements;
  boardEl.style.width = `${L.w}px`;
  boardEl.style.height = `${L.h + 2 * BOARD_PAD_Y}px`;

  boardEl.replaceChildren();

  const solvedView = solving || showPanel;
  const fb = b.feedback ?? [];
  const chains = sharedSlots(p);

  const svg = svgEl('svg', { class: 'links', width: L.w, height: L.h, viewBox: `0 0 ${L.w} ${L.h}` });
  svg.style.top = `${BOARD_PAD_Y}px`;
  const defs = svgEl('defs', {});
  for (const [id, color] of [['c0', '#4a4fc4'], ['c1', '#9157d6'], ['ok', '#2e7d4f'], ['bad', '#b4532a'], ['hint', '#2b2b2f']]) {
    const m = svgEl('marker', { id: `ah-${id}`, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto', markerUnits: 'userSpaceOnUse' });
    m.append(svgEl('path', { d: 'M0,0.5 L10,5 L0,9.5 z', fill: color }));
    defs.append(m);
  }
  svg.append(defs);

  const hintNodes = new Set<string>();
  const markers: HTMLElement[] = [];
  p.links.forEach((link, i) => {
    const pts = linkPoints(L, link);
    const chain = `c${link.chain ?? 0}`;
    const mark = solvedView ? 'ok' : fb[i] ?? null;
    let cls = `conn ${chain}`, head = chain;
    if (solvedView) { cls += solving ? ' solved anim' : ' solved'; head = 'ok'; }
    else if (mark) { cls += ` ${mark}`; head = mark; }
    if (focusLink === i) cls += ' focus';
    if (hintLink === i) { cls += ' hint'; head = 'hint'; hintNodes.add(link.from); hintNodes.add(link.to); }
    const path = svgEl('path', { class: cls, d: pts.map((pt, k) => `${k ? 'L' : 'M'}${pt.x},${pt.y}`).join(' '), 'marker-end': `url(#ah-${head})` });
    if (solving) path.style.animationDelay = `${i * 90}ms`;
    svg.append(path);

    // Links to revisit: dashed rust with a small × on the line. The wide invisible stroke makes the
    // whole connector tappable to read its pair. Links that hold are just solid green.
    if (mark === 'bad' && !solvedView) {
      const r = evalLink(p, link, placements);
      const pick = () => {
        focusLink = focusLink === i ? null : i;
        seenMarkerTip = true;
        selected = null; hintLink = null;
        render();
      };
      const hit = svgEl('path', { class: 'hit', d: path.getAttribute('d')! });
      hit.addEventListener('click', pick);
      svg.append(hit);
      // On a short leg the × would hide the dashes, so it sits just beside the line instead.
      const m = alongLine(L, pts);
      const btn = el('button', `marker bad${focusLink === i ? ' focus' : ''}`);
      btn.style.left = `${m.x}px`;
      btn.style.top = `${m.y + BOARD_PAD_Y}px`;
      btn.innerHTML = '<span>×</span>';
      btn.setAttribute('aria-label', `${r.left} then ${r.right}: to revisit`);
      btn.onclick = pick;
      markers.push(btn);
    }
  });
  boardEl.append(svg);

  for (const n of p.nodes) {
    const box = L.box[n.id];
    const node = el('div', `node ${n.kind}`);
    node.style.left = `${box.x}px`;
    node.style.top = `${box.y + BOARD_PAD_Y}px`;
    node.style.width = `${box.w}px`;
    if (hintNodes.has(n.id)) node.classList.add('hint-node');
    if (n.kind === 'fixed') {
      node.textContent = n.word!;
      if (chains[n.id]?.has(1)) node.classList.add('c1');
    } else {
      const ch = chains[n.id] ?? new Set([0]);
      if (ch.size > 1) node.classList.add('shared');
      else if (ch.has(1)) node.classList.add('c1');
      node.dataset.slot = n.id;
      node.setAttribute('role', 'button');
      node.tabIndex = 0;
      const w = placements[n.id];
      if (w) {
        node.classList.add('filled');
        node.append(tileEl(w, n.id));
        node.setAttribute('aria-label', `Slot with ${w}`);
      } else {
        node.classList.add('empty');
        node.append(el('span', 'dots', '···'));
        node.setAttribute('aria-label', ch.size > 1 ? 'Empty shared slot' : 'Empty slot');
        if (selected) node.classList.add('target');
      }
      if (solvedView) {
        if (solving) node.classList.add('solved-node');
        const t = node.querySelector<HTMLElement>('.tile');
        if (t && solving) t.style.animationDelay = `${120 + p.links.findIndex((l) => l.from === n.id || l.to === n.id) * 90}ms`;
      }
      node.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.tile')) return;
        if (selected) placeWord(selected.word, n.id);
      });
      node.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && selected && !placements[n.id]) { e.preventDefault(); placeWord(selected.word, n.id); }
      });
    }
    boardEl.append(node);
  }
  boardEl.append(...markers);
}

/** Read-only review of a solved board: the bank and controls give way to a way back to the results. */
function renderReviewBar() {
  reviewBar.replaceChildren();
  if (!showPanel || screen) return;
  reviewBar.append(el('span', 'note', 'Solved board · read-only'));
  const back = el('button', 'btn primary', 'Back to results');
  back.onclick = () => { screen = isDaily() ? 'daily' : 'results'; render(); };
  reviewBar.append(back);
}

/** Links in main-chain order, then the side branches, using each pair's stored spelling. */
function orderedPhrases(p: Puzzle) {
  const results = evalBoard(p, board().placements).results;
  return p.links
    .map((l, i) => ({ chain: l.chain ?? 0, i, r: results[i] }))
    .sort((a, b) => a.chain - b.chain || a.i - b.i)
    .map((x) => x.r);
}

/** Confetti of little word tiles that pops out of the tick. */
function burst() {
  const b = el('div', 'burst');
  b.setAttribute('aria-hidden', 'true');
  const colors = ['#ffd166', '#7ce0f2', '#ff8fa3', '#9d8cff', '#7ee2a8', '#ffffff'];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + (i % 2) * 0.17;
    const d = 70 + (i % 3) * 26;
    const c = el('i');
    c.style.setProperty('--x', `${Math.cos(a) * d}px`);
    c.style.setProperty('--y', `${Math.sin(a) * d}px`);
    c.style.setProperty('--r', `${(i * 47) % 360}deg`);
    c.style.background = colors[i % colors.length];
    b.append(c);
  }
  return b;
}

function renderScreen(p: Puzzle) {
  if (!screen) { celebrate = false; return; }
  const done = allSolved();
  const view = el('div', 'screen');
  view.setAttribute('role', 'dialog');
  if (screen === 'daily') {
    renderDailyResult(p, view);
  } else if (screen === 'results') {
    view.classList.add('results');
    const body = el('div', 'results-body');
    const tick = el('div', 'tick', '✓');
    tick.setAttribute('aria-hidden', 'true');
    body.append(
      tick,
      el('h2', '', done ? 'All puzzles solved' : 'Puzzle solved'),
      el('p', 'r-title', p.title),
      el('p', 'r-level', `Level ${save.level + 1} · ${p.difficulty}`),
    );
    if (celebrate) tick.append(burst());
    const used = board().hinted?.length ?? 0;
    if (used) body.append(el('p', 'r-note', `${used} hint${used > 1 ? 's' : ''} used`));
    if (earnedHint) body.append(el('p', 'r-note good', '+1 free hint'));
    const btns = el('div', 'results-actions');
    const primary = el('button', 'btn primary', done ? 'Choose a puzzle' : 'Next puzzle');
    primary.onclick = done ? () => openLevels('home') : nextPuzzle;
    const links = el('button', 'btn', 'View links');
    links.onclick = () => { screen = 'links'; render(); };
    const review = el('button', 'link-btn', 'Review board');
    review.onclick = () => { screen = null; render(); };
    btns.append(primary, links, review);
    view.append(body, btns);
  } else {
    view.classList.add('links-page');
    const hd = el('div', 'links-head');
    const back = el('button', 'back', '‹ Back');
    back.onclick = () => { screen = isDaily() ? 'daily' : 'results'; render(); };
    const t = el('div', 'links-title');
    const dd = currentDaily();
    t.append(el('h2', '', 'Links'), el('p', '', dd ? `Daily #${dd.n} · ${prettyDate(dd.date)}` : `${p.title} · Level ${save.level + 1}`));
    hd.append(back, t);
    const list = el('ol', 'links-list');
    for (const r of orderedPhrases(p)) {
      const li = el('li');
      li.append(el('span', 'phrase', r.display ?? ''), el('span', 'pair', `${r.left} → ${r.right}`));
      list.append(li);
    }
    view.append(hd, list);
  }
  overlay.append(view);
}

// ---------- Daily results ----------

function renderDailyResult(p: Puzzle, view: HTMLElement) {
  const d = currentDaily()!;
  const r = dailyRec(d.id).result!;
  const today = todaysBoard()?.id === d.id;
  view.classList.add('results', 'daily-results');
  const body = el('div', 'results-body');
  const tick = el('div', 'tick', '✓');
  tick.setAttribute('aria-hidden', 'true');
  if (celebrate && dailyRec(d.id).result && !practiceSolve) tick.append(burst());
  const heading = practiceSolve ? 'Practice run solved' : today && r.onTime ? 'Today’s chain solved' : r.onTime ? `Daily #${d.n} solved` : 'Catch-up solve';
  body.append(tick, el('h2', '', heading), el('p', 'r-title', `Daily Chain #${d.n}`), el('p', 'r-level', prettyDate(d.date)));
  // The first completed result, never replaced by replays.
  const facts = el('ul', 'facts');
  const fact = (text: string, cls = '') => facts.append(el('li', cls, text));
  fact(r.firstCheck ? 'First-check solve' : 'First check missed', r.firstCheck ? 'good' : '');
  fact(r.helped ? (r.hints ? `Solved with ${r.hints} hint${r.hints > 1 ? 's' : ''}` : 'Solved with help') : 'No hints');
  if (save.prefs.showTime) fact(`Time ${formatTime(r.ms)}`);
  fact(r.onTime ? `On time · streak ${streak(save.dailies)}` : 'Catch-up · counts as completed, no streak credit', 'soft');
  body.append(facts);
  if (practiceSolve) body.append(el('p', 'r-note', 'Practice run. Your first result is kept.'));
  // Time stays hidden unless the player opts in, here and on the share card.
  const tg = el('label', 'time-toggle');
  const cb = el('input');
  cb.type = 'checkbox'; cb.checked = save.prefs.showTime;
  cb.onchange = () => { save.prefs.showTime = cb.checked; persist(); render(); };
  tg.append(cb, el('span', '', 'Show time on results and share'));
  body.append(tg);
  const preview = el('pre', 'share-preview', shareText(d, p, r, save.prefs.showTime));
  preview.setAttribute('aria-label', 'Share preview');
  body.append(preview);
  if (toast) body.append(el('p', 'r-note good toast', toast));
  if (toast && lastCopyFallback) {
    const ta = el('textarea', 'copy-fallback');
    ta.readOnly = true; ta.value = lastCopyFallback;
    body.append(ta);
  }

  const btns = el('div', 'results-actions');
  const share = el('button', 'btn primary', 'Share Result');
  share.onclick = () => { void shareResult(d, p); };
  const copy = el('button', 'btn', 'Copy challenge link');
  copy.onclick = () => { void copyText(challengeLink(d), 'Challenge link copied'); };
  const links = el('button', 'btn', 'View links');
  links.onclick = () => { screen = 'links'; toast = ''; render(); };
  const row = el('div', 'link-row');
  const review = el('button', 'link-btn', 'Review board');
  review.onclick = () => { screen = null; toast = ''; render(); };
  const home = el('button', 'link-btn', 'Home');
  home.onclick = goHome;
  row.append(review, home);
  const pair = el('div', 'btn-row');
  copy.textContent = 'Copy link';
  pair.append(copy, links);
  btns.append(share, pair, row);
  view.append(body, btns);
}

async function shareResult(d: DailyBoard, p: Puzzle) {
  const r = dailyRec(d.id).result!;
  const text = shareText(d, p, r, save.prefs.showTime);
  const url = challengeLink(d);
  try {
    if (navigator.share) { await navigator.share({ text, url }); return; }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
  }
  await copyText(`${text}\n${url}`, 'Result copied. Paste it to a friend.');
}

async function copyText(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast = done; lastCopyFallback = ''; }
  catch {
    // Clipboard blocked (some embedded views): select the text so it can be copied by hand.
    toast = 'Copy blocked here. Long-press the link below to copy it.';
    lastCopyFallback = text;
  }
  render();
}
let lastCopyFallback = '';

// ---------- Home ----------

const STATE_LABEL = { today: 'Today', 'in-progress': 'In progress', completed: 'Completed', missed: 'Missed', upcoming: 'Upcoming' } as const;

let lastFullView: string | null = null;
function renderFull() {
  const full = view !== 'game';
  homeEl.hidden = !full;
  document.body.classList.toggle('on-home', full);
  homeEl.replaceChildren();
  if (!full) { lastFullView = null; return; }
  // A new screen starts at its top, not at the scroll position of the one before.
  if (view !== lastFullView) { homeEl.scrollTop = 0; lastFullView = view; }
  if (view === 'home') renderHomeScreen();
  else if (view === 'dailyhub') renderDailyHub();
  else renderLevelGrid();
}

/** "Dec 19 · Solved · 3-day streak" and friends: one line for the Daily Chain entry. */
function dailyStatusLine() {
  const today = todaysBoard();
  if (!today) return 'Pilot finished · past boards inside';
  const rec = save.dailies[today.id];
  const date = prettyDate(today.date).replace(/^\w+, /, '');
  const sk = streak(save.dailies);
  if (rec?.result) return `${date} · Solved${sk ? ` · ${sk}-day streak` : ''}`;
  if (dailyStarted(today.id)) return `${date} · In progress`;
  return `${date} · Ready${sk ? ` · ${sk}-day streak` : ''}`;
}

/** The brand wordmark, WORDL(O)CK with the Orb, drawn crisp for the screen. */
function wordmark(cssW: number) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const h = cssW * 0.24;
  const { cv, g } = canvasOf(cssW * dpr, h * dpr);
  // Leave room round the letters so their glow fades out inside the canvas.
  drawGameWordmark(g, cv.width / 2, cv.height / 2, Math.min(cv.width * 0.9, cv.height * 2.6));
  cv.style.width = `${cssW}px`;
  cv.style.height = `${h}px`;
  cv.className = 'wordmark';
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', 'Wordlock');
  return cv;
}

/** Hero art: two chains crossing at a glowing open tile, in the game's own shapes. */
function heroArt() {
  const d = el('div', 'hero');
  d.setAttribute('aria-hidden', 'true');
  const tile = (x: number, y: number, w: string, cls: string, delay: number) =>
    `<g class="ht ${cls}" style="animation-delay:${delay}s"><rect x="${x - 46}" y="${y - 17}" width="92" height="34" rx="9"/><text x="${x}" y="${y + 6}">${w}</text></g>`;
  const arrow = (x1: number, y1: number, x2: number, y2: number, cls: string) =>
    `<line class="ha ${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#hh-${cls})"/>`;
  d.innerHTML = `<svg viewBox="0 0 320 196">
    <defs>
      <marker id="hh-a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0.5 L10,5 L0,9.5z" fill="#9fb2ff"/></marker>
      <marker id="hh-b" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0.5 L10,5 L0,9.5z" fill="#d2a8ff"/></marker>
      <radialGradient id="hglow"><stop offset="0" stop-color="#ffd166" stop-opacity=".55"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></radialGradient>
      <linearGradient id="hcore" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#ffb547"/></linearGradient>
    </defs>
    <circle cx="160" cy="98" r="78" fill="url(#hglow)" class="hpulse"/>
    ${arrow(100, 98, 117, 98, 'a')}${arrow(201, 98, 218, 98, 'a')}
    ${arrow(160, 54, 160, 75, 'b')}${arrow(160, 121, 160, 142, 'b')}
    ${tile(52, 98, 'FLASH', 'c-cyan', 0)}
    ${tile(268, 98, 'HOUSE', 'c-pink', 0.6)}
    ${tile(160, 34, 'SUN', 'c-violet', 0.3)}
    ${tile(160, 162, 'BULB', 'c-green', 0.9)}
    <g class="hcore-g"><rect x="122" y="80" width="76" height="36" rx="10" fill="url(#hcore)"/><text x="160" y="105" class="hq">?</text></g>
    <g class="spark"><path d="M286 30l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/><path d="M30 156l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M40 28l2 4 4 2-4 2-2 4-2-4-4-2 4-2z"/><path d="M282 164l2 4 4 2-4 2-2 4-2-4-4-2 4-2z"/></g>
  </svg>`;
  return d;
}

const ICON = {
  grid: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
  bulb: '<svg viewBox="0 0 24 24"><path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z"/></svg>',
  flame: '<svg viewBox="0 0 24 24"><path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.6-5.3 3.6-8.3.5 1.9 1.5 2.9 2.6 3.4C12 7 13 4.6 15 3c-.1 3.3 3.5 5.6 3.5 11.2 0 4-2.7 6.8-6.5 6.8Z"/></svg>',
};

function renderHomeScreen() {
  const wrap = el('div', 'home-inner home-simple');
  const W = Math.min(window.innerWidth, 560) - 40;
  const title = el('h1', 'home-title');
  title.append(wordmark(Math.min(W, 330)));
  wrap.append(title, heroArt());

  // Campaign first: always the next campaign level, whatever was opened last.
  const ci = campaignIndex();
  const cq = PUZZLES[ci];
  const stack = el('div', 'play-stack');
  const camp = el('div', 'play-block');
  const kick = el('div', 'play-title');
  kick.innerHTML = `<span class="play-lv">Level ${ci + 1}</span> · ${esc(cq.title)}`;
  // Plain title kept for assistive tech and tests.
  kick.dataset.title = cq.title;
  camp.append(kick);
  const playBtn = el('button', 'btn primary play-btn', `${hasProgress(cq.id) && !save.solved[cq.id] ? 'Resume' : 'Play'} Level ${ci + 1}`);
  playBtn.onclick = () => goLevel(ci);
  camp.append(playBtn);
  // A replay (or another level) left part-way through gets a smaller way back.
  const other = save.level;
  const oq = PUZZLES[other];
  if (other !== ci && hasProgress(oq.id) && !(save.solved[oq.id] && evalBoard(oq, save.boards[oq.id].placements).solved)) {
    const rb = el('button', 'link-btn resume-other', save.solved[oq.id] ? `Resume replay · Level ${other + 1}` : `Resume Level ${other + 1}`);
    rb.onclick = () => goLevel(other);
    camp.append(rb);
  }
  stack.append(camp);

  // Daily Chain directly below, with one short status line under it.
  const today = todaysBoard();
  const solvedToday = !!(today && save.dailies[today.id]?.result);
  const daily = el('div', 'play-block daily-block');
  const db = el('button', 'btn daily-btn', 'Daily Chain');
  db.onclick = openDailyHub;
  const line = dailyStatusLine();
  db.setAttribute('aria-label', `Daily Chain, ${line}`);
  daily.append(db, el('div', 'daily-status' + (solvedToday ? ' solved' : ''), line));
  stack.append(daily);
  wrap.append(stack);

  // Three matching cards: Levels, Hints, Streak.
  const solvedCount = PUZZLES.filter((q) => save.solved[q.id]).length;
  const sk = streak(save.dailies);
  const cards = el('div', 'home-cards');
  const card = (cls: string, icon: string, name: string, value: string, label: string, fn: () => void) => {
    const c = el('button', `home-tile ${cls}`);
    c.innerHTML = `<span class="ht-icon">${icon}</span><span class="ht-name">${name}</span><span class="ht-val">${value}</span>`;
    c.setAttribute('aria-label', label);
    c.onclick = fn;
    return c;
  };
  cards.append(
    card('levels-entry', ICON.grid, 'Levels', `${solvedCount}/${PUZZLES.length}`, `Levels, ${solvedCount} of ${PUZZLES.length} solved`, () => openLevels('home')),
    card('hints-entry', ICON.bulb, 'Hints', String(save.hints.balance), `Hints, ${save.hints.balance} left`, () => { showHintSheet = true; render(); }),
    card('streak-entry', ICON.flame, 'Streak', sk ? `${sk} day${sk > 1 ? 's' : ''}` : '0', `Daily streak, ${sk} day${sk === 1 ? '' : 's'}`, openDailyHub),
  );
  wrap.append(cards);
  homeEl.append(wrap);

  if (showHintSheet) {
    const modal = el('div', 'modal');
    const closeIt = () => { showHintSheet = false; render(); };
    modal.onclick = (e) => { if (e.target === modal) closeIt(); };
    const sheet = el('div', 'sheet hint-shop');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Hints');
    const hd = el('div', 'sheet-head');
    const close = el('button', 'close', 'Close');
    close.onclick = closeIt;
    hd.append(el('h2', '', `${save.hints.balance} hint${save.hints.balance === 1 ? '' : 's'}`), close);
    const get = el('button', 'btn primary', 'Get 5 more hints');
    get.onclick = async () => { await requestMoreHints(save.hints); persist(); render(); };
    sheet.append(hd,
      el('p', '', 'On any puzzle, Hint locks one correct word into the board.'),
      el('p', 'soft', 'You earn a free hint every 5 puzzles you solve. In the prototype, more hints are free.'),
      adButton('Watch an ad for a hint', adForHint),
      get);
    modal.append(sheet);
    homeEl.append(modal);
  }
}


/** Daily Chain screen: today's board, the streak, and the past seven days (results and catch-ups). */
function renderDailyHub() {
  const wrap = el('div', 'home-inner');
  const hd = el('div', 'screen-head');
  const back = el('button', 'back', '‹ Home');
  back.onclick = goHome;
  hd.append(back, el('h1', 'screen-title', 'Daily Chain'));
  wrap.append(hd);

  const today = todaysBoard();
  const card = el('section', 'home-card daily-card');
  if (today) {
    const rec = save.dailies[today.id];
    const st = dailyState(today, rec, dailyStarted(today.id));
    card.append(el('div', 'card-kicker', 'Today'), el('div', 'card-title', `#${today.n} · ${prettyDate(today.date)}`));
    if (rec?.result) {
      card.append(el('div', 'card-line good', 'Today’s chain solved ✓'), el('div', 'card-line soft', resultLines(rec.result, save.prefs.showTime)));
      const b = el('button', 'btn primary', 'View result');
      b.onclick = () => openDaily(today.id);
      const pr = el('button', 'link-btn', 'Practice today’s board');
      pr.onclick = () => openDaily(today.id, true);
      card.append(b, pr);
    } else {
      card.append(el('div', 'card-line soft', st === 'in-progress' ? 'In progress. Your board is saved.' : 'One board for everyone today.'));
      const b = el('button', 'btn primary', st === 'in-progress' ? 'Resume' : 'Play today’s chain');
      b.onclick = () => openDaily(today.id);
      card.append(b);
    }
  } else {
    card.append(el('div', 'card-line soft', 'The seven pilot dailies are done. Past boards are below.'));
  }
  const sk = streak(save.dailies);
  card.append(el('div', 'card-line streak', sk ? `On-time streak: ${sk} day${sk > 1 ? 's' : ''}` : 'Solve a board on its day to start a streak.'));
  wrap.append(card);

  const past = recentBoards().filter((d) => d.id !== today?.id);
  if (past.length) {
    const sec = el('section', 'home-card archive');
    sec.append(el('div', 'card-kicker', 'Past seven days'));
    for (const d of past) {
      const rec = save.dailies[d.id];
      const st = dailyState(d, rec, dailyStarted(d.id));
      const r = el('div', `arch-row ${st}`);
      const txt = el('div', 'arch-txt');
      txt.append(el('div', 'nm', `#${d.n} · ${prettyDate(d.date)}`));
      if (rec?.result) txt.append(el('div', 'df', rec.result.onTime ? 'Completed on time' : 'Completed · catch-up'));
      const chip = el('span', `chip ${st}`, STATE_LABEL[st]);
      const act = el('button', 'btn small', rec?.result ? 'Result' : st === 'in-progress' ? 'Resume' : st === 'missed' ? 'Catch up' : 'Play');
      act.onclick = () => openDaily(d.id);
      r.append(chip, txt, act);
      if (rec?.result) {
        const pr = el('button', 'link-btn small', 'Practice');
        pr.onclick = () => openDaily(d.id, true);
        r.append(pr);
      }
      sec.append(r);
    }
    wrap.append(sec);
  }
  homeEl.append(wrap);
}

/** Levels as numbered tiles, one 20-level range at a time. */
function renderLevelGrid() {
  const wrap = el('div', 'levels-screen');
  const hd = el('div', 'screen-head levels-head');
  const close = el('button', 'x-close', '×');
  close.setAttribute('aria-label', levelsFrom === 'game' ? 'Close, back to the puzzle' : 'Close, back to Home');
  close.onclick = () => { levelDetail = null; if (levelsFrom === 'game') { view = 'game'; render(); } else goHome(); };
  hd.append(el('h1', 'screen-title', 'Levels'), close);
  wrap.append(hd);

  // Range selector: always reachable above the grid, current range centred.
  const ranges = Math.ceil(PUZZLES.length / PACK);
  const chips = el('div', 'range-chips');
  for (let r = 0; r < ranges; r++) {
    const a = r * PACK + 1, b = Math.min(PUZZLES.length, a + PACK - 1);
    const all = PUZZLES.slice(a - 1, b).every((q) => save.solved[q.id]);
    const c = el('button', 'range-chip' + (r === levelsRange ? ' on' : '') + (all ? ' done' : ''), `${a}–${b}`);
    c.setAttribute('aria-label', `Levels ${a}–${b}${all ? ', all solved' : ''}`);
    c.setAttribute('aria-pressed', String(r === levelsRange));
    c.onclick = () => { levelsRange = r; levelDetail = null; render(); };
    chips.append(c);
  }
  wrap.append(chips);
  requestAnimationFrame(() => {
    const on = chips.querySelector<HTMLElement>('.on');
    if (on) chips.scrollLeft = on.offsetLeft - (chips.clientWidth - on.offsetWidth) / 2 - chips.offsetLeft;
  });
  const lo = levelsRange * PACK, hi = Math.min(PUZZLES.length, lo + PACK);
  const done = PUZZLES.slice(lo, hi).filter((q) => save.solved[q.id]).length;
  const prog = el('p', 'range-progress', `${done} of ${hi - lo} solved`);
  prog.setAttribute('aria-label', `Levels ${lo + 1}–${hi}: ${done} of ${hi - lo} solved`);
  wrap.append(prog);

  const grid = el('div', 'level-grid');
  const ci = campaignIndex();
  for (let i = lo; i < hi; i++) {
    const q = PUZZLES[i];
    const solved = !!save.solved[q.id];
    const unlocked = isUnlocked(i);
    const started = !solved && hasProgress(q.id);
    const t = el('button', 'level-tile' + (solved ? ' solved' : '') + (i === ci ? ' target' : '') + (started ? ' started' : '') + (unlocked ? '' : ' locked') + (levelDetail === i ? ' picked' : ''));
    t.append(el('span', 'lt-num', String(i + 1)));
    if (solved) t.append(el('span', 'lt-check', '✓'));
    else if (started) t.append(el('span', 'lt-dot'));
    const state = solved ? 'solved' : !unlocked ? 'locked' : started ? 'in progress' : i === ci ? 'next up' : 'not started';
    t.setAttribute('aria-label', `Level ${i + 1}, ${q.title}, ${q.difficulty}, ${state}`);
    t.disabled = !unlocked;
    t.onclick = () => { if (solved) { levelDetail = levelDetail === i ? null : i; render(); } else goLevel(i); };
    grid.append(t);
  }
  wrap.append(grid);

  // A solved level: its title, difficulty and Replay, in a card under the grid.
  if (levelDetail != null && levelDetail >= lo && levelDetail < hi) {
    const i = levelDetail, q = PUZZLES[i];
    const card = el('section', 'level-detail');
    card.setAttribute('aria-label', `Level ${i + 1}, ${q.title}`);
    const txt = el('div', 'ld-txt');
    txt.append(el('div', 'ld-title', `Level ${i + 1} · ${q.title}`), el('div', 'ld-meta', `${q.difficulty} · Solved`));
    const replay = el('button', 'btn primary ld-replay', 'Replay');
    replay.onclick = () => { levelDetail = null; goLevel(i, true); };
    card.append(txt, replay);
    wrap.append(card);
  }

  // The open board can be cleared from here (it has no toolbar button of its own).
  if (levelsFrom === 'game') {
    const rr = el('div', 'reset-row');
    rr.append(el('span', '', `Clear every word from ${isDaily() ? `Daily #${currentDaily()!.n}` : `Level ${save.level + 1}`}.`));
    const rb = el('button', 'btn small', 'Reset puzzle');
    rb.disabled = Object.keys(board().placements).length === (board().hinted?.length ?? 0) && !showPanel;
    rb.onclick = () => {
      view = 'game';
      if (showPanel) restartCurrent(); // a solved board starts over
      else resetPuzzle();
    };
    rr.append(rb);
    wrap.append(rr);
  }
  homeEl.append(wrap);
}

function renderOverlay(p: Puzzle) {
  overlay.replaceChildren();
  renderScreen(p);
  if (showRulesSheet) {
    const modal = el('div', 'modal');
    const closeIt = () => { showRulesSheet = false; render(); };
    modal.onclick = (e) => { if (e.target === modal) closeIt(); };
    const sheet = el('div', 'sheet rules-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'How to play');
    const hd = el('div', 'sheet-head');
    const close = el('button', 'close', 'Close');
    close.onclick = closeIt;
    hd.append(el('h2', '', 'How to play'), close);
    const ol = el('ol');
    for (const t of [
      'Each arrow reads as a two-word phrase, in the arrow’s direction: SEED → MONEY reads “seed money.”',
      'Drag or tap words from the tray into the dashed slots. A word where chains cross has to fit every arrow that touches it.',
      'Tap Check when the board is full. Links that hold turn green; dashed rust arrows need another look. Tap one to see its pair.',
      'You get two free misses per level. Miss a third time and you can watch an ad or use a hint to keep going, or start over.',
      'Stuck? Hint locks one correct word into the board.',
    ]) ol.append(el('li', '', t));
    const ok = el('button', 'btn primary', 'Got it');
    ok.onclick = closeIt;
    sheet.append(hd, ol, ok);
    modal.append(sheet);
    overlay.append(modal);
  }
  if (showHintShop) {
    // Stand-in for the purchase screen: out of hints, offer more.
    const modal = el('div', 'modal');
    modal.onclick = (e) => { if (e.target === modal) { showHintShop = false; render(); } };
    const sheet = el('div', 'sheet hint-shop');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Out of hints');
    const hd = el('div', 'sheet-head');
    const close = el('button', 'close', 'Close');
    close.onclick = () => { showHintShop = false; render(); };
    hd.append(el('h2', '', 'Out of hints'), close);
    const get = el('button', 'btn primary', 'Get 5 more hints');
    get.onclick = () => { void buyHints(); };
    sheet.append(hd,
      el('p', '', 'A hint locks one correct word into the board.'),
      el('p', 'soft', `You also earn a free hint every 5 puzzles you solve. In the prototype, more hints are free.`),
      adButton('Watch an ad for a hint', adForHint),
      get);
    modal.append(sheet);
    overlay.append(modal);
  }
  if (showOutSheet && isOut()) {
    const modal = el('div', 'modal');
    const closeIt = () => { if (!adBusy) { showOutSheet = false; render(); } };
    modal.onclick = (e) => { if (e.target === modal) closeIt(); };
    const sheet = el('div', 'sheet out-sheet');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Out of checks');
    const hd = el('div', 'sheet-head');
    const close = el('button', 'close', 'Close');
    close.onclick = closeIt;
    hd.append(el('h2', '', 'Out of checks'), close);
    const n = save.hints.balance;
    const useHint = el('button', 'btn out-hint', n ? `Use a hint, it locks a word (${n})` : 'No hints left');
    useHint.disabled = !n || adBusy;
    useHint.onclick = continueWithHint;
    const over = el('button', 'link-btn out-over', 'Start over with a clear board');
    over.disabled = adBusy;
    over.onclick = startOver;
    sheet.append(hd,
      el('p', '', 'That was your third miss. Get one more Check:'),
      adButton('Watch an ad', continueWithAd, 'primary'),
      useHint,
      over);
    modal.append(sheet);
    overlay.append(modal);
  }
  if (showClearConfirm) {
    const modal = el('div', 'modal');
    const closeIt = () => { showClearConfirm = false; render(); };
    modal.onclick = (e) => { if (e.target === modal) closeIt(); };
    const sheet = el('div', 'sheet confirm-sheet');
    sheet.setAttribute('role', 'alertdialog');
    sheet.setAttribute('aria-label', 'Clear the board?');
    const row = el('div', 'confirm-row');
    const cancel = el('button', 'btn quiet', 'Cancel');
    cancel.onclick = closeIt;
    const yes = el('button', 'btn primary confirm-clear', 'Clear');
    yes.onclick = clearBoard;
    row.append(cancel, yes);
    sheet.append(el('h2', '', 'Clear the board?'),
      el('p', 'soft', board().hinted?.length ? 'Every word goes back to the tray. Hinted words stay.' : 'Every word goes back to the tray.'),
      row);
    modal.append(sheet);
    overlay.append(modal);
  }
}

/** A "watch an ad" button with a small TEST AD tag. It waits while an ad plays. */
function adButton(label: string, fn: () => void, kind = '') {
  const b = el('button', `btn ad-btn ${kind}`.trim());
  b.innerHTML = `<span>${esc(label)}</span><span class="ad-tag">AD</span>`;
  b.disabled = adBusy;
  if (adBusy) b.querySelector('span')!.textContent = 'Loading ad…';
  b.onclick = () => { void fn(); };
  if (!adNote) return b;
  const wrap = el('div', 'ad-wrap');
  wrap.append(b, el('p', 'ad-note', adNote));
  return wrap;
}

// ---------- Tiles: tap and drag ----------

function tileEl(word: string, from: string | null) {
  const t = el('button', 'tile', word);
  t.dataset.word = word;
  t.type = 'button';
  t.setAttribute('aria-label', from ? `${word}, placed` : word);
  if (selected?.word === word) t.classList.add('selected');
  if (from && isHinted(from)) {
    t.classList.add('hinted');
    t.setAttribute('aria-label', `${word}, placed by a hint`);
    t.onclick = () => { if (!showPanel && !solving) { selected = null; hintMsg = `<span class="pair">${esc(word)}</span> came from a hint and stays put.`; render(); } };
    return t;
  }
  t.addEventListener('pointerdown', (e) => startPointer(e, t, word, from));
  t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapTile(word, from); } });
  return t;
}

function tapTile(word: string, from: string | null) {
  if (frozen()) { if (isOut()) { showOutSheet = true; render(); } return; }
  markStarted();
  if (selected?.word === word) { selected = null; render(); return; }
  if (from) {
    // A word in hand replaces the tapped tile (the displaced word goes back to the bank, or swaps slots).
    if (selected) { placeWord(selected.word, from); return; }
  } else {
    // A placed word in hand: tapping anywhere in the bank, a bank word included, sends it back.
    if (selected?.from) { returnWord(selected.word); return; }
    // Only one place it can go: put it there straight away.
    const slots = slotIds(puzzle());
    const empties = slots.filter((s) => !board().placements[s]);
    if (slots.length === 1) { placeWord(word, slots[0]); return; }
    if (empties.length === 1) { placeWord(word, empties[0]); return; }
  }
  selected = { word, from };
  hintLink = null; focusLink = null; showRules = false; hintMsg = '';
  render();
}

interface Drag {
  word: string; from: string | null; el: HTMLElement; id: number;
  sx: number; sy: number; ox: number; oy: number; ghost?: HTMLElement; over?: HTMLElement | null;
}
let drag: Drag | null = null;

function startPointer(e: PointerEvent, t: HTMLElement, word: string, from: string | null) {
  if (isOut() && !showPanel) { showOutSheet = true; render(); return; }
  if (showPanel || solving || drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault();
  markStarted();
  const r = t.getBoundingClientRect();
  drag = { word, from, el: t, id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
}

function slotUnder(x: number, y: number): HTMLElement | null {
  let best: HTMLElement | null = null, bestD = Infinity;
  for (const s of boardEl.querySelectorAll<HTMLElement>('[data-slot]')) {
    const r = s.getBoundingClientRect();
    const m = 16;
    if (x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m) {
      const d = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2);
      if (d < bestD) { bestD = d; best = s; }
    }
  }
  return best;
}

function onMove(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.ghost) {
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 8) return;
    const g = drag.el.cloneNode(true) as HTMLElement;
    g.classList.add('ghost');
    g.classList.remove('selected');
    g.style.width = `${drag.el.getBoundingClientRect().width}px`;
    document.body.append(g);
    drag.ghost = g;
    drag.el.classList.add('lifted');
    selected = null; hintLink = null; focusLink = null;
    renderStatus(puzzle(), board());
    for (const s of boardEl.querySelectorAll('.node.slot.empty')) s.classList.add('target');
    if (drag.from) bank.classList.add('return-target');
  }
  const lift = e.pointerType === 'touch' ? 14 : 0;
  drag.ghost.style.transform = `translate(${e.clientX - drag.ox}px, ${e.clientY - drag.oy - lift}px) scale(1.05)`;
  const over = slotUnder(e.clientX, e.clientY - lift);
  if (over !== drag.over) {
    drag.over?.classList.remove('drop');
    over?.classList.add('drop');
    drag.over = over;
  }
}

function endDrag() {
  window.removeEventListener('pointermove', onMove);
  window.removeEventListener('pointerup', onUp);
  window.removeEventListener('pointercancel', onCancel);
  drag?.ghost?.remove();
  drag?.el.classList.remove('lifted');
  drag?.over?.classList.remove('drop');
  bank.classList.remove('return-target');
}

function onUp(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  endDrag();
  drag = null;
  if (!d.ghost) { tapTile(d.word, d.from); return; }
  if (d.over?.dataset.slot) { placeWord(d.word, d.over.dataset.slot); return; }
  if (d.from) { returnWord(d.word); return; }
  render();
}

function onCancel(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  endDrag();
  drag = null;
  render();
}

// ---------- Taps on iPhone ----------
// In the iOS web view a button tap sometimes produced no click, so Check and Hint needed a second tap
// (Chris, TestFlight build 1). A touch that starts and ends on the same button now presses it at once,
// and the late click iOS may still send for that touch is dropped, so nothing fires twice.
// Word tiles keep their own drag-and-tap handling.
function installFastTaps() {
  let down: { btn: HTMLButtonElement; id: number; x: number; y: number } | null = null;
  let fired: { btn: HTMLButtonElement; at: number } | null = null;
  const btnOf = (t: EventTarget | null) => (t instanceof Element ? t.closest('button') : null) as HTMLButtonElement | null;
  document.addEventListener('pointerdown', (e) => {
    const b = btnOf(e.target);
    down = e.pointerType === 'touch' && b && !b.classList.contains('tile') ? { btn: b, id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  }, true);
  document.addEventListener('pointercancel', () => { down = null; }, true);
  document.addEventListener('pointerup', (e) => {
    const d = down; down = null;
    if (!d || e.pointerId !== d.id || d.btn.disabled || !d.btn.isConnected) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;
    const r = d.btn.getBoundingClientRect();
    if (e.clientX < r.left - 4 || e.clientX > r.right + 4 || e.clientY < r.top - 4 || e.clientY > r.bottom + 4) return;
    fired = { btn: d.btn, at: Date.now() };
    d.btn.click();
  }, true);
  document.addEventListener('click', (e) => {
    // Drop the browser's own click for a touch already handled above (its target may be the same
    // button, or whatever the re-render put under the finger).
    if (e.isTrusted && fired && Date.now() - fired.at < 800) { e.preventDefault(); e.stopPropagation(); fired = null; }
  }, true);
}

// ---------- Launch screen, icons, start ----------

function showSplash() {
  const s = el('div', 'splash');
  const w = Math.min(window.innerWidth * 0.92, 480);
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const { cv, g } = canvasOf(w * dpr, w * 0.36 * dpr);
  drawLaunch(g, cv.width, cv.height);
  s.append(cv, el('div', 'studio', 'CNMBUCK STUDIOS'));
  document.body.append(s);
  const out = () => { s.classList.add('out'); setTimeout(() => s.remove(), 450); };
  s.addEventListener('pointerdown', out, { once: true });
  setTimeout(out, 1400);
}

function installIcons() {
  const { cv, g } = canvasOf(180, 180);
  drawAppIcon(g, 180);
  const url = cv.toDataURL('image/png');
  for (const rel of ['apple-touch-icon', 'icon']) {
    const l = document.createElement('link');
    l.rel = rel;
    l.href = url;
    document.head.append(l);
  }
}

// Used by scripts/render-art.mjs to export the icon and launch image as PNG files.
Object.assign(window, {
  ccRenderIcon(size: number) { const { cv, g } = canvasOf(size, size); drawAppIcon(g, size); return cv.toDataURL('image/png'); },
  ccRenderLaunch(w: number, h: number) { const { cv, g } = canvasOf(w, h); drawLaunch(g, w, h); return cv.toDataURL('image/png'); },
});

// When the page is reloaded by a new published version, carry progress across even if storage is blocked.
type Hot = { snapshot(fn: () => unknown): void; ready?(fn: (d: { save?: Save }) => void): void; data?: { save?: Save } };
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

function start(data: { save?: Save } = {}) {
  let stored: string | null = null;
  try { stored = localStorage.getItem(KEY); } catch { /* blocked */ }
  if (data.save?.v === 1 && !stored) save = data.save;
  hot?.snapshot(() => ({ save }));
  installIcons();
  initAds();
  installFastTaps();
  window.addEventListener('resize', () => { if (!drag) render(); });
  initClock(location.search);
  if (isDaily()) openDaily(save.dailyId!); else goLevel(save.level);
  // A challenge link opens that exact board (catch-up rules apply after its day).
  const params = new URLSearchParams(location.search || location.hash.replace(/^#/, '?'));
  const c = params.get('c');
  const challenged = c ? dailyById(c) : null;
  if (challenged && isOpen(challenged)) {
    openDaily(challenged.id);
    if (!showPanel) { hintMsg = `A friend challenged you to Daily #${challenged.n}.`; render(); }
  } else if (params.has('play')) {
    render();
  } else goHome();
  // Keep the home screen's Today in step with the rollover while the app stays open.
  setInterval(() => { if (view === 'home' || view === 'dailyhub') renderFull(); }, 30_000);
  if (!params.has('nosplash')) showSplash();
  // Re-measure words once web fonts settle.
  document.fonts?.ready.then(() => { widthCache.clear(); render(); });
}
if (hot?.ready) hot.ready(start); else start(hot?.data ?? {});
