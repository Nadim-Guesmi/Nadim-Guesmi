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

const scanAA = () => {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const parse = (c) => c.match(/[\d.]+/g).map(Number);
  const L = ([r, g, b]) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
  const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const bgOf = (el) => { for (; el; el = el.parentElement) { const c = parse(getComputedStyle(el).backgroundColor); if (c.length < 4 || c[3] > 0) return c; } return [255, 255, 255]; };
  const bad = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const el = n.parentElement; if (!n.textContent.trim() || el.closest('svg')) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || el.offsetParent === null && cs.position !== 'fixed') continue;
    const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 600;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    const r = ratio(parse(cs.color), bgOf(el));
    if (r < need) bad.push(`${n.textContent.trim().slice(0, 30)} ${r.toFixed(2)}`);
  }
  return bad;
};

for (const theme of ['light', 'dark']) {
  test(`all page text passes AA in ${theme} theme`, async () => {
    const bad = await withPage(1240, async (p) => { await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme); return p.evaluate(scanAA); });
    assert.deepEqual(bad, []);
  });
}

test('nav link text stays AA on hover', async () => {
  const bad = await withPage(1240, async (p) => { await p.hover('nav a[href="#colour"]'); await p.waitForTimeout(400); return p.evaluate(scanAA); });
  assert.deepEqual(bad, []);
});

test('small-size guidance points to the favicon form', async () => {
  const txt = await withPage(1240, (p) => p.textContent('#logo .lead'));
  assert.match(txt, /favicon form/);
});

test('every visible mark bubble reaches 3:1 against its ground in dark theme', async () => {
  const bad = await withPage(1240, async (p) => {
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    return p.evaluate(() => {
      const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
      const parse = (c) => c.match(/[\d.]+/g).map(Number);
      const L = ([r, g, b]) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
      const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
      const bgOf = (el) => { for (; el; el = el.parentElement) { if (!(el instanceof HTMLElement)) continue; const c = parse(getComputedStyle(el).backgroundColor); if (c.length < 4 || c[3] > 0) return c; } return [255, 255, 255]; };
      const out = [];
      for (const m of document.querySelectorAll('[data-part=mark]')) {
        const svg = m.closest('svg'); if (!svg.getClientRects().length || getComputedStyle(svg).display === 'none') continue;
        if (svg.closest('.dont')) continue; // misuse demos are deliberately wrong
        const fill = m.querySelector('g').getAttribute('fill');
        const tile = svg.querySelector(':scope > rect[fill]'); // icons carry their own ground
        const r = ratio(hex(fill), tile ? hex(tile.getAttribute('fill')) : bgOf(svg.parentElement));
        if (r < 3) out.push(`${svg.parentElement.className || svg.parentElement.tagName} ${fill} ${r.toFixed(2)}`);
      }
      return out;
    });
  });
  assert.deepEqual(bad, []);
});
