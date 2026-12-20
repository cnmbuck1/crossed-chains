// Daily Chain checks from the build sheet, in a phone-sized headless Chrome with a moved clock.
// Usage: node scripts/smoke-daily.mjs dist/index.html <screenshot dir> [width] [height]
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const [,, htmlPath, outDir, W = '375', H = '548'] = process.argv;
const DAILIES = JSON.parse(execFileSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '-e',
  "import('./src/puzzles.ts').then(({ DAILY_PUZZLES }) => console.log(JSON.stringify(DAILY_PUZZLES.map((p) => ({ id: p.id, words: [...p.bank, ...p.nodes.flatMap((n) => n.word ? [n.word] : [])], solution: p.solution })))))"], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const base = pathToFileURL(htmlPath).href;
let failures = 0;
const ok = (c, label) => { console.log(`${c ? 'PASS' : 'FAIL'} ${label}`); if (!c) failures++; };
const errors = [];
async function device() {
  const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  return page;
}
const open = (page, now, extra = '') => page.goto(`${base}?nosplash&now=${now}${extra}`).then(() => page.waitForTimeout(250));
const placeAll = async (page, sol) => {
  const at = async (slot) => (await page.locator(`[data-slot="${slot}"] .tile`).count() ? page.locator(`[data-slot="${slot}"] .tile`).innerText() : null);
  for (const [slot, w] of Object.entries(sol)) {
    if ((await at(slot)) === w) continue;
    if (await page.locator(`.bank .tile[data-word="${w}"]`).count()) await page.locator(`.bank .tile[data-word="${w}"]`).tap();
    else await page.locator(`.board .tile[data-word="${w}"]`).tap();
    if ((await at(slot)) !== w) await page.locator(`[data-slot="${slot}"]`).tap();
  }
};
const check = (page) => page.locator('.actions .btn.primary').tap();
const results = (page) => page.waitForSelector('.screen.daily-results', { timeout: 6000 }).then(() => page.locator('.screen.daily-results').innerText());
// Home holds the Daily Chain button; the Daily Chain screen holds today's card and the archive.
const toHub = async (page) => { if (await page.locator('.daily-btn').count()) { await page.locator('.daily-btn').tap(); await page.waitForTimeout(100); } };
const homeStatus = (page) => page.locator('.daily-status').innerText();
const meta = (page) => page.locator('.puzzle-meta').innerText();

