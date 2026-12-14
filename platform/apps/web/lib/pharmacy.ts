import { openPrescriptionView, prescriptionToken, verifyPrescription, type Prescription, type PrescriptionToken } from '@edoctour/crypto';

export type VerifyResponse = { viewCiphertext: string; viewNonce: string; signed: { token: PrescriptionToken; sig: string }; prescriberSignPublic: string };

/**
 * Opens the pharmacist view with the QR key and re-checks it here, not on trust from the server: the content must
 * hash to the registered token and carry the prescriber's signature. A prescription that fails is never returned.
 */
export function checkPrescription(code: { rxId: string; viewKey: string }, v: VerifyResponse): { sigOk: boolean; rx?: Prescription } {
  const opened = openPrescriptionView({ ciphertext: v.viewCiphertext, nonce: v.viewNonce }, code.viewKey, code.rxId);
  const t = prescriptionToken(opened.rx);
  const sameAsRegistered = t.contentHash === v.signed.token.contentHash && t.rxId === v.signed.token.rxId && opened.sig === v.signed.sig;
  const sigOk = sameAsRegistered && !!v.prescriberSignPublic && verifyPrescription(opened, v.prescriberSignPublic);
  return sigOk ? { sigOk, rx: opened.rx } : { sigOk };
}
