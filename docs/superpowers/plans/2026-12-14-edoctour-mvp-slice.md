# E-Doctour MVP Vertical Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a working, branded first version of the core journey. A patient signs up with their own keys, finds a doctor (public or private), books and pays (simulated D17/Flouci), and signs a consent grant. The doctor reads the encrypted record on their own device and issues a signed e-prescription with a QR code. A pharmacist verifies the prescription and records that it was dispensed.

**Architecture:** An npm-workspaces monorepo under `platform/` with three parts:
- `@edoctour/crypto`: shared client-side crypto (libsodium). The browser and the tests use it; the server only verifies signatures with it.
- `@edoctour/api`: a Fastify HTTP API over Postgres. Tests and local dev use PGlite (the same SQL, in-process). `DATABASE_URL` switches to a real Postgres 16.
- `@edoctour/web`: a Next.js app with patient, doctor and pharmacist areas, styled with `brand/tokens/tailwind-preset.cjs`.

The server stores only ciphertext, wrapped keys, signed documents and routing metadata (spec §4.1, §6.2).

**Tech Stack:**
- TypeScript 5, Node 22
- libsodium-wrappers-sumo 0.8.x
- Fastify 5, @electric-sql/pglite 0.3.x / pg 8
- Next.js 15 (App Router), Tailwind CSS 3, qrcode
- Vitest 3, Playwright (pre-installed 1.63, used via `require('playwright')`)

**Spec:** `docs/superpowers/specs/2026-12-13-edoctour-brand-and-mvp-design.md`. The functional spec it builds from is `docs/e-doctour/FUNCTIONAL_SPECIFICATION.md`, sections §5.3–5.5, §6.2–6.6, §7.1–7.4 and §8.3–8.5. The brand is in `brand/`.

**Deviation from the design, stated:** the design named NestJS for the API. This plan uses **Fastify**, the plain HTTP framework NestJS wraps: same language, far less boilerplate, and faster tests. Cost if wrong: route handlers would move into Nest controllers later, but the domain modules port unchanged.

## Global Constraints

- **Server is blind:** no API route or DB column ever receives plaintext clinical content or unwrapped keys. Clinical payloads arrive as ciphertext.
- **Crypto primitives:**
  - Ed25519 signatures (`crypto_sign_detached`) and X25519 sealed boxes (`crypto_box_seal`) for key wrapping
  - XChaCha20-Poly1305 IETF AEAD for data (`crypto_aead_xchacha20poly1305_ietf_*`), with AAD = `${entryId}|${version}|${patientId}|${category}`
  - Canonical JSON = keys sorted recursively, no whitespace
- **Categories:** `GEN`, `MED`, `LAB`, `NOTE`, `MH`, `SRH`. `MH` and `SRH` are stored under the cleartext label `SENSITIVE`.
- **Money:** integer millimes, currency `TND`, shown as `60.000 TND`.
- **Consent grant defaults:**
  - expiry: treatment 90 days; teleconsultation = encounter end + 7 days (MVP uses booking time + 7 days)
  - `MH`/`SRH` are never pre-selected
- **Slot hold:** 10 minutes. **Time zone:** `Africa/Tunis`.
- **Payment providers:** `D17` and `FLOUCI` are **simulated adapters**, labelled "Simulated" in the UI and named `SimulatedD17Provider` / `SimulatedFlouciProvider` in code. A booking is confirmed only after server-side `verifyPayment` returns `SUCCESS`.
- **Commission:** 10 % (`COMMISSION_BPS = 1000`).
- **Prescription signing:** Ed25519 over canonical JSON. TunTrust is **simulated**: the `legalSig` field is absent, and the UI says "Signed (E-Doctour key; TunTrust pending)".
- **Identity proofing (CIN OCR, liveness, CNOM check) is simulated:**
  - a 6-digit OTP shown on screen in dev
  - doctors are seeded already `verified`
  - the UI labels both as simulated
