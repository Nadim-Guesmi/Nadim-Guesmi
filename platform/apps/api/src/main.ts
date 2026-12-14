/**
 * Dev / demo entry point. In-memory PGlite by default (DATABASE_URL=file://... or postgres://... to persist).
 * Sample data is seeded on start. Everything marked "simulated" (OTP, D17, Flouci, TunTrust) moves no real money or identity.
 */
import { ready } from '@edoctour/crypto';
import { createDb, migrate } from './db';
import { buildServer } from './server';
import { SEED_DOCTORS } from './seed';

const port = Number(process.env.PORT ?? 4100);
const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3100';
process.env.WEB_ORIGIN = webOrigin;

await ready();
const db = await createDb(process.env.DATABASE_URL);
await migrate(db);
const seeded = (await db.query('SELECT 1 FROM organization LIMIT 1')).rows.length > 0;
const app = await buildServer({ db, seed: !seeded, webOrigin });
await app.listen({ port, host: '127.0.0.1' });
console.log(`E-Doctour API on http://127.0.0.1:${port} (web origin ${webOrigin})`);
console.log('Sample doctors (OTP is simulated and shown on screen):');
for (const d of SEED_DOCTORS) console.log(`  ${d.phone}  ${d.name}  ${d.specialties.join(', ')}`);
