import { canonicalJson } from '@edoctour/crypto';
import type { Db } from './db';
import { sha256 } from './util';

export type AuditEvent = {
  actorId: string; action: string; patientId?: string; resourceRef?: string;
  decision: 'permit' | 'deny'; grantId?: string; purpose?: string;
};

const GENESIS = '0'.repeat(64);
const body = (seq: number, ts: string, e: AuditEvent) => canonicalJson({ seq, ts, ...e });

/** Appends one event to the hash-chained, append-only audit log. */
export async function appendAudit(db: Db, e: AuditEvent, now: Date): Promise<void> {
  await db.tx(async (t) => {
    await t.query('SELECT pg_advisory_xact_lock(4242)');
    const last = (await t.query<{ seq: string; event_hash: string }>('SELECT seq, event_hash FROM audit_event ORDER BY seq DESC LIMIT 1')).rows[0];
    const seq = last ? Number(last.seq) + 1 : 1;
    const prev = last?.event_hash ?? GENESIS;
    const ts = now.toISOString();
    const hash = sha256(prev + body(seq, ts, e));
    await t.query(
      `INSERT INTO audit_event (seq, ts, actor_id, action, patient_id, resource_ref, decision, grant_id, purpose, prev_hash, event_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [seq, ts, e.actorId, e.action, e.patientId ?? null, e.resourceRef ?? null, e.decision, e.grantId ?? null, e.purpose ?? null, prev, hash],
    );
  });
}

type Row = { seq: string; ts: Date | string; actor_id: string; action: string; patient_id: string | null; resource_ref: string | null; decision: 'permit' | 'deny'; grant_id: string | null; purpose: string | null; prev_hash: string; event_hash: string };

export async function verifyAuditChain(db: Db): Promise<boolean> {
  const { rows } = await db.query<Row>('SELECT * FROM audit_event ORDER BY seq');
  let prev = GENESIS;
  for (const r of rows) {
    const e: AuditEvent = {
      actorId: r.actor_id, action: r.action, decision: r.decision,
      patientId: r.patient_id ?? undefined, resourceRef: r.resource_ref ?? undefined, grantId: r.grant_id ?? undefined, purpose: r.purpose ?? undefined,
    };
    const ts = new Date(r.ts).toISOString();
    if (r.prev_hash !== prev || sha256(prev + body(Number(r.seq), ts, e)) !== r.event_hash) return false;
    prev = r.event_hash;
  }
  return true;
}
