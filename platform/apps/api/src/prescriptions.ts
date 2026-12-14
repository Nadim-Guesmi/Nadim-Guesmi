import { fingerprint, hashVerifySecret, verifyPrescriptionToken, type PrescriptionToken } from '@edoctour/crypto';
import type { Db } from './db';
import { registerModule } from './server';
import { requireUser } from './auth';
import { authorize } from './consent';
import { insertEntry, validateEntry, type EntryBody } from './records';
import { appendAudit } from './audit';
import { HttpError, safeEqualHex, type Clock } from './util';

const MAX_VALIDITY_MS = 90 * 86_400_000;
const CLOCK_SKEW_MS = 10 * 60_000;

type Row = {
  rx_id: string; patient_id: string; prescriber_id: string; issued_at: Date; valid_until: Date; verify_secret_hash: string;
  signed: { token: PrescriptionToken; sig: string; kid: string }; view_ciphertext: string; view_nonce: string; dispense_state: string;
};

/** Looks up a prescription by id + QR secret. Unknown id and wrong secret both give 404, so the endpoint is no oracle. */
async function byCode(db: Db, rxId: unknown, secret: unknown): Promise<Row> {
  if (typeof rxId !== 'string' || typeof secret !== 'string' || !secret) throw new HttpError(404, 'not_found');
  const r = (await db.query<Row>('SELECT * FROM prescription_token WHERE rx_id=$1', [rxId])).rows[0];
  if (!r || !safeEqualHex(hashVerifySecret(secret), r.verify_secret_hash)) throw new HttpError(404, 'not_found');
  return r;
}

const statusOf = (r: Row, now: Date) =>
  r.dispense_state === 'dispensed' ? 'dispensed' : r.dispense_state === 'cancelled' ? 'cancelled' : new Date(r.valid_until) <= now ? 'expired' : 'valid';

registerModule((app, db, clock: Clock) => {
  /**
   * The doctor's client signs a token that commits to the content by hash. The server checks that signature and
   * stores only the token and the pharmacist view, which is ciphertext under a key that lives only in the QR code.
   */
  app.post<{ Body: { token: PrescriptionToken; sig: string; kid: string; entry: EntryBody; verifySecretHash: string; view: { ciphertext: string; nonce: string } } }>('/prescriptions', async (req) => {
    const u = requireUser(req, 'practitioner');
    const b = req.body ?? ({} as never);
    const t = b.token;
    const now = clock();
    if (!t || t.prescriberId !== u.practitionerId || !/^rx_[A-Za-z0-9_-]{4,64}$/.test(t.rxId ?? '')) throw new HttpError(400, 'bad_request');
    if (b.kid !== fingerprint(u.signPublic) || !verifyPrescriptionToken(t, b.sig, u.signPublic)) throw new HttpError(400, 'bad_signature');
    const issued = new Date(t.issuedAt), until = new Date(t.validUntil);
    if (Math.abs(issued.getTime() - now.getTime()) > CLOCK_SKEW_MS || !(until > issued) || until.getTime() - issued.getTime() > MAX_VALIDITY_MS) throw new HttpError(400, 'bad_validity');
    if (!/^[0-9a-f]{64}$/.test(b.verifySecretHash ?? '') || !b.view?.ciphertext || !b.view?.nonce) throw new HttpError(400, 'bad_request');
    const entry = validateEntry(b.entry, t.patientId, u);
    if (entry.category !== 'MED' || entry.version !== 1) throw new HttpError(400, 'bad_request', 'A prescription is a new MED entry');
    const d = await authorize(db, u, 'prescribe', t.patientId, 'MED', now, `rx:${t.rxId}`);
    await db.tx(async (tx) => {
      await insertEntry(tx, u, t.patientId, entry, d.grantId, now);
      const ins = await tx.query(
        `INSERT INTO prescription_token (rx_id, entry_id, patient_id, prescriber_id, issued_at, valid_until, verify_secret_hash, signed, view_ciphertext, view_nonce)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING 1`,
        [t.rxId, entry.entryId, t.patientId, u.practitionerId, issued, until, b.verifySecretHash, JSON.stringify({ token: t, sig: b.sig, kid: b.kid }), b.view.ciphertext, b.view.nonce]);
      if (!ins.rows.length) throw new HttpError(409, 'duplicate_rx');
    });
    return { rxId: t.rxId, entryId: entry.entryId, validUntil: until.toISOString() };
  });

  app.post<{ Body: { rxId: string; verifySecret: string } }>('/pharmacy/verify', async (req) => {
    const u = requireUser(req, 'pharmacist');
    const r = await byCode(db, req.body?.rxId, req.body?.verifySecret);
    const now = clock();
    const keys = (await db.query<{ sign_public: string; display_name: string }>(
      'SELECT u.sign_public, p.display_name FROM practitioner p JOIN app_user u ON u.user_id=p.user_id WHERE p.practitioner_id=$1', [r.prescriber_id])).rows[0];
    await appendAudit(db, { actorId: u.userId, action: 'rx.verify', patientId: r.patient_id, resourceRef: `rx:${r.rx_id}`, decision: 'permit' }, now);
    return {
      status: statusOf(r, now), viewCiphertext: r.view_ciphertext, viewNonce: r.view_nonce, signed: r.signed,
      prescriberSignPublic: keys?.sign_public, prescriberName: keys?.display_name, legalSignature: null, // TunTrust pending (simulated)
    };
  });

  app.post<{ Body: { rxId: string; verifySecret: string } }>('/pharmacy/dispense', async (req) => {
    const u = requireUser(req, 'pharmacist');
    const r = await byCode(db, req.body?.rxId, req.body?.verifySecret);
    const now = clock();
    const up = await db.query(
      "UPDATE prescription_token SET dispense_state='dispensed', dispensed_at=$1, dispensed_by=$2 WHERE rx_id=$3 AND dispense_state='issued' AND valid_until > $1 RETURNING 1",
      [now, u.pharmacyId ?? u.userId, r.rx_id]);
    if (!up.rows.length) {
      const fresh = (await db.query<Row>('SELECT * FROM prescription_token WHERE rx_id=$1', [r.rx_id])).rows[0];
      const s = statusOf(fresh, now);
      await appendAudit(db, { actorId: u.userId, action: 'rx.dispense', patientId: r.patient_id, resourceRef: `rx:${r.rx_id}`, decision: 'deny' }, now);
      throw new HttpError(409, s === 'dispensed' ? 'already_dispensed' : s);
    }
    await appendAudit(db, { actorId: u.userId, action: 'rx.dispense', patientId: r.patient_id, resourceRef: `rx:${r.rx_id}`, decision: 'permit' }, now);
    return { status: 'dispensed', dispensedAt: now.toISOString() };
  });

  /** Public authenticity check (e.g. printed QR): status and validity only, no clinical content. */
  app.get<{ Params: { rxId: string }; Querystring: { s?: string } }>('/verify/:rxId', async (req) => {
    const r = await byCode(db, req.params.rxId, req.query.s);
    const keys = (await db.query<{ sign_public: string; display_name: string }>(
      'SELECT u.sign_public, p.display_name FROM practitioner p JOIN app_user u ON u.user_id=p.user_id WHERE p.practitioner_id=$1', [r.prescriber_id])).rows[0];
    return {
      authentic: !!keys && verifyPrescriptionToken(r.signed.token, r.signed.sig, keys.sign_public), status: statusOf(r, clock()),
      prescriberName: keys?.display_name, issuedAt: new Date(r.issued_at).toISOString(), validUntil: new Date(r.valid_until).toISOString(),
      legalSignature: 'TunTrust pending (simulated)',
    };
  });
});
