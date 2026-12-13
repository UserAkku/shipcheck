import { chromium } from 'playwright';
const B = 'https://shipcheck-delta.vercel.app';
const OUT = '/downloads/shots';
const browser = await chromium.launch();

// desktop stills
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
await p.goto(B + '/', { waitUntil: 'networkidle' });
await p.waitForTimeout(800);
await p.screenshot({ path: `${OUT}/01-landing.png` });
await p.screenshot({ path: `${OUT}/01b-landing-full.png`, fullPage: true });

await p.goto(B + '/scan?url=https://github.com', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForSelector('.cat', { timeout: 60000 });
await p.waitForTimeout(1200);
await p.screenshot({ path: `${OUT}/02-report.png` });
await p.screenshot({ path: `${OUT}/02b-report-full.png`, fullPage: true });

// expand a fix
const details = p.locator('details.fix').first();
if (await details.count()) {
  await details.click();
  await p.waitForTimeout(400);
  await p.locator('details.fix').first().scrollIntoViewIfNeeded();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/03-fix.png` });
}

await p.goto(B + '/compare?a=https://vercel.com&b=https://github.com', { waitUntil: 'domcontentloaded', timeout: 120000 });
await p.waitForSelector('table.cmp', { timeout: 90000 });
await p.waitForTimeout(800);
await p.screenshot({ path: `${OUT}/04-compare.png` });

await p.goto(B + '/api/scan?url=https://vercel.com', { waitUntil: 'domcontentloaded' });
await p.waitForTimeout(400);
await p.screenshot({ path: `${OUT}/05-api.png` });

await p.goto(B + '/checks', { waitUntil: 'networkidle' });
await p.screenshot({ path: `${OUT}/06-checks.png`, fullPage: true });

// mobile
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await m.newPage();
await mp.goto(B + '/', { waitUntil: 'networkidle' });
await mp.waitForTimeout(600);
await mp.screenshot({ path: `${OUT}/07-mobile-landing.png` });
await mp.goto(B + '/scan?url=https://github.com', { waitUntil: 'domcontentloaded', timeout: 90000 });
await mp.waitForSelector('.cat', { timeout: 60000 });
await mp.waitForTimeout(900);
await mp.screenshot({ path: `${OUT}/08-mobile-report.png` });
await mp.screenshot({ path: `${OUT}/08b-mobile-report-full.png`, fullPage: true });

await browser.close();
console.log('done');
