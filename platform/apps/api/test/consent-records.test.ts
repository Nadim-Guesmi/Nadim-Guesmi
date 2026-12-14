import { describe, expect, it } from 'vitest';
import {
  buildGrant, signGrant, signRevocation, fingerprint, newSymmetricKey, encryptEntry, decryptEntry, wrapCategoryKeyFor,
  openCategoryKey, signEntry, storageLabel, generateIdentity, type Category, type ConsentGrant,
} from '@edoctour/crypto';
import { makeApp, register, loginDoctor, auth } from './helpers';

const DAY = 86_400_000;
const HADDAD = '+21650000006'; // public sector, fee 0: booking confirms without payment

async function setup() {
  const ctx = await makeApp({ seed: true });
  const pat = await register(ctx.app, 'patient', '+21620003001', 'Amira Sample');
  const doc = await loginDoctor(ctx.app, HADDAD);
  const slots = (await ctx.app.inject({ method: 'GET', url: `/practitioners/${doc.practitionerId}/slots` })).json();
  const hold = (await ctx.app.inject({ method: 'POST', url: '/bookings/hold', headers: auth(pat.token), payload: { slotId: slots[0].slotId } })).json();
  const pid = pat.patientId!;
  const cks: Partial<Record<Category, string>> = {};
  const ck = (c: Category) => (cks[c] ??= newSymmetricKey());

  /** Patient writes an entry into their own record, encrypted under the category key. */
  async function patientEntry(category: Category, payload: object, entryId = `ent_${category}_${Math.random().toString(36).slice(2, 8)}`) {
    const enc = encryptEntry(payload, { entryId, version: 1, patientId: pid, category }, ck(category));
    const label = storageLabel(category);
    const authorSig = signEntry({ entryId, version: 1, patientId: pid, label, ciphertext: enc.ciphertext, nonce: enc.nonce }, pat.keys);
    const r = await ctx.app.inject({
      method: 'POST', url: `/patients/${pid}/entries`, headers: auth(pat.token),
      payload: { entryId, version: 1, category: label, resourceType: 'Observation', effectiveDate: '2026-12-01', ciphertext: enc.ciphertext, nonce: enc.nonce, wrappedDek: enc.wrappedDek, keyEpoch: 1, authorSig },
    });
    expect(r.statusCode, r.body).toBe(200);
    return entryId;
  }

  /** Patient signs a grant to the doctor and wraps the category keys to the doctor's box key. */
  async function grant(categories: Category[], o: { sensitiveOptIn?: Category[]; forge?: boolean } = {}) {
    const unsigned = buildGrant({
      patient: { id: pid, pikFpr: fingerprint(pat.keys.signPublic) },
      grantee: { kind: 'practitioner', id: doc.practitionerId, dikFpr: fingerprint(doc.keys.signPublic) },
      categories, permissions: ['read', 'append'], purpose: 'treatment', now: ctx.clock.now, sensitiveOptIn: o.sensitiveOptIn, appointmentId: hold.appointmentId,
    });
    const g: ConsentGrant = signGrant(unsigned, o.forge ? generateIdentity() : pat.keys);
    const envelopes = g.scope.categories.map((c) => ({ keyRef: `ck:${pid}:${c}:1`, recipientId: doc.practitionerId, recipientKeyFpr: fingerprint(doc.keys.signPublic), wrappedKey: wrapCategoryKeyFor(ck(c), doc.keys.boxPublic) }));
    return ctx.app.inject({ method: 'POST', url: '/consent/grants', headers: auth(pat.token), payload: { grant: g, envelopes } });
  }
  const read = (category: Category | 'SENSITIVE') => ctx.app.inject({ method: 'GET', url: `/patients/${pid}/entries?category=${category}`, headers: auth(doc.token) });
  const denies = async () => (await ctx.db.query("SELECT count(*)::int AS n FROM audit_event WHERE decision='deny' AND actor_id=$1", [doc.userId])).rows[0].n as number;
  return { ...ctx, pat, doc, pid, hold, ck, patientEntry, grant, read, denies };
}

