import type { Db } from './db';
import { registerModule } from './server';
import { requireUser } from './auth';
import { HttpError, id, type Clock } from './util';

export const HOLD_MS = 10 * 60_000;

export type Appointment = {
  appointmentId: string; slotId: string; patientId: string; practitionerId: string; practitionerName: string;
  feeMillimes: number; status: 'held' | 'confirmed' | 'cancelled' | 'expired'; holdExpiresAt: string | null; startsAt: string;
  minutes: number; consultState: ConsultState; orgName: string; specialties: string[];
};
export type ConsultState = 'scheduled' | 'waiting' | 'in_call' | 'ended';
/** A paid consultation can be cancelled with a full refund until 24 hours before it starts. */
export const FREE_CANCEL_MS = 24 * 3600_000;

export async function getAppointment(db: Db, appointmentId: string): Promise<Appointment | undefined> {
  const r = (await db.query<Record<string, unknown>>(
    `SELECT a.*, s.starts_at, s.minutes, p.display_name, p.specialties, o.name AS org_name FROM appointment a JOIN slot s ON s.slot_id=a.slot_id
     JOIN practitioner p ON p.practitioner_id=a.practitioner_id JOIN practitioner_role r ON r.role_id=s.role_id
     JOIN organization o ON o.org_id=r.org_id WHERE a.appointment_id=$1`, [appointmentId])).rows[0];
  if (!r) return undefined;
  return {
    appointmentId: r.appointment_id as string, slotId: r.slot_id as string, patientId: r.patient_id as string,
    practitionerId: r.practitioner_id as string, practitionerName: r.display_name as string, feeMillimes: Number(r.fee_millimes),
    status: r.status as Appointment['status'], holdExpiresAt: r.hold_expires_at ? new Date(r.hold_expires_at as string).toISOString() : null,
    startsAt: new Date(r.starts_at as string).toISOString(), minutes: Number(r.minutes),
    consultState: (r.consult_state as ConsultState) ?? 'scheduled', orgName: r.org_name as string, specialties: r.specialties as string[],
  };
}

export async function releaseExpiredHolds(db: Db, now: Date): Promise<void> {
  await db.tx(async (t) => {
    await t.query("UPDATE appointment SET status='expired' WHERE status='held' AND hold_expires_at < $1", [now]);
    await t.query("UPDATE slot SET status='open', held_by=NULL, hold_expires_at=NULL WHERE status='held' AND hold_expires_at < $1", [now]);
  });
}

/** Confirms a held booking. Returns false when the hold is gone (expired or taken), so the caller must refund. */
export async function confirmBooking(db: Db, appointmentId: string, now: Date): Promise<boolean> {
  return db.tx(async (t) => {
    const a = (await t.query<{ slot_id: string }>(
      "UPDATE appointment SET status='confirmed' WHERE appointment_id=$1 AND status='held' AND hold_expires_at >= $2 RETURNING slot_id",
      [appointmentId, now])).rows[0];
    if (!a) return false;
    await t.query("UPDATE slot SET status='booked', hold_expires_at=NULL WHERE slot_id=$1 AND held_by=$2", [a.slot_id, appointmentId]);
    return true;
  });
}

