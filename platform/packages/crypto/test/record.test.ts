import { beforeAll, describe, expect, it } from 'vitest';
import { ready, generateIdentity, CryptoError, newSymmetricKey, encryptEntry, decryptEntry, encryptEntryForPatient, decryptPatientEntry, storageLabel, type EntryHeader } from '../src/index';

beforeAll(ready);
const header: EntryHeader = { entryId: 'ent_1', version: 1, patientId: 'pat_1', category: 'LAB' };
const flip = (s: string) => (s[5] === 'A' ? s.slice(0, 5) + 'B' + s.slice(6) : s.slice(0, 5) + 'A' + s.slice(6));

describe('record', () => {
  it('encryptEntry/decryptEntry round-trips', () => {
    const ck = newSymmetricKey();
    const enc = encryptEntry({ hba1c: 7.2 }, header, ck);
    expect(decryptEntry(enc, header, ck)).toEqual({ hba1c: 7.2 });
  });
  it('decryptEntry rejects tampered ciphertext', () => {
    const ck = newSymmetricKey();
    const enc = encryptEntry({ hba1c: 7.2 }, header, ck);
    expect(() => decryptEntry({ ...enc, ciphertext: flip(enc.ciphertext) }, header, ck)).toThrow(CryptoError);
  });
  it('decryptEntry rejects a header mismatch', () => {
    const ck = newSymmetricKey();
    const enc = encryptEntry({ hba1c: 7.2 }, header, ck);
    expect(() => decryptEntry(enc, { ...header, patientId: 'pat_2' }, ck)).toThrow(CryptoError);
  });
  it('drop-box entry opens only with patient keys', () => {
    const p = generateIdentity(), other = generateIdentity();
    const enc = encryptEntryForPatient({ note: 'x' }, header, p.boxPublic);
    expect(decryptPatientEntry(enc, header, p)).toEqual({ note: 'x' });
    expect(() => decryptPatientEntry(enc, header, other)).toThrow(CryptoError);
  });
  it('storageLabel hides MH and SRH', () => {
    expect(storageLabel('MH')).toBe('SENSITIVE');
    expect(storageLabel('SRH')).toBe('SENSITIVE');
    expect(storageLabel('LAB')).toBe('LAB');
  });
});

import { signEntry, verifyEntrySig, generateIdentity as genId2 } from '../src';
describe('entry author signature', () => {
  it('binds header and ciphertext; any change breaks it', () => {
    const a = genId2();
    const e = { entryId: 'ent_1', version: 1, patientId: 'pat_1', label: 'LAB', ciphertext: 'abc', nonce: 'n' };
    const sig = signEntry(e, a);
    expect(verifyEntrySig(e, sig, a.signPublic)).toBe(true);
    expect(verifyEntrySig({ ...e, ciphertext: 'abd' }, sig, a.signPublic)).toBe(false);
    expect(verifyEntrySig({ ...e, version: 2 }, sig, a.signPublic)).toBe(false);
  });
});
