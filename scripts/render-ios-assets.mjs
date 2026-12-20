// Renders the iPhone app icon and launch image from the built page into the Xcode asset catalog.
// Usage: npm run build && node scripts/render-ios-assets.mjs
import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const tmp = 'ios-assets-tmp';
mkdirSync(tmp, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.goto(pathToFileURL('dist/index.html').href + '?nosplash');
const save = (name, url) => writeFileSync(`${tmp}/${name}`, Buffer.from(url.split(',')[1], 'base64'));
save('icon.png', await page.evaluate(() => window.ccRenderIcon(1024)));
// The launch image is shown "aspect fill" on a square canvas, so a phone only sees the middle strip:
// draw the wordmark in a phone-shaped strip and centre it on the square.
save('launch-strip.png', await page.evaluate(() => window.ccRenderLaunch(1180, 2732)));
await browser.close();
execFileSync('python3', ['scripts/ios-assets.py', tmp, 'ios/App/App/Assets.xcassets'], { stdio: 'inherit' });
