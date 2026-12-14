// Copies the canonical brand tokens and logo files into the web app (generated: do not edit the copies).
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const brand = join(here, '../../../../brand');
const web = join(here, '..');
cpSync(join(brand, 'tokens/tokens.css'), join(web, 'app/brand-tokens.css'));
mkdirSync(join(web, 'public/brand'), { recursive: true });
for (const f of readdirSync(join(brand, 'logo'))) if (f.endsWith('.svg')) cpSync(join(brand, 'logo', f), join(web, 'public/brand', f));
cpSync(join(brand, 'logo/favicon.svg'), join(web, 'app/icon.svg'));
console.log('brand assets synced');
