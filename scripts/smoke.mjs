// Runs one real scam check against the running dev server and prints what happened.
// Usage: node scripts/smoke.mjs [sampleLabel]   (default: "Parcel fee")
import puppeteer from 'puppeteer-core';

const label = process.argv[2] ?? 'Parcel fee';
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-first-run', '--no-default-browser-check'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });

const logs = [];
page.on('console', (m) => {
  const t = m.text();
  if (m.type() === 'error' || m.type() === 'warn' || /app check|appcheck|firebase/i.test(t)) {
    logs.push(`[${m.type()}] ${t.slice(0, 300)}`);
  }
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message.slice(0, 300)}`));

await page.goto('http://localhost:5173/', { waitUntil: 'load', timeout: 30000 });
await page.waitForSelector('.sample', { timeout: 15000 });
await new Promise((r) => setTimeout(r, 2000));

const status = await page.$$eval('.status .chip', (els) => els.map((e) => e.textContent.trim()));
const clicked = await page.$$eval('.sample', (els, l) => {
  const b = els.find((e) => e.textContent.trim() === l);
  if (b) b.click();
  return !!b;
}, label);
if (!clicked) throw new Error(`Sample "${label}" not found`);
await page.click('.btn.primary');

const started = Date.now();
await page
  .waitForFunction(
    () => document.querySelector('.verdict:not(.skeleton)') || document.querySelector('.error'),
    { timeout: 90000 },
  )
  .catch(() => {});
await new Promise((r) => setTimeout(r, 1500));

const out = await page.evaluate(() => {
  const q = (s) => document.querySelector(s)?.textContent.trim().replace(/\s+/g, ' ') ?? null;
  return {
    verdict: q('.verdict-title'),
    meta: q('.verdict-meta'),
    summary: q('.verdict-summary'),
    decided: q('.decided-row'),
    error: q('.error'),
    steps: [...document.querySelectorAll('.timeline > li')].map((r) =>
      r.textContent.trim().replace(/\s+/g, ' '),
    ),
    sentPane: q('.pane.cloud'),
    history: q('.history'),
  };
});

console.log(JSON.stringify({ sample: label, status, seconds: Math.round((Date.now() - started) / 1000), ...out }, null, 2));
console.log('--- console ---');
console.log(logs.length ? logs.join('\n') : '(none)');
await page.screenshot({ path: process.env.TEMP + '\\gs-smoke.png', fullPage: true });
await browser.close();
