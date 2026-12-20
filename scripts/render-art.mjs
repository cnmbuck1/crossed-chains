// Exports the app icon and launch image (drawn by src/brand/art.ts) as PNGs from the built page.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [,, htmlPath, outDir] = process.argv;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.goto(pathToFileURL(htmlPath).href + '?nosplash');
const save = (name, url) => writeFileSync(`${outDir}/${name}`, Buffer.from(url.split(',')[1], 'base64'));
save('app-icon-1024.png', await page.evaluate(() => window.ccRenderIcon(1024)));
save('launch-1290x2796.png', await page.evaluate(() => window.ccRenderLaunch(1290, 2796)));
await browser.close();
