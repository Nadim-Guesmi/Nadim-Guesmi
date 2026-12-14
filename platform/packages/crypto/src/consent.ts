import { canonicalJson } from './canonical';
import { signDetached, verifyDetached, fingerprint, type IdentityKeys } from './keys';
import { SENSITIVE, type Category } from './record';

export type Permission = 'read' | 'append' | 'prescribe' | 'order_lab' | 'refer';
export type Purpose = 'treatment' | 'referral' | 'second_opinion' | 'emergency';

/** Spec §5.4 consent grant (snake_case field names kept from the spec document). */
export type ConsentGrant = {
  type: 'edoctour.consent.grant/v1';
  grant_id: string;
  patient: { id: string; pik_fpr: string };
  grantee: { kind: 'practitioner' | 'organization'; id: string; dik_fpr: string; org_id?: string; specialty?: string };
  scope: { categories: Category[]; exclude_entries: string[]; time_window: { from: string | null; to: string | null }; include_future: boolean };
  permissions: Permission[];
  purpose: Purpose;
  context?: { appointment_id?: string; referral_id?: string };
  delegation: { allowed: false };
  not_before: string;
  expires_at: string;
  assurance: 'self_custody' | 'otp_fallback';
  prev_grant_id: string | null;
  nonce: string;
  sig: { alg: 'EdDSA'; kid: string; value: string };
};
export type UnsignedGrant = Omit<ConsentGrant, 'sig'>;

const DAY = 86_400_000;
const EXPIRY_DAYS: Record<Purpose, number> = { treatment: 90, referral: 90, second_opinion: 30, emergency: 1 };

export type GrantInput = {
  patient: { id: string; pikFpr: string };
  grantee: { kind: 'practitioner' | 'organization'; id: string; dikFpr: string; orgId?: string; specialty?: string };
  categories: readonly Category[];
  permissions: readonly Permission[];
  purpose: Purpose;
  now: Date;
  /** Sensitive categories are dropped unless listed here: the patient must tick them explicitly. */
  sensitiveOptIn?: readonly Category[];
  /** Teleconsultation: grant lasts until 7 days after the encounter. */
  encounterAt?: Date;
  appointmentId?: string;
  grantId?: string;
  nonce?: string;
};

export function buildGrant(i: GrantInput): UnsignedGrant {
  const categories = i.categories.filter((c) => !SENSITIVE.includes(c) || i.sensitiveOptIn?.includes(c));
  const expires = i.encounterAt ? new Date(i.encounterAt.getTime() + 7 * DAY) : new Date(i.now.getTime() + EXPIRY_DAYS[i.purpose] * DAY);
  return {
    type: 'edoctour.consent.grant/v1',
    grant_id: i.grantId ?? `cg_${cryptoRandomId()}`,
    patient: { id: i.patient.id, pik_fpr: i.patient.pikFpr },
    grantee: { kind: i.grantee.kind, id: i.grantee.id, dik_fpr: i.grantee.dikFpr, org_id: i.grantee.orgId, specialty: i.grantee.specialty },
    scope: { categories: [...new Set(categories)], exclude_entries: [], time_window: { from: null, to: null }, include_future: true },
    permissions: [...new Set(i.permissions)],
    purpose: i.purpose,
    context: i.appointmentId ? { appointment_id: i.appointmentId } : undefined,
    delegation: { allowed: false },
    not_before: i.now.toISOString(),
    expires_at: expires.toISOString(),
    assurance: 'self_custody',
    prev_grant_id: null,
    nonce: i.nonce ?? cryptoRandomId(),
  };
}

export function signGrant(g: UnsignedGrant, patient: IdentityKeys): ConsentGrant {
  return { ...g, sig: { alg: 'EdDSA', kid: fingerprint(patient.signPublic), value: signDetached(canonicalJson(g), patient.signSecret) } };
}

export function verifyGrant(g: ConsentGrant, patientSignPublic: string): boolean {
  const { sig, ...unsigned } = g;
  return sig?.alg === 'EdDSA' && verifyDetached(canonicalJson(unsigned), sig.value, patientSignPublic);
}

/** Revocation document, signed by the patient. */
export function signRevocation(grantId: string, at: Date, patient: IdentityKeys) {
  const doc = { type: 'edoctour.consent.revoke/v1', grant_id: grantId, revoked_at: at.toISOString() };
  return { doc, sig: signDetached(canonicalJson(doc), patient.signSecret) };
}
export const verifyRevocation = (r: { doc: object; sig: string }, signPublic: string) => verifyDetached(canonicalJson(r.doc), r.sig, signPublic);

function cryptoRandomId(): string {
  const b = new Uint8Array(12);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}
