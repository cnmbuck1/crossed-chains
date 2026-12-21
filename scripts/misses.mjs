// Two free misses per level, the Out of checks sheet (ad / hint / start over), Clear board, and ads for hints.
// Usage: node scripts/misses.mjs dist/index.html <screenshot dir> [width] [height]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const [,, htmlPath, outDir, W = '320', H = '568'] = process.argv;
const LEVELS = JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '-e',
  "import('./src/puzzles.ts').then(({ PUZZLES }) => console.log(JSON.stringify(PUZZLES.map((p) => ({ id: p.id, solution: p.solution, bank: p.bank })))))"], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const base = pathToFileURL(htmlPath).href;
let failures = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'} ${label}`); if (!c) failures++; };
const shot = (n) => page.screenshot({ path: `${outDir}/${W}x${H}-${n}.png` });
const KEY = 'crossed-chains:v1';
const getSave = () => page.evaluate((KEY) => JSON.parse(localStorage.getItem(KEY)), KEY);
const misses = () => page.evaluate(() => { const r = document.querySelector('.miss-row'); return r && !r.hidden ? `${r.getAttribute('aria-label')} [${[...r.children].map((x) => (x.classList.contains('used') ? 'x' : 'o')).join('')}]` : ''; });
const text = (sel) => page.evaluate((sel) => document.querySelector(sel)?.textContent ?? null, sel);
const visible = (sel) => page.evaluate((sel) => { const e = document.querySelector(sel); return !!e && e.getBoundingClientRect().height > 0; }, sel);
const click = async (sel) => { await page.click(sel); await page.waitForTimeout(150); };
const LV = 7;
const lvl = LEVELS[LV];

/** Opens Level LV+1 with the given placements and wallet. */
async function openWith(placements, balance = 5) {
  await page.goto(`${base}?nosplash`);
  await page.evaluate(([KEY, id, LV, placements, balance]) => {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, level: LV, mode: 'level', boards: { [id]: { placements, history: [] } }, solved: {}, hints: { balance, used: 0, earned: 0 }, dailies: {}, prefs: { showTime: false } }));
  }, [KEY, lvl.id, LV, placements, balance]);
  await page.goto(`${base}?nosplash&play&adsec=0`);
  await page.waitForTimeout(300);
}
const slots = Object.keys(lvl.solution);
const wrong = { ...lvl.solution, [slots[0]]: lvl.solution[slots[1]], [slots[1]]: lvl.solution[slots[0]] };
/** Checking the same words again costs no miss, so to burn misses on one board, forget the tried combos (and reload). */
const forget = async () => { await page.evaluate(([KEY, id]) => { const s = JSON.parse(localStorage.getItem(KEY)); s.boards[id].tried = []; localStorage.setItem(KEY, JSON.stringify(s)); }, [KEY, lvl.id]); await page.reload(); await page.waitForTimeout(300); };

// ----- Fresh level shows its free miss; toolbar fits with Clear
await openWith(wrong);
ok((await misses()).includes('2 free misses'), `Meta shows two free misses (${await misses()})`);
ok(await page.evaluate(() => [...document.querySelectorAll('.actions > *')].every((e) => { const r = e.getBoundingClientRect(); return r.right <= innerWidth + 0.5 && r.left >= 0 && e.scrollWidth <= e.clientWidth + 1; })), 'Toolbar (Undo, Clear, Help, Hint, Check) fits unclipped');
await shot('fresh');

// ----- First two wrong Checks are free: marks show, last check warned
await click('.actions .btn.primary');
ok((await misses()).includes('1 free miss'), `After one miss: "1 free miss" (${await misses()})`);
ok(!(await visible('.out-sheet')), 'No Out of checks sheet after the first miss');

// ----- The same guess again: "Already tried", board shakes, no miss charged
await click('.actions .btn.primary');
ok((await getSave()).boards[lvl.id].misses === 1 && /Already tried/.test(await text('.status')), `Repeat guess: "Already tried", still one miss (${await text('.status')})`);
ok(await page.evaluate(() => document.querySelector('.panel').classList.contains('shake')), 'Repeat guess shakes the board');
ok((await misses()).includes('1 free miss'), 'Repeat guess leaves the X\'s alone');
await shot('already-tried');
// Changing one word makes it a new guess.
const decoy = LEVELS[LV].bank.find((w) => !Object.values(lvl.solution).includes(w));
await click(`.bank .tile[data-word="${decoy}"]`);
await click(`[data-slot="${slots[0]}"] .tile`);
await click('.actions .btn.primary');
ok((await getSave()).boards[lvl.id].misses === 2, 'A changed word is a new guess and costs a miss');
await openWith(wrong);
await click('.actions .btn.primary');
await forget();
await click('.actions .btn.primary');
ok((await misses()).includes('Last check'), `After both free misses: "Last check" (${await misses()})`);
ok((await text('.status')).includes('revisit'), 'Free miss still shows which links to revisit');
ok(!(await visible('.out-sheet')), 'No Out of checks sheet after the free miss');
await shot('free-miss');

