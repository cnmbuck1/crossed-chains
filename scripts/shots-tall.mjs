// Screenshots of levels at a given size, for eyeballing the layout. Usage: node scripts/shots-tall.mjs dist/index.html <dir> W H level...
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
const [,, htmlPath, outDir, W, H, ...levels] = process.argv;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1, hasTouch: true, isMobile: true })).newPage();
const base = pathToFileURL(htmlPath).href;
await page.goto(`${base}?nosplash`);
for (const n of levels) {
  await page.evaluate((lv) => localStorage.setItem('crossed-chains:v1', JSON.stringify({ v: 1, level: lv - 1, mode: 'level', boards: {}, solved: {}, hints: { balance: 5, used: 0, earned: 0 }, dailies: {}, prefs: { showTime: false } })), +n);
  await page.goto(`${base}?nosplash&play`); await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/${W}x${H}-L${n}.png` });
}
await browser.close();
