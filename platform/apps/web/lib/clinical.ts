'use client';
/**
 * Client-side clinical crypto: everything here runs in the browser. The server only ever receives ciphertext,
 * signatures and keys wrapped to a recipient's public key.
 */
import {
  ready, CATEGORIES, newSymmetricKey, encryptEntry, decryptEntry, decryptPatientEntry, wrapCategoryKeyFor, openCategoryKey,
  signEntry, verifyEntrySig, storageLabel, fingerprint, type Category, type IdentityKeys,
} from '@edoctour/crypto';
import { api } from './api';
import { loadCategoryKeys, saveCategoryKeys, loadIdentity } from './keystore';
import type { Session } from './session';

export { ready };
export type CategoryKeys = Partial<Record<Category, string>>;
export const keyRef = (pid: string, c: Category) => `ck:${pid}:${c}:1`;

export async function myKeys(s: Session): Promise<IdentityKeys> {
  await ready();
  const k = await loadIdentity(s.userId);
  if (!k) throw new Error('NO_DEVICE_KEYS');
  return k;
}

/**
 * Patient: returns all category keys, restoring them from the server envelopes wrapped to this device's key
 * or creating new ones (and backing them up, wrapped to this key) the first time.
 */
export async function patientCategoryKeys(s: Session, me: IdentityKeys): Promise<CategoryKeys> {
  const pid = s.patientId!;
  let cks = (await loadCategoryKeys(pid)) as CategoryKeys;
  if (CATEGORIES.every((c) => cks[c])) return cks;
  const envs = await api<{ keyRef: string; wrappedKey: string }[]>(`/patients/${pid}/keys/envelopes`, { token: s.token });
  for (const e of envs) {
    const c = e.keyRef.split(':')[2] as Category;
    try { cks[c] ??= openCategoryKey(e.wrappedKey, me); } catch { /* wrapped to another device key */ }
  }
  const created: CategoryKeys = {};
  for (const c of CATEGORIES) if (!cks[c]) created[c] = newSymmetricKey();
  cks = { ...cks, ...created };
  await saveCategoryKeys(pid, cks as Record<string, string>);
  const fresh = Object.keys(created) as Category[];
  if (fresh.length) {
    await api(`/patients/${pid}/keys/envelopes`, {
      method: 'PUT', token: s.token,
      body: { envelopes: fresh.map((c) => ({ keyRef: keyRef(pid, c), recipientId: pid, recipientKeyFpr: fingerprint(me.signPublic), wrappedKey: wrapCategoryKeyFor(cks[c]!, me.boxPublic) })) },
    });
  }
  return cks;
}

/** Practitioner: opens the category keys the patient wrapped to this doctor's key in their grants. */
export async function doctorCategoryKeys(s: Session, me: IdentityKeys, pid: string): Promise<CategoryKeys> {
  const envs = await api<{ keyRef: string; wrappedKey: string }[]>(`/patients/${pid}/keys/envelopes?recipient=me`, { token: s.token });
  const out: CategoryKeys = {};
  for (const e of envs) {
    try { out[e.keyRef.split(':')[2] as Category] = openCategoryKey(e.wrappedKey, me); } catch { /* not for this device */ }
  }
  return out;
}

export type ServerEntry = {
  entryId: string; category: string; resourceType: string; effectiveDate: string; version: number; authorKind: string; authorName?: string;
  authorSignPublic?: string; authorSig: string; ciphertext: string; nonce: string; wrappedDek?: string; sealedDek?: string; recordedAt: string;
};
export type OpenEntry = ServerEntry & { payload?: Record<string, any>; trueCategory?: Category; signatureOk: boolean; locked?: 'sealed_for_patient' | 'no_key' | 'tampered' };

/** Decrypts one entry. SENSITIVE hides MH vs SRH from the server, so both keys are tried. */
export function openEntry(e: ServerEntry, pid: string, cks: CategoryKeys, me?: IdentityKeys): OpenEntry {
  const signatureOk = !!e.authorSignPublic && verifyEntrySig({ entryId: e.entryId, version: e.version, patientId: pid, label: e.category, ciphertext: e.ciphertext, nonce: e.nonce }, e.authorSig, e.authorSignPublic);
  const candidates: Category[] = e.category === 'SENSITIVE' ? ['MH', 'SRH'] : [e.category as Category];
  if (!signatureOk) return { ...e, signatureOk, locked: 'tampered' };
  for (const c of candidates) {
    const h = { entryId: e.entryId, version: e.version, patientId: pid, category: c };
    try {
      if (e.sealedDek) {
        if (!me) return { ...e, signatureOk, locked: 'sealed_for_patient' };
        return { ...e, signatureOk, trueCategory: c, payload: decryptPatientEntry({ ciphertext: e.ciphertext, nonce: e.nonce, sealedDek: e.sealedDek }, h, me) as Record<string, any> };
      }
      const ck = cks[c];
      if (ck) return { ...e, signatureOk, trueCategory: c, payload: decryptEntry({ ciphertext: e.ciphertext, nonce: e.nonce, wrappedDek: e.wrappedDek! }, h, ck) as Record<string, any> };
    } catch { /* try the next candidate */ }
  }
  return { ...e, signatureOk, locked: e.sealedDek ? 'sealed_for_patient' : 'no_key' };
}

const rid = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join('');

/** Encrypts, signs and appends a new entry (version 1) to a patient record. */
export async function writeEntry(s: Session, me: IdentityKeys, pid: string, category: Category, ck: string, resourceType: string, payload: object) {
  const entryId = `ent_${rid()}`;
  const enc = encryptEntry(payload, { entryId, version: 1, patientId: pid, category }, ck);
  const label = storageLabel(category);
  const authorSig = signEntry({ entryId, version: 1, patientId: pid, label, ciphertext: enc.ciphertext, nonce: enc.nonce }, me);
  await api(`/patients/${pid}/entries`, {
    token: s.token,
    body: { entryId, version: 1, category: label, resourceType, effectiveDate: new Date().toISOString().slice(0, 10), keyEpoch: 1, authorSig, ...enc },
  });
  return entryId;
}

export const newId = (prefix: string) => `${prefix}_${rid()}`;
