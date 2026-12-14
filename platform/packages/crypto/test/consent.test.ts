import { beforeAll, describe, expect, it } from 'vitest';
import { ready, generateIdentity, fingerprint, buildGrant, signGrant, verifyGrant } from '../src/index';

beforeAll(ready);
const now = new Date('2026-12-14T09:00:00+01:00');
const base = (p = generateIdentity(), d = generateIdentity()) => ({
  patient: { id: 'pat_1', pikFpr: fingerprint(p.signPublic) },
  grantee: { kind: 'practitioner' as const, id: 'prc_1', dikFpr: fingerprint(d.signPublic), specialty: 'cardiology' },
  categories: ['GEN', 'LAB', 'MH'] as const,
  permissions: ['read', 'append'] as const,
  purpose: 'treatment' as const,
  now,
});

describe('consent', () => {
  it('buildGrant never pre-selects MH/SRH and sets 90-day expiry for treatment', () => {
    const g = buildGrant({ ...base(), categories: [...base().categories] , permissions: [...base().permissions] });
    expect(g.scope.categories).toEqual(['GEN', 'LAB']);
    expect(new Date(g.expires_at).getTime() - now.getTime()).toBe(90 * 86400_000);
  });
  it('buildGrant keeps MH only when the patient opts in explicitly', () => {
    const g = buildGrant({ ...base(), categories: ['GEN', 'MH'], permissions: ['read'], sensitiveOptIn: ['MH'] });
    expect(g.scope.categories).toEqual(['GEN', 'MH']);
  });
  it('teleconsultation grant expires 7 days after the encounter', () => {
    const at = new Date('2026-12-20T10:00:00+01:00');
    const g = buildGrant({ ...base(), categories: ['GEN'], permissions: ['read'], encounterAt: at });
    expect(new Date(g.expires_at).getTime() - at.getTime()).toBe(7 * 86400_000);
  });
  it('signGrant/verifyGrant; changing scope breaks the signature', () => {
    const p = generateIdentity();
    const g = signGrant(buildGrant({ ...base(p), categories: ['LAB'], permissions: ['read'] }), p);
    expect(verifyGrant(g, p.signPublic)).toBe(true);
    const forged = { ...g, scope: { ...g.scope, categories: ['LAB', 'NOTE'] as typeof g.scope.categories } };
    expect(verifyGrant(forged, p.signPublic)).toBe(false);
  });
});