- **Copy:** follows `brand/BRAND.md` voice rules. The UI is in French and English (Arabic RTL toggle is P1 in this slice); sample people and prices are marked as sample data.
- **Sample data:** seeded doctors, labs and prices are fictional and labelled once in the UI.

## Review Focus

1. **Double booking under concurrency.** Two patients hold the same slot at the same moment: exactly one wins. Pinned in Task 4: `holds the same slot twice concurrently → one 409`.
2. **Late payment success after the hold expired.** The provider confirms after 10 minutes: the booking is not confirmed, and the payment is refunded. Pinned in Task 5: `late success after hold expiry triggers refund`.
3. **Tampered ciphertext or signature.** A modified entry or prescription must be rejected, never rendered or accepted. Pinned in Task 2: `decryptEntry rejects tampered ciphertext`, and in Task 7: `verify rejects a prescription whose line was edited`.
4. **Reading after revocation or out of scope.** The doctor asks for `NOTE` with a `LAB`-only grant, or reads after revoke: 403, plus a deny row in the audit log. Pinned in Task 6.
5. **Second dispense of the same prescription.** The second scan shows "already dispensed" and changes nothing. Pinned in Task 7: `dispensing twice returns 409 already_dispensed`.

---

## File structure

```
platform/
  package.json                    workspaces, scripts: test, dev, build, seed
  tsconfig.base.json
  packages/crypto/src/
    sodium.ts                     ready() + sodium instance
    canonical.ts                  canonicalJson(value): string
    keys.ts                       identity keys, sign/verify, seal/open
    record.ts                     category keys, entry encrypt/decrypt
    consent.ts                    consent grant build/sign/verify
    prescription.ts               prescription sign/verify, QR payload
    index.ts
  packages/crypto/test/*.test.ts
  apps/api/src/
    db.ts                         Db interface, PGlite/pg factories, migrate()
    schema.sql                    tables (subset of spec §6.3 + payments/ledger)
    server.ts                     buildServer({ db, clock }) → FastifyInstance
    auth.ts                       register/login (OTP sim), session bearer tokens
    directory.ts                  practitioners, orgs, slots
    booking.ts                    holds, confirm, cancel
    payments/provider.ts          PaymentProvider interface (spec §8.3)
    payments/simulated.ts         SimulatedD17Provider, SimulatedFlouciProvider
    payments/orchestrator.ts      intents, verify, webhooks, refunds
    ledger.ts                     postJournal, balances
    consent.ts                    grant requests, grants, revoke, envelopes
    records.ts                    entries + policy decision
    audit.ts                      append-only hash-chained log
    prescriptions.ts              register, verify, dispense
    seed.ts                       sample orgs/doctors/slots
  apps/api/test/*.test.ts
  apps/web/                       Next.js app (app/, lib/, components/)
  apps/web/e2e/journey.spec.mjs   full journey with Playwright
```

---

### Task 1: Monorepo + crypto core (keys, canonical JSON, sign, seal)

**Files:**
- Create: `platform/package.json`, `platform/tsconfig.base.json`, `platform/vitest.workspace.ts`, `platform/packages/crypto/{package.json,tsconfig.json}`, `platform/packages/crypto/src/{sodium,canonical,keys,index}.ts`
- Test: `platform/packages/crypto/test/keys.test.ts`
- Modify: root `.gitignore` (add `node_modules/`, `.next/`, `platform/**/dist/`, `*.pglite/`)

**Interfaces:**
- Produces:
  - `ready(): Promise<void>`
  - `canonicalJson(v: unknown): string`
  - `type IdentityKeys = { signPublic: string; signSecret: string; boxPublic: string; boxSecret: string }` (base64url strings)
  - `generateIdentity(): IdentityKeys`
  - `fingerprint(signPublic: string): string` (`ed25519:` + first 16 hex chars of BLAKE2b-256)
  - `signDetached(msg: string, signSecret: string): string`
  - `verifyDetached(msg: string, sig: string, signPublic: string): boolean`
  - `seal(plain: Uint8Array, boxPublic: string): string`
  - `openSealed(ct: string, boxPublic: string, boxSecret: string): Uint8Array` (throws `CryptoError` on failure)
  - `class CryptoError extends Error`

