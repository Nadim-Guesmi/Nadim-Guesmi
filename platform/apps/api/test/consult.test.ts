import { describe, expect, it } from 'vitest';
import { generateIdentity } from '@edoctour/crypto';
import { makeApp, register, auth, loginDoctor } from './helpers';
import { balance } from '../src/ledger';
import { ensureSlots } from '../src/slots';

type App = Awaited<ReturnType<typeof makeApp>>['app'];
const practice = { specialty: 'dermatology', sector: 'private', governorate: 'Sousse', orgName: 'Cabinet Sample Sousse', feeMillimes: 45000, cnomNumber: '123456' };

async function registerDoctor(app: App, phone: string, p: Record<string, unknown> = practice) {
  const keys = generateIdentity();
  const { devCode } = (await app.inject({ method: 'POST', url: '/auth/otp', payload: { phone } })).json();
  return app.inject({ method: 'POST', url: '/auth/register', payload: { phone, code: devCode, role: 'practitioner', displayName: 'Dr Sample Doctor', signPublic: keys.signPublic, boxPublic: keys.boxPublic, practice: p } });
}

/** A patient with a confirmed, free (public-sector) consultation with a seeded doctor. */
async function bookedConsult() {
  const ctx = await makeApp({ seed: true });
  const pat = await register(ctx.app, 'patient', '+21620003001', 'Sample Patient');
  const doc = await loginDoctor(ctx.app, '+21650000002'); // Dr Karim Trabelsi, public sector: no fee
  const slots = (await ctx.app.inject({ method: 'GET', url: `/practitioners/${doc.practitionerId}/slots` })).json();
  const hold = (await ctx.app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(pat.token), payload: { slotId: slots[0].slotId } })).json();
  expect(hold.status).toBe('confirmed');
  return { ...ctx, pat, doc, aptId: hold.appointmentId as string };
}

describe('practitioner self-registration', () => {
  it('creates a verified doctor who appears in the directory with open slots', async () => {
    const { app } = await makeApp({ seed: true });
    const r = await registerDoctor(app, '+21620009001');
    expect(r.statusCode).toBe(200);
    expect(r.json().practitionerId).toMatch(/^prc_/);
    const list = (await app.inject({ method: 'GET', url: '/directory?specialty=dermatology&governorate=Sousse' })).json();
    const me = list.find((d: { practitionerId: string }) => d.practitionerId === r.json().practitionerId);
    expect(me).toMatchObject({ displayName: 'Dr Sample Doctor', orgName: 'Cabinet Sample Sousse', sector: 'private', feeMillimes: 45000 });
    expect(me.nextSlot).toBeTruthy();
  });

  it('public-sector doctors never charge a fee', async () => {
    const { app } = await makeApp({ seed: true });
    const r = await registerDoctor(app, '+21620009002', { ...practice, sector: 'public', feeMillimes: 80000 });
    const d = (await app.inject({ method: 'GET', url: '/directory?sector=public' })).json().find((x: { practitionerId: string }) => x.practitionerId === r.json().practitionerId);
    expect(d.feeMillimes).toBe(0);
  });

  it('rejects an invalid CNOM number, specialty or fee before using the code', async () => {
    const { app } = await makeApp({ seed: true });
    expect((await registerDoctor(app, '+21620009003', { ...practice, cnomNumber: 'abc' })).json().error).toBe('invalid_cnom');
    expect((await registerDoctor(app, '+21620009004', { ...practice, specialty: 'astrology' })).json().error).toBe('invalid_specialty');
    expect((await registerDoctor(app, '+21620009005', { ...practice, feeMillimes: 45500 })).json().error).toBe('invalid_fee');
    expect((await registerDoctor(app, '+21620009006', { ...practice, governorate: 'Paris' })).json().error).toBe('invalid_governorate');
  });
});

describe('rolling slots', () => {
  it('keeps 14 days open, skips Sundays, and is idempotent', async () => {
    const { app, db, clock } = await makeApp({ seed: true });
    const count = async () => Number((await db.query<{ n: string }>('SELECT count(*) AS n FROM slot')).rows[0].n);
    const before = await count();
    await ensureSlots(db, clock.now, { force: true });
    expect(await count()).toBe(before);
    const days = (await db.query<{ d: number }>("SELECT DISTINCT EXTRACT(DOW FROM starts_at AT TIME ZONE 'Africa/Tunis') AS d FROM slot")).rows.map((r) => Number(r.d));
    expect(days).not.toContain(0);
    clock.advance(5 * 86_400_000);
    await ensureSlots(db, clock.now, { force: true });
    expect(await count()).toBeGreaterThan(before);
    const slots = (await app.inject({ method: 'GET', url: '/practitioners/prc_benSalah/slots' })).json();
    expect(new Date(slots[0].startsAt).getTime()).toBeGreaterThan(clock.now.getTime());
  });
});

