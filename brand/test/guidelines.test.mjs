import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../guidelines/index.html', import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');

async function withPage(width, fn) {
  const html = readFileSync(file, 'utf8');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    // Block remote fonts: the page must stay intact on fallback fonts.
    await page.route(/^https?:/, (r) => r.abort());
    await page.setContent(html, { waitUntil: 'load' });
    return await fn(page);
  } finally { await browser.close(); }
}

for (const width of [1240, 390]) {
  test(`no horizontal overflow at ${width}px`, async () => {
    const sw = await withPage(width, (p) => p.evaluate(() => document.documentElement.scrollWidth));
    assert.equal(sw, width);
  });
}

test('has sections Logo, Colour, Typography, Voice, In use', async () => {
  const heads = await withPage(1240, (p) => p.$$eval('main h2', (h) => h.map((e) => e.textContent.trim())));
  for (const s of ['Logo', 'Colour', 'Typography', 'Voice', 'In use']) assert.ok(heads.some((h) => h.startsWith(s)), `missing ${s}`);
});

test('dark theme toggles via data-theme', async () => {
  const [a, b] = await withPage(1240, async (p) => {
    const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const light = await bg();
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    return [light, await bg()];
  });
  assert.notEqual(a, b);
});

test('swatches show measured contrast ratios', async () => {
  const n = await withPage(1240, (p) => p.$$eval('[data-contrast]', (e) => e.filter((x) => /\d+\.\d:1/.test(x.textContent)).length));
  assert.ok(n >= 8, `only ${n} contrast labels`);
});
