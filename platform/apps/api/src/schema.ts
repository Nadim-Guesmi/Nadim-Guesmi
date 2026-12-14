// E-Doctour schema, inlined as a module so bundlers (Next.js on Vercel) ship it with the code.
export const SCHEMA_SQL = String.raw`
-- E-Doctour MVP schema (subset of spec §6.3, plus payments and ledger). Clinical content is ciphertext only.
CREATE TABLE IF NOT EXISTS app_user (
  user_id TEXT PRIMARY KEY, phone TEXT UNIQUE NOT NULL, role TEXT NOT NULL CHECK (role IN ('patient','practitioner','pharmacist')),
  display_name TEXT NOT NULL, sign_public TEXT NOT NULL, box_public TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS otp (phone TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS session (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES app_user, expires_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS organization (
  org_id TEXT PRIMARY KEY, name TEXT NOT NULL, org_type TEXT NOT NULL, sector TEXT NOT NULL CHECK (sector IN ('public','private')),
  governorate TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS practitioner (
  practitioner_id TEXT PRIMARY KEY, user_id TEXT UNIQUE REFERENCES app_user, display_name TEXT NOT NULL, cnom_number TEXT,
  specialties TEXT[] NOT NULL, verification TEXT NOT NULL DEFAULT 'verified');
CREATE TABLE IF NOT EXISTS practitioner_role (
  role_id TEXT PRIMARY KEY, practitioner_id TEXT NOT NULL REFERENCES practitioner, org_id TEXT NOT NULL REFERENCES organization,
  fee_millimes INTEGER NOT NULL DEFAULT 0, teleconsult BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE IF NOT EXISTS patient (patient_id TEXT PRIMARY KEY, user_id TEXT UNIQUE NOT NULL REFERENCES app_user);
CREATE TABLE IF NOT EXISTS pharmacy (pharmacy_id TEXT PRIMARY KEY, name TEXT NOT NULL, governorate TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pharmacist (user_id TEXT PRIMARY KEY REFERENCES app_user, pharmacy_id TEXT NOT NULL REFERENCES pharmacy);
CREATE TABLE IF NOT EXISTS slot (
  slot_id TEXT PRIMARY KEY, role_id TEXT NOT NULL REFERENCES practitioner_role, starts_at TIMESTAMPTZ NOT NULL, minutes INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','held','booked')), held_by TEXT, hold_expires_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS appointment (
  appointment_id TEXT PRIMARY KEY, slot_id TEXT NOT NULL REFERENCES slot, patient_id TEXT NOT NULL REFERENCES patient,
  practitioner_id TEXT NOT NULL REFERENCES practitioner, fee_millimes INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('held','confirmed','cancelled','expired')), hold_expires_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS payment_intent (
  intent_id TEXT PRIMARY KEY, appointment_id TEXT NOT NULL REFERENCES appointment, provider TEXT NOT NULL, provider_ref TEXT UNIQUE NOT NULL,
  amount_millimes INTEGER NOT NULL, status TEXT NOT NULL CHECK (status IN ('pending','succeeded','failed','refunded')),
  created_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS webhook_event (provider TEXT NOT NULL, provider_ref TEXT NOT NULL, event TEXT NOT NULL, PRIMARY KEY (provider, provider_ref, event));
CREATE TABLE IF NOT EXISTS ledger_entry (entry_id TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS ledger_line (
  entry_id TEXT NOT NULL REFERENCES ledger_entry, account TEXT NOT NULL, debit BIGINT NOT NULL DEFAULT 0, credit BIGINT NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS consent_request (
  request_id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient, practitioner_id TEXT NOT NULL REFERENCES practitioner,
  categories TEXT[] NOT NULL, permissions TEXT[] NOT NULL, purpose TEXT NOT NULL, appointment_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','granted','declined')), created_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS consent_grant (
  grant_id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient, grantee_id TEXT NOT NULL, purpose TEXT NOT NULL,
  permissions TEXT[] NOT NULL, categories TEXT[] NOT NULL, sensitive_any BOOLEAN NOT NULL, not_before TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL, signed_document JSONB NOT NULL, request_id TEXT, revoked_at TIMESTAMPTZ, revocation_doc JSONB);
CREATE TABLE IF NOT EXISTS key_envelope (
  envelope_id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient, key_ref TEXT NOT NULL, recipient_id TEXT NOT NULL,
  recipient_key_fpr TEXT NOT NULL, wrapped_key TEXT NOT NULL, grant_id TEXT, UNIQUE (key_ref, recipient_id, recipient_key_fpr));
CREATE TABLE IF NOT EXISTS record_entry (
  entry_id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patient, category_label TEXT NOT NULL, resource_type TEXT NOT NULL,
  effective_date DATE NOT NULL, current_version INTEGER NOT NULL, created_at TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS entry_version (
  entry_id TEXT NOT NULL REFERENCES record_entry, version INTEGER NOT NULL, author_kind TEXT NOT NULL, author_id TEXT NOT NULL,
  grant_id TEXT, ciphertext TEXT NOT NULL, nonce TEXT NOT NULL, wrapped_dek TEXT, sealed_dek TEXT, key_epoch INTEGER NOT NULL,
  author_sig TEXT NOT NULL, recorded_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (entry_id, version),
  CHECK ((wrapped_dek IS NULL) <> (sealed_dek IS NULL)));
CREATE TABLE IF NOT EXISTS prescription_token (
  rx_id TEXT PRIMARY KEY, entry_id TEXT NOT NULL REFERENCES record_entry, patient_id TEXT NOT NULL, prescriber_id TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL, valid_until TIMESTAMPTZ NOT NULL, verify_secret_hash TEXT NOT NULL, signed JSONB NOT NULL,
  view_ciphertext TEXT NOT NULL, view_nonce TEXT NOT NULL,
  dispense_state TEXT NOT NULL DEFAULT 'issued' CHECK (dispense_state IN ('issued','dispensed','cancelled')),
  dispensed_at TIMESTAMPTZ, dispensed_by TEXT);
CREATE TABLE IF NOT EXISTS audit_event (
  seq BIGINT PRIMARY KEY, ts TIMESTAMPTZ NOT NULL, actor_id TEXT NOT NULL, action TEXT NOT NULL, patient_id TEXT, resource_ref TEXT,
  decision TEXT NOT NULL CHECK (decision IN ('permit','deny')), grant_id TEXT, purpose TEXT, prev_hash TEXT NOT NULL, event_hash TEXT NOT NULL);

-- Teleconsultation (spec §7.3, §7.6). Signals carry WebRTC setup and sealed chat only: never clinical plaintext.
ALTER TABLE appointment ADD COLUMN IF NOT EXISTS consult_state TEXT NOT NULL DEFAULT 'scheduled';
ALTER TABLE appointment ADD COLUMN IF NOT EXISTS patient_joined_at TIMESTAMPTZ;
ALTER TABLE appointment ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
ALTER TABLE appointment ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;
ALTER TABLE practitioner ADD COLUMN IF NOT EXISTS languages TEXT[] NOT NULL DEFAULT ARRAY['ar','fr'];
CREATE TABLE IF NOT EXISTS consult_signal (
  seq BIGSERIAL PRIMARY KEY, appointment_id TEXT NOT NULL REFERENCES appointment, from_user TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('hello','offer','answer','ice','chat','bye')), payload JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL);
CREATE INDEX IF NOT EXISTS consult_signal_apt ON consult_signal (appointment_id, seq);

CREATE OR REPLACE FUNCTION reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'append-only table: % not allowed on %', TG_OP, TG_TABLE_NAME; END $$;
DROP TRIGGER IF EXISTS audit_append_only ON audit_event;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON audit_event FOR EACH ROW EXECUTE FUNCTION reject_mutation();
DROP TRIGGER IF EXISTS entry_version_append_only ON entry_version;
CREATE TRIGGER entry_version_append_only BEFORE UPDATE OR DELETE ON entry_version FOR EACH ROW EXECUTE FUNCTION reject_mutation();
`;