describe('teleconsultation room', () => {
  it('patient waits, doctor joins, they exchange signals, and only participants get in', async () => {
    const { app, pat, doc, aptId } = await bookedConsult();
    const pj = await app.inject({ method: 'POST', url: `/consult/${aptId}/join`, headers: auth(pat.token) });
    expect(pj.json().appointment.consultState).toBe('waiting');
    expect(pj.json().peer.name).toBe('Dr Karim Trabelsi');
    expect(pj.json().iceServers[0].urls[0]).toMatch(/^stun:/);
    const dj = await app.inject({ method: 'POST', url: `/consult/${aptId}/join`, headers: auth(doc.token) });
    expect(dj.json().appointment.consultState).toBe('in_call');
    expect(dj.json().peer.boxPublic).toBe(pat.keys.boxPublic);

    await app.inject({ method: 'POST', url: `/consult/${aptId}/signals`, headers: auth(doc.token), payload: { kind: 'offer', payload: { sdp: 'v=0' } } });
    const got = (await app.inject({ method: 'GET', url: `/consult/${aptId}/signals?after=0`, headers: auth(pat.token) })).json();
    expect(got.state).toBe('in_call');
    expect(got.signals).toEqual([expect.objectContaining({ kind: 'offer', from: doc.userId, payload: { sdp: 'v=0' } })]);
    const after = (await app.inject({ method: 'GET', url: `/consult/${aptId}/signals?after=${got.signals[0].seq}`, headers: auth(pat.token) })).json();
    expect(after.signals).toEqual([]);

    const stranger = await register(app, 'patient', '+21620003099');
    expect((await app.inject({ method: 'POST', url: `/consult/${aptId}/join`, headers: auth(stranger.token) })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/consult/${aptId}/signals`, headers: auth(stranger.token) })).statusCode).toBe(404);
  });

  it('chat must be sealed: plaintext is refused', async () => {
    const { app, pat, aptId } = await bookedConsult();
    await app.inject({ method: 'POST', url: `/consult/${aptId}/join`, headers: auth(pat.token) });
    const plain = await app.inject({ method: 'POST', url: `/consult/${aptId}/signals`, headers: auth(pat.token), payload: { kind: 'chat', payload: { text: 'I have chest pain' } } });
    expect(plain.json().error).toBe('chat_must_be_sealed');
    const sealed = await app.inject({ method: 'POST', url: `/consult/${aptId}/signals`, headers: auth(pat.token), payload: { kind: 'chat', payload: { toPeer: 'c2VhbGVk', toSelf: 'c2VhbGVk' } } });
    expect(sealed.statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: `/consult/${aptId}/signals`, headers: auth(pat.token), payload: { kind: 'shout', payload: {} } })).json().error).toBe('invalid_kind');
  });

  it('only the doctor ends the call; it closes the room and shows in the patient access log', async () => {
    const { app, pat, doc, aptId } = await bookedConsult();
    await app.inject({ method: 'POST', url: `/consult/${aptId}/join`, headers: auth(doc.token) });
    expect((await app.inject({ method: 'POST', url: `/consult/${aptId}/end`, headers: auth(pat.token) })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: `/consult/${aptId}/end`, headers: auth(doc.token) })).json().state).toBe('ended');
    expect((await app.inject({ method: 'POST', url: `/consult/${aptId}/join`, headers: auth(pat.token) })).json().error).toBe('consult_ended');
    expect((await app.inject({ method: 'POST', url: `/consult/${aptId}/signals`, headers: auth(pat.token), payload: { kind: 'hello', payload: {} } })).json().error).toBe('consult_ended');
    expect((await app.inject({ method: 'POST', url: `/bookings/${aptId}/cancel`, headers: auth(pat.token) })).json().error).toBe('consult_started');
    const log = (await app.inject({ method: 'GET', url: `/patients/${pat.patientId}/access-log`, headers: auth(pat.token) })).json();
    expect(log.map((r: { action: string }) => r.action)).toEqual(expect.arrayContaining(['consult.start', 'consult.end']));
  });

  it('ending a paid consultation pays the doctor minus the 10 % commission', async () => {
    const ctx = await makeApp({ seed: true });
    const pat = await register(ctx.app, 'patient', '+21620003101');
    const doc = await loginDoctor(ctx.app, '+21650000001'); // Dr Leila Ben Salah, 60.000 TND
    const slot = (await ctx.app.inject({ method: 'GET', url: `/practitioners/${doc.practitionerId}/slots` })).json()[0];
    const hold = (await ctx.app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(pat.token), payload: { slotId: slot.slotId } })).json();
    const intent = (await ctx.app.inject({ method: 'POST', url: '/payments/intents', headers: auth(pat.token), payload: { appointmentId: hold.appointmentId, provider: 'D17' } })).json();
    ctx.app.payProviders.D17.approve(intent.providerRef);
    await ctx.app.inject({ method: 'POST', url: `/payments/intents/${intent.intentId}/verify`, headers: auth(pat.token) });
    await ctx.app.inject({ method: 'POST', url: `/consult/${hold.appointmentId}/end`, headers: auth(doc.token) });
    expect(await balance(ctx.db, `practitioner_payable:${doc.practitionerId}`)).toBe(-54000);
    expect(await balance(ctx.db, 'platform_revenue:commission')).toBe(-6000);
  });
});
