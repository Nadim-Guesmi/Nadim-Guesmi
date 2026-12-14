import { CATEGORIES, SENSITIVE, fingerprint, verifyGrant, verifyRevocation, type Category, type ConsentGrant } from '@edoctour/crypto';
import type { Db } from './db';
import { registerModule } from './server';
import { requireUser, type User } from './auth';
import { appendAudit } from './audit';
import { HttpError, id, type Clock } from './util';

export type Label = Category | 'SENSITIVE';
export type Action = 'read' | 'append' | 'prescribe';
export type Decision = { allow: boolean; grantId?: string; purpose?: string; reason: string };
export const LABELS: Label[] = ['GEN', 'MED', 'LAB', 'NOTE', 'SENSITIVE'];

/**
 * Policy decision point (spec §5.5, MVP subset). The patient always has access to their own record; a
 * practitioner needs an active, unrevoked grant whose permissions include the action and whose scope covers
 * the stored label (SENSITIVE needs an explicit MH/SRH opt-in). The key envelopes are the second, cryptographic layer.
 */
export async function decide(db: Db, user: User, action: Action, patientId: string, label: Label, now: Date): Promise<Decision> {
  if (user.role === 'patient') return user.patientId === patientId ? { allow: true, reason: 'self' } : { allow: false, reason: 'not_own_record' };
  if (user.role !== 'practitioner' || !user.practitionerId) return { allow: false, reason: 'role' };
  const scopeSql = label === 'SENSITIVE' ? "(sensitive_any AND $4::text = 'SENSITIVE')" : '$4::text = ANY(categories)';
  const g = (await db.query<{ grant_id: string; purpose: string }>(
    `SELECT grant_id, purpose FROM consent_grant WHERE patient_id=$1 AND grantee_id=$2 AND $3 = ANY(permissions) AND ${scopeSql}
       AND revoked_at IS NULL AND not_before <= $5 AND expires_at > $5 ORDER BY expires_at DESC LIMIT 1`,
    [patientId, user.practitionerId, action, label, now])).rows[0];
  return g ? { allow: true, grantId: g.grant_id, purpose: g.purpose, reason: 'grant' } : { allow: false, reason: 'no_active_grant' };
}

/** Runs the policy, writes the audit row (permit or deny) and throws 403 on deny. */
export async function authorize(db: Db, user: User, action: Action, patientId: string, label: Label, now: Date, resourceRef?: string): Promise<Decision> {
  const d = await decide(db, user, action, patientId, label, now);
  await appendAudit(db, { actorId: user.userId, action: `record.${action}`, patientId, resourceRef: resourceRef ?? `label:${label}`, decision: d.allow ? 'permit' : 'deny', grantId: d.grantId, purpose: d.purpose }, now);
  if (!d.allow) throw new HttpError(403, 'consent_required', d.reason);
  return d;
}

/** A practitioner may ask for consent only from a patient they have an appointment with. */
async function hasRelationship(db: Db, practitionerId: string, patientId: string) {
  return (await db.query("SELECT 1 FROM appointment WHERE practitioner_id=$1 AND patient_id=$2 AND status IN ('held','confirmed') LIMIT 1", [practitionerId, patientId])).rows.length > 0;
}

async function practitionerKeys(db: Db, practitionerId: string) {
  const r = (await db.query<{ sign_public: string; box_public: string; display_name: string }>(
    'SELECT u.sign_public, u.box_public, p.display_name FROM practitioner p JOIN app_user u ON u.user_id=p.user_id WHERE p.practitioner_id=$1', [practitionerId])).rows[0];
  if (!r) return undefined;
  return { name: r.display_name, signPublic: r.sign_public, boxPublic: r.box_public, fpr: r.sign_public ? fingerprint(r.sign_public) : null };
}

const isCategoryList = (x: unknown): x is Category[] => Array.isArray(x) && x.length > 0 && x.every((c) => CATEGORIES.includes(c));
const KEY_REF = /^ck:([A-Za-z0-9_-]+):(GEN|MED|LAB|NOTE|MH|SRH):(\d+)$/;

