import { describe, expect, it } from 'vitest';
import { canonicalJson } from '@edoctour/crypto';
import { createHmac } from 'node:crypto';
import { makeApp, register, auth } from './helpers';
import { postJournal, balance, earnConsultation } from '../src/ledger';
import { SIM_SECRETS } from '../src/payments/simulated';

async function heldBooking() {
  const ctx = await makeApp({ seed: true });
  const pat = await register(ctx.app, 'patient', '+21620002001');
  const [doc] = (await ctx.app.inject({ method: 'GET', url: '/directory?specialty=cardiology&sector=private' })).json();
  const hold = (await ctx.app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(pat.token), payload: { slotId: doc.nextSlot.slotId } })).json();
  const intent = (await ctx.app.inject({ method: 'POST', url: '/payments/intents', headers: auth(pat.token), payload: { appointmentId: hold.appointmentId, provider: 'FLOUCI' } })).json();
  return { ...ctx, pat, hold, intent, fee: doc.feeMillimes as number };
}
const sign = (body: object, provider: 'D17' | 'FLOUCI') => createHmac('sha256', SIM_SECRETS[provider]).update(canonicalJson(body)).digest('hex');
const status = async (c: Awaited<ReturnType<typeof heldBooking>>) =>
  (await c.app.inject({ method: 'GET', url: `/bookings/${c.hold.appointmentId}`, headers: auth(c.pat.token) })).json().status;

describe('payments', () => {
  it('creates an intent with a simulated checkout redirect', async () => {
    const c = await heldBooking();
    expect(c.intent.redirectUrl).toMatch(/\/pay\/sim\/FLOUCI\//);
    expect(c.intent.amountMillimes).toBe(c.fee);
  });

  it('booking confirmed only after verify returns SUCCESS', async () => {
    const c = await heldBooking();
    c.app.payProviders.FLOUCI.approve(c.intent.providerRef);
    expect(await status(c)).toBe('held'); // the redirect alone confirms nothing
    const v = await c.app.inject({ method: 'POST', url: `/payments/intents/${c.intent.intentId}/verify`, headers: auth(c.pat.token) });
    expect(v.json().status).toBe('succeeded');
    expect(await status(c)).toBe('confirmed');
    expect(await balance(c.db, `provider_clearing:FLOUCI`)).toBe(c.fee);
  });

  it('verify on a declined payment leaves the booking held and reports failed', async () => {
    const c = await heldBooking();
    c.app.payProviders.FLOUCI.fail(c.intent.providerRef);
    const v = await c.app.inject({ method: 'POST', url: `/payments/intents/${c.intent.intentId}/verify`, headers: auth(c.pat.token) });
    expect(v.json().status).toBe('failed');
    expect(await status(c)).toBe('held');
  });

  it('duplicate webhook does not double-post the journal', async () => {
    const c = await heldBooking();
    c.app.payProviders.FLOUCI.approve(c.intent.providerRef);
    const body = { event: 'payment.succeeded', ref: c.intent.providerRef };
    for (let i = 0; i < 2; i++) {
      const r = await c.app.inject({ method: 'POST', url: '/payments/webhooks/FLOUCI', headers: { 'x-sim-signature': sign(body, 'FLOUCI') }, payload: body });
      expect(r.statusCode).toBe(200);
    }
    expect(await balance(c.db, `patient_prepaid:${c.pat.patientId}`)).toBe(-c.fee);
    expect(await status(c)).toBe('confirmed');
  });

  it('webhook with bad signature is 401', async () => {
    const c = await heldBooking();
    const r = await c.app.inject({ method: 'POST', url: '/payments/webhooks/FLOUCI', headers: { 'x-sim-signature': 'bad' }, payload: { event: 'payment.succeeded', ref: c.intent.providerRef } });
    expect(r.statusCode).toBe(401);
  });

  it('late success after hold expiry triggers refund', async () => {
    const c = await heldBooking();
    c.clock.advance(10 * 60_000 + 1000);
    c.app.payProviders.FLOUCI.approve(c.intent.providerRef);
    const v = await c.app.inject({ method: 'POST', url: `/payments/intents/${c.intent.intentId}/verify`, headers: auth(c.pat.token) });
    expect(v.json().status).toBe('refunded');
    expect(await status(c)).toBe('expired');
    expect(await balance(c.db, `refunds_payable:${c.pat.patientId}`)).toBe(-c.fee);
    expect(c.app.payProviders.FLOUCI.refunds.get(c.intent.providerRef)).toBe(c.fee);
  });

  it('unbalanced journal throws', async () => {
    const { db } = await makeApp();
    await expect(postJournal(db, { ref: 'x', lines: [{ account: 'a', debit: 10 }, { account: 'b', credit: 9 }] })).rejects.toThrow(/unbalanced/);
  });

  it('earnConsultation splits 60000 into 54000 payable + 6000 commission', async () => {
    const c = await heldBooking();
    c.app.payProviders.FLOUCI.approve(c.intent.providerRef);
    await c.app.inject({ method: 'POST', url: `/payments/intents/${c.intent.intentId}/verify`, headers: auth(c.pat.token) });
    await earnConsultation(c.db, c.hold.appointmentId);
    expect(c.fee).toBe(60000);
    expect(await balance(c.db, 'practitioner_payable:prc_benSalah')).toBe(-54000);
    expect(await balance(c.db, 'platform_revenue:commission')).toBe(-6000);
    expect(await balance(c.db, `patient_prepaid:${c.pat.patientId}`)).toBe(0);
  });
});
