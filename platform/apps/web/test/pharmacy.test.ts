import { beforeAll, describe, expect, it } from 'vitest';
import { ready, generateIdentity, signPrescription, prescriptionToken, newViewKey, sealPrescriptionView, type Prescription } from '@edoctour/crypto';
import { checkPrescription } from '../lib/pharmacy';

beforeAll(ready);
const rx: Prescription = {
  rxId: 'rx_test1', patientId: 'pat_1', prescriberId: 'prc_1', prescriberName: 'Dr Sample', issuedAt: '2026-12-14T09:00:00Z',
  validUntil: '2027-01-13T09:00:00Z', lines: [{ dci: 'Bisoprolol', strength: '5 mg', dosage: '1 tablet each morning', durationDays: 30 }],
};

describe('pharmacy check', () => {
  it('a valid prescription is shown with its lines', () => {
    const d = generateIdentity(); const k = newViewKey(); const s = signPrescription(rx, d); const v = sealPrescriptionView(s, k);
    const r = checkPrescription({ rxId: rx.rxId, viewKey: k }, { viewCiphertext: v.ciphertext, viewNonce: v.nonce, signed: { token: prescriptionToken(rx), sig: s.sig }, prescriberSignPublic: d.signPublic });
    expect(r.sigOk).toBe(true);
    expect(r.rx?.lines[0].dci).toBe('Bisoprolol');
  });

  it('a prescription whose lines were edited is never rendered', () => {
    const d = generateIdentity(); const k = newViewKey(); const s = signPrescription(rx, d);
    const edited = { ...s, rx: { ...rx, lines: [{ ...rx.lines[0], dci: 'Oxycodone' }] } };
    const v = sealPrescriptionView(edited, k); // view re-sealed by someone holding the QR key
    const r = checkPrescription({ rxId: rx.rxId, viewKey: k }, { viewCiphertext: v.ciphertext, viewNonce: v.nonce, signed: { token: prescriptionToken(rx), sig: s.sig }, prescriberSignPublic: d.signPublic });
    expect(r.sigOk).toBe(false);
    expect(r.rx).toBeUndefined();
  });
});