- [ ] **Step 1: Write failing tests** in `keys.test.ts`:
  - `canonicalJson sorts keys recursively`: `canonicalJson({b:1,a:{d:2,c:[3,{f:1,e:0}]}})` equals `'{"a":{"c":[3,{"e":0,"f":1}],"d":2},"b":1}'`
  - `sign then verify round-trips; altered message fails`
  - `seal then open round-trips; wrong secret throws CryptoError`
  - `fingerprint is stable and prefixed`: matches `/^ed25519:[0-9a-f]{16}$/`
- [ ] **Step 2:** Run `cd platform && npm install && npx vitest run packages/crypto`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Implement using `libsodium-wrappers-sumo` with base64url variant `URLSAFE_NO_PADDING`. Pin dependency versions exactly in `package.json`.
- [ ] **Step 4:** Run `npx vitest run packages/crypto`. Expected: PASS (4).
- [ ] **Step 5:** Commit: `platform: crypto core`.

### Task 2: Record encryption + consent grants + prescriptions (crypto)

**Files:**
- Create: `platform/packages/crypto/src/{record,consent,prescription}.ts`
- Test: `platform/packages/crypto/test/{record,consent,prescription}.test.ts`

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
  - `type Category = 'GEN'|'MED'|'LAB'|'NOTE'|'MH'|'SRH'`
  - `storageLabel(c: Category): Category|'SENSITIVE'`
  - `newSymmetricKey(): string`
  - `type EntryHeader = { entryId: string; version: number; patientId: string; category: Category }`
  - `encryptEntry(payload: object, header: EntryHeader, ck: string): { ciphertext: string; nonce: string; wrappedDek: string }`. The DEK is wrapped under the CK with secretbox.
  - `decryptEntry(enc, header, ck): object` (throws `CryptoError` on tamper)
  - `encryptEntryForPatient(payload, header, patientBoxPublic): { ciphertext; nonce; sealedDek }`: the drop-box path (spec §5.3.1)
  - `type ConsentGrant`: fields exactly as spec §5.4, minus `assurance` values other than `self_custody`/`otp_fallback`
  - `buildGrant(input): Omit<ConsentGrant,'sig'>`
  - `signGrant(g, patientKeys): ConsentGrant`
  - `verifyGrant(g, patientSignPublic): boolean`
  - `type Prescription = { rxId; patientId; prescriberId; prescriberName; issuedAt; validUntil; lines: {dci: string; strength: string; dosage: string; durationDays: number}[] }`
  - `signPrescription(rx, doctorKeys): { rx; sig; kid }`
  - `verifyPrescription(signed, doctorSignPublic): boolean`
  - `qrPayload(rxId: string, verifySecret: string, viewKey: string): string` returns `edrx:1:<rxId>:<secret>:<viewKey>`
  - `parseQr(s): {rxId; verifySecret; viewKey}` (throws on a bad prefix)
- [ ] **Step 1: Write failing tests:**
  - `encryptEntry/decryptEntry round-trips`
  - `decryptEntry rejects tampered ciphertext` (flip one byte → `CryptoError`)
  - `decryptEntry rejects a header mismatch` (a different `patientId` in the AAD → `CryptoError`)
  - `drop-box entry opens only with patient keys`
  - `storageLabel hides MH and SRH`
  - `buildGrant never pre-selects MH/SRH and sets 90-day expiry for treatment`
  - `signGrant/verifyGrant; changing scope breaks the signature`
  - `verify rejects a prescription whose line was edited`
  - `qrPayload/parseQr round-trip; bad prefix throws`