registerModule((app, db, clock: Clock) => {
  app.get<{ Params: { id: string } }>('/practitioners/:id/keys', async (req) => {
    const k = await practitionerKeys(db, req.params.id);
    if (!k?.fpr) throw new HttpError(404, 'no_keys');
    return k;
  });

  /** Patient public keys, for a practitioner with a care relationship (drop-box entries, prescriptions). */
  app.get<{ Params: { pid: string } }>('/patients/:pid/keys', async (req) => {
    const u = requireUser(req);
    if (u.patientId !== req.params.pid && !(u.practitionerId && (await hasRelationship(db, u.practitionerId, req.params.pid)))) throw new HttpError(403, 'forbidden');
    const r = (await db.query<{ sign_public: string; box_public: string }>('SELECT u.sign_public, u.box_public FROM patient p JOIN app_user u ON u.user_id=p.user_id WHERE p.patient_id=$1', [req.params.pid])).rows[0];
    if (!r) throw new HttpError(404, 'not_found');
    return { signPublic: r.sign_public, boxPublic: r.box_public, fpr: fingerprint(r.sign_public) };
  });

  app.post<{ Body: { patientId: string; categories: Category[]; purpose: string; permissions?: string[]; appointmentId?: string } }>('/consent/requests', async (req) => {
    const u = requireUser(req, 'practitioner');
    const b = req.body ?? ({} as never);
    if (!isCategoryList(b.categories) || !['treatment', 'referral', 'second_opinion'].includes(b.purpose)) throw new HttpError(400, 'bad_request');
    if (!(await hasRelationship(db, u.practitionerId!, b.patientId))) throw new HttpError(403, 'no_care_relationship');
    const perms = (b.permissions ?? ['read', 'append']).filter((p) => ['read', 'append', 'prescribe'].includes(p));
    const requestId = id('crq');
    await db.query('INSERT INTO consent_request (request_id, patient_id, practitioner_id, categories, permissions, purpose, appointment_id, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [requestId, b.patientId, u.practitionerId, [...new Set(b.categories)], perms, b.purpose, b.appointmentId ?? null, clock()]);
    return { requestId };
  });

  app.get('/consent/requests', async (req) => {
    const u = requireUser(req, 'patient');
    const rows = (await db.query<Record<string, unknown>>(
      "SELECT * FROM consent_request WHERE patient_id=$1 AND status='pending' ORDER BY created_at DESC", [u.patientId])).rows;
    return Promise.all(rows.map(async (r) => {
      const k = await practitionerKeys(db, r.practitioner_id as string);
      return {
        requestId: r.request_id, practitionerId: r.practitioner_id, practitionerName: k?.name, categories: r.categories, permissions: r.permissions,
        purpose: r.purpose, appointmentId: r.appointment_id, createdAt: new Date(r.created_at as string).toISOString(),
        doctorKeys: { signPublic: k?.signPublic, boxPublic: k?.boxPublic, fpr: k?.fpr },
      };
    }));
  });

  app.post<{ Params: { id: string } }>('/consent/requests/:id/decline', async (req) => {
    const u = requireUser(req, 'patient');
    const r = await db.query("UPDATE consent_request SET status='declined' WHERE request_id=$1 AND patient_id=$2 AND status='pending' RETURNING 1", [req.params.id, u.patientId]);
    if (!r.rows.length) throw new HttpError(404, 'not_found');
    return { ok: true };
  });

  type Env = { keyRef: string; recipientId: string; recipientKeyFpr: string; wrappedKey: string };
  app.post<{ Body: { grant: ConsentGrant; envelopes?: Env[]; requestId?: string } }>('/consent/grants', async (req) => {
    const u = requireUser(req, 'patient');
    const g = req.body?.grant;
    if (!g || g.type !== 'edoctour.consent.grant/v1' || !g.sig) throw new HttpError(400, 'bad_grant');
    if (g.patient?.id !== u.patientId || g.patient.pik_fpr !== fingerprint(u.signPublic)) throw new HttpError(403, 'not_your_grant');
    if (!verifyGrant(g, u.signPublic)) throw new HttpError(400, 'bad_signature');
    if (!isCategoryList(g.scope?.categories) || !Array.isArray(g.permissions) || g.grantee?.kind !== 'practitioner') throw new HttpError(400, 'bad_grant');
    const k = await practitionerKeys(db, g.grantee.id);
    if (!k?.fpr) throw new HttpError(409, 'grantee_has_no_keys');
    if (g.grantee.dik_fpr !== k.fpr) throw new HttpError(409, 'grantee_key_mismatch');
    const notBefore = new Date(g.not_before), expires = new Date(g.expires_at);
    if (!(expires > notBefore) || expires.getTime() - notBefore.getTime() > 366 * 86_400_000) throw new HttpError(400, 'bad_validity');
    const envelopes = req.body.envelopes ?? [];
    for (const e of envelopes) {
      const m = KEY_REF.exec(e.keyRef ?? '');
      if (!m || m[1] !== u.patientId || !g.scope.categories.includes(m[2] as Category) || e.recipientId !== g.grantee.id || e.recipientKeyFpr !== k.fpr || !e.wrappedKey) {
        throw new HttpError(400, 'bad_envelope', 'Envelopes must wrap in-scope category keys to the grantee');
      }
    }
    const sensitiveAny = g.scope.categories.some((c) => SENSITIVE.includes(c));
    await db.tx(async (t) => {
      const ins = await t.query(
        `INSERT INTO consent_grant (grant_id, patient_id, grantee_id, purpose, permissions, categories, sensitive_any, not_before, expires_at, signed_document, request_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING 1`,
        [g.grant_id, u.patientId, g.grantee.id, g.purpose, g.permissions, g.scope.categories, sensitiveAny, notBefore, expires, JSON.stringify(g), req.body.requestId ?? null]);
      if (!ins.rows.length) throw new HttpError(409, 'duplicate_grant');
      for (const e of envelopes) {
        await t.query(
          `INSERT INTO key_envelope (envelope_id, patient_id, key_ref, recipient_id, recipient_key_fpr, wrapped_key, grant_id) VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (key_ref, recipient_id, recipient_key_fpr) DO UPDATE SET wrapped_key=EXCLUDED.wrapped_key, grant_id=EXCLUDED.grant_id`,
          [id('env'), u.patientId, e.keyRef, e.recipientId, e.recipientKeyFpr, e.wrappedKey, g.grant_id]);
      }
      if (req.body.requestId) await t.query("UPDATE consent_request SET status='granted' WHERE request_id=$1 AND patient_id=$2", [req.body.requestId, u.patientId]);
    });
    await appendAudit(db, { actorId: u.userId, action: 'consent.grant', patientId: u.patientId, resourceRef: `grantee:${g.grantee.id}`, decision: 'permit', grantId: g.grant_id, purpose: g.purpose }, clock());
    return { grantId: g.grant_id, expiresAt: expires.toISOString() };
  });

  app.get('/consent/grants', async (req) => {
    const u = requireUser(req, 'patient', 'practitioner');
    const rows = (await db.query<Record<string, unknown>>(
      `SELECT g.*, p.display_name AS grantee_name FROM consent_grant g LEFT JOIN practitioner p ON p.practitioner_id=g.grantee_id
       WHERE ${u.role === 'patient' ? 'g.patient_id' : 'g.grantee_id'}=$1 ORDER BY g.not_before DESC`, [u.patientId ?? u.practitionerId])).rows;
    const now = clock();
    return rows.map((r) => ({
      grantId: r.grant_id, patientId: r.patient_id, granteeId: r.grantee_id, granteeName: r.grantee_name, purpose: r.purpose,
      categories: u.role === 'patient' ? r.categories : (r.categories as string[]).map((c) => (SENSITIVE.includes(c as Category) ? 'SENSITIVE' : c)),
      permissions: r.permissions, expiresAt: new Date(r.expires_at as string).toISOString(),
      status: r.revoked_at ? 'revoked' : new Date(r.expires_at as string) <= now ? 'expired' : 'active',
    }));
  });

  app.post<{ Params: { id: string }; Body: { revocation: { type: string; grant_id: string; revoked_at: string }; sig: string } }>('/consent/grants/:id/revoke', async (req) => {
    const u = requireUser(req, 'patient');
    const { revocation, sig } = req.body ?? ({} as never);
    if (revocation?.type !== 'edoctour.consent.revoke/v1' || revocation.grant_id !== req.params.id || !verifyRevocation({ doc: revocation, sig }, u.signPublic)) {
      throw new HttpError(400, 'bad_signature');
    }
    const r = await db.query('UPDATE consent_grant SET revoked_at=$1, revocation_doc=$2 WHERE grant_id=$3 AND patient_id=$4 AND revoked_at IS NULL RETURNING 1',
      [clock(), JSON.stringify({ doc: revocation, sig }), req.params.id, u.patientId]);
    if (!r.rows.length) throw new HttpError(404, 'not_found');
    // Envelopes tied to the grant are withdrawn. Keys the doctor already opened stay known: rotating the category key epoch is the remedy (spec §5.3.3, P1).
    await db.query('DELETE FROM key_envelope WHERE grant_id=$1', [req.params.id]);
    await appendAudit(db, { actorId: u.userId, action: 'consent.revoke', patientId: u.patientId, decision: 'permit', grantId: req.params.id }, clock());
    return { ok: true };
  });

  /** The patient stores their own category keys, wrapped to their device key, so a new session can reopen the record. */
  app.put<{ Params: { pid: string }; Body: { envelopes: Env[] } }>('/patients/:pid/keys/envelopes', async (req) => {
    const u = requireUser(req, 'patient');
    if (u.patientId !== req.params.pid) throw new HttpError(403, 'forbidden');
    const fpr = fingerprint(u.signPublic);
    for (const e of req.body?.envelopes ?? []) {
      const m = KEY_REF.exec(e.keyRef ?? '');
      if (!m || m[1] !== u.patientId || e.recipientId !== u.patientId || e.recipientKeyFpr !== fpr || !e.wrappedKey) throw new HttpError(400, 'bad_envelope');
      await db.query(
        `INSERT INTO key_envelope (envelope_id, patient_id, key_ref, recipient_id, recipient_key_fpr, wrapped_key) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (key_ref, recipient_id, recipient_key_fpr) DO NOTHING`, [id('env'), u.patientId, e.keyRef, u.patientId, fpr, e.wrappedKey]);
    }
    return { ok: true };
  });

  app.get<{ Params: { pid: string } }>('/patients/:pid/keys/envelopes', async (req) => {
    const u = requireUser(req, 'patient', 'practitioner');
    const pid = req.params.pid;
    const rows = u.role === 'patient'
      ? (u.patientId === pid ? (await db.query<Record<string, string>>('SELECT * FROM key_envelope WHERE patient_id=$1 AND recipient_id=$1', [pid])).rows : [])
      : (await db.query<Record<string, string>>(
          `SELECT e.* FROM key_envelope e JOIN consent_grant g ON g.grant_id=e.grant_id
           WHERE e.patient_id=$1 AND e.recipient_id=$2 AND g.revoked_at IS NULL AND g.not_before <= $3 AND g.expires_at > $3`, [pid, u.practitionerId, clock()])).rows;
    if (u.role === 'patient' && u.patientId !== pid) throw new HttpError(403, 'forbidden');
    return rows.map((r) => ({ keyRef: r.key_ref, recipientId: r.recipient_id, recipientKeyFpr: r.recipient_key_fpr, wrappedKey: r.wrapped_key, grantId: r.grant_id }));
  });

  app.get<{ Params: { pid: string } }>('/patients/:pid/access-log', async (req) => {
    const u = requireUser(req, 'patient');
    if (u.patientId !== req.params.pid) throw new HttpError(403, 'forbidden');
    const rows = (await db.query<Record<string, unknown>>(
      `SELECT a.seq, a.ts, a.actor_id, a.action, a.resource_ref, a.decision, a.grant_id, a.purpose, u.display_name, u.role
       FROM audit_event a LEFT JOIN app_user u ON u.user_id=a.actor_id WHERE a.patient_id=$1 ORDER BY a.seq DESC LIMIT 200`, [req.params.pid])).rows;
    return rows.map((r) => ({
      at: new Date(r.ts as string).toISOString(), who: r.actor_id === u.userId ? 'You' : r.display_name, role: r.role, action: r.action,
      what: r.resource_ref, decision: r.decision, grantId: r.grant_id, purpose: r.purpose,
    }));
  });
});

export const isLabel = (x: unknown): x is Label => LABELS.includes(x as Label);