// 1. Two devices, same moment: same board.
{
  const a = await device(), b = await device();
  await open(a, '2026-12-21T18:00:00Z'); await open(b, '2026-12-21T18:00:00Z');
  await toHub(a); await toHub(b);
  await a.getByText('Play today’s chain').tap(); await b.getByText('Play today’s chain').tap();
  const boardA = await a.locator('.board').innerText(), boardB = await b.locator('.board').innerText();
  ok(boardA === boardB && (await meta(a)) === (await meta(b)) && /#3 · Mon, Dec 21/.test(await meta(a)), `Two devices get the same board (${(await meta(a)).trim()})`);
  await a.screenshot({ path: `${outDir}/daily-board.png` });
  await a.context().close(); await b.context().close();
}

// 2. Start just before rollover, resume after it: the old board stays playable and is a catch-up.
{
  const p = await device();
  await open(p, '2026-12-20T07:58:00Z'); // still Dec 19's window (rollover is 08:00 UTC)
  ok(/^Dec 19 · Ready$/.test(await homeStatus(p)), `Home before playing: ${await homeStatus(p)}`);
  await toHub(p);
  ok(/#1 · Sat, Dec 19/.test(await p.locator('.daily-card').innerText()), 'Before rollover, today is #1 (Dec 19)');
  await p.getByText('Play today’s chain').tap();
  const sol = DAILIES[0].solution, first = Object.entries(sol)[0];
  await p.locator(`.bank .tile[data-word="${first[1]}"]`).tap(); await p.locator(`[data-slot="${first[0]}"]`).tap();
  await p.locator('.home-btn').tap();
  ok(/^Dec 19 · In progress$/.test(await homeStatus(p)), `Home while in progress: ${await homeStatus(p)}`);
  await open(p, '2026-12-20T08:05:00Z');
  await toHub(p);
  const home = await p.locator('.home').innerText();
  ok(/#2 · Sun, Dec 20/.test(await p.locator('.daily-card').innerText()), 'After rollover, today is #2 (Dec 20)');
  ok(/In progress[\s\S]*#1 · Sat, Dec 19/.test(home) || /#1 · Sat, Dec 19[\s\S]*In progress/.test(home), 'Archive shows #1 as In progress');
  await p.screenshot({ path: `${outDir}/home-rollover.png` });
  await p.locator('.arch-row', { hasText: '#1 ·' }).getByText('Resume').tap();
  ok((await p.locator(`[data-slot="${first[0]}"] .tile`).innerText()) === first[1], 'The in-progress placement was kept across rollover');
  await placeAll(p, sol); await check(p);
  const r = await results(p);
  ok(/Catch-up solve/.test(r) && /no streak credit/.test(r), 'Finished after its window: catch-up, no streak credit');
  await p.getByText('Home', { exact: true }).tap(); await toHub(p);
  ok(/Completed · catch-up/.test(await p.locator('.home').innerText()), 'Archive marks #1 Completed · catch-up');
  ok(/Missed/.test(await p.locator('.home').innerText()) === false, 'Nothing is Missed yet on Dec 20');
  await open(p, '2026-12-22T09:00:00Z'); await toHub(p);
  ok(/Missed/.test(await p.locator('.arch-row', { hasText: '#2 ·' }).innerText()), 'On Dec 22, unplayed #2 shows Missed');
  await p.locator('.arch-row', { hasText: '#2 ·' }).getByText('Catch up').tap();
  await placeAll(p, DAILIES[1].solution); await check(p);
  ok(/Catch-up solve/.test(await results(p)), 'A missed board can be caught up');
  await p.context().close();
}

// 3. Failed first Check, then undo, reset, reopen, finish: never a first-check solve.
{
  const p = await device();
  await open(p, '2026-12-21T18:00:00Z'); await toHub(p);
  await p.getByText('Play today’s chain').tap();
  const sol = DAILIES[2].solution, slots = Object.keys(sol);
  // Fill with the right words but two swapped, so the first full Check fails.
  const wrong = { ...sol }; [wrong[slots[0]], wrong[slots[1]]] = [sol[slots[1]], sol[slots[0]]];
  await placeAll(p, wrong); await check(p);
  ok(/to revisit/.test(await p.locator('.status').innerText()), 'First full Check fails');
  await p.locator('.tool', { hasText: 'Undo' }).tap();
  await p.locator('.levels-btn').tap(); await p.locator('.reset-row .btn').tap(); await p.waitForTimeout(100);
  await p.reload(); await p.waitForTimeout(250); await toHub(p);
  await p.locator('.daily-card .btn.primary').tap();
  await placeAll(p, sol);
  await p.waitForTimeout(1200);
  await check(p);
  const r = await results(p);
  ok(/First check missed/.test(r) && !/First-check solve/.test(r), 'Never reports a first-check solve after a failed first Check');
  ok(/Today’s chain solved/.test(r) && /On time · streak 1/.test(r), 'Solved on its day: on time, streak 1');
  ok(/No hints/.test(r), 'No hints used');
  // Time is hidden until the player opts in.
  const pre1 = await p.locator('.share-preview').innerText();
  ok(!/\d+:\d\d/.test(pre1) && !/Time /.test(r), 'Time hidden by default on results and share card');
  await p.locator('.time-toggle input').check();
  const r2 = await p.locator('.screen.daily-results').innerText();
  const pre2 = await p.locator('.share-preview').innerText();
  const secs = (/(\d+):(\d\d)/.exec(pre2) ?? []).slice(1).map(Number);
  ok(/Time \d+:\d\d/.test(r2) && secs.length === 2 && secs[0] * 60 + secs[1] >= 1, `Time shows when opted in (${pre2.split('\n')[1]})`);
  const words = DAILIES[2].words;
  ok(!words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(pre2)), 'Share card reveals no words');
  ok(/Daily #3/.test(pre2) && /🟩/.test(pre2) && /Can you solve the same chain\?/.test(pre2), 'Share card has the daily number, outline and challenge line');
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${outDir}/daily-results.png` });
  await p.locator('.screen.daily-results').evaluate((e) => e.scrollTo(0, 9999));
  await p.screenshot({ path: `${outDir}/daily-results-bottom.png` });
  await p.getByText('Share Result').tap(); await p.waitForTimeout(200);
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  ok(/\?c=daily-2026-12-21/.test(clip), `Share includes the challenge link (${clip.split('\n').pop()})`);
  await p.getByText('Copy link').tap(); await p.waitForTimeout(200);
  ok(/\?c=daily-2026-12-21$/.test(await p.evaluate(() => navigator.clipboard.readText())), 'Copy challenge link copies just the link');
  // Practice replay keeps the first result.
  await p.getByText('Home', { exact: true }).tap();
  ok(/^Dec 21 · Solved · 1-day streak$/.test(await homeStatus(p)), `Home after solving: ${await homeStatus(p)}`);
  await toHub(p);
  ok(/Today’s chain solved/.test(await p.locator('.daily-card').innerText()), 'Daily Chain screen shows Today’s chain solved');
  await p.screenshot({ path: `${outDir}/daily-hub-solved.png` });
  await p.locator('.daily-card').getByText('Practice').tap();
  ok((await p.locator('.board .tile').count()) === 0 && /Practice/.test(await meta(p)), 'Practice starts a fresh board');
  await placeAll(p, sol); await check(p);
  const r3 = await results(p);
  ok(/Practice run solved/.test(r3) && /First check missed/.test(r3) && /Your first result is kept/.test(r3), 'Practice solve leaves the first result as it was');
  await p.context().close();
}

// 4. Use a hint, then pass the first Check: both facts show.
{
  const p = await device();
  await open(p, '2026-12-22T18:00:00Z'); await toHub(p);
  await p.getByText('Play today’s chain').tap();
  await p.locator('.tool', { hasText: 'Hint' }).tap();
  const sol = DAILIES[3].solution;
  await placeAll(p, Object.fromEntries(Object.entries(sol).filter(([s]) => true)));
  await check(p);
  const r = await results(p);
  ok(/First-check solve/.test(r) && /Solved with 1 hint/.test(r), 'Hint + first-check pass: both facts show');
  ok(/First-check solve · 1 hint/.test(await p.locator('.share-preview').innerText()), 'Share card says first-check solve with 1 hint');
  await p.context().close();
}

// 5. A challenge link opens the exact board after rollover and outside the archive.
{
  const p = await device();
  await open(p, '2027-01-15T18:00:00Z', '&c=daily-2026-12-19');
  ok(/#1 · Sat, Dec 19/.test(await meta(p)) && /friend challenged you/.test(await p.locator('.status').innerText()), 'Challenge link opens Daily #1 weeks later');
  await placeAll(p, DAILIES[0].solution); await check(p);
  ok(/Catch-up solve/.test(await results(p)), 'Challenge solve outside its window is a catch-up');
  await p.context().close();
}

// 6. Leaving the board pauses the clock.
{
  const p = await device();
  await open(p, '2026-12-23T18:00:00Z'); await toHub(p);
  await p.getByText('Play today’s chain').tap();
  const sol = DAILIES[4].solution, e = Object.entries(sol);
  await p.locator(`.bank .tile[data-word="${e[0][1]}"]`).tap(); await p.locator(`[data-slot="${e[0][0]}"]`).tap();
  await p.waitForTimeout(1500);
  await p.locator('.home-btn').tap();
  await p.waitForTimeout(3000); // away from the board: not counted
  await toHub(p); await p.getByText('Resume').first().tap();
  await placeAll(p, sol); await check(p); await results(p);
  await p.locator('.time-toggle input').check();
  const ms = await p.evaluate(() => JSON.parse(localStorage.getItem('crossed-chains:v1')).dailies['daily-2026-12-23'].result.ms);
  ok(ms >= 1400 && ms < 4000, `Active time counts board time only (${ms} ms, with 3 s spent on Home)`);
  await p.context().close();
}

console.log(failures ? `${failures} check(s) failed` : 'All daily checks passed', '| page errors:', errors.length ? errors : 'none');
await browser.close();
process.exit(failures ? 1 : 0);
