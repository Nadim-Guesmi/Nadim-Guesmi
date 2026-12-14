import type { Db } from './db';
import { HttpError, id } from './util';
import { getAppointment } from './booking';

export type JournalLine = { account: string; debit?: number; credit?: number };
export const COMMISSION_BPS = 1000; // 10 %

/** Posts a balanced double-entry journal. Idempotent by `ref`: returns false if that ref was already posted. */
export async function postJournal(db: Db, j: { ref: string; lines: JournalLine[] }): Promise<boolean> {
  const dr = j.lines.reduce((s, l) => s + (l.debit ?? 0), 0);
  const cr = j.lines.reduce((s, l) => s + (l.credit ?? 0), 0);
  if (dr !== cr || dr <= 0 || j.lines.some((l) => !Number.isInteger(l.debit ?? 0) || !Number.isInteger(l.credit ?? 0))) {
    throw new Error(`unbalanced journal ${j.ref}: debit ${dr} credit ${cr}`);
  }
  return db.tx(async (t) => {
    const entryId = id('jrn');
    const ins = await t.query('INSERT INTO ledger_entry (entry_id, ref) VALUES ($1,$2) ON CONFLICT (ref) DO NOTHING RETURNING entry_id', [entryId, j.ref]);
    if (!ins.rows.length) return false;
    for (const l of j.lines) await t.query('INSERT INTO ledger_line (entry_id, account, debit, credit) VALUES ($1,$2,$3,$4)', [entryId, l.account, l.debit ?? 0, l.credit ?? 0]);
    return true;
  });
}

/** Debit minus credit, in millimes (liabilities and revenue are therefore negative). */
export async function balance(db: Db, account: string): Promise<number> {
  const r = (await db.query<{ b: string | null }>('SELECT SUM(debit - credit) AS b FROM ledger_line WHERE account=$1', [account])).rows[0];
  return Number(r?.b ?? 0);
}

/** Moves a delivered consultation from the patient's prepayment to the doctor's payable and the platform commission. */
export async function earnConsultation(db: Db, appointmentId: string): Promise<boolean> {
  const a = await getAppointment(db, appointmentId);
  if (!a || a.status !== 'confirmed') throw new HttpError(409, 'not_confirmed');
  if (a.feeMillimes === 0) return false;
  const commission = Math.round((a.feeMillimes * COMMISSION_BPS) / 10_000);
  return postJournal(db, {
    ref: `earn:${appointmentId}`,
    lines: [
      { account: `patient_prepaid:${a.patientId}`, debit: a.feeMillimes },
      { account: `practitioner_payable:${a.practitionerId}`, credit: a.feeMillimes - commission },
      { account: 'platform_revenue:commission', credit: commission },
    ],
  });
}