describe('consent, envelopes, encrypted records, policy', () => {
  it('doctor without grant gets 403 and a deny audit row', async () => {
    const s = await setup();
    await s.patientEntry('LAB', { test: 'HbA1c', value: 6.1 });
    const r = await s.read('LAB');
    expect(r.statusCode).toBe(403);
    expect(await s.denies()).toBe(1);
  });

  it('LAB-only grant: LAB readable, NOTE is 403', async () => {
    const s = await setup();
    const entryId = await s.patientEntry('LAB', { test: 'HbA1c', value: 6.1 });
    await s.patientEntry('NOTE', { text: 'private note' });
    expect((await s.grant(['LAB'])).statusCode).toBe(200);
    const r = await s.read('LAB');
    expect(r.statusCode).toBe(200);
    const [e] = r.json().entries;
    // Doctor decrypts client-side with the category key from their envelope.
    const envs = (await s.app.inject({ method: 'GET', url: `/patients/${s.pid}/keys/envelopes?recipient=me`, headers: auth(s.doc.token) })).json();
    const env = envs.find((x: { keyRef: string }) => x.keyRef === `ck:${s.pid}:LAB:1`);
    const ck = openCategoryKey(env.wrappedKey, s.doc.keys);
    expect(decryptEntry(e, { entryId, version: 1, patientId: s.pid, category: 'LAB' }, ck)).toEqual({ test: 'HbA1c', value: 6.1 });
    expect((await s.read('NOTE')).statusCode).toBe(403);
    expect(envs.some((x: { keyRef: string }) => x.keyRef.includes(':NOTE:'))).toBe(false);
  });

  it('revoked grant: next read is 403', async () => {
    const s = await setup();
    await s.patientEntry('LAB', { v: 1 });
    const g = (await s.grant(['LAB'])).json();
    expect((await s.read('LAB')).statusCode).toBe(200);
    const rev = signRevocation(g.grantId, s.clock.now, s.pat.keys);
    const rr = await s.app.inject({ method: 'POST', url: `/consent/grants/${g.grantId}/revoke`, headers: auth(s.pat.token), payload: { revocation: rev.doc, sig: rev.sig } });
    expect(rr.statusCode).toBe(200);
    expect((await s.read('LAB')).statusCode).toBe(403);
    const envs = (await s.app.inject({ method: 'GET', url: `/patients/${s.pid}/keys/envelopes?recipient=me`, headers: auth(s.doc.token) })).json();
    expect(envs).toEqual([]);
  });

  it('revocation signed by someone else is rejected', async () => {
    const s = await setup();
    const g = (await s.grant(['LAB'])).json();
    const rev = signRevocation(g.grantId, s.clock.now, generateIdentity());
    const rr = await s.app.inject({ method: 'POST', url: `/consent/grants/${g.grantId}/revoke`, headers: auth(s.pat.token), payload: { revocation: rev.doc, sig: rev.sig } });
    expect(rr.statusCode).toBe(400);
  });

  it('expired grant: read is 403 after advancing the clock past expiry', async () => {
    const s = await setup();
    await s.patientEntry('LAB', { v: 1 });
    await s.grant(['LAB']);
    s.clock.advance(91 * DAY);
    const again = await loginDoctor(s.app, HADDAD, s.doc.keys); // the 12 h session expired too
    const r = await s.app.inject({ method: 'GET', url: `/patients/${s.pid}/entries?category=LAB`, headers: auth(again.token) });
    expect(r.statusCode).toBe(403);
    expect(r.json().message).toBe('no_active_grant');
  });

  it('grant with forged signature is rejected 400', async () => {
    const s = await setup();
    const r = await s.grant(['LAB'], { forge: true });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe('bad_signature');
  });

  it('server never stores plaintext', async () => {
    const s = await setup();
    await s.patientEntry('MED', { drug: 'Bisoprolol', dose: '5 mg', note: 'Bisoprolol daily' });
    await s.grant(['MED']);
    await s.read('MED');
    const tables = (await s.db.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname='public'")).rows;
    for (const { tablename } of tables) {
      const rows = (await s.db.query<{ t: string }>(`SELECT t::text AS t FROM ${tablename} t`)).rows;
      for (const r of rows) expect(r.t, tablename).not.toMatch(/bisoprolol/i);
    }
  });

  it('MH entry is stored with label SENSITIVE', async () => {
    const s = await setup();
    const entryId = await s.patientEntry('MH', { mood: 'low' });
    const row = (await s.db.query<{ category_label: string }>('SELECT category_label FROM record_entry WHERE entry_id=$1', [entryId])).rows[0];
    expect(row.category_label).toBe('SENSITIVE');
    // a grant without the sensitive opt-in does not open SENSITIVE
    await s.grant(['MH', 'LAB']);
    expect((await s.read('SENSITIVE')).statusCode).toBe(403);
  });

  it('a raw MH label is refused: the server only accepts the SENSITIVE label', async () => {
    const s = await setup();
    const r = await s.app.inject({ method: 'POST', url: `/patients/${s.pid}/entries`, headers: auth(s.pat.token), payload: { entryId: 'ent_x', version: 1, category: 'MH', resourceType: 'Observation', effectiveDate: '2026-12-01', ciphertext: 'x', nonce: 'x', wrappedDek: 'x', keyEpoch: 1, authorSig: 'x' } });
    expect(r.statusCode).toBe(400);
  });

  it('entry with a bad author signature is rejected', async () => {
    const s = await setup();
    const enc = encryptEntry({ a: 1 }, { entryId: 'ent_b', version: 1, patientId: s.pid, category: 'GEN' }, s.ck('GEN'));
    const r = await s.app.inject({ method: 'POST', url: `/patients/${s.pid}/entries`, headers: auth(s.pat.token), payload: { entryId: 'ent_b', version: 1, category: 'GEN', resourceType: 'Observation', effectiveDate: '2026-12-01', ...enc, keyEpoch: 1, authorSig: signEntry({ entryId: 'ent_b', version: 1, patientId: s.pid, label: 'GEN', ciphertext: 'other', nonce: enc.nonce }, s.pat.keys) } });
    expect(r.statusCode).toBe(400);
  });

  it('doctor with append grant can add a new version; versions are append-only', async () => {
    const s = await setup();
    await s.grant(['LAB']);
    const ck = s.ck('LAB');
    const entryId = 'ent_doc_lab1';
    const e1 = encryptEntry({ v: 1 }, { entryId, version: 1, patientId: s.pid, category: 'LAB' }, ck);
    expect((await s.app.inject({ method: 'POST', url: `/patients/${s.pid}/entries`, headers: auth(s.doc.token), payload: { entryId, version: 1, category: 'LAB', resourceType: 'Observation', effectiveDate: '2026-12-01', ...e1, keyEpoch: 1, authorSig: signEntry({ entryId, version: 1, patientId: s.pid, label: 'LAB', ciphertext: e1.ciphertext, nonce: e1.nonce }, s.doc.keys) } })).statusCode).toBe(200);
    const enc = encryptEntry({ v: 2 }, { entryId, version: 2, patientId: s.pid, category: 'LAB' }, ck);
    const body = { entryId, version: 2, category: 'LAB', resourceType: 'Observation', effectiveDate: '2026-12-01', ...enc, keyEpoch: 1, authorSig: signEntry({ entryId, version: 2, patientId: s.pid, label: 'LAB', ciphertext: enc.ciphertext, nonce: enc.nonce }, s.doc.keys) };
    expect((await s.app.inject({ method: 'POST', url: `/patients/${s.pid}/entries`, headers: auth(s.doc.token), payload: body })).statusCode).toBe(200);
    expect((await s.app.inject({ method: 'POST', url: `/patients/${s.pid}/entries`, headers: auth(s.doc.token), payload: body })).statusCode).toBe(409);
    const e = (await s.read('LAB')).json().entries[0];
    expect(e.version).toBe(2);
    expect(e.authorKind).toBe('practitioner');
    await expect(s.db.query('UPDATE entry_version SET ciphertext=$1', ['x'])).rejects.toThrow(/append-only/);
  });

  it('consent request appears in the patient inbox and is marked granted', async () => {
    const s = await setup();
    const req = await s.app.inject({ method: 'POST', url: '/consent/requests', headers: auth(s.doc.token), payload: { patientId: s.pid, categories: ['LAB', 'MED'], purpose: 'treatment', appointmentId: s.hold.appointmentId } });
    expect(req.statusCode, req.body).toBe(200);
    const inbox = (await s.app.inject({ method: 'GET', url: '/consent/requests?mine=1', headers: auth(s.pat.token) })).json();
    expect(inbox).toHaveLength(1);
    expect(inbox[0].practitionerName).toMatch(/Haddad/);
    expect(inbox[0].doctorKeys.boxPublic).toBe(s.doc.keys.boxPublic);
    // a doctor with no appointment with this patient cannot ask
    const other = await loginDoctor(s.app, '+21650000003');
    expect((await s.app.inject({ method: 'POST', url: '/consent/requests', headers: auth(other.token), payload: { patientId: s.pid, categories: ['LAB'], purpose: 'treatment' } })).statusCode).toBe(403);
  });

  it('patient access log lists the doctor\'s read with grant id', async () => {
    const s = await setup();
    await s.patientEntry('LAB', { v: 1 });
    const g = (await s.grant(['LAB'])).json();
    await s.read('LAB');
    const log = (await s.app.inject({ method: 'GET', url: `/patients/${s.pid}/access-log`, headers: auth(s.pat.token) })).json();
    const row = log.find((x: { action: string; decision: string }) => x.action === 'record.read' && x.decision === 'permit');
    expect(row.who).toMatch(/Haddad/);
    expect(row.grantId).toBe(g.grantId);
    expect((await s.app.inject({ method: 'GET', url: `/patients/${s.pid}/access-log`, headers: auth(s.doc.token) })).statusCode).toBe(403);
  });

  it('a grantee cannot write a new version of an entry someone else wrote', async () => {
    const s = await setup();
    const entryId = await s.patientEntry('LAB', { allergy: 'none' });
    await s.grant(['LAB']);
    const enc = encryptEntry({ replaced: true }, { entryId, version: 2, patientId: s.pid, category: 'LAB' }, s.ck('LAB'));
    const body = { entryId, version: 2, category: 'LAB', resourceType: 'Observation', effectiveDate: '2026-12-01', ...enc, keyEpoch: 1, authorSig: signEntry({ entryId, version: 2, patientId: s.pid, label: 'LAB', ciphertext: enc.ciphertext, nonce: enc.nonce }, s.doc.keys) };
    const r = await s.app.inject({ method: 'POST', url: `/patients/${s.pid}/entries`, headers: auth(s.doc.token), payload: body });
    expect(r.statusCode).toBe(403);
    expect(r.json().error).toBe('not_author');
  });
});
