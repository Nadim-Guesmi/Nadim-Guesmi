import { describe, expect, it } from 'vitest';
import {
  buildGrant, signGrant, fingerprint, signPrescription, prescriptionToken, verifyPrescription, newViewKey, newVerifySecret, hashVerifySecret,
  sealPrescriptionView, openPrescriptionView, encryptEntryForPatient, signEntry, qrPayload, parseQr, type Permission, type Prescription,
} from '@edoctour/crypto';
import { makeApp, register, loginDoctor, auth } from './helpers';

const HADDAD = '+21650000006';

async function setup(permissions: Permission[] = ['read', 'append', 'prescribe']) {
  const ctx = await makeApp({ seed: true });
  const pat = await register(ctx.app, 'patient', '+21620004001', 'Amira Sample');
  const doc = await loginDoctor(ctx.app, HADDAD);
  const pharm = await register(ctx.app, 'pharmacist', '+21620004099', 'Ph. Sample');
  const pid = pat.patientId!;
  const slots = (await ctx.app.inject({ method: 'GET', url: `/practitioners/${doc.practitionerId}/slots` })).json();
  await ctx.app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(pat.token), payload: { slotId: slots[0].slotId } });
  const g = signGrant(buildGrant({
    patient: { id: pid, pikFpr: fingerprint(pat.keys.signPublic) },
    grantee: { kind: 'practitioner', id: doc.practitionerId, dikFpr: fingerprint(doc.keys.signPublic) },
    categories: ['MED'], permissions, purpose: 'treatment', now: ctx.clock.now,
  }), pat.keys);
  expect((await ctx.app.inject({ method: 'POST', url: '/consent/grants', headers: auth(pat.token), payload: { grant: g, envelopes: [] } })).statusCode).toBe(200);

  /** What the doctor's client does: sign, write the MED entry to the patient's drop box, seal the pharmacist view. */
  async function prescribe(o: { tamperToken?: boolean } = {}) {
    const rxId = `rx_${Math.random().toString(36).slice(2, 10)}`;
    const now = ctx.clock.now;
    const rx: Prescription = {
      rxId, patientId: pid, prescriberId: doc.practitionerId, prescriberName: 'Dr Mehdi Haddad', issuedAt: now.toISOString(),
      validUntil: new Date(now.getTime() + 30 * 86_400_000).toISOString(),
      lines: [{ dci: 'Bisoprolol', strength: '5 mg', dosage: '1 tablet each morning', durationDays: 30 }],
    };
    const signed = signPrescription(rx, doc.keys);
    const viewKey = newViewKey(), verifySecret = newVerifySecret();
    const view = sealPrescriptionView(signed, viewKey);
    const entryId = `ent_${rxId}`;
    const enc = encryptEntryForPatient({ resourceType: 'MedicationRequest', ...signed }, { entryId, version: 1, patientId: pid, category: 'MED' }, pat.keys.boxPublic);
    const entry = {
      entryId, version: 1, category: 'MED', resourceType: 'MedicationRequest', effectiveDate: now.toISOString().slice(0, 10), keyEpoch: 1, ...enc,
      authorSig: signEntry({ entryId, version: 1, patientId: pid, label: 'MED', ciphertext: enc.ciphertext, nonce: enc.nonce }, doc.keys),
    };
    const token = prescriptionToken(rx);
    const res = await ctx.app.inject({
      method: 'POST', url: '/prescriptions', headers: auth(doc.token),
      payload: { token: o.tamperToken ? { ...token, validUntil: '2030-01-01T00:00:00.000Z' } : token, sig: signed.sig, kid: signed.kid, entry, verifySecretHash: hashVerifySecret(verifySecret), view },
    });
    return { res, rxId, qr: qrPayload(rxId, verifySecret, viewKey), signed };
  }
  const verify = (rxId: string, verifySecret: string) => ctx.app.inject({ method: 'POST', url: '/pharmacy/verify', headers: auth(pharm.token), payload: { rxId, verifySecret } });
  const dispense = (rxId: string, verifySecret: string) => ctx.app.inject({ method: 'POST', url: '/pharmacy/dispense', headers: auth(pharm.token), payload: { rxId, verifySecret } });
  return { ...ctx, pat, doc, pharm, pid, prescribe, verify, dispense };
}

