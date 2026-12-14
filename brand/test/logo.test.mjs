import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { paletteHexes } from '../palette.mjs';
import { contrast } from '../tokens/build.mjs';

const dir = fileURLToPath(new URL('../logo/', import.meta.url));
const files = ['mark.svg', 'mark-on-dark.svg', 'mark-mono.svg', 'lockup-ltr.svg', 'lockup-rtl.svg', 'app-icon.svg', 'favicon.svg'];
const read = (f) => readFileSync(dir + f, 'utf8');
const { chromium } = createRequire(import.meta.url)('playwright');

test('all logos exist and declare a viewBox', () => {
  for (const f of files) {
    assert.ok(existsSync(dir + f), `${f} missing`);
    assert.match(read(f), /viewBox="[\d.\s-]+"/, `${f} has no viewBox`);
  }
});

test('logos use only palette colours', () => {
  for (const f of files) {
    for (const hex of read(f).match(/#[0-9A-Fa-f]{6}\b/g) ?? []) {
      assert.ok(paletteHexes.has(hex.toUpperCase()), `${f} uses off-palette ${hex}`);
    }
  }
});

test('mono mark uses currentColor only', () => {
  const svg = read('mark-mono.svg');
  assert.equal((svg.match(/#[0-9A-Fa-f]{3,6}\b/g) ?? []).length, 0);
  assert.match(svg, /currentColor/);
});

test('no external hrefs', () => {
  for (const f of files) assert.doesNotMatch(read(f), /https?:\/\/(?!www\.w3\.org)/, `${f} references a remote resource`);
});

async function withPage(html, fn, viewport) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage(viewport ? { viewport } : {});
    await page.setContent(html);
    return await fn(page);
  } finally {
    await browser.close();
  }
}

async function render(file, size) {
  const html = `<body style="margin:0">${read(file).replace('<svg', `<svg width="${size}" height="${size}"`)}</body>`;
  return withPage(html, (page) => page.evaluate(async (s) => {
    const svg = document.querySelector('svg');
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = s;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, s, s);
    const d = ctx.getImageData(0, 0, s, s).data; const cols = new Set();
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) cols.add(((d[i] >> 5) << 6) | ((d[i + 1] >> 5) << 3) | (d[i + 2] >> 5));
    return cols.size;
  }, size), { width: size, height: size });
}

test('mark renders legibly at 16px', async () => {
  assert.ok((await render('favicon.svg', 16)) >= 2, 'favicon collapses to one colour at 16px');
});

test('rtl lockup renders Arabic wordmark', async () => {
  const svg = read('lockup-rtl.svg');
  assert.match(svg, /إي-دكتور/);
  const box = await withPage(`<body>${svg}</body>`, (page) => page.evaluate(() => {
    const t = document.querySelector('svg text');
    const b = t.getBoundingClientRect(); const mark = document.querySelector('svg [data-part=mark]').getBoundingClientRect();
    return { w: b.width, textX: b.x, markX: mark.x };
  }));
  assert.ok(box.w > 0, 'Arabic text has no width');
  assert.ok(box.markX > box.textX, 'RTL lockup must place the mark to the right of the Arabic wordmark');
});

async function pixelAt(file, size, x, y) {
  const html = `<body style="margin:0">${read(file).replace('<svg', `<svg width="${size}" height="${size}"`)}</body>`;
  return withPage(html, (page) => page.evaluate(async ([s, px, py]) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(document.querySelector('svg')));
    await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = s;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, s, s);
    return Array.from(ctx.getImageData(px, py, 1, 1).data);
  }, [size, x, y]), { width: size, height: size });
}
const lum = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

test('favicon keyhole is visible at 16px (dark pixel inside the light bubble)', async () => {
  const bubble = await pixelAt('favicon.svg', 16, 4, 8);   // bubble body, left of keyhole
  const hole = await pixelAt('favicon.svg', 16, 7, 7);     // keyhole stem
  assert.ok(lum(bubble) - lum(hole) > 0.35, `keyhole not distinguishable: bubble ${bubble} vs hole ${hole}`);
});

test('mark-on-dark bubble reaches 3:1 on teal 900 and dark surface', () => {
  const fill = read('mark-on-dark.svg').match(/data-part="mark"><g fill="(#[0-9A-Fa-f]{6})"/)[1];
  for (const bg of ['#0B3B3A', '#0F4847']) assert.ok(contrast(fill, bg) >= 3, `bubble ${fill} on ${bg}`);
});
