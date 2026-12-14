import { randomBytes, randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Db } from './db';
import { HttpError, id, sha256, type Clock } from './util';

export type Role = 'patient' | 'practitioner' | 'pharmacist';
export type User = { userId: string; role: Role; displayName: string; patientId?: string; practitionerId?: string; pharmacyId?: string; signPublic: string; boxPublic: string };

declare module 'fastify' {
  interface FastifyRequest { user?: User }
}

const OTP_TTL_MS = 5 * 60_000;
const SESSION_TTL_MS = 12 * 3600_000;

export function requireUser(req: FastifyRequest, ...roles: Role[]): User {
  if (!req.user) throw new HttpError(401, 'unauthenticated');
  if (roles.length && !roles.includes(req.user.role)) throw new HttpError(403, 'forbidden_role');
  return req.user;
}

async function checkOtp(db: Db, phone: string, code: string, now: Date) {
  const row = (await db.query<{ code_hash: string; expires_at: Date }>('DELETE FROM otp WHERE phone=$1 RETURNING code_hash, expires_at', [phone])).rows[0];
  if (!row || row.code_hash !== sha256(`${phone}:${code}`) || new Date(row.expires_at) < now) throw new HttpError(401, 'invalid_code');
}

async function newSession(db: Db, userId: string, now: Date) {
  const token = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO session (token_hash, user_id, expires_at) VALUES ($1,$2,$3)', [sha256(token), userId, new Date(now.getTime() + SESSION_TTL_MS)]);
  return token;
}

export async function loadUser(db: Db, userId: string): Promise<User | undefined> {
  const r = (await db.query<Record<string, string>>(
    `SELECT u.user_id, u.role, u.display_name, u.sign_public, u.box_public, p.patient_id, pr.practitioner_id, ph.pharmacy_id
     FROM app_user u LEFT JOIN patient p ON p.user_id=u.user_id LEFT JOIN practitioner pr ON pr.user_id=u.user_id
     LEFT JOIN pharmacist ph ON ph.user_id=u.user_id WHERE u.user_id=$1`, [userId])).rows[0];
  if (!r) return undefined;
  return {
    userId: r.user_id, role: r.role as Role, displayName: r.display_name, signPublic: r.sign_public, boxPublic: r.box_public,
    patientId: r.patient_id ?? undefined, practitionerId: r.practitioner_id ?? undefined, pharmacyId: r.pharmacy_id ?? undefined,
  };
}

export function authRoutes(app: FastifyInstance, db: Db, clock: Clock) {
  app.addHook('onRequest', async (req) => {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return;
    const row = (await db.query<{ user_id: string; expires_at: Date }>('SELECT user_id, expires_at FROM session WHERE token_hash=$1', [sha256(h.slice(7))])).rows[0];
    if (row && new Date(row.expires_at) > clock()) req.user = await loadUser(db, row.user_id);
  });

  /** Simulated SMS: the code is returned to the client in this MVP (labelled "Simulated SMS" in the UI). */
  app.post<{ Body: { phone: string } }>('/auth/otp', async (req) => {
    const phone = String(req.body?.phone ?? '').trim();
    if (!/^\+?\d{8,15}$/.test(phone)) throw new HttpError(400, 'invalid_phone');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await db.query(
      `INSERT INTO otp (phone, code_hash, expires_at) VALUES ($1,$2,$3)
       ON CONFLICT (phone) DO UPDATE SET code_hash=EXCLUDED.code_hash, expires_at=EXCLUDED.expires_at`,
      [phone, sha256(`${phone}:${code}`), new Date(clock().getTime() + OTP_TTL_MS)]);
    return { devCode: code, simulated: true };
  });

  app.post<{ Body: { phone: string; code: string; role: Role; displayName: string; signPublic: string; boxPublic: string } }>('/auth/register', async (req) => {
    const b = req.body ?? ({} as never);
    await checkOtp(db, b.phone, b.code, clock());
    if (!['patient', 'pharmacist'].includes(b.role)) throw new HttpError(400, 'role_not_self_service', 'Practitioners are onboarded after verification');
    if (!b.displayName?.trim() || !b.signPublic || !b.boxPublic) throw new HttpError(400, 'missing_fields');
    const exists = (await db.query('SELECT 1 FROM app_user WHERE phone=$1', [b.phone])).rows.length;
    if (exists) throw new HttpError(409, 'phone_registered');
    return db.tx(async (t) => {
      const userId = id('usr');
      await t.query('INSERT INTO app_user (user_id, phone, role, display_name, sign_public, box_public) VALUES ($1,$2,$3,$4,$5,$6)',
        [userId, b.phone, b.role, b.displayName.trim(), b.signPublic, b.boxPublic]);
      let patientId: string | undefined;
      if (b.role === 'patient') {
        patientId = id('pat');
        await t.query('INSERT INTO patient (patient_id, user_id) VALUES ($1,$2)', [patientId, userId]);
      } else {
        await t.query('INSERT INTO pharmacist (user_id, pharmacy_id) SELECT $1, pharmacy_id FROM pharmacy ORDER BY pharmacy_id LIMIT 1', [userId]);
      }
      return { token: await newSession(t, userId, clock()), userId, patientId };
    });
  });

  app.post<{ Body: { phone: string; code: string } }>('/auth/login', async (req) => {
    await checkOtp(db, req.body?.phone, req.body?.code, clock());
    const u = (await db.query<{ user_id: string }>('SELECT user_id FROM app_user WHERE phone=$1', [req.body.phone])).rows[0];
    if (!u) throw new HttpError(404, 'not_registered');
    return { token: await newSession(db, u.user_id, clock()), userId: u.user_id };
  });

  /** Practitioners register their device keys on first login (identity proofing is simulated: seeded as verified). */
  app.post<{ Body: { signPublic: string; boxPublic: string } }>('/me/keys', async (req) => {
    const u = requireUser(req);
    if (!req.body?.signPublic || !req.body?.boxPublic) throw new HttpError(400, 'missing_fields');
    // Keys are set once. Silent re-keying would make the user's past signatures and shared envelopes unusable;
    // device change goes through recovery / key rotation (P1).
    const r = await db.query("UPDATE app_user SET sign_public=$1, box_public=$2 WHERE user_id=$3 AND (sign_public='' OR (sign_public=$1 AND box_public=$2)) RETURNING 1",
      [req.body.signPublic, req.body.boxPublic, u.userId]);
    if (!r.rows.length) throw new HttpError(409, 'keys_already_registered');
    return { ok: true };
  });

  app.get('/me', async (req) => requireUser(req));
}
