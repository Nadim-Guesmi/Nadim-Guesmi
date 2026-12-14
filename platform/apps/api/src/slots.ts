import type { Db } from './db';

/** Consultation hours, Africa/Tunis local time (UTC+1 all year, no DST). Sunday is closed. */
const TUNIS_OFFSET_MIN = 60;
const DAY_MS = 86_400_000;
export const HORIZON_DAYS = 14;
export const SLOT_MINUTES = 30;
/** Start times in minutes after local midnight: 09:00–12:30 and 14:00–17:00. */
export const DAILY_STARTS = [
  ...Array.from({ length: 8 }, (_, i) => 9 * 60 + i * SLOT_MINUTES),
  ...Array.from({ length: 6 }, (_, i) => 14 * 60 + i * SLOT_MINUTES),
];

const lastRun = new WeakMap<Db, number>();
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/**
 * Keeps every practitioner's calendar open for the next 14 days. Idempotent: slot ids are derived from the role,
 * the local date and the start time, so re-running inserts only the missing days.
 */
export async function ensureSlots(db: Db, now: Date, opts: { force?: boolean; roleId?: string } = {}): Promise<void> {
  if (!opts.force && !opts.roleId && (lastRun.get(db) ?? 0) > now.getTime() - 10 * 60_000) return;
  const roles = opts.roleId ? [{ role_id: opts.roleId }] : (await db.query<{ role_id: string }>('SELECT role_id FROM practitioner_role')).rows;
  const localNow = new Date(now.getTime() + TUNIS_OFFSET_MIN * 60_000);
  const day0 = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate());
  for (const { role_id } of roles) {
    const values: unknown[] = [];
    const rows: string[] = [];
    for (let d = 0; d < HORIZON_DAYS; d++) {
      const local = new Date(day0 + d * DAY_MS);
      if (local.getUTCDay() === 0) continue;
      const ymd = `${local.getUTCFullYear()}${pad(local.getUTCMonth() + 1)}${pad(local.getUTCDate())}`;
      for (const m of DAILY_STARTS) {
        const startsAt = new Date(local.getTime() + (m - TUNIS_OFFSET_MIN) * 60_000);
        if (startsAt <= now) continue;
        values.push(`slt_${role_id.slice(4)}_${ymd}_${pad(Math.floor(m / 60))}${pad(m % 60)}`, role_id, startsAt);
        rows.push(`($${values.length - 2},$${values.length - 1},$${values.length},${SLOT_MINUTES})`);
      }
    }
    if (rows.length) await db.query(`INSERT INTO slot (slot_id, role_id, starts_at, minutes) VALUES ${rows.join(',')} ON CONFLICT (slot_id) DO NOTHING`, values);
  }
  if (!opts.roleId) lastRun.set(db, now.getTime());
}