- [ ] **Step 2:** Run `npx vitest run packages/crypto`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run packages/crypto`. Expected: PASS (13 total).
- [ ] **Step 5:** Commit: `platform: record, consent and prescription crypto`.

### Task 3: API foundation: DB, migrations, auth, audit log

**Files:**
- Create: `platform/apps/api/{package.json,tsconfig.json}`, `src/{db,server,auth,audit}.ts`, `src/schema.sql`
- Test: `platform/apps/api/test/{helpers,auth,audit}.test.ts`

**Interfaces:**
- Produces:
  - `interface Db { query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>; tx<T>(fn: (db: Db) => Promise<T>): Promise<T> }`
  - `createDb(url?: string): Promise<Db>`: PGlite in-memory when `url` is undefined or `memory://`, PGlite on disk for `file://…`, otherwise `pg`
  - `migrate(db): Promise<void>`
  - `buildServer({ db, clock = () => new Date() }): Promise<FastifyInstance>`
  - Test helper `makeApp()` returns `{ app, db, clock: { now: Date, advance(ms) } }`
  - Auth routes:
    - `POST /auth/otp {phone}` returns `{devCode}`
    - `POST /auth/register {phone, code, role:'patient'|'practitioner'|'pharmacist', displayName, signPublic, boxPublic}` returns `{token, userId, patientId?}`
    - `POST /auth/login {phone, code}` returns `{token}`
    - `GET /me`
  - Bearer token auth hook: `req.user = { userId, role, patientId?, practitionerId?, pharmacyId? }`
  - `appendAudit(db, ev: { actorId; action; patientId?; resourceRef?; decision:'permit'|'deny'; grantId?; purpose? }): Promise<void>`. Hash chain: `event_hash = sha256(prev_hash ‖ canonicalJson(ev))`.
  - `verifyAuditChain(db): Promise<boolean>`
- Schema covers spec §6.3 tables needed here:
  - `app_user`, `session`, `organization`, `practitioner`, `practitioner_role`, `patient`, `slot`, `appointment`, `consent_request`, `consent_grant`, `key_envelope`, `record_entry`, `entry_version`, `prescription_token`, `pharmacy`, `audit_event`
  - plus `payment_intent`, `ledger_entry`, `ledger_line`
  - `entry_version` and `audit_event` get triggers that reject UPDATE and DELETE.
- [ ] **Step 1: Write failing tests:**
  - `register patient stores public keys and returns token`
  - `wrong OTP is rejected with 401`
  - `GET /me without token is 401`
  - `audit chain verifies; tampering a row breaks verification` (tamper via a direct `ALTER TABLE … DISABLE TRIGGER` in the test)
  - `UPDATE on audit_event is rejected by the database`
- [ ] **Step 2:** Run `npx vitest run apps/api`. Expected: FAIL.
- [ ] **Step 3:** Implement. OTP codes are random 6 digits, valid for 5 minutes, single use. Session tokens are 32 random bytes, stored hashed.
- [ ] **Step 4:** Run `npx vitest run apps/api`. Expected: PASS.
- [ ] **Step 5:** Commit: `platform: api foundation, auth, audit log`.

### Task 4: Directory, slots and booking holds

**Files:**
- Create: `platform/apps/api/src/{directory,booking,seed}.ts`
- Test: `platform/apps/api/test/booking.test.ts`