describe('prescriptions and pharmacy verification', () => {
  it('doctor without prescribe permission gets 403', async () => {
    const s = await setup(['read', 'append']);
    const { res } = await s.prescribe();
    expect(res.statusCode).toBe(403);
  });

  it('valid prescription verifies for pharmacist', async () => {
    const s = await setup();
    const p = await s.prescribe();
    expect(p.res.statusCode, p.res.body).toBe(200);
    const q = parseQr(p.qr);
    const v = await s.verify(q.rxId, q.verifySecret);
    expect(v.statusCode).toBe(200);
    const body = v.json();
    expect(body.status).toBe('valid');
    // the pharmacist's client opens the view with the QR key and re-verifies the doctor's signature
    const opened = openPrescriptionView({ ciphertext: body.viewCiphertext, nonce: body.viewNonce }, q.viewKey, q.rxId);
    expect(verifyPrescription(opened, body.prescriberSignPublic)).toBe(true);
    expect(opened.rx.lines[0].dci).toBe('Bisoprolol');
  });

  it('wrong verify secret is 404', async () => {
    const s = await setup();
    const p = await s.prescribe();
    const q = parseQr(p.qr);
    expect((await s.verify(q.rxId, 'wrong-secret')).statusCode).toBe(404);
    expect((await s.verify('rx_unknown', q.verifySecret)).statusCode).toBe(404);
  });

  it('verify rejects a prescription whose line was edited', async () => {
    const s = await setup();
    // server side: a token that no longer matches the doctor's signature is refused
    expect((await s.prescribe({ tamperToken: true })).res.statusCode).toBe(400);
    // pharmacist side: an edited line breaks the signature after opening the view
    const p = await s.prescribe();
    const edited = { ...p.signed, rx: { ...p.signed.rx, lines: [{ ...p.signed.rx.lines[0], strength: '10 mg' }] } };
    expect(verifyPrescription(edited, s.doc.keys.signPublic)).toBe(false);
  });

  it('dispensing twice returns 409 already_dispensed', async () => {
    const s = await setup();
    const q = parseQr((await s.prescribe()).qr);
    expect((await s.dispense(q.rxId, q.verifySecret)).statusCode).toBe(200);
    const second = await s.dispense(q.rxId, q.verifySecret);
    expect(second.statusCode).toBe(409);
    expect(second.json().error).toBe('already_dispensed');
    expect((await s.verify(q.rxId, q.verifySecret)).json().status).toBe('dispensed');
    const log = (await s.app.inject({ method: 'GET', url: `/patients/${s.pid}/access-log`, headers: auth(s.pat.token) })).json();
    expect(log.some((r: { action: string }) => r.action === 'rx.dispense')).toBe(true);
  });

  it('expired prescription cannot be dispensed', async () => {
    const s = await setup();
    const q = parseQr((await s.prescribe()).qr);
    s.clock.advance(31 * 86_400_000);
    const pharm = await s.app.inject({ method: 'POST', url: '/auth/otp', payload: { phone: '+21620004099' } });
    const { token } = (await s.app.inject({ method: 'POST', url: '/auth/login', payload: { phone: '+21620004099', code: pharm.json().devCode } })).json();
    const d = await s.app.inject({ method: 'POST', url: '/pharmacy/dispense', headers: auth(token), payload: { rxId: q.rxId, verifySecret: q.verifySecret } });
    expect(d.statusCode).toBe(409);
    expect(d.json().error).toBe('expired');
  });

  it('only pharmacists can verify or dispense', async () => {
    const s = await setup();
    const q = parseQr((await s.prescribe()).qr);
    const r = await s.app.inject({ method: 'POST', url: '/pharmacy/dispense', headers: auth(s.pat.token), payload: { rxId: q.rxId, verifySecret: q.verifySecret } });
    expect(r.statusCode).toBe(403);
  });

  it('public verify endpoint returns no drug names', async () => {
    const s = await setup();
    const q = parseQr((await s.prescribe()).qr);
    const r = await s.app.inject({ method: 'GET', url: `/verify/${q.rxId}?s=${encodeURIComponent(q.verifySecret)}` });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ authentic: true, status: 'valid' });
    expect(r.body).not.toMatch(/bisoprolol|5 mg/i);
    expect((await s.app.inject({ method: 'GET', url: `/verify/${q.rxId}?s=nope` })).statusCode).toBe(404);
  });

  it('server stores no prescription plaintext', async () => {
    const s = await setup();
    await s.prescribe();
    const tables = (await s.db.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname='public'")).rows;
    for (const { tablename } of tables) {
      for (const r of (await s.db.query<{ t: string }>(`SELECT t::text AS t FROM ${tablename} t`)).rows) expect(r.t, tablename).not.toMatch(/bisoprolol/i);
    }
  });
});
