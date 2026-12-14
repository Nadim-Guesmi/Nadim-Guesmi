import type { Db } from './db';
import { registerModule } from './server';
import type { Clock } from './util';
import { ensureSlots } from './slots';

export type DirectoryEntry = {
  practitionerId: string; displayName: string; specialties: string[]; orgName: string; sector: 'public' | 'private';
  governorate: string; feeMillimes: number; teleconsult: boolean; nextSlot: { slotId: string; startsAt: string } | null;
};

export async function searchDirectory(db: Db, now: Date, f: { specialty?: string; governorate?: string; sector?: string; q?: string }): Promise<DirectoryEntry[]> {
  const where: string[] = ["p.verification='verified'"];
  const params: unknown[] = [now];
  if (f.specialty) { params.push(f.specialty); where.push(`$${params.length} = ANY(p.specialties)`); }
  if (f.governorate) { params.push(f.governorate); where.push(`o.governorate = $${params.length}`); }
  if (f.sector) { params.push(f.sector); where.push(`o.sector = $${params.length}`); }
  if (f.q) { params.push(`%${f.q.toLowerCase()}%`); where.push(`(lower(p.display_name) LIKE $${params.length} OR lower(o.name) LIKE $${params.length})`); }
  const { rows } = await db.query<Record<string, unknown>>(
    `SELECT p.practitioner_id, p.display_name, p.specialties, o.name AS org_name, o.sector, o.governorate, r.fee_millimes, r.teleconsult,
       (SELECT s.slot_id FROM slot s WHERE s.role_id=r.role_id AND s.starts_at > $1
          AND (s.status='open' OR (s.status='held' AND s.hold_expires_at < $1)) ORDER BY s.starts_at LIMIT 1) AS next_slot_id,
       (SELECT s.starts_at FROM slot s WHERE s.role_id=r.role_id AND s.starts_at > $1
          AND (s.status='open' OR (s.status='held' AND s.hold_expires_at < $1)) ORDER BY s.starts_at LIMIT 1) AS next_slot_at
     FROM practitioner p JOIN practitioner_role r ON r.practitioner_id=p.practitioner_id JOIN organization o ON o.org_id=r.org_id
     WHERE ${where.join(' AND ')} ORDER BY p.display_name`, params);
  return rows.map((r) => ({
    practitionerId: r.practitioner_id as string, displayName: r.display_name as string, specialties: r.specialties as string[],
    orgName: r.org_name as string, sector: r.sector as 'public' | 'private', governorate: r.governorate as string,
    feeMillimes: Number(r.fee_millimes), teleconsult: Boolean(r.teleconsult),
    nextSlot: r.next_slot_id ? { slotId: r.next_slot_id as string, startsAt: new Date(r.next_slot_at as string).toISOString() } : null,
  }));
}

registerModule((app, db, clock: Clock) => {
  app.get<{ Querystring: { specialty?: string; governorate?: string; sector?: string; q?: string } }>('/directory', async (req) => {
    await ensureSlots(db, clock());
    return searchDirectory(db, clock(), req.query ?? {});
  });

  app.get<{ Params: { id: string }; Querystring: { from?: string; to?: string } }>('/practitioners/:id/slots', async (req) => {
    const from = req.query.from ? new Date(req.query.from) : clock();
    const to = req.query.to ? new Date(req.query.to) : new Date(from.getTime() + 7 * 86_400_000);
    const now = clock();
    await ensureSlots(db, now);
    const { rows } = await db.query<{ slot_id: string; starts_at: string; minutes: number }>(
      `SELECT s.slot_id, s.starts_at, s.minutes FROM slot s JOIN practitioner_role r ON r.role_id=s.role_id
       WHERE r.practitioner_id=$1 AND s.starts_at >= $2 AND s.starts_at < $3 AND s.starts_at > $4
         AND (s.status='open' OR (s.status='held' AND s.hold_expires_at < $4)) ORDER BY s.starts_at`, [req.params.id, from, to, now]);
    return rows.map((r) => ({ slotId: r.slot_id, startsAt: new Date(r.starts_at).toISOString(), minutes: r.minutes }));
  });
});
