// Screenshots the running dev server at desktop and phone widths, in light and dark.
// Usage: node scripts/screenshot.mjs <outDir>
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
if (!out) throw new Error('Pass an output directory');
mkdirSync(out, { recursive: true });

const BASE = 'http://localhost:5173';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-first-run', '--no-default-browser-check'],
});

const shots = [
  { name: 'home-desktop-light', url: '/', w: 1280, h: 900, dark: false },
  { name: 'home-desktop-dark', url: '/', w: 1280, h: 900, dark: true },
  { name: 'home-phone-light', url: '/', w: 400, h: 860, dark: false },
  { name: 'results-desktop-light', url: '/dev/preview.html', w: 1280, h: 900, dark: false },
  { name: 'results-desktop-dark', url: '/dev/preview.html', w: 1280, h: 900, dark: true },
  { name: 'results-phone-dark', url: '/dev/preview.html', w: 400, h: 860, dark: true },
];

const errors = [];
for (const s of shots) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(`${s.name}: ${e.message}`));
  await page.setViewport({ width: s.w, height: s.h, deviceScaleFactor: 1 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: s.dark ? 'dark' : 'light' }]);
  // The app keeps live Firestore/Remote Config connections open, so wait for render, not network idle.
  await page.goto(BASE + s.url, { waitUntil: 'load', timeout: 30000 });
  await page.waitForSelector('.layout', { timeout: 15000 });
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 900));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) errors.push(`${s.name}: page is ${overflow}px wider than the viewport`);
  await page.screenshot({ path: join(out, `${s.name}.png`), fullPage: true });
  await page.close();
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no page errors, no horizontal overflow');
