import { describe, expect, it } from 'vitest';
import { makeApp, register, auth } from './helpers';
import { releaseExpiredHolds } from '../src/booking';

async function setup() {
  const ctx = await makeApp({ seed: true });
  const pat = await register(ctx.app, 'patient', '+21620001001', 'Sample Patient');
  return { ...ctx, pat };
}
const dir = async (app: Awaited<ReturnType<typeof setup>>['app'], qs: string) => (await app.inject({ method: 'GET', url: `/directory?${qs}` })).json() as Array<Record<string, unknown>>;

describe('directory & booking', () => {
  it('directory filters by sector and specialty', async () => {
    const { app } = await setup();
    const pub = await dir(app, 'sector=public');
    expect(pub.length).toBeGreaterThan(0);
    expect(pub.every((d) => d.sector === 'public' && d.feeMillimes === 0)).toBe(true);
    const cardio = await dir(app, 'specialty=cardiology');
    expect(cardio.length).toBeGreaterThan(0);
    expect(cardio.every((d) => (d.specialties as string[]).includes('cardiology'))).toBe(true);
    expect(cardio[0].nextSlot).toBeTruthy();
  });

  it('holds the same slot twice concurrently → one 409', async () => {
    const { app, pat } = await setup();
    const p2 = await register(app, 'patient', '+21620001002');
    const [doc] = await dir(app, 'sector=private');
    const slotId = (doc.nextSlot as { slotId: string }).slotId;
    const res = await Promise.all([pat, p2].map((p) => app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(p.token), payload: { slotId } })));
    expect(res.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(res.find((r) => r.statusCode === 409)!.json().error).toBe('slot_taken');
  });

  it('expired hold frees the slot', async () => {
    const { app, db, clock, pat } = await setup();
    const p2 = await register(app, 'patient', '+21620001003');
    const [doc] = await dir(app, 'sector=private');
    const slotId = (doc.nextSlot as { slotId: string }).slotId;
    const first = await app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(pat.token), payload: { slotId } });
    expect(first.json()).toMatchObject({ status: 'held', feeMillimes: doc.feeMillimes });
    clock.advance(10 * 60_000 + 1000);
    await releaseExpiredHolds(db, clock.now);
    const second = await app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(p2.token), payload: { slotId } });
    expect(second.statusCode).toBe(200);
    const old = await app.inject({ method: 'GET', url: `/bookings/${first.json().appointmentId}`, headers: auth(pat.token) });
    expect(old.json().status).toBe('expired');
  });

  it('public-sector booking with fee 0 is confirmed immediately without payment', async () => {
    const { app, pat } = await setup();
    const [doc] = await dir(app, 'sector=public');
    const r = await app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(pat.token), payload: { slotId: (doc.nextSlot as { slotId: string }).slotId } });
    expect(r.json()).toMatchObject({ status: 'confirmed', feeMillimes: 0 });
  });

  it('only patients can hold slots', async () => {
    const { app } = await setup();
    const ph = await register(app, 'pharmacist', '+21620001004');
    const [doc] = await dir(app, '');
    const r = await app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(ph.token), payload: { slotId: (doc.nextSlot as { slotId: string }).slotId } });
    expect(r.statusCode).toBe(403);
  });
});
