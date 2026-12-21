// Plays every level in a phone-sized headless Chrome and runs the one-screen playtest checks.
// Usage: node scripts/smoke.mjs dist/index.html <screenshot dir> [width] [height]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const LEVELS = JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '-e',
  "import('./src/puzzles.ts').then(({ PUZZLES }) => console.log(JSON.stringify(PUZZLES.map((p) => ({ id: p.id, title: p.title, d: p.difficulty, slots: p.nodes.filter((n) => n.kind === 'slot').length, bank: p.bank.length, solution: p.solution })))))"], { encoding: 'utf8' }));
const MEET = LEVELS.findIndex((l) => l.id === 'meet-in-the-middle'), LONG = LEVELS.findIndex((l) => l.id === 'the-long-way-home');
const [,, htmlPath, outDir, W = '375', H = '667'] = process.argv;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
// freemiss lifts the miss limit (this test checks wrong boards many times) and noads skips the between-levels ad;
// scripts/misses.mjs tests both.
const url = pathToFileURL(htmlPath).href + '?nosplash&play&freemiss=999&noads';
await page.goto(url);
let failures = 0;
const ok = (cond, label) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}`); if (!cond) failures++; };
const shot = (n) => page.screenshot({ path: `${outDir}/${n}.png` });
const status = () => page.locator('.status').innerText();
const tapBank = (w) => page.locator(`.bank .tile[data-word="${w}"]`).tap();
const tapSlot = (s) => page.locator(`[data-slot="${s}"]`).tap();
const slotWord = async (s) => (await page.locator(`[data-slot="${s}"] .tile`).count()) ? page.locator(`[data-slot="${s}"] .tile`).innerText() : null;
const check = () => page.locator('.actions .btn.primary').tap();
const tool = (label) => page.locator('.tool', { hasText: label }).tap();
const place = async (w, s) => { await tapBank(w); if ((await slotWord(s)) !== w) await tapSlot(s); };
const settle = () => page.waitForTimeout(80);
/** Feedback state of each link, in puzzle order: 'ok', 'bad' or '' (unchecked). */
const linkMarks = () => page.locator('path.conn').evaluateAll((ps) => ps.map((p) => (p.classList.contains('ok') ? 'ok' : p.classList.contains('bad') ? 'bad' : '')));
/** After a correct Check: the chain turns green on the board, then the results screen opens. */
const solveAndWait = async (label) => {
  await check();
  await page.waitForTimeout(500);
  const green = await page.evaluate(() => [...document.querySelectorAll('path.conn')].every((p) => p.classList.contains('solved')) && !document.querySelector('.screen'));
  ok(green, `${label}: completed chain shows green on the board before the results screen`);
  if (label === 'L5') await shot('l5-green');
  await page.waitForSelector('.screen.results', { timeout: 4000 });
};
const resultsText = () => page.locator('.screen.results').innerText();
const nextFromResults = () => page.locator('.results-actions .btn.primary').tap();

/** Everything on one screen: no scrolling, every piece fully on screen and not covered, labels on one line. */
const screen = () => page.evaluate(() => {
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width === 0) return true;
    if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) return false;
    const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!h && (h === e || e.contains(h) || h.contains(e));
  };
  const review = document.getElementById('app').classList.contains('review');
  const pieces = [
    ...document.querySelectorAll('.home-btn, .levels-btn, .puzzle-name, .puzzle-meta, .node, .marker span'),
    ...(review ? document.querySelectorAll('.review-bar .btn') : document.querySelectorAll('.bank .tile, .actions button')),
  ];
  const hidden = pieces.filter((e) => !vis(e)).map((e) => e.textContent.trim() || e.className);
  const lines = (e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; };
  const labels = [...document.querySelectorAll(review ? '.review-bar .btn' : '.actions .tool span, .actions .btn')];
  const wrapped = labels.filter((e) => lines(e) > 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
  const textPad = (e) => { const r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return Math.min(t.left - b.left, b.right - t.right); };
  const pads = [...document.querySelectorAll('.tile, .node.fixed')].filter((e) => e.offsetParent).map((e) => ({ w: e.textContent, pad: textPad(e) })).sort((a, b) => a.pad - b.pad);
  const main = document.querySelector('.main');
  const nodes = [...document.querySelectorAll('.node')].map((e) => e.getBoundingClientRect());
  const arrows = [...document.querySelectorAll('path.conn')];
  const arrowsOk = arrows.every((p) => {
    const nums = p.getAttribute('d').match(/-?[\d.]+/g).map(Number);
    const [x0, y0] = nums.slice(0, 2), [x1, y1, x2, y2] = nums.slice(-4);
    const svg = p.ownerSVGElement.getBoundingClientRect();
    const near = (x, y) => nodes.some((n) => x >= n.left - 6 && x <= n.right + 6 && y >= n.top - 6 && y <= n.bottom + 6);
    const x = svg.left + x2 + Math.sign(x2 - x1) * 5, y = svg.top + y2 + Math.sign(y2 - y1) * 5;
    const into = nodes.some((n) => x >= n.left && x <= n.right && y >= n.top && y <= n.bottom);
    return near(svg.left + x0, svg.top + y0) && into;
  });
  const slots = [...document.querySelectorAll('.node.slot')].map((e) => e.getBoundingClientRect());
  const nm = document.querySelector('.puzzle-name');
  // Board panel must contain every tile, arrow and marker.
  const panel = document.querySelector('.panel').getBoundingClientRect();
  const inPanel = [...document.querySelectorAll('.node, .marker span, path.conn')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= panel.left - 0.5 && r.right <= panel.right + 0.5 && r.top >= panel.top - 0.5 && r.bottom <= panel.bottom + 0.5; });
  return {
    titleFull: nm.scrollWidth <= nm.clientWidth + 1 && getComputedStyle(nm).textOverflow !== 'ellipsis', inPanel,
    scrolls: main.scrollHeight > main.clientHeight + 1 || document.documentElement.scrollHeight > innerHeight + 1,
    hidden, wrapped, arrowsOk,
    shortestArrow: Math.round(Math.min(...arrows.map((p) => p.getTotalLength()))),
    minPad: pads[0], slot: `${Math.round(slots[0].width)}×${Math.round(slots[0].height)}`,
    fs: getComputedStyle(document.getElementById('app')).getPropertyValue('--tile-fs'),
    // Toolbar sits right under the bank (not pinned to the bottom with a gap above it).
    toolbarGap: review ? 0 : Math.round(document.querySelector('.actions').getBoundingClientRect().top - document.querySelector('.bank').getBoundingClientRect().bottom),
  };
});
const screenOk = async (label) => {
  await settle();
  const s = await screen();
  ok(!s.scrolls && !s.hidden.length, `${label}: whole screen visible, nothing scrolls or is covered${s.hidden.length ? ' (hidden: ' + s.hidden.join(', ') + ')' : ''}`);
  ok(s.arrowsOk, `${label}: every arrow starts at its word and ends pointing into the next (shortest ${s.shortestArrow}px)`);
  ok(!s.wrapped.length, `${label}: action labels on one line${s.wrapped.length ? ' (wrapped: ' + s.wrapped.join(', ') + ')' : ''}`);
  ok(s.titleFull && s.inPanel, `${label}: full puzzle title readable; board panel contains every tile, arrow and marker`);
  ok(s.toolbarGap >= 0 && s.toolbarGap <= 16, `${label}: toolbar sits ${s.toolbarGap}px below the word bank`);
  ok(s.minPad.pad >= 9.5, `${label}: every word has ~10px padding each side (tightest ${s.minPad.w} ${s.minPad.pad.toFixed(1)}px, font ${s.fs}, slot ${s.slot})`);
  return s;
};

// ----- Level 1
await screenOk('L1 empty');
await shot('l1-empty');
await tapBank('FLOWER');
ok((await slotWord('A')) === 'FLOWER', 'L1: tapping a bank tile places it in the only slot');
await check();
ok(/2 links hold · 2 to revisit/.test(await status()), `L1 FLOWER check: "${(await status()).replace(/\n/g, ' / ')}"`);
await screenOk('L1 incorrect');
await shot('l1-incorrect');
await tapBank('LIGHT');
ok((await slotWord('A')) === 'LIGHT' && (await page.locator('.bank .tile[data-word="FLOWER"]').count()) === 1, 'L1: LIGHT replaces FLOWER, FLOWER back in the bank');
await tool('Undo');
ok((await slotWord('A')) === 'FLOWER', 'L1: one Undo restores FLOWER');
await tapBank('LIGHT');
await solveAndWait('L1');
await shot('l1-results');
ok(/Puzzle solved[\s\S]*First Light[\s\S]*Level 1/.test(await resultsText()), 'L1: results show "Puzzle solved", the title and level');
await nextFromResults();
ok((await page.locator('.puzzle-name').innerText()) === 'Two Good Fits', 'L1: Next puzzle takes one tap from results');

// ----- Level 2: decoy, tap a failed marker
await tapBank('WORK'); await check();
ok(/2 links hold · 2 to revisit/.test(await status()), 'L2: WORK gives 2 hold / 2 to revisit');
await page.locator('.marker.bad').first().tap();
ok(/BASE → WORK/.test(await status()), `L2: tapping an ✕ shows the pair: "${await status()}"`);
await tapBank('BALL'); await solveAndWait('L2'); await nextFromResults();

// ----- Level 3: feedback only clears on links that changed
await place('COAT', 'A'); await place('RACK', 'B'); await check();
const before = (await linkMarks()).join();
await page.locator('[data-slot="B"] .tile').tap(); await page.locator('.bank').tap({ position: { x: 20, y: 3 } });
const after = (await linkMarks()).join();
ok(before === 'ok,ok,bad' && after === 'ok,,', `L3: returning RACK clears only its two links (${before} → ${after})`);
await tapBank('SHADOW');
await page.locator('[data-slot="A"] .tile').tap(); await page.locator('.bank').tap({ position: { x: 20, y: 3 } });
await tapBank('DROP');
await solveAndWait('L3'); await nextFromResults();

/** Opens level i straight from saved state (other progress kept); `fresh` clears its board first. */
const jumpTo = async (i, solvedIds = [], fresh = true) => {
  await page.evaluate(([i, solvedIds, id, fresh]) => {
    const s = JSON.parse(localStorage.getItem('crossed-chains:v1'));
    s.level = i; s.mode = 'level'; for (const x of solvedIds) s.solved[x] = true; if (fresh) delete s.boards[id];
    localStorage.setItem('crossed-chains:v1', JSON.stringify(s));
  }, [i, solvedIds, LEVELS[i].id, fresh]);
  await page.reload(); await settle();
};

// ----- "Level 4" in earlier builds: Meet in the Middle (now Level 8)
await jumpTo(MEET, LEVELS.slice(3, MEET).map((l) => l.id));
await screenOk('L4 empty');
await place('STUDY', 'A'); await place('LIGHT', 'B'); await place('HOUSE', 'C');
await check();
ok(/2 links hold · 2 to revisit/.test(await status()), 'L4 STUDY/LIGHT/HOUSE: 2 hold / 2 to revisit');
await screenOk('L4 incorrect');
await shot('l4-incorrect');
await tapBank('CLUB'); await page.locator('[data-slot="A"] .tile').tap();
ok((await slotWord('A')) === 'CLUB', 'L4: CLUB replaces STUDY in place');
ok((await linkMarks()).join() === ',,ok,ok', `L4: only the two links touching A lost their feedback (${(await linkMarks()).join()})`);
await solveAndWait('L4');
ok(/Puzzle solved/.test(await resultsText()), 'L4: CLUB / LIGHT / HOUSE solves it');
await nextFromResults();

// ----- Level 5: empty, partly filled, incorrect, solved
const s5 = await screenOk('L5 empty');
ok((await page.locator('.bank .tile').count()) === 6, 'L5: all six bank tiles present');
const rows = await page.locator('.bank .tile').evaluateAll((ts) => new Set(ts.map((t) => Math.round(t.getBoundingClientRect().top))).size);
ok(rows === 2, `L5: bank in two rows of three (${rows} rows)`);
await shot('l5-empty');
await place('PEPPER', 'A');
await tapBank('DOG'); await page.locator('[data-slot="A"] .tile').tap();
ok((await slotWord('A')) === 'DOG' && (await page.locator('.bank .tile[data-word="PEPPER"]').count()) === 1, 'L5: DOG replaces PEPPER in place');
await screenOk('L5 partly filled');
await shot('l5-partial');
await tool('Undo');
await place('PLANT', 'B'); await place('BLOCK', 'C'); await check();
await screenOk('L5 incorrect');
await shot('l5-incorrect');
// Build 6 playtest: LINE in the final slot
await page.locator('.levels-btn').tap(); await page.locator('.reset-row .btn').tap();
await place('DOG', 'A'); await place('HOUSE', 'B'); await place('LINE', 'C'); await check();
const m1 = await linkMarks();
ok(m1[6] === 'ok' && m1[2] === 'bad' && m1[3] === 'bad', `L5 LINE: POWER → LINE holds, HOUSE → LINE and LINE → FOOD to revisit (${m1.join()})`);
ok(/5 links hold · 2 to revisit/.test(await status()), `L5 LINE: status "${await status()}"`);
const look = await page.evaluate(() => ({
  dashed: [...document.querySelectorAll('path.conn.bad')].every((p) => getComputedStyle(p).strokeDasharray !== 'none'),
  solidOk: [...document.querySelectorAll('path.conn.ok')].every((p) => getComputedStyle(p).strokeDasharray === 'none'),
  okBadges: document.querySelectorAll('.marker.ok').length, xs: document.querySelectorAll('.marker.bad').length,
  heads: [...document.querySelectorAll('path.conn')].every((p) => p.getAttribute('marker-end')),
}));
ok(look.dashed && look.solidOk && look.okBadges === 0 && look.xs === 2 && look.heads, `L5 LINE: dashed rust with × for revisit, solid green without badges for holds, arrowheads kept (${JSON.stringify(look)})`);
await screenOk('L5 LINE checked');
await shot('l5-line');
await page.locator('.marker.bad').first().tap();
ok(/HOUSE → LINE/.test(await status()), `L5: tapping a flagged arrow shows the pair ("${await status()}")`);
await shot('l5-line-pair');
await tapBank('PLANT'); await page.locator('[data-slot="C"] .tile').tap();
const m2 = await linkMarks();
ok((await slotWord('C')) === 'PLANT' && m2.join() === 'ok,ok,,,ok,ok,', `L5: PLANT replaces LINE; only HOUSE → C, C → FOOD and POWER → C lose feedback (${m2.join()})`);
await shot('l5-plant');
const bar = await page.evaluate(() => {
  const a = document.querySelector('.actions').getBoundingClientRect(), c = document.querySelector('.actions .btn.primary').getBoundingClientRect();
  const tops = [...document.querySelectorAll('.actions > *')].map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
  const toolTops = [...document.querySelectorAll('.actions .tool')].map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
  return { roomy: document.getElementById('app').classList.contains('roomy'), ratio: c.width / a.width, oneRow: new Set(tops).size === 1 && tops.length === 5, toolsRow: new Set(toolTops).size === 1 && toolTops.length === 4, checkBelow: c.top > Math.max(...toolTops), bg: getComputedStyle(document.querySelector('.actions .btn.primary')).backgroundImage };
});
// Tall phones give Check its own full-width row under the four tools.
if (bar.roomy) ok(bar.toolsRow && bar.checkBelow && bar.ratio > 0.95 && /gradient/.test(bar.bg), `Toolbar (tall phone): Undo, Clear, Help, Hint on one row, an indigo Check full width below (${Math.round(bar.ratio * 100)}%)`);
else ok(bar.ratio > 0.2 && bar.ratio <= 0.4 && bar.oneRow && /gradient/.test(bar.bg), `Toolbar: Undo, Clear, Help, Hint and an indigo Check on one row (Check ${Math.round(bar.ratio * 100)}% of the row)`);
await page.locator('.levels-btn').tap(); await page.locator('.reset-row .btn').tap();
ok((await page.locator('.board .tile').count()) === 0, 'L5: Reset puzzle (in Levels) empties the board');
await place('DOG', 'A'); await place('HOUSE', 'B'); await tapBank('PLANT');
await solveAndWait('L5');
await shot('l5-results');
const rt = await resultsText();
ok(new RegExp(`Puzzle solved[\\s\\S]*The Long Way Home[\\s\\S]*Level ${LONG + 1} · Easy\\+`).test(rt), `L5: results show "Puzzle solved", the full title, level and Easy+ (${rt.replace(/\n/g, ' / ')})`);
const fit = await page.evaluate(() => [...document.querySelectorAll('.screen h2, .r-title, .r-level, .results-actions button')].every((e) => { const r = e.getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight && e.scrollWidth <= e.clientWidth + 1; }));
ok(fit, 'L5: results title and buttons fit on screen');
ok((await page.locator('.results-actions .btn.primary').innerText()) === 'Next puzzle', 'L5: primary action is "Next puzzle"');
await page.getByText('View links').tap();
const phrases = await page.locator('.links-list .phrase').allInnerTexts();
ok(phrases.join(', ') === 'hot dog, doghouse, houseplant, plant food, chili dog, house party, power plant', `L5: View links lists all seven in order (${phrases.join(', ')})`);
const readable = await page.evaluate(() => { const l = document.querySelector('.links-list'); const items = [...l.querySelectorAll('li')]; items[items.length - 1].scrollIntoView(); return items.every((li) => { li.scrollIntoView({ block: 'nearest' }); const r = li.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }); });
ok(readable, 'L5: every link row can be read (list scrolls if needed)');
await shot('l5-links');
await page.getByText('‹ Back').tap();
ok(await page.locator('.screen.results').count() === 1, 'L5: Back returns to the results screen');
await page.getByText('Review board').tap();
await screenOk('L5 review');
await shot('l5-review');
const before5 = await page.locator('.board .tile').allInnerTexts();
await page.locator('[data-slot="A"] .tile').tap();
ok((await page.locator('.board .tile').allInnerTexts()).join() === before5.join() && !(await page.locator('.tile.selected').count()), 'L5: review board is read-only');
await page.getByText('Back to results').tap();
await nextFromResults();
ok((await page.locator('.puzzle-name').innerText()) === LEVELS[LONG + 1].title, 'L5: Next puzzle goes on to the first medium level');

// ----- Every level: fits on one screen with its answer in place. The handmade 20 (and the last level)
// are also solved through taps; generated ones get their answer loaded from saved state to save time.
const fits = [];
const loadAnswer = async (i) => {
  await page.evaluate(([id, sol]) => {
    const s = JSON.parse(localStorage.getItem('crossed-chains:v1'));
    s.boards[id] = { placements: sol, history: [] };
    localStorage.setItem('crossed-chains:v1', JSON.stringify(s));
  }, [LEVELS[i].id, LEVELS[i].solution]);
  await page.reload(); await settle();
};
const worst = { arrow: Infinity, fs: Infinity };
for (const [i, lv] of LEVELS.entries()) {
  const viaTaps = i < 20 || i === LEVELS.length - 1;
  if (i === LEVELS.length - 1) await page.evaluate((ids) => { const s = JSON.parse(localStorage.getItem('crossed-chains:v1')); for (const id of ids) s.solved[id] = true; localStorage.setItem('crossed-chains:v1', JSON.stringify(s)); }, LEVELS.slice(0, -1).map((l) => l.id));
  await jumpTo(i);
  if (viaTaps) {
    const e = await screenOk(`Level ${i + 1} ${lv.title} empty`);
    if (i < 20) await shot(`level-${String(i + 1).padStart(2, '0')}-empty`);
    for (const [slotId, w] of Object.entries(lv.solution)) await place(w, slotId);
    ok((await page.locator('.board .tile').count()) === lv.slots, `Level ${i + 1}: all ${lv.slots} slots filled`);
    await screenOk(`Level ${i + 1} filled`);
    await check();
    await page.waitForSelector('.screen.results', { timeout: 6000 });
    ok(/solved/.test(await resultsText()), `Level ${i + 1} ${lv.title}: stated answer solves it`);
    fits.push(`L${i + 1} ${e.fs} ${e.slot} arrow≥${e.shortestArrow}`);
  } else {
    await loadAnswer(i);
    const e = await screenOk(`Level ${i + 1} ${lv.title} (${lv.d}) filled`);
    if (i % 25 === 0) await shot(`level-${String(i + 1).padStart(3, '0')}-filled`);
    worst.arrow = Math.min(worst.arrow, e.shortestArrow); worst.fs = Math.min(worst.fs, parseFloat(e.fs));
    fits.push(`L${i + 1} ${lv.d} ${e.fs} ${e.slot} arrow≥${e.shortestArrow}`);
  }
}
console.log(`Generated levels: smallest font ${worst.fs}px, shortest arrow ${worst.arrow}px`);
const rtAll = await resultsText();
ok(/All puzzles solved/.test(rtAll), 'Last level: results show "All puzzles solved"');
ok((await page.locator('.results-actions .btn.primary').innerText()) === 'Choose a puzzle', 'All solved: primary action is "Choose a puzzle"');
await nextFromResults();
// Levels grid: tiles in 20-level ranges; a solved tile opens its title, difficulty and Replay.
const gotoRange = async (i) => { await page.locator('.range-chip').nth(Math.floor(i / 20)).tap(); };
const openTile = async (i) => { await gotoRange(i); await page.locator('.level-tile', { has: page.locator(`.lt-num:text-is("${i + 1}")`) }).tap(); };
const gridState = () => page.evaluate(() => ({
  tiles: document.querySelectorAll('.level-tile').length, unlocked: document.querySelectorAll('.level-tile:not(.locked)').length,
  solved: document.querySelectorAll('.level-tile.solved .lt-check').length, chipsDone: document.querySelectorAll('.range-chip.done').length,
  chips: document.querySelectorAll('.range-chip').length, labels: [...document.querySelectorAll('.level-tile')].every((t) => /^Level \d+, .+, (Easy|Easy\+|Medium|Hard|Expert), (solved|locked|in progress|next up|not started)$/.test(t.getAttribute('aria-label'))),
}));
const g0 = await gridState();
ok(g0.tiles === 20 && g0.unlocked === 20 && g0.chipsDone === g0.chips && g0.chips === Math.ceil(LEVELS.length / 20) && g0.labels, `Levels: grid of 20 tiles, all unlocked, every range done, every tile labelled (${JSON.stringify(g0)})`);
await openTile(LONG);
const det = await page.locator('.level-detail').innerText();
ok(/The Long Way Home/.test(det) && /Easy\+ · Solved/.test(det) && /Replay/.test(det), `Levels: a solved tile shows title, difficulty and Replay (${det.replace(/\n/g, ' / ')})`);
await shot('level-detail');
await page.locator('.level-detail').getByText('Replay', { exact: true }).tap();
ok((await page.locator('.puzzle-name').innerText()) === 'The Long Way Home' && (await page.locator('.board .tile').count()) === 0 && (await page.locator('.bank .tile').count()) === 6, 'Replay: Level 5 starts with an empty board and a full bank');
ok(!(await page.locator('.marker, path.conn.ok, path.conn.bad').count()) && (await page.locator('.tool', { hasText: 'Undo' }).isDisabled()), 'Replay: fresh feedback and move history');
await screenOk('L5 replay');
await page.locator('.levels-btn').tap();
const kept = await gridState();
ok(kept.solved === 20 && kept.unlocked === 20 && kept.chipsDone === kept.chips, `Replay: completion and unlocks preserved (${JSON.stringify(kept)})`);
await shot('levels');
await openTile(1);
await page.locator('.level-detail').getByText('Replay', { exact: true }).tap();
ok((await page.locator('.puzzle-name').innerText()) === 'Two Good Fits' && (await page.locator('.board .tile').count()) === 0, 'Replay: Level 2 starts fresh too');

// ----- Hints: fill one correct word, locked; Undo and Reset keep it; running out opens the shop
{
  const HARD = LEVELS.findIndex((l) => l.id === 'rock-star');
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('crossed-chains:v1')); s.hints = { balance: 2, used: 0, earned: 0 }; localStorage.setItem('crossed-chains:v1', JSON.stringify(s)); });
  await jumpTo(HARD);
  const sol = LEVELS[HARD].solution;
  await place('GOLD', 'A');
  await tool('Hint');
  const hinted = await page.locator('.tile.hinted').allInnerTexts();
  ok(hinted.length === 1, `Hint: one word locked in (${hinted.join()})`);
  ok((await slotWord('A')) === sol.A, `Hint: fixes the wrong word first (A = ${await slotWord('A')})`);
  ok((await page.locator('.hint-btn .count').innerText()) === '1', 'Hint: counter drops from 2 to 1');
  await screenOk('Hint used');
  await shot('hint-used');
  await page.locator('.tile.hinted').tap();
  ok(!(await page.locator('.tile.selected').count()) && /stays put/.test(await status()), 'Hint: a hinted tile cannot be picked up');
  await tool('Undo');
  ok((await slotWord('A')) === sol.A, 'Hint: Undo does not take back a hinted word');
  await place('LAND', 'B');
  await page.locator('.levels-btn').tap(); await page.locator('.reset-row .btn').tap();
  ok((await page.locator('.board .tile').count()) === 1 && (await slotWord('A')) === sol.A, 'Hint: Reset puzzle keeps the hinted word');
  await tool('Hint');
  ok((await page.locator('.tile.hinted').count()) === 2 && (await page.locator('.hint-btn .count').innerText()) === '0', 'Hint: second hint locks a second correct word');
  await tool('Hint');
  ok((await page.locator('.hint-shop').count()) === 1, 'Hint: with none left, Hint opens the "Out of hints" sheet');
  await shot('hint-shop');
  await page.locator('.hint-shop .btn.primary').tap();
  ok((await page.locator('.hint-btn .count').innerText()) === '5' && (await page.locator('.tile.hinted').count()) === 2, 'Hint: getting more adds 5 without using one');
  for (const [k, w] of Object.entries(sol)) if ((await slotWord(k)) !== w) await place(w, k);
  await check();
  await page.waitForSelector('.screen.results', { timeout: 6000 });
  ok(/2 hints used/.test(await resultsText()), 'Hint: results note how many hints were used');
}

console.log('\n' + fits.join('\n'));
console.log(`\nL5 at ${W}×${H}: font ${s5.fs}, slot ${s5.slot}, shortest arrow ${s5.shortestArrow}px`);
console.log(failures ? `${failures} check(s) failed` : 'All checks passed', '| page errors:', errors.length ? errors : 'none');
await browser.close();
process.exit(failures ? 1 : 0);
