import { verifyEntrySig } from '@edoctour/crypto';
import { registerModule } from './server';
import { requireUser, type User } from './auth';
import type { Db } from './db';
import { authorize, decide, isLabel, LABELS, type Label } from './consent';
import { appendAudit } from './audit';
import { HttpError, type Clock } from './util';

export type EntryBody = {
  entryId: string; version: number; category: string; resourceType: string; effectiveDate: string;
  ciphertext: string; nonce: string; wrappedDek?: string; sealedDek?: string; keyEpoch: number; authorSig: string;
};

const ENTRY_ID = /^ent_[A-Za-z0-9_-]{3,64}$/;

/**
 * Checks an encrypted entry write. The server sees only the label, resource type and date: the payload is
 * XChaCha20-Poly1305 ciphertext. Raw MH/SRH labels are refused so the sensitive category never reaches the server.
 */
export function validateEntry(body: EntryBody | undefined, pid: string, u: User): EntryBody {
  const b = body ?? ({} as EntryBody);
  if (!isLabel(b.category)) throw new HttpError(400, 'bad_label', 'Use one of ' + LABELS.join(', '));
  if (!ENTRY_ID.test(b.entryId ?? '') || !Number.isInteger(b.version) || b.version < 1 || !Number.isInteger(b.keyEpoch)) throw new HttpError(400, 'bad_request');
  if (!/^[A-Za-z]{2,40}$/.test(b.resourceType ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(b.effectiveDate ?? '')) throw new HttpError(400, 'bad_request');
  if (!b.ciphertext || !b.nonce || !b.authorSig || (!b.wrappedDek === !b.sealedDek)) throw new HttpError(400, 'bad_request', 'Exactly one of wrappedDek or sealedDek');
  if (!verifyEntrySig({ entryId: b.entryId, version: b.version, patientId: pid, label: b.category, ciphertext: b.ciphertext, nonce: b.nonce }, b.authorSig, u.signPublic)) {
    throw new HttpError(400, 'bad_signature');
  }
  return b;
}

/** Appends one version inside a transaction; version 1 creates the entry, version n needs current n-1 (else 409). */
export async function insertEntry(t: Db, u: User, pid: string, b: EntryBody, grantId: string | undefined, now: Date): Promise<void> {
  if (b.version === 1) {
    const ins = await t.query(
      `INSERT INTO record_entry (entry_id, patient_id, category_label, resource_type, effective_date, current_version, created_at)
       VALUES ($1,$2,$3,$4,$5,1,$6) ON CONFLICT DO NOTHING RETURNING 1`, [b.entryId, pid, b.category, b.resourceType, b.effectiveDate, now]);
    if (!ins.rows.length) throw new HttpError(409, 'version_conflict');
  } else {
    // Only the original author amends an entry (spec §6.5); others add their own entries.
    const first = (await t.query<{ author_id: string }>('SELECT author_id FROM entry_version WHERE entry_id=$1 AND version=1', [b.entryId])).rows[0];
    if (first && first.author_id !== u.userId) throw new HttpError(403, 'not_author');
    const up = await t.query('UPDATE record_entry SET current_version=$1 WHERE entry_id=$2 AND patient_id=$3 AND category_label=$4 AND current_version=$5 RETURNING 1',
      [b.version, b.entryId, pid, b.category, b.version - 1]);
    if (!up.rows.length) throw new HttpError(409, 'version_conflict');
  }
  await t.query(
    `INSERT INTO entry_version (entry_id, version, author_kind, author_id, grant_id, ciphertext, nonce, wrapped_dek, sealed_dek, key_epoch, author_sig, recorded_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [b.entryId, b.version, u.role, u.userId, grantId ?? null, b.ciphertext, b.nonce, b.wrappedDek ?? null, b.sealedDek ?? null, b.keyEpoch, b.authorSig, now]);
}

registerModule((app, db, clock: Clock) => {
  /**
   * Appends a version of an encrypted entry. The server sees only the label, resource type and date: payload is
   * XChaCha20-Poly1305 ciphertext. Raw MH/SRH labels are refused so the sensitive category never reaches the server.
   */
  app.post<{ Params: { pid: string }; Body: EntryBody }>('/patients/:pid/entries', async (req) => {
    const u = requireUser(req, 'patient', 'practitioner');
    const b = validateEntry(req.body, req.params.pid, u);
    const d = await authorize(db, u, 'append', req.params.pid, b.category as Label, clock(), `entry:${b.entryId}`);
    await db.tx((t) => insertEntry(t, u, req.params.pid, b, d.grantId, clock()));
    return { entryId: b.entryId, version: b.version };
  });

  /** Latest version of each entry the caller may read. Practitioners must name a category in their grant. */
  app.get<{ Params: { pid: string }; Querystring: { category?: string } }>('/patients/:pid/entries', async (req) => {
    const u = requireUser(req, 'patient', 'practitioner');
    const pid = req.params.pid;
    const now = clock();
    let labels: Label[];
    let grantId: string | undefined;
    if (req.query.category !== undefined) {
      const c = req.query.category === 'MH' || req.query.category === 'SRH' ? 'SENSITIVE' : req.query.category;
      if (!isLabel(c)) throw new HttpError(400, 'bad_label');
      grantId = (await authorize(db, u, 'read', pid, c, now)).grantId;
      labels = [c];
    } else if (u.role === 'patient') {
      await authorize(db, u, 'read', pid, 'GEN', now, 'label:*');
      labels = LABELS;
    } else {
      labels = [];
      for (const l of LABELS) if ((await decide(db, u, 'read', pid, l, now)).allow) labels.push(l);
      await appendAudit(db, { actorId: u.userId, action: 'record.read', patientId: pid, resourceRef: `label:${labels.join(',') || 'none'}`, decision: labels.length ? 'permit' : 'deny' }, now);
      if (!labels.length) throw new HttpError(403, 'consent_required');
    }
    const rows = (await db.query<Record<string, unknown>>(
      `SELECT e.entry_id, e.category_label, e.resource_type, e.effective_date, v.version, v.author_kind, v.author_id, v.ciphertext, v.nonce,
              v.wrapped_dek, v.sealed_dek, v.key_epoch, v.author_sig, v.recorded_at, u.sign_public AS author_sign_public, u.display_name AS author_name
       FROM record_entry e JOIN entry_version v ON v.entry_id=e.entry_id AND v.version=e.current_version
       LEFT JOIN app_user u ON u.user_id=v.author_id
       WHERE e.patient_id=$1 AND e.category_label = ANY($2) ORDER BY e.effective_date DESC, e.created_at DESC`, [pid, labels])).rows;
    return {
      grantId,
      entries: rows.map((r) => ({
        entryId: r.entry_id, category: r.category_label, resourceType: r.resource_type,
        effectiveDate: typeof r.effective_date === 'string' ? r.effective_date : (r.effective_date as Date).toISOString().slice(0, 10),
        version: r.version, authorKind: r.author_kind, authorName: r.author_name, authorSignPublic: r.author_sign_public, authorSig: r.author_sig,
        ciphertext: r.ciphertext, nonce: r.nonce, wrappedDek: r.wrapped_dek ?? undefined, sealedDek: r.sealed_dek ?? undefined, keyEpoch: r.key_epoch,
        recordedAt: new Date(r.recorded_at as string).toISOString(),
      })),
    };
  });
});
