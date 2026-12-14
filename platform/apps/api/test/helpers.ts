import { ready, generateIdentity, type IdentityKeys } from '@edoctour/crypto';
import { buildServer } from '../src/server';
import { createDb, migrate, type Db } from '../src/db';

export type TestClock = { now: Date; advance(ms: number): void };

export async function makeApp(opts: { seed?: boolean } = {}) {
  await ready();
  const db = await createDb();
  await migrate(db);
  const clock: TestClock = { now: new Date('2026-12-14T08:00:00Z'), advance(ms) { this.now = new Date(this.now.getTime() + ms); } };
  const app = await buildServer({ db, clock: () => clock.now, seed: opts.seed ?? false });
  return { app, db, clock };
}

type App = Awaited<ReturnType<typeof makeApp>>['app'];

/** Registers a user through the simulated OTP flow. Returns token, ids and the client-held keys. */
export async function register(app: App, role: 'patient' | 'practitioner' | 'pharmacist', phone: string, name = 'Sample User', keys: IdentityKeys = generateIdentity()) {
  const otp = await app.inject({ method: 'POST', url: '/auth/otp', payload: { phone } });
  const { devCode } = otp.json();
  const res = await app.inject({ method: 'POST', url: '/auth/register', payload: { phone, code: devCode, role, displayName: name, signPublic: keys.signPublic, boxPublic: keys.boxPublic } });
  if (res.statusCode !== 200) throw new Error(`register failed ${res.statusCode} ${res.body}`);
  return { ...res.json(), keys } as { token: string; userId: string; patientId?: string; keys: IdentityKeys };
}

export const auth = (token: string) => ({ authorization: `Bearer ${token}` });
export type { Db };
