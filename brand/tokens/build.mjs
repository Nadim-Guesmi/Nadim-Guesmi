// Builds tokens.css and tailwind-preset.cjs from tokens.json. Usage: node brand/tokens/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG 2.x contrast ratio between two #RRGGBB colours. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function build(dir) {
  const t = JSON.parse(readFileSync(dir + 'tokens.json', 'utf8'));
  const vars = (obj, prefix) => Object.entries(obj).map(([k, v]) => `  --ed-${prefix}-${k}: ${v};`).join('\n');
  const scale = ['font', 'size', 'space', 'radius'].map((g) => vars(t[g], g)).join('\n');
  const css = `/* Generated from tokens.json by build.mjs: do not edit by hand. */
:root {
${vars(t.color.light, 'color')}
${scale}
  color-scheme: light;
}
[data-theme=dark] {
${vars(t.color.dark, 'color')}
  color-scheme: dark;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme=light]) {
${vars(t.color.dark, 'color').replace(/^/gm, '  ')}
    color-scheme: dark;
  }
}
`;
  const ref = (obj, prefix) => Object.fromEntries(Object.keys(obj).map((k) => [k, `var(--ed-${prefix}-${k})`]));
  const preset = `// Generated from tokens.json by build.mjs: do not edit by hand.
module.exports = ${JSON.stringify({ theme: { extend: {
    colors: { ed: ref(t.color.light, 'color') },
    fontFamily: { sans: [`var(--ed-font-sans)`], arabic: [`var(--ed-font-arabic)`] },
    borderRadius: ref(t.radius, 'radius'),
  } } }, null, 2)};
`;
  writeFileSync(dir + 'tokens.css', css);
  writeFileSync(dir + 'tailwind-preset.cjs', preset);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) build(fileURLToPath(new URL('./', import.meta.url)));