registerModule((app, db, clock: Clock) => {
  app.post<{ Body: { slotId: string } }>('/bookings/hold', async (req) => {
    const u = requireUser(req, 'patient');
    const now = clock();
    await releaseExpiredHolds(db, now);
    const appointmentId = id('apt');
    const expires = new Date(now.getTime() + HOLD_MS);
    return db.tx(async (t) => {
      const s = (await t.query<{ role_id: string }>(
        `UPDATE slot SET status='held', held_by=$2, hold_expires_at=$3
         WHERE slot_id=$1 AND starts_at > $4 AND (status='open' OR (status='held' AND hold_expires_at < $4)) RETURNING role_id`,
        [req.body?.slotId, appointmentId, expires, now])).rows[0];
      if (!s) throw new HttpError(409, 'slot_taken', 'This time was just taken. Please choose another.');
      const r = (await t.query<{ practitioner_id: string; fee_millimes: number }>('SELECT practitioner_id, fee_millimes FROM practitioner_role WHERE role_id=$1', [s.role_id])).rows[0];
      await t.query('INSERT INTO appointment (appointment_id, slot_id, patient_id, practitioner_id, fee_millimes, status, hold_expires_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [appointmentId, req.body.slotId, u.patientId, r.practitioner_id, r.fee_millimes, 'held', expires, now]);
      let status: Appointment['status'] = 'held';
      if (Number(r.fee_millimes) === 0) {
        if (!(await confirmBooking(t, appointmentId, now))) throw new HttpError(409, 'slot_taken');
        status = 'confirmed';
      }
      return { appointmentId, status, feeMillimes: Number(r.fee_millimes), holdExpiresAt: status === 'held' ? expires.toISOString() : null };
    });
  });

  app.get<{ Params: { id: string } }>('/bookings/:id', async (req) => {
    const u = requireUser(req);
    await releaseExpiredHolds(db, clock());
    const a = await getAppointment(db, req.params.id);
    if (!a || (a.patientId !== u.patientId && a.practitionerId !== u.practitionerId)) throw new HttpError(404, 'not_found');
    return a;
  });

  app.get('/bookings', async (req) => {
    const u = requireUser(req, 'patient', 'practitioner');
    const col = u.role === 'patient' ? 'a.patient_id' : 'a.practitioner_id';
    const { rows } = await db.query<{ appointment_id: string }>(
      `SELECT a.appointment_id FROM appointment a JOIN slot s ON s.slot_id=a.slot_id WHERE ${col}=$1 AND a.status IN ('held','confirmed') ORDER BY s.starts_at`,
      [u.patientId ?? u.practitionerId]);
    const list = await Promise.all(rows.map((r) => getAppointment(db, r.appointment_id)));
    if (u.role !== 'practitioner') return list;
    // Doctors see the patient's display name for their schedule; never clinical data.
    const names = await db.query<{ patient_id: string; display_name: string }>(
      'SELECT p.patient_id, u.display_name FROM patient p JOIN app_user u ON u.user_id=p.user_id WHERE p.patient_id = ANY($1)', [list.map((a) => a!.patientId)]);
    const byId = new Map(names.rows.map((n) => [n.patient_id, n.display_name]));
    return list.map((a) => ({ ...a, patientName: byId.get(a!.patientId) }));
  });

  app.post<{ Params: { id: string } }>('/bookings/:id/cancel', async (req) => {
    const u = requireUser(req, 'patient');
    const a = await getAppointment(db, req.params.id);
    if (!a || a.patientId !== u.patientId) throw new HttpError(404, 'not_found');
    if (a.status === 'cancelled' || a.status === 'expired') return { status: a.status };
    if (a.consultState !== 'scheduled') throw new HttpError(409, 'consult_started');
    if (a.status === 'confirmed' && a.feeMillimes > 0) {
      // Paid: full refund until 24 h before (spec §8.7). Later, the fee is kept and the patient is told why.
      if (new Date(a.startsAt).getTime() - clock().getTime() < FREE_CANCEL_MS) throw new HttpError(409, 'too_late_to_refund');
      await app.cancelPaidBooking(a.appointmentId);
      return { status: 'cancelled', refundedMillimes: a.feeMillimes };
    }
    await db.tx(async (t) => {
      await t.query("UPDATE appointment SET status='cancelled' WHERE appointment_id=$1", [a.appointmentId]);
      await t.query("UPDATE slot SET status='open', held_by=NULL, hold_expires_at=NULL WHERE slot_id=$1 AND held_by=$2", [a.slotId, a.appointmentId]);
    });
    return { status: 'cancelled' };
  });
});