// ----- Third wrong Check: out of checks, board locked, no marks for it
await forget();
await click('.actions .btn.primary');
ok(await visible('.out-sheet'), 'Third miss opens Out of checks');
ok((await text('.actions .btn.primary')) === 'Continue', 'Check becomes Continue');
ok((await misses()) === 'Out of checks [xxx]', `All three X's red (${await misses()})`);
await shot('out');
await click('.out-sheet .close');
const before = (await getSave()).boards[lvl.id].placements;
await page.click('.bank .tile, .board .tile').catch(() => {});
await page.waitForTimeout(150);
ok(await visible('.out-sheet'), 'Touching a word while out reopens the sheet');
ok(JSON.stringify((await getSave()).boards[lvl.id].placements) === JSON.stringify(before), 'Board is locked while out');

// ----- Watch an ad → one more Check
await click('.out-sheet .ad-btn');
ok(await visible('.sim-ad'), 'Simulated test ad plays on the web');
await shot('ad');
await click('.sim-ad-close');
ok(!(await visible('.out-sheet')) && (await misses()).includes('Last check'), 'Ad watched: one more Check');
ok((await getSave()).boards[lvl.id].extra === 1, 'Ad granted an extra Check');

// ----- Skipping the ad early earns nothing
await forget();
await click('.actions .btn.primary');
ok(await visible('.out-sheet'), 'Missing again: out again');
await page.evaluate(() => { history.replaceState(null, '', location.href.replace('adsec=0', 'adsec=5')); });
await page.reload(); await page.waitForTimeout(300);
await click('.actions .btn.primary');
await click('.out-sheet .ad-btn');
await click('.sim-ad-close');
ok((await getSave()).boards[lvl.id].extra === 1, 'Skipping the ad gives no extra Check');
ok(await visible('.out-sheet'), 'Still out after skipping');

// ----- Use a hint → hint spent, one word locked, one more Check
await click('.out-sheet .out-hint');
const s1 = await getSave();
ok(s1.hints.balance === 4 && s1.boards[lvl.id].hinted?.length === 1 && s1.boards[lvl.id].extra === 2, 'Hint continue: 1 hint spent, 1 word locked, +1 Check');
ok(!(await visible('.out-sheet')), 'Sheet closes after the hint');
await shot('hint-continue');

// ----- Start over → board cleared except hinted words, misses reset
await forget();
await click('.actions .btn.primary');
ok(await visible('.out-sheet'), 'Missing again after the hint: out');
await click('.out-sheet .out-over');
const s2 = await getSave();
const b2 = s2.boards[lvl.id];
ok(b2.misses === 0 && b2.extra === 0 && Object.keys(b2.placements).length === b2.hinted.length, 'Start over: misses reset, only hinted words stay');
ok((await misses()).includes('2 free misses'), 'Start over restores both free misses');

// ----- Clear board, with confirm
await openWith({ ...lvl.solution, [slots[0]]: undefined });
await click('.actions .tool[aria-label="Clear board"]');
ok(await visible('.confirm-sheet'), 'Clear asks first');
await shot('clear-confirm');
await click('.confirm-sheet .btn.quiet');
ok(Object.keys((await getSave()).boards[lvl.id].placements).length === slots.length - 1, 'Cancel keeps the words');
await click('.actions .tool[aria-label="Clear board"]');
await click('.confirm-clear');
ok(Object.keys((await getSave()).boards[lvl.id].placements).length === 0, 'Clear empties the board');
ok(await page.evaluate(() => document.querySelector('.actions .tool[aria-label="Clear board"]').disabled), 'Clear is disabled on an empty board');

