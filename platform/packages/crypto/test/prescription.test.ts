import { beforeAll, describe, expect, it } from 'vitest';
import { ready, generateIdentity, signPrescription, verifyPrescription, qrPayload, parseQr, type Prescription } from '../src/index';

beforeAll(ready);
const rx: Prescription = {
  rxId: 'rx_1', patientId: 'pat_1', prescriberId: 'prc_1', prescriberName: 'Dr Sample',
  issuedAt: '2026-12-14T09:00:00+01:00', validUntil: '2027-01-13T09:00:00+01:00',
  lines: [{ dci: 'Bisoprolol', strength: '5 mg', dosage: '1 tablet each morning', durationDays: 30 }],
};

describe('prescription', () => {
  it('sign/verify round-trips', () => {
    const d = generateIdentity();
    expect(verifyPrescription(signPrescription(rx, d), d.signPublic)).toBe(true);
  });
  it('verify rejects a prescription whose line was edited', () => {
    const d = generateIdentity();
    const s = signPrescription(rx, d);
    const edited = { ...s, rx: { ...s.rx, lines: [{ ...s.rx.lines[0], strength: '10 mg' }] } };
    expect(verifyPrescription(edited, d.signPublic)).toBe(false);
  });
  it('qrPayload/parseQr round-trip; bad prefix throws', () => {
    const q = qrPayload('rx_1', 'sec', 'key');
    expect(q).toBe('edrx:1:rx_1:sec:key');
    expect(parseQr(q)).toEqual({ rxId: 'rx_1', verifySecret: 'sec', viewKey: 'key' });
    expect(() => parseQr('xx:1:a:b:c')).toThrow();
  });
});

import { prescriptionToken, verifyPrescriptionToken, newViewKey, sealPrescriptionView, openPrescriptionView, CryptoError } from '../src/index';
describe('prescription token and pharmacist view', () => {
  it('token carries no drug names but its signature commits to the lines', () => {
    const d = generateIdentity();
    const s = signPrescription(rx, d);
    const t = prescriptionToken(rx);
    expect(JSON.stringify(t)).not.toMatch(/Bisoprolol/);
    expect(verifyPrescriptionToken(t, s.sig, d.signPublic)).toBe(true);
    expect(verifyPrescriptionToken({ ...t, validUntil: '2030-01-01T00:00:00Z' }, s.sig, d.signPublic)).toBe(false);
    expect(prescriptionToken({ ...rx, lines: [{ ...rx.lines[0], strength: '10 mg' }] }).contentHash).not.toBe(t.contentHash);
  });
  it('view round-trips under the QR key and is bound to the rxId', () => {
    const d = generateIdentity();
    const s = signPrescription(rx, d);
    const k = newViewKey();
    const v = sealPrescriptionView(s, k);
    expect(openPrescriptionView(v, k, 'rx_1')).toEqual(s);
    expect(() => openPrescriptionView(v, k, 'rx_2')).toThrow(CryptoError);
    expect(() => openPrescriptionView(v, newViewKey(), 'rx_1')).toThrow(CryptoError);
  });
});
