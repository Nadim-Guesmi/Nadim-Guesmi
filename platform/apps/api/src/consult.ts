import type { Db } from './db';
import { registerModule } from './server';
import { requireUser, type User } from './auth';
import { appendAudit } from './audit';
import { getAppointment, type Appointment } from './booking';
import { earnConsultation } from './ledger';
import { HttpError, type Clock } from './util';

/**
 * Teleconsultation room (spec §7.3, §7.6). Media flows browser to browser over WebRTC (DTLS-SRTP), so the server
 * only relays connection setup. Chat messages arrive already sealed to each party's key: the server stores ciphertext.
 */
const KINDS = ['hello', 'offer', 'answer', 'ice', 'chat', 'bye'] as const;
type Kind = (typeof KINDS)[number];
const MAX_PAYLOAD = 64 * 1024;

export function iceServers() {
  const servers: { urls: string | string[]; username?: string; credential?: string }[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_URLS) servers.push({ urls: process.env.TURN_URLS.split(','), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  return servers;
}

async function room(db: Db, u: User, appointmentId: string): Promise<Appointment> {
  const a = await getAppointment(db, appointmentId);
  if (!a || (a.patientId !== u.patientId && a.practitionerId !== u.practitionerId)) throw new HttpError(404, 'not_found');
  if (a.status !== 'confirmed') throw new HttpError(409, 'not_confirmed');
  return a;
}

function checkPayload(kind: Kind, payload: unknown) {
  if (payload === null || typeof payload !== 'object') throw new HttpError(400, 'invalid_payload');
  if (JSON.stringify(payload).length > MAX_PAYLOAD) throw new HttpError(413, 'payload_too_large');
  if (kind === 'chat') {
    // Only sealed boxes: one for the other party, one for the sender's own history. Never plaintext.
    const keys = Object.keys(payload).sort().join(',');
    const p = payload as Record<string, unknown>;
    if (keys !== 'toPeer,toSelf' || typeof p.toPeer !== 'string' || typeof p.toSelf !== 'string' || !/^[A-Za-z0-9_\-+/=]+$/.test(p.toPeer + p.toSelf)) {
      throw new HttpError(400, 'chat_must_be_sealed');
    }
  }
}

registerModule((app, db, clock: Clock) => {
  app.post<{ Params: { id: string } }>('/consult/:id/join', async (req) => {
    const u = requireUser(req, 'patient', 'practitioner');
    const a = await room(db, u, req.params.id);
    if (a.consultState === 'ended') throw new HttpError(409, 'consult_ended');
    const now = clock();
    if (u.role === 'patient' && a.consultState === 'scheduled') {
      await db.query("UPDATE appointment SET consult_state='waiting', patient_joined_at=$2 WHERE appointment_id=$1 AND consult_state='scheduled'", [a.appointmentId, now]);
    }
    if (u.role === 'practitioner' && a.consultState !== 'in_call') {
      const r = await db.query("UPDATE appointment SET consult_state='in_call', started_at=COALESCE(started_at,$2) WHERE appointment_id=$1 AND consult_state IN ('scheduled','waiting') RETURNING 1", [a.appointmentId, now]);
      if (r.rows.length) await appendAudit(db, { actorId: u.userId, action: 'consult.start', patientId: a.patientId, resourceRef: a.appointmentId, decision: 'permit', purpose: 'treatment' }, now);
    }
    const peer = (await db.query<{ display_name: string; sign_public: string; box_public: string; user_id: string }>(
      u.role === 'patient'
        ? 'SELECT u.user_id, u.display_name, u.sign_public, u.box_public FROM practitioner p JOIN app_user u ON u.user_id=p.user_id WHERE p.practitioner_id=$1'
        : 'SELECT u.user_id, u.display_name, u.sign_public, u.box_public FROM patient p JOIN app_user u ON u.user_id=p.user_id WHERE p.patient_id=$1',
      [u.role === 'patient' ? a.practitionerId : a.patientId])).rows[0];
    const fresh = await getAppointment(db, a.appointmentId);
    return {
      appointment: fresh, role: u.role, me: u.userId,
      peer: { userId: peer.user_id, name: peer.display_name, signPublic: peer.sign_public, boxPublic: peer.box_public },
      iceServers: iceServers(),
    };
  });

  app.get<{ Params: { id: string }; Querystring: { after?: string } }>('/consult/:id/signals', async (req) => {
    const u = requireUser(req, 'patient', 'practitioner');
    const a = await room(db, u, req.params.id);
    const after = Number(req.query.after ?? 0) || 0;
    const { rows } = await db.query<{ seq: string; from_user: string; kind: Kind; payload: unknown; created_at: Date }>(
      'SELECT seq, from_user, kind, payload, created_at FROM consult_signal WHERE appointment_id=$1 AND seq > $2 ORDER BY seq LIMIT 200', [a.appointmentId, after]);
    return {
      state: a.consultState,
      signals: rows.map((r) => ({ seq: Number(r.seq), from: r.from_user, kind: r.kind, payload: r.payload, at: new Date(r.created_at).toISOString() })),
    };
  });

  app.post<{ Params: { id: string }; Body: { kind: Kind; payload: unknown } }>('/consult/:id/signals', async (req) => {
    const u = requireUser(req, 'patient', 'practitioner');
    const a = await room(db, u, req.params.id);
    if (a.consultState === 'ended') throw new HttpError(409, 'consult_ended');
    const kind = req.body?.kind;
    if (!KINDS.includes(kind)) throw new HttpError(400, 'invalid_kind');
    checkPayload(kind, req.body.payload);
    const r = (await db.query<{ seq: string }>(
      'INSERT INTO consult_signal (appointment_id, from_user, kind, payload, created_at) VALUES ($1,$2,$3,$4,$5) RETURNING seq',
      [a.appointmentId, u.userId, kind, JSON.stringify(req.body.payload), clock()])).rows[0];
    return { seq: Number(r.seq) };
  });

  /** The doctor closes the consultation. The fee moves from the patient's prepayment to the doctor (minus commission). */
  app.post<{ Params: { id: string } }>('/consult/:id/end', async (req) => {
    const u = requireUser(req, 'practitioner');
    const a = await room(db, u, req.params.id);
    if (a.consultState === 'ended') return { state: 'ended' };
    const now = clock();
    await db.tx(async (t) => {
      const r = await t.query("UPDATE appointment SET consult_state='ended', ended_at=$2, started_at=COALESCE(started_at,$2) WHERE appointment_id=$1 AND consult_state<>'ended' RETURNING 1", [a.appointmentId, now]);
      if (!r.rows.length) return;
      await t.query("INSERT INTO consult_signal (appointment_id, from_user, kind, payload, created_at) VALUES ($1,$2,'bye','{}',$3)", [a.appointmentId, u.userId, now]);
      await earnConsultation(t, a.appointmentId);
    });
    await appendAudit(db, { actorId: u.userId, action: 'consult.end', patientId: a.patientId, resourceRef: a.appointmentId, decision: 'permit', purpose: 'treatment' }, now);
    return { state: 'ended' };
  });
});
