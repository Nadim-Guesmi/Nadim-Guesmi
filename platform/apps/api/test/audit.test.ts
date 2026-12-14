import { describe, expect, it } from 'vitest';
import { makeApp } from './helpers';
import { appendAudit, verifyAuditChain } from '../src/audit';

describe('audit', () => {
  it('audit chain verifies; tampering a row breaks verification', async () => {
    const { db } = await makeApp();
    for (const a of ['read', 'grant', 'read']) await appendAudit(db, { actorId: 'u1', action: a, patientId: 'p1', decision: 'permit' }, new Date());
    expect(await verifyAuditChain(db)).toBe(true);
    await db.query('ALTER TABLE audit_event DISABLE TRIGGER audit_append_only');
    await db.query("UPDATE audit_event SET action='export' WHERE seq=2");
    expect(await verifyAuditChain(db)).toBe(false);
  });
  it('UPDATE on audit_event is rejected by the database', async () => {
    const { db } = await makeApp();
    await appendAudit(db, { actorId: 'u1', action: 'read', decision: 'deny' }, new Date());
    await expect(db.query("UPDATE audit_event SET decision='permit'")).rejects.toThrow(/append-only/);
  });
});