**Interfaces:**
- Produces:
  - `GET /directory?specialty&governorate&sector&q` returns `[{practitionerId, displayName, specialties, orgName, sector, governorate, feeMillimes, teleconsult, nextSlot}]`
  - `GET /practitioners/:id/slots?from&to`
  - `POST /bookings/hold {slotId}` returns `{appointmentId, holdExpiresAt, feeMillimes}` (409 `slot_taken`)
  - `confirmBooking(db, appointmentId): Promise<void>` (internal, used by Task 5)
  - `releaseExpiredHolds(db, now)`
  - `POST /bookings/:id/cancel`
  - `seed(db)`: 2 public orgs (CHU Sahloul, Sousse; CSB Kasserine) and 3 private orgs (clinics in Tunis, Sfax, Bizerte); 6 doctors across cardiology, general medicine, dermatology, endocrinology, paediatrics; fees 0 for public, 40 000–80 000 millimes for private; 14 days of 30-min slots 09:00–13:00 Africa/Tunis. Also 1 pharmacy and 1 pharmacist.
- [ ] **Step 1: Write failing tests:**
  - `directory filters by sector and specialty`
  - `holds the same slot twice concurrently → one 409` (run two holds with `Promise.all`)
  - `expired hold frees the slot` (advance the clock 10 min + 1 s, release, then a new hold succeeds)
  - `public-sector booking with fee 0 is confirmed immediately without payment`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. A hold is an `UPDATE slot SET held_by…, hold_expires_at… WHERE id=$1 AND (status='open' OR (status='held' AND hold_expires_at < now)) RETURNING`; zero rows means 409.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `platform: directory and booking holds`.

### Task 5: Payments (simulated D17/Flouci) + ledger

**Files:**
- Create: `platform/apps/api/src/payments/{provider,simulated,orchestrator}.ts`, `src/ledger.ts`
- Test: `platform/apps/api/test/payments.test.ts`

**Interfaces:**
- Consumes: Task 4 `confirmBooking`.
- Produces:
  - The `PaymentProvider` interface from spec §8.3: `createPayment`, `verifyPayment`, `refund`, `parseWebhook`.
  - Simulated providers that keep state in memory. Test hooks: `approve(ref)`, `fail(ref)`. They redirect to `/pay/sim/:provider/:ref` in the web app, and webhooks are signed with HMAC-SHA256 of the raw body under a per-provider dev secret.
  - `POST /payments/intents {appointmentId, provider:'D17'|'FLOUCI'}` returns `{intentId, redirectUrl}`
  - `POST /payments/webhooks/:provider` (HMAC verified, idempotent by `providerRef + event`)
  - `POST /payments/intents/:id/verify` returns `{status}`
  - `postJournal(db, {ref, lines: {account: string; debit?: number; credit?: number}[]})` throws if Σdebit ≠ Σcredit
  - `balance(db, account): Promise<number>`
  - Accounts: `provider_clearing:<P>`, `patient_prepaid:<patientId>`, `practitioner_payable:<practitionerId>`, `platform_revenue:commission`, `refunds_payable:<patientId>`
  - `earnConsultation(db, appointmentId)`: moves `patient_prepaid` to payable 90 % and commission 10 %
- [ ] **Step 1: Write failing tests:**
  - `booking confirmed only after verify returns SUCCESS` (the redirect alone does not confirm)
  - `duplicate webhook does not double-post the journal`
  - `webhook with bad signature is 401`
  - `late success after hold expiry triggers refund` (approve after 10 min: status `refunded`, `refunds_payable` posted, appointment not confirmed)
  - `unbalanced journal throws`
  - `earnConsultation splits 60000 into 54000 payable + 6000 commission`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `platform: simulated payments and ledger`.

### Task 6: Consent, key envelopes, encrypted records, policy

**Files:**
- Create: `platform/apps/api/src/{consent,records}.ts`
- Test: `platform/apps/api/test/consent-records.test.ts`

**Interfaces:**
- Consumes:
  - Task 2 `verifyGrant` and `ConsentGrant`
  - Task 3 `appendAudit`