// ----- A right answer after the free misses still solves
await openWith(wrong);
await click('.actions .btn.primary');
await forget();
await click('.actions .btn.primary');
await page.evaluate(([KEY, id, sol]) => { const s = JSON.parse(localStorage.getItem(KEY)); s.boards[id].placements = sol; localStorage.setItem(KEY, JSON.stringify(s)); }, [KEY, lvl.id, lvl.solution]);
await page.reload(); await page.waitForTimeout(300);
await click('.actions .btn.primary');
await page.waitForTimeout(2500);
ok((await getSave()).solved[lvl.id] === true, 'Solve on the last Check counts');

// ----- Out of hints → watch an ad for a hint
await openWith({}, 0);
await click('.hint-btn');
ok(await visible('.hint-shop .ad-btn'), 'Out of hints offers an ad');
await shot('hint-shop');
await click('.hint-shop .ad-btn');
await click('.sim-ad-close');
ok((await getSave()).hints.balance === 1, 'Ad for a hint adds one hint');

// ----- Home Hints sheet has the ad option too
await page.goto(`${base}?nosplash&adsec=0`); await page.waitForTimeout(300);
await click('.hints-entry');
ok(await visible('.hint-shop .ad-btn'), 'Home Hints sheet offers an ad for a hint');

// ----- Touch taps: one tap presses a button exactly once (iPhone needed two taps in build 1)
await openWith(wrong, 5);
await page.tap('.hint-btn'); await page.waitForTimeout(250);
const t1 = await getSave();
ok(t1.hints.balance === 4 && t1.boards[lvl.id].hinted?.length === 1, `One tap on Hint uses exactly one hint (${t1.hints.balance} left)`);
await page.tap('.actions .btn.primary'); await page.waitForTimeout(250);
ok((await getSave()).boards[lvl.id].misses === 1, 'One tap on Check checks exactly once');
await page.tap('.actions .tool[aria-label="Clear board"]'); await page.waitForTimeout(250);
ok(await visible('.confirm-sheet'), 'One tap on Clear opens the confirm');
await page.tap('.confirm-sheet .btn.quiet'); await page.waitForTimeout(250);
ok(!(await visible('.confirm-sheet')), 'One tap on Cancel closes it');

// ----- Every third "Next puzzle" plays an ad between levels
await page.goto(`${base}?nosplash`);
await page.evaluate((KEY) => localStorage.setItem(KEY, JSON.stringify({ v: 1, level: 0, mode: 'level', boards: {}, solved: {}, hints: { balance: 5, used: 0, earned: 0 }, dailies: {}, prefs: { showTime: false } })), KEY);
await page.goto(`${base}?nosplash&play&adsec=0`); await page.waitForTimeout(300);
const adsSeen = [];
for (let i = 0; i < 3; i++) {
  const id = await page.evaluate((KEY) => { const s = JSON.parse(localStorage.getItem(KEY)); return s.level; }, KEY);
  await page.evaluate(([KEY, sol, id]) => { const s = JSON.parse(localStorage.getItem(KEY)); s.boards[id] = { placements: sol, history: [] }; localStorage.setItem(KEY, JSON.stringify(s)); }, [KEY, LEVELS[id].solution, LEVELS[id].id]);
  await page.reload(); await page.waitForTimeout(300);
  await click('.actions .btn.primary');
  await page.waitForSelector('.results-actions .btn.primary', { timeout: 6000 });
  await click('.results-actions .btn.primary');
  adsSeen.push(await visible('.sim-ad'));
  if (adsSeen[i]) { await shot('interstitial'); await click('.sim-ad-close'); }
}
ok(adsSeen.join() === 'false,false,true', `An ad plays on the third Next puzzle only (${adsSeen.join()})`);
ok((await page.evaluate((KEY) => JSON.parse(localStorage.getItem(KEY)).level, KEY)) === 3, 'After the ad, Level 4 opens');

// ----- Daily Chain has no miss limit
await page.goto(`${base}?nosplash`);
await page.evaluate((KEY) => { const s = JSON.parse(localStorage.getItem(KEY)); s.mode = 'daily'; s.dailyId = 'daily-2026-12-20'; localStorage.setItem(KEY, JSON.stringify(s)); }, KEY);
await page.goto(`${base}?nosplash&play&now=2026-12-20T12:00:00Z`); await page.waitForTimeout(300);
const dm = await text('.puzzle-meta');
ok(dm.startsWith('#') && (await misses()) === '', `Daily Chain shows no miss X's (${dm})`);

ok(errors.length === 0, `No page errors ${errors.join(' | ')}`);
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
await browser.close();
process.exit(failures ? 1 : 0);
