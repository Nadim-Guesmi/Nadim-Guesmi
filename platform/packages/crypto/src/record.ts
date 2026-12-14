import { sodium, toB64, fromB64, utf8, fromUtf8, CryptoError } from './sodium';
import { seal, openSealed, signDetached, verifyDetached, type IdentityKeys } from './keys';
import { canonicalJson } from './canonical';

export type Category = 'GEN' | 'MED' | 'LAB' | 'NOTE' | 'MH' | 'SRH';
export const CATEGORIES: Category[] = ['GEN', 'MED', 'LAB', 'NOTE', 'MH', 'SRH'];
export const SENSITIVE: Category[] = ['MH', 'SRH'];

/** The cleartext label the server sees: sensitive categories are hidden behind one label (spec §6.2). */
export const storageLabel = (c: Category): Category | 'SENSITIVE' => (SENSITIVE.includes(c) ? 'SENSITIVE' : c);

export type EntryHeader = { entryId: string; version: number; patientId: string; category: Category };
export type EncryptedEntry = { ciphertext: string; nonce: string; wrappedDek: string };
export type DropBoxEntry = { ciphertext: string; nonce: string; sealedDek: string };

const aad = (h: EntryHeader) => utf8(`${h.entryId}|${h.version}|${h.patientId}|${h.category}`);
const AEAD_NONCE = () => sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
const SB_NONCE = () => sodium.crypto_secretbox_NONCEBYTES;

export const newSymmetricKey = (): string => toB64(sodium.randombytes_buf(32));

function aeadEncrypt(payload: object, h: EntryHeader, dek: Uint8Array) {
  const nonce = sodium.randombytes_buf(AEAD_NONCE());
  const ct = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(utf8(JSON.stringify(payload)), aad(h), null, nonce, dek);
  return { ciphertext: toB64(ct), nonce: toB64(nonce) };
}

function aeadDecrypt(e: { ciphertext: string; nonce: string }, h: EntryHeader, dek: Uint8Array): object {
  try {
    const pt = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, fromB64(e.ciphertext), aad(h), fromB64(e.nonce), dek);
    return JSON.parse(fromUtf8(pt));
  } catch {
    throw new CryptoError('entry failed authentication');
  }
}

/** Wrap a DEK under a category key: secretbox, nonce prepended. */
export function wrapKey(key: Uint8Array, ck: string): string {
  const n = sodium.randombytes_buf(SB_NONCE());
  const box = sodium.crypto_secretbox_easy(key, n, fromB64(ck));
  const out = new Uint8Array(n.length + box.length);
  out.set(n);
  out.set(box, n.length);
  return toB64(out);
}

export function unwrapKey(wrapped: string, ck: string): Uint8Array {
  const raw = fromB64(wrapped);
  try {
    return sodium.crypto_secretbox_open_easy(raw.slice(SB_NONCE()), raw.slice(0, SB_NONCE()), fromB64(ck));
  } catch {
    throw new CryptoError('cannot unwrap key');
  }
}

export function encryptEntry(payload: object, h: EntryHeader, ck: string): EncryptedEntry {
  const dek = sodium.randombytes_buf(32);
  return { ...aeadEncrypt(payload, h, dek), wrappedDek: wrapKey(dek, ck) };
}

export function decryptEntry(e: EncryptedEntry, h: EntryHeader, ck: string): object {
  return aeadDecrypt(e, h, unwrapKey(e.wrappedDek, ck));
}

/** Write-only path: anyone can contribute an entry that only the patient can open (spec §5.3.1). */
export function encryptEntryForPatient(payload: object, h: EntryHeader, patientBoxPublic: string): DropBoxEntry {
  const dek = sodium.randombytes_buf(32);
  return { ...aeadEncrypt(payload, h, dek), sealedDek: seal(dek, patientBoxPublic) };
}

export function decryptPatientEntry(e: DropBoxEntry, h: EntryHeader, patient: IdentityKeys): object {
  return aeadDecrypt(e, h, openSealed(e.sealedDek, patient.boxPublic, patient.boxSecret));
}

/** Wrap a category key to a recipient's X25519 public key (grant envelope). */
export const wrapCategoryKeyFor = (ck: string, boxPublic: string): string => seal(fromB64(ck), boxPublic);
export const openCategoryKey = (env: string, keys: IdentityKeys): string => toB64(openSealed(env, keys.boxPublic, keys.boxSecret));

/** What an entry's author signs: the stored header plus the ciphertext, so the server cannot swap or re-label entries. */
export type EntrySigBody = { entryId: string; version: number; patientId: string; label: string; ciphertext: string; nonce: string };
const entrySigMsg = (e: EntrySigBody) =>
  canonicalJson({ type: 'edoctour.entry/v1', entryId: e.entryId, version: e.version, patientId: e.patientId, label: e.label, ciphertext: e.ciphertext, nonce: e.nonce });
export const signEntry = (e: EntrySigBody, author: IdentityKeys): string => signDetached(entrySigMsg(e), author.signSecret);
export const verifyEntrySig = (e: EntrySigBody, sig: string, signPublic: string): boolean => verifyDetached(entrySigMsg(e), sig, signPublic);