- Produces:
  - `POST /consent/requests {patientId, categories, purpose, appointmentId?}` (doctor). Pending requests are listed at `GET /consent/requests?mine` (patient).
  - `POST /consent/grants {grant: ConsentGrant, envelopes: {keyRef, recipientId, recipientKeyFpr, wrappedKey}[]}` (patient). The server verifies the signature against the patient's stored `signPublic` (400 `bad_signature`) and checks that `grant.patient.id` equals the caller.
  - `POST /consent/grants/:id/revoke {revocation, sig}`
  - `GET /patients/:pid/keys/envelopes?recipient=me`
  - `POST /patients/:pid/entries {entryId, version, category, resourceType, effectiveDate, ciphertext, nonce, wrappedDek|sealedDek, keyEpoch, authorSig}`. The caller must be the patient or hold a grant with `append`.
  - `GET /patients/:pid/entries?category=`. The caller must be the patient or hold an active grant whose scope includes the category.
  - Every decision appends an audit row (permit or deny).
  - `GET /patients/:pid/access-log` (patient only): human-readable rows.
  - Policy function: `decide(user, action:'read'|'append', patientId, category, now): Promise<{ allow: boolean; grantId?: string; reason: string }>`
- [ ] **Step 1: Write failing tests:**
  - `doctor without grant gets 403 and a deny audit row`
  - `LAB-only grant: LAB readable, NOTE is 403`
  - `revoked grant: next read is 403`
  - `expired grant: read is 403 after advancing the clock past expiry`
  - `grant with forged signature is rejected 400`
  - `server never stores plaintext`: after posting an entry whose payload contains "Bisoprolol", no table row contains "Bisoprolol" (scan all text columns)
  - `MH entry is stored with label SENSITIVE`
  - `patient access log lists the doctor's read with grant id`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `platform: consent, envelopes, encrypted records, policy`.

### Task 7: Prescriptions + pharmacist verification

**Files:**
- Create: `platform/apps/api/src/prescriptions.ts`
- Test: `platform/apps/api/test/prescriptions.test.ts`

**Interfaces:**
- Consumes:
  - Task 2 `verifyPrescription` and `Prescription`
  - Task 6 `decide` (requires a grant with `prescribe`)
- Produces:
  - `POST /prescriptions {signed: {rx, sig, kid}, entry: <entry body as Task 6>, verifySecretHash, viewCiphertext, viewNonce}`. The server verifies the signature with the prescriber's `signPublic`. It stores the token plus `viewCiphertext`: the rx encrypted under a fresh view key that lives only in the QR code.
  - `POST /pharmacy/verify {rxId, verifySecret}` (pharmacist) returns `{status:'valid'|'dispensed'|'expired'|'cancelled', viewCiphertext, viewNonce, signed, prescriberSignPublic}`. The pharmacist's client decrypts the view and re-verifies the signature.
  - `POST /pharmacy/dispense {rxId, verifySecret}` returns 409 `already_dispensed` on the second call.
  - `GET /verify/:rxId?s=` (public) returns authenticity and status only, with no clinical fields.
- [ ] **Step 1: Write failing tests:**
  - `doctor without prescribe permission gets 403`
  - `valid prescription verifies for pharmacist`
  - `wrong verify secret is 404` (no oracle)
  - `verify rejects a prescription whose line was edited` (server-side signature check on POST → 400)
  - `dispensing twice returns 409 already_dispensed`
  - `public verify endpoint returns no drug names`
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit: `platform: e-prescriptions and pharmacy verification`.

### Task 8: Web app: shell, brand, keys, patient journey

**Files:**
- Create: `platform/apps/web/` (Next.js App Router):
  - `app/layout.tsx`, `app/page.tsx` (landing)
  - `app/(patient)/{signup,directory,book/[slotId],pay/sim/[provider]/[ref],consent,record,access-log}/page.tsx`
  - `lib/{api,keystore,session}.ts`
  - `components/{Logo,Button,Card,SimBadge,ConsentCard}.tsx`
  - `tailwind.config.cjs` uses `../../../brand/tokens/tailwind-preset.cjs`; `app/globals.css` imports `brand/tokens/tokens.css`
