import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { contrast } from '../tokens/build.mjs';
import { paletteHexes } from '../palette.mjs';

const tokDir = fileURLToPath(new URL('../tokens/', import.meta.url));
const tokens = JSON.parse(readFileSync(tokDir + 'tokens.json', 'utf8'));
const themes = ['light', 'dark'];

test('contrast helper matches WCAG reference values', () => {
  assert.equal(contrast('#000000', '#FFFFFF').toFixed(1), '21.0');
  assert.equal(contrast('#777777', '#FFFFFF').toFixed(2), '4.48');
});

test('text pairs pass AA in both themes', () => {
  for (const t of themes) {
    const c = tokens.color[t];
    for (const [fg, bg] of [['ink', 'bg'], ['ink', 'surface'], ['inkMuted', 'bg'], ['inkMuted', 'surface'], ['primaryInk', 'primary'], ['error', 'bg'], ['success', 'bg'], ['ink', 'primarySoft'], ['primary', 'primarySoft']]) {
      const r = contrast(c[fg], c[bg]);
      assert.ok(r >= 4.5, `${t}: ${fg} on ${bg} is ${r.toFixed(2)}`);
    }
  }
});

test('accent is never a text colour', () => {
  assert.ok(tokens.accentOnly.includes('accent'));
  for (const t of themes) {
    const r = contrast(tokens.color[t].accent, tokens.color[t].bg);
    assert.ok(r >= 3, `${t}: accent on bg is ${r.toFixed(2)} (needs 3:1 for UI)`);
  }
});

test('brand colours come from the palette', () => {
  for (const t of themes) for (const k of ['bg', 'ink', 'primary', 'accent'])
    assert.ok(paletteHexes.has(tokens.color[t][k].toUpperCase()), `${t}.${k} not in palette`);
});

test('css matches json', () => {
  execFileSync(process.execPath, [tokDir + 'build.mjs']);
  const css = readFileSync(tokDir + 'tokens.css', 'utf8');
  for (const k of Object.keys(tokens.color.light)) assert.match(css, new RegExp(`--ed-color-${k}:`));
  assert.match(css, /\[data-theme=dark\]/);
  for (const g of ['font', 'size', 'space', 'radius']) for (const k of Object.keys(tokens[g])) assert.match(css, new RegExp(`--ed-${g}-${k}:`));
  const preset = readFileSync(tokDir + 'tailwind-preset.cjs', 'utf8');
  assert.match(preset, /var\(--ed-color-primary\)/);
});
