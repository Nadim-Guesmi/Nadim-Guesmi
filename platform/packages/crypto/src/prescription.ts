import { canonicalJson } from './canonical';
import { signDetached, verifyDetached, fingerprint, type IdentityKeys } from './keys';

export type RxLine = { dci: string; strength: string; dosage: string; durationDays: number };
export type Prescription = {
  rxId: string; patientId: string; prescriberId: string; prescriberName: string;
  issuedAt: string; validUntil: string; lines: RxLine[];
};
export type SignedPrescription = { rx: Prescription; sig: string; kid: string };

export const signPrescription = (rx: Prescription, doctor: IdentityKeys): SignedPrescription => ({
  rx, sig: signDetached(canonicalJson(rx), doctor.signSecret), kid: fingerprint(doctor.signPublic),
});

export const verifyPrescription = (s: SignedPrescription, doctorSignPublic: string): boolean =>
  verifyDetached(canonicalJson(s.rx), s.sig, doctorSignPublic);

const PREFIX = 'edrx:1:';
/** QR text: prescription id, verification secret (proves possession), and the key to its pharmacist view. */
export const qrPayload = (rxId: string, verifySecret: string, viewKey: string): string => `${PREFIX}${rxId}:${verifySecret}:${viewKey}`;

export function parseQr(s: string): { rxId: string; verifySecret: string; viewKey: string } {
  const parts = s.trim().startsWith(PREFIX) ? s.trim().slice(PREFIX.length).split(':') : [];
  if (parts.length !== 3 || parts.some((p) => !p)) throw new Error('Not an E-Doctour prescription code');
  const [rxId, verifySecret, viewKey] = parts;
  return { rxId, verifySecret, viewKey };
}