- Test: `platform/apps/web/test/keystore.test.ts`

**Interfaces:**
- Consumes: the API routes from Tasks 3–7 and `@edoctour/crypto`.
- Produces:
  - `keystore`: `saveIdentity(userId, keys)`, `loadIdentity(userId)`, `saveCategoryKeys(patientId, map)`, `loadCategoryKeys(patientId)`. Storage is IndexedDB, falling back to memory, with a "keys stay on this device" notice.
  - `api(path, {method, body, token})`
  - Patient pages:
    - signup generates keys in the browser (OTP shown as "Simulated SMS")
    - directory with sector filter
    - book: hold → choose D17 or Flouci → simulated checkout page with Approve/Decline → verify → confirmed
    - consent: pending requests with category toggles (MH/SRH off) → sign and wrap → approve
    - record: the patient's own decrypted timeline, plus upload of a "patient-reported" note
    - access log
- [ ] **Step 1: Write failing test** `keystore.test.ts`: `save/load identity round-trips via fake-indexeddb; missing returns null`.
- [ ] **Step 2:** Run `npx vitest run apps/web`. Expected: FAIL.
- [ ] **Step 3:** Implement the keystore, then the pages. Every screen uses brand tokens, the `Logo` component (light/dark marks from `brand/logo`) and copy in the voice of `BRAND.md`. Simulated parts show `SimBadge`.
- [ ] **Step 4:** Run `npx vitest run apps/web` (PASS) and `npm -w @edoctour/web run build` (exit 0).
- [ ] **Step 5:** Commit: `platform: web shell and patient journey`.

### Task 9: Web app: doctor and pharmacist journeys + end-to-end test

**Files:**
- Create:
  - `platform/apps/web/app/(doctor)/{doctor,doctor/patients/[pid]}/page.tsx`
  - `platform/apps/web/app/(pharmacy)/pharmacy/page.tsx`
  - `platform/apps/web/app/verify/[rxId]/page.tsx`
  - `platform/apps/web/components/{PrescriptionComposer,QrCode}.tsx`
- Test: `platform/apps/web/e2e/journey.spec.mjs`
- Create: `platform/README.md` (run, test, what is simulated)

**Interfaces:**
- Consumes: everything above.
- Doctor:
  - login as a seeded doctor (seed prints the phone numbers; OTP simulated)
  - see appointments and request access to a patient
  - once granted, open the patient: the record is decrypted in the browser from the envelopes
  - write a SOAP note (encrypted, appended)
  - compose a prescription (DCI list from a small sample list, allergy warning if the patient's GEN record lists that substance) → sign → QR code
- Pharmacist: paste or scan the QR text → verified prescription lines and signature status → Dispense.
- [ ] **Step 1: Write failing e2e test** `journey.spec.mjs`, which starts the API and web (`npm run dev:e2e`) and drives Chromium through:
  1. the patient signs up
  2. the patient books a private cardiologist with Flouci and approves on the simulated checkout, then sees "confirmed"
  3. the doctor (second browser context) requests LAB+MED+NOTE
  4. the patient approves
  5. the doctor sees the patient's earlier patient-reported note decrypted and issues a prescription
  6. the pharmacist pastes the QR text and sees "Valid", dispenses, and a second dispense shows "Already dispensed"
  7. the patient's access log shows the doctor's read

  It also asserts `document.documentElement.scrollWidth === 390` on the patient record page in a 390 px viewport.
- [ ] **Step 2:** Run `npm run e2e`. Expected: FAIL.
- [ ] **Step 3:** Implement the doctor and pharmacist pages and `dev:e2e` (API on 4100 with in-memory PGlite + seed, web on 3100).
- [ ] **Step 4:** Run `npm run e2e` (PASS) and `npm test` (all unit suites PASS).
- [ ] **Step 5:** Commit: `platform: doctor and pharmacist journeys, e2e`.
