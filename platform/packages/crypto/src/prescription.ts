import { canonicalJson } from './canonical';
import { sodium, toB64, fromB64, utf8, fromUtf8, CryptoError } from './sodium';
import { signDetached, verifyDetached, fingerprint, type IdentityKeys } from './keys';

export type RxLine = { dci: string; strength: string; dosage: string; durationDays: number };
export type Prescription = {
  rxId: string; patientId: string; prescriberId: string; prescriberName: string;
  issuedAt: string; validUntil: string; lines: RxLine[];
};
export type SignedPrescription = { rx: Prescription; sig: string; kid: string };

/**
 * What the prescriber signs. The server holds only this token: identifiers, validity and a hash that commits
 * to the clinical content (prescriber name and lines). The content itself travels encrypted in the pharmacist view.
 */
export type PrescriptionToken = {
  type: 'edoctour.rx/v1'; rxId: string; patientId: string; prescriberId: string; issuedAt: string; validUntil: string; contentHash: string;
};

export function prescriptionToken(rx: Prescription): PrescriptionToken {
  const content = canonicalJson({ prescriberName: rx.prescriberName, lines: rx.lines });
  return {
    type: 'edoctour.rx/v1', rxId: rx.rxId, patientId: rx.patientId, prescriberId: rx.prescriberId, issuedAt: rx.issuedAt, validUntil: rx.validUntil,
    contentHash: sodium.to_hex(sodium.crypto_generichash(32, utf8(content))),
  };
}

export const signPrescription = (rx: Prescription, doctor: IdentityKeys): SignedPrescription => ({
  rx, sig: signDetached(canonicalJson(prescriptionToken(rx)), doctor.signSecret), kid: fingerprint(doctor.signPublic),
});

export const verifyPrescriptionToken = (t: PrescriptionToken, sig: string, doctorSignPublic: string): boolean =>
  t?.type === 'edoctour.rx/v1' && verifyDetached(canonicalJson(t), sig, doctorSignPublic);

/** Full check, run by the pharmacist's client after opening the view: any edited line changes the hash. */
export const verifyPrescription = (s: SignedPrescription, doctorSignPublic: string): boolean =>
  verifyPrescriptionToken(prescriptionToken(s.rx), s.sig, doctorSignPublic);

export const newViewKey = (): string => toB64(sodium.randombytes_buf(32));
export const newVerifySecret = (): string => toB64(sodium.randombytes_buf(16));
export const hashVerifySecret = (secret: string): string => sodium.to_hex(sodium.crypto_generichash(32, utf8(`edrx-verify:${secret}`)));

export type PrescriptionView = { ciphertext: string; nonce: string };

/** Encrypts the signed prescription under the QR view key; the rxId is bound as associated data. */
export function sealPrescriptionView(s: SignedPrescription, viewKey: string): PrescriptionView {
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const ct = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(utf8(JSON.stringify(s)), utf8(`rx|${s.rx.rxId}`), null, nonce, fromB64(viewKey));
  return { ciphertext: toB64(ct), nonce: toB64(nonce) };
}

export function openPrescriptionView(v: PrescriptionView, viewKey: string, rxId: string): SignedPrescription {
  try {
    const pt = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, fromB64(v.ciphertext), utf8(`rx|${rxId}`), fromB64(v.nonce), fromB64(viewKey));
    return JSON.parse(fromUtf8(pt));
  } catch {
    throw new CryptoError('prescription view failed authentication');
  }
}

const PREFIX = 'edrx:1:';
/** QR text: prescription id, verification secret (proves possession), and the key to its pharmacist view. */
export const qrPayload = (rxId: string, verifySecret: string, viewKey: string): string => `${PREFIX}${rxId}:${verifySecret}:${viewKey}`;

export function parseQr(s: string): { rxId: string; verifySecret: string; viewKey: string } {
  const parts = s.trim().startsWith(PREFIX) ? s.trim().slice(PREFIX.length).split(':') : [];
  if (parts.length !== 3 || parts.some((p) => !p)) throw new Error('Not an E-Doctour prescription code');
  const [rxId, verifySecret, viewKey] = parts;
  return { rxId, verifySecret, viewKey };
}
