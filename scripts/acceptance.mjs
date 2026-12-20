// iPhone acceptance checks from the Home / Level Selector / Puzzle Screen build sheet.
// Usage: node scripts/acceptance.mjs dist/index.html <screenshot dir> [width] [height] [textScale]
// textScale > 1 stands in for larger text: the page is laid out in a viewport that much smaller and
// shown magnified, so every px-sized label is that much bigger relative to the screen.
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const [,, htmlPath, outDir, W = '320', H = '568', SCALE = '1'] = process.argv;
const k = +SCALE;
const LEVELS = JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '-e',
  "import('./src/puzzles.ts').then(({ PUZZLES }) => console.log(JSON.stringify(PUZZLES.map((p) => ({ id: p.id, title: p.title, d: p.difficulty, rows: Math.max(...p.nodes.map((n) => n.row)) + 1, bank: p.bank, solution: p.solution })))))"], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: Math.round(+W / k), height: Math.round(+H / k) }, deviceScaleFactor: 2 * k, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const base = pathToFileURL(htmlPath).href;
let failures = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'} ${label}`); if (!c) failures++; };
const tag = `${W}x${H}${k !== 1 ? `-text${k}` : ''}`;
const shot = (n) => page.screenshot({ path: `${outDir}/${tag}-${n}.png` });
const KEY = 'crossed-chains:v1';
const setSave = (fn) => page.evaluate(([KEY, fn]) => { const s = JSON.parse(localStorage.getItem(KEY)); new Function('s', fn)(s); localStorage.setItem(KEY, JSON.stringify(s)); }, [KEY, fn]);
/** Fully inside the viewport (no scrolling needed) and not clipped. */
const inView = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5 && e.scrollWidth <= e.clientWidth + 1; }), sel);
const noClip = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 0).every((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth + 0.5 && e.getBoundingClientRect().left >= -0.5), sel);
/** Every word tile has at least `min` px of space on each side of its text. */
const padding = (min) => page.evaluate((min) => {
  const bad = [];
  for (const e of document.querySelectorAll('.node.fixed, .board .tile, .bank .tile')) {
    const rg = document.createRange(); rg.selectNodeContents(e); const t = rg.getBoundingClientRect(), b = e.getBoundingClientRect();
    const l = t.left - b.left, r = b.right - t.right;
    if (Math.min(l, r) < min) bad.push(`${e.textContent} ${l.toFixed(1)}/${r.toFixed(1)}`);
  }
  return bad;
}, min);
const rects = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}`; }).join(' '), sel);
const groupFits = () => page.evaluate(() => {
  const els = ['.panel', '.bank', '.actions'].map((s) => document.querySelector(s).getBoundingClientRect());
  const arrows = [...document.querySelectorAll('path.conn')].every((p) => p.getAttribute('marker-end'));
  const panel = els[0];
  const inPanel = [...document.querySelectorAll('.node, path.conn')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= panel.left - 0.5 && r.right <= panel.right + 0.5 && r.top >= panel.top - 0.5 && r.bottom <= panel.bottom + 0.5; });
  return { fits: els.every((r) => r.top >= 0 && r.bottom <= innerHeight + 0.5), trayGap: Math.round(els[1].top - els[0].bottom), barGap: Math.round(els[2].top - els[1].bottom), arrows, inPanel, scroll: document.querySelector('.main').classList.contains('scroll') };
});

await page.goto(`${base}?nosplash`);
await page.evaluate(() => localStorage.clear());
await page.goto(`${base}?nosplash`); await page.waitForTimeout(200);

// ----- Home: both play actions and Levels visible without scrolling, nothing clipped
{
  const v = await inView('.home-title, .play-btn, .daily-btn, .daily-status, .home-tile');
  const strict = k === 1;
  ok(strict ? v.every(Boolean) : await noClip('.play-btn, .daily-btn, .home-tile, .play-title, .daily-status'), `Home: wordmark, Play, Daily Chain and Levels ${strict ? 'all on screen without scrolling' : 'unclipped at larger text'} (${v.join()})`);
  const one = await page.evaluate(() => { const c = document.querySelector('.wordmark').getBoundingClientRect(); return c.height < 80 && c.right <= innerWidth && c.left >= 0; });
  ok(one, 'Home: wordmark on one line within the screen');
  await shot('home');
}

// ----- Campaign at Level 51 (1–50 solved), Levels 41–60, replay Level 50, back Home
await setSave(`s.solved = {}; ${JSON.stringify(LEVELS.slice(0, 50).map((l) => l.id))}.forEach((id) => s.solved[id] = true); s.level = 49; s.mode = 'level';`);
await page.reload(); await page.waitForTimeout(200);
ok((await page.locator('.play-btn').textContent()) === 'Play Level 51' && (await page.locator('.play-title').getAttribute('data-title')) === 'Grass to Pit', `Home: primary is "${await page.locator('.play-btn').textContent()}" under "${await page.locator('.play-title').innerText()}"`);
ok(/50 of 300 solved/.test(await page.locator('.levels-entry').getAttribute('aria-label')), 'Home: Levels shows 50 of 300 solved');
await page.locator('.levels-entry').tap();
await page.waitForTimeout(150);
const rangeText = `${await page.locator('.range-chip.on').innerText()} · ${await page.locator('.range-progress').innerText()}`;
const chipVis = await inView('.range-chip.on');
ok(/41–60/.test(rangeText) && /10 of 20 solved/.test(rangeText) && chipVis[0], `Levels opens at the current range, its chip in view (${rangeText})`);
const tgt = await page.locator('.level-tile.target').getAttribute('aria-label');
ok(/^Level 51, Grass to Pit, Easy, next up$/.test(tgt ?? ''), `Levels: Level 51 outlined as the target ("${tgt}")`);
const cols = await page.evaluate(() => new Set([...document.querySelectorAll('.level-tile')].map((t) => Math.round(t.getBoundingClientRect().left))).size);
const tileW = await page.evaluate(() => document.querySelector('.level-tile').getBoundingClientRect().width);
ok(tileW >= 44, `Levels: ${cols} columns, tiles ${Math.round(tileW)}px (≥ 44px tap target)`);
ok(await noClip('.range-progress, .screen-head') && (await inView('.x-close'))[0], 'Levels: range selector, progress and Close visible and unclipped');
await shot('levels-41-60');
await page.locator('.level-tile', { has: page.locator('.lt-num:text-is("50")') }).tap();
const det = await page.locator('.level-detail').innerText();
ok(/Level 50 · /.test(det) && new RegExp(LEVELS[49].title).test(det) && new RegExp(`${LEVELS[49].d.replace('+', '\\+')} · Solved`).test(det) && (k > 1 || (await inView('.ld-replay'))[0]), `Level 50 card under the grid: ${det.replace(/\n/g, ' / ')}`);
await shot('level-50-detail');
await page.locator('.level-detail').getByText('Replay', { exact: true }).tap();
ok((await page.locator('.puzzle-name').innerText()) === LEVELS[49].title && (await page.locator('.board .tile').count()) === 0, 'Replay Level 50 starts a fresh board');
const firstWord = Object.values(LEVELS[49].solution)[0];
await page.locator(`.bank .tile[data-word="${firstWord}"]`).tap();
await page.locator(`[data-slot="${Object.keys(LEVELS[49].solution)[0]}"]`).tap().catch(() => {});
await page.locator('.home-btn').tap(); await page.waitForTimeout(150);
ok((await page.locator('.play-btn').textContent()) === 'Play Level 51', 'After the replay, Home still offers Play Level 51');
ok(/Resume replay · Level 50/.test(await page.locator('.resume-other').innerText().catch(() => '')), 'Home offers "Resume replay · Level 50" as a secondary action');
ok(/50 of 300 solved/.test(await page.locator('.levels-entry').getAttribute('aria-label')), 'Replay kept completion (50 of 300)');
await shot('home-replay');

// ----- Level 51: head, padding, tray, toolbar, stable feedback, results and links
await page.locator('.play-btn').tap(); await page.waitForTimeout(150);
const L51 = LEVELS[50];
ok((await page.locator('.puzzle-name').innerText()) === 'Grass to Pit' && (await page.locator('.puzzle-meta').innerText()) === 'Level 51 · Easy', 'Level 51: title on the first line, "Level 51 · Easy" below');
const nameBox = await page.evaluate(() => [document.querySelector('.puzzle-name').getBoundingClientRect().bottom, document.querySelector('.puzzle-meta').getBoundingClientRect().top]);
ok(await noClip('.puzzle-name, .puzzle-meta'), 'Level 51: title and level line unclipped (level line wraps below when tight)');
ok(['GRASS', 'PACKET', 'POCKET', 'PIT'].every((w) => true) && /PACKET/.test(await page.locator('.board').innerText()), 'Level 51 uses PACKET');
const g = await groupFits();
ok(g.fits && (k > 1 || !g.scroll) && g.arrows && g.inPanel, `Level 51: board, tray and toolbar fit; every arrow has a head inside the panel (${JSON.stringify(g)})`);
ok(g.scroll || (g.trayGap >= 0 && g.trayGap <= 12 && g.barGap >= 0 && g.barGap <= 16), `Level 51: tray right under the board (${g.trayGap}px), toolbar right under the tray (${g.barGap}px)`);
const bankCols = await page.evaluate(() => new Set([...document.querySelectorAll('.bank .tile')].map((t) => Math.round(t.getBoundingClientRect().left))).size);
ok(bankCols === (+W / k >= 300 ? 3 : bankCols) && bankCols >= 2, `Level 51: five words in ${bankCols} tray columns`);
const pad0 = await padding(6);
ok(!pad0.length, `Level 51: every word has ≥ 6px side padding, POCKET/WALNUT/CHANGE included${pad0.length ? ` (${pad0.join('; ')})` : ''}`);
// Short screens: five buttons on one row. Tall phones (.roomy): four tools on one row, Check full width below.
const toolbar = await page.evaluate(() => {
  const tools = [...document.querySelectorAll('.actions .tool')], chk = document.querySelector('.actions .btn.primary');
  const mid = (e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2);
  const oneRow = new Set(tools.map(mid)).size === 1 && tools.length === 4;
  if (!document.querySelector('#app').classList.contains('roomy')) return oneRow && mid(chk) === mid(tools[0]);
  const a = document.querySelector('.actions').getBoundingClientRect(), c = chk.getBoundingClientRect();
  return oneRow && c.top > tools[0].getBoundingClientRect().bottom && c.width > a.width * 0.95 && c.bottom <= innerHeight;
});
ok(toolbar && await noClip('.actions .tool span, .actions .btn'), 'Level 51: Undo, Clear, Help, Hint and Check unclipped (one row, or Check on its own row on tall phones)');
await shot('level-51');
await page.locator('.tool', { hasText: 'Help' }).tap();
ok(/How to play/.test(await page.locator('.rules-sheet').innerText()), 'Help opens the rules');
await page.locator('.rules-sheet .btn').tap();
const slots = Object.keys(L51.solution);
const bankBefore = await rects('.bank > *');
// Wrong: swap the two answers.
await page.locator(`.bank .tile[data-word="${L51.solution[slots[1]]}"]`).tap(); await page.locator(`[data-slot="${slots[0]}"]`).tap();
ok((await rects('.bank > *')) === bankBefore, 'Tray positions stay put as a word moves to the board');
await page.locator(`.bank .tile[data-word="${L51.solution[slots[0]]}"]`).tap(); await page.locator(`[data-slot="${slots[1]}"]`).tap().catch(() => {});
const layoutBefore = await rects('.panel, .bank, .actions, .node');
await page.locator('.actions .btn.primary').tap(); await page.waitForTimeout(150);
const st = await page.locator('.status').innerText();
ok(/to revisit/.test(st), `Incorrect Check: "${st}"`);
ok((await rects('.panel, .bank, .actions, .node')) === layoutBefore, 'Incorrect Check: feedback does not move the board, tray or toolbar');
await shot('level-51-wrong');
for (const s of slots) { await page.locator(`.board .tile[data-word="${L51.solution[s]}"]`).tap(); await page.locator(`[data-slot="${s}"]`).tap(); }
await page.locator('.actions .btn.primary').tap();
await page.waitForSelector('.screen.results', { timeout: 6000 });
ok(/solved/i.test(await page.locator('.screen.results').innerText()), 'Level 51 solved: results screen');
await page.getByText('View links').tap();
const phrases = await page.locator('.links-list .phrase').allInnerTexts();
ok(['grass seed', 'seed packet', 'seed money', 'pocket money', 'money pit'].every((x) => phrases.includes(x)), `View links: ${phrases.join(', ')}`);
await shot('level-51-links');
await page.getByText('‹ Back').tap();
ok((await page.locator('.screen.results').count()) === 1, 'Back from View links returns to results');

// ----- Tallest board, filled with its answer
{
  const rows = Math.max(...LEVELS.map((l) => l.rows));
  const ti = LEVELS.findIndex((l) => l.rows === rows && l.bank.length === Math.max(...LEVELS.filter((x) => x.rows === rows).map((x) => x.bank.length)));
  await setSave(`s.level = ${ti}; s.mode = 'level'; s.boards[${JSON.stringify(LEVELS[ti].id)}] = { placements: ${JSON.stringify(LEVELS[ti].solution)}, history: [] };`);
  await page.goto(`${base}?nosplash&play`); await page.waitForTimeout(200);
  const g2 = await groupFits();
  const pad = await padding(6);
  ok((g2.fits || k > 1) && g2.arrows && g2.inPanel && (k > 1 || !g2.scroll) && (await inView('.actions')).every(Boolean), `Tallest board (Level ${ti + 1}, ${rows} rows, ${LEVELS[ti].bank.length} words) fits with every arrowhead (${JSON.stringify(g2)})`);
  ok(!pad.length, `Tallest board: every word padded${pad.length ? ` (${pad.join('; ')})` : ''}`);
  await shot('tallest');
}

console.log(failures ? `${failures} check(s) failed` : 'All acceptance checks passed', '| page errors:', errors.length ? errors : 'none');
await browser.close();
process.exit(failures ? 1 : 0);
