# E-Doctour — Functional & Technical Specification

**Hybrid telemedicine platform with a Patient-Centric Shared Medical Record (DMP — *Dossier Médical Partagé*)**

| | |
|---|---|
| **Status** | Draft v0.1 for architecture review |
| **Date** | 2026-12-13 |
| **Scope** | Tunisia (launch market). Designed so the platform can later operate in other Maghreb and francophone African markets |
| **Audience** | Product, engineering, security, legal/compliance, finance, clinical advisory board |
| **Languages** | Arabic (RTL), French, English. Tunisian Darija for speech features |

> **How to read this document.** Sections 1–4 set the context. Sections 5–9 cover the five pillars in the brief:
> identity and access, the shared record, telemedicine, payments, and compliance and security.
> Section 11 lists the requirements by priority, with acceptance criteria. Anything marked **⚠ VERIFY**
> is a legal, regulatory or partner-API assumption. Counsel or the partner must confirm it before build.

---

## Table of Contents

1. [Problem Statement](#1-problem-statement)
2. [Goals & Non-Goals](#2-goals--non-goals)
3. [Personas & User Stories](#3-personas--user-stories)
4. [System Architecture Overview](#4-system-architecture-overview)
5. [Identity & Role-Based Access Control](#5-identity--role-based-access-control)
6. [Shared Medical Record (DMP) Architecture](#6-shared-medical-record-dmp-architecture)
7. [Telemedicine & Consultation Workflow](#7-telemedicine--consultation-workflow)
8. [Financial Architecture](#8-financial-architecture)
9. [Compliance & Security](#9-compliance--security)
10. [Non-Functional Requirements](#10-non-functional-requirements)
11. [Prioritized Requirements & Acceptance Criteria](#11-prioritized-requirements--acceptance-criteria)
12. [Success Metrics](#12-success-metrics)
13. [Open Questions](#13-open-questions)
14. [Phasing & Timeline](#14-phasing--timeline)
15. [Glossary](#15-glossary)

---

## 1. Problem Statement

Tunisian patients move between two health systems that do not talk to each other: the **public sector** (CSB primary care centres, regional and university hospitals) and the **private sector** (*cabinets*, *cliniques*, private labs). Their medical history is split across paper booklets, lab printouts and the separate software of each practice. When a patient sees a new specialist, changes sector, or travels from the interior to Tunis or Sfax for tertiary care, prior results are often missing. The usual result is repeated tests, delayed diagnosis, drug interactions nobody catches, and avoidable travel.

Existing telemedicine and booking products solve **access** (finding a doctor, seeing them remotely). None solves **continuity**: a single, trustworthy longitudinal record that the *patient* controls and any authorized physician can read, whichever sector they practise in.

**Cost of not solving it.** Repeated lab and imaging spend for patients and the CNAM, clinical risk from incomplete medication histories, and a persistent trust gap that keeps patients from adopting digital health.

---

## 2. Goals & Non-Goals

### 2.1 Goals

| # | Goal | Type | Measure (see §12) |
|---|------|------|-------------------|
| G1 | Patients own and control a single longitudinal record that spans both sectors | User | ≥ 60 % of active patients have entries from ≥ 2 distinct organizations within 12 months |
| G2 | Physicians get the right history at the point of care, with patient consent, in seconds | User | Median time from "request access" to "record visible" < 90 s when the patient is online |
| G3 | Remote consultations end with a signed note and a signed e-prescription, with no extra admin | User | ≥ 90 % of teleconsultations have a signed note within 2 h of call end |
| G4 | Patients can pay locally, and doctors are paid reliably and on time | Business | ≥ 97 % payment success on the first attempt; ≥ 99 % of payouts on schedule |
| G5 | Health-data security that regulators and the medical community accept | Business | INPDP authorization obtained before launch; zero reportable breaches; clean external pentest |

### 2.2 Non-Goals (v1)

| Non-goal | Rationale |
|----------|-----------|
| A full hospital information system (HIS/EMR): bed management, inpatient orders, PACS | We integrate with existing systems; we do not replace them. Doing so would multiply scope |
| Automatic CNAM claims submission (*tiers payant*) | Needs a formal CNAM partnership and a CNAM API. v1 produces reimbursement-ready documents only (P2) |
| AI diagnosis or triage that makes clinical decisions | Regulatory and liability exposure. AI is limited to *drafting* documentation that a physician must sign |
| Pharmacy dispensing and stock management | v1 provides a pharmacist **verification** portal only. Dispensing workflow is a later phase |
| Medical imaging storage (DICOM viewer) | High storage and bandwidth cost. v1 stores imaging **reports** (PDF/structured), not image series |
| Cross-border data hosting or foreign patient markets | Law 2004-63 restricts transfers abroad. Launch is Tunisia-hosted and Tunisia-only |

### 2.3 Key assumptions

- A1. Most patients (≥ 80 %) use a smartphone that supports a hardware-backed keystore (Android StrongBox/TEE, iOS Secure Enclave). An **assisted mode** (§5.3.4) covers everyone else.
- A2. Physicians can obtain a qualified electronic-signature certificate from **TunTrust** (the national certification authority, formerly ANCE). ⚠ VERIFY: issuance time and cost for individual practitioners.
- A3. Merchant APIs from D17 (La Poste Tunisienne) and Flouci are available to a licensed health marketplace. The brief says "Floussi"; this document assumes that means the **Flouci** wallet. ⚠ VERIFY.
- A4. All production data and keys are hosted in Tunisia at a certified data centre. ⚠ VERIFY which hosting certification regime applies.

---

## 3. Personas & User Stories

### 3.1 Personas

| Persona | Description |
|---------|-------------|
| **Patient (P)** | Adult with a CIN who manages their own record. Often has a chronic condition (diabetes, hypertension) and sees 3+ practitioners |
| **Guardian / Caregiver (G)** | Parent of a minor, or a family member who manages an elderly relative's care under delegated authority |
| **Private Physician (DrP)** | Generalist or specialist in a private *cabinet*. Wants bookings, teleconsultations and fast payment |
| **Public Physician (DrH)** | Hospital or CSB doctor. May do teleconsultation under institutional rules, or as *Activité Privée Complémentaire* (APC) |
| **Emergency Physician (DrE)** | Urgences / SAMU physician who needs critical data for an unconscious or unidentifiable patient |
| **Lab (L)** | Public or private biology lab that pushes results to the patient's record |
| **Pharmacist (Ph)** | Verifies an e-prescription and records that it was dispensed |
| **Ops / Compliance Officer (Ops)** | E-Doctour staff. Verifies practitioners, handles disputes, runs audits. **Never sees clinical content** |

### 3.2 User stories (priority order within each persona)

**Patient**
1. As a patient, I want to find a doctor by specialty, city, sector (public/private), language and price, and book an in-person or video slot, so that I get care without phone tag.
2. As a patient, I want to approve or refuse each doctor's request to see my record, and choose *which parts* they see, so that sensitive history (mental health, sexual health) stays private unless I decide otherwise.
3. As a patient, I want to see every access to my record (who, when, what, why), so that I can trust the system and catch misuse.
4. As a patient, I want to revoke a doctor's access at any time, so that consent can be withdrawn.
5. As a patient, I want to pay for a consultation with D17 or Flouci, and get an automatic refund if the doctor does not show up, so that paying online feels safe.
6. As a patient, I want to upload old paper results and prescriptions (photo or PDF), so that my history is complete from day one.
7. As a patient, I want to recover my record if I lose my phone, so that losing a device does not mean losing my medical history.
8. As a patient, I want a plain-language summary after each consultation in Arabic or French, so that I understand my treatment.

**Guardian**
9. As a parent, I want to manage my child's record and consents until the child comes of age, then hand control over, so that the record follows the child into adulthood.

**Physician (public or private)**
10. As a physician, I want to request access to a new patient's record before the consultation, so that I review the history in advance.
11. As a referring physician, I want to transfer a patient to a specialist with a referral letter and the relevant subset of the record, and have the patient approve it in one step, so that the specialist starts informed.
12. As a physician, I want to write and sign a structured e-prescription during the video call, with interaction and allergy checks, so that the patient leaves with a valid prescription.
13. As a physician, I want a draft consultation note generated from the conversation, which I edit and sign, so that charting does not eat my evening.
14. As a private physician, I want my earnings paid to my bank account or wallet on a predictable schedule, with honorarium statements, so that tax filing is easy.
15. As a public-sector physician, I want my institution's rules (APC quotas, institutional billing) applied automatically, so that I stay compliant.

**Emergency, lab and pharmacy**
16. As an emergency physician, I want break-glass access to a patient's emergency summary when they cannot consent, so that I avoid fatal allergies or interactions. The patient is notified afterwards and the access is reviewed.
17. As a lab, I want to push signed results straight into the patient's record, even if I cannot read the rest of it, so that results reach the patient and their doctors without paper.
18. As a pharmacist, I want to scan a prescription's QR code and confirm that it is authentic, unaltered and not yet dispensed, so that I stop forged and duplicate prescriptions.

**Edge cases**
19. As a patient whose phone is offline during a booked consultation, I want to give consent by SMS OTP as a fallback, so that the consultation is not blocked.
20. As a physician whose access expired mid-treatment, I want to send a renewal request instead of losing context, so that continuity of care continues.

---

## 4. System Architecture Overview

### 4.1 Architectural principles

1. **Patient as root of trust.** Clinical content is encrypted on the client. The platform stores ciphertext and the metadata needed for routing. Without a patient-signed grant, the platform cannot read the record or hand it to anyone.
2. **Sector neutrality.** An organization's `sector` (public/private) is a directory attribute only. It never takes part in an access decision.
3. **Two enforcement layers.** Every read passes a *policy* check on the server (ABAC) **and** a *cryptographic* check (the reader must hold a wrapped key). Either layer alone blocks access.
4. **Append-only clinical data.** Nothing clinical is updated in place or deleted. Corrections create new versions, and every version is signed.
5. **In-country by default.** Compute, storage, video media relays, speech-to-text and HSMs all run in Tunisia.
6. **Offline-tolerant and low-bandwidth.** The design targets 3G in the interior regions: audio-only fallback, delta sync, and queued writes.

### 4.2 Context diagram

```mermaid
flowchart LR
  subgraph Clients
    PA[Patient App<br/>iOS/Android/Web]
    DA[Physician Workstation<br/>Web + Desktop]
    LA[Lab / HIS Connector]
    PH[Pharmacy Verifier<br/>Web]
  end

  subgraph E-Doctour Platform [E-Doctour Platform — Tunisia-hosted]
    GW[API Gateway<br/>mTLS, WAF, rate limit]
    IAM[Identity Service<br/>OIDC + WebAuthn]
    CON[Consent & Key Service<br/>grants, key envelopes]
    PDP[Policy Decision Point<br/>Cedar/OPA ABAC]
    DMP[Record Service<br/>FHIR-aligned, append-only]
    DIR[Directory Service]
    SCH[Scheduling Service]
    TEL[Telemedicine Service<br/>signaling + SFU + TURN]
    SCR[Clinical Scribe<br/>STT + note drafting]
    RX[e-Prescription Service]
    PAY[Payment Orchestrator]
    LED[(Double-entry Ledger)]
    AUD[(Audit Log<br/>Merkle, append-only)]
    HSM[[HSM cluster]]
    NOT[Notifications<br/>push/SMS/email]
  end

  subgraph External
    D17[D17 — La Poste Tunisienne]
    FLO[Flouci]
    CARD[Card acquirer<br/>ClicToPay/SMT]
    BANK[Partner bank<br/>payout files/API]
    TT[TunTrust<br/>qualified certificates]
    CNOM[Ordre des Médecins<br/>registry]
  end

  PA & DA & LA & PH --> GW
  GW --> IAM & CON & DMP & DIR & SCH & TEL & RX & PAY
  CON --> PDP
  DMP --> PDP
  CON & IAM & RX --> HSM
  DMP & CON & IAM & RX & PAY --> AUD
  TEL --> SCR
  PAY --> LED
  PAY --> D17 & FLO & CARD & BANK
  RX --> TT
  IAM --> CNOM
```

### 4.3 Technology baseline (recommended, not mandated)

| Concern | Recommendation | Why |
|---------|----------------|-----|
| Service runtime | Kotlin/Spring or Go services on Kubernetes | Mature ecosystem and strong typing for financial and clinical domains |
| Clinical data model | HL7 **FHIR R4** resources, in an envelope (§6.2) | Interoperable with HIS/LIS vendors, and future-proof for a national health exchange |
| Operational DB | PostgreSQL 16 (row-level security, logical replication) | Transactional integrity; RLS gives a second tenancy guardrail |
| Object storage | S3-compatible store (MinIO/Ceph) in-country | Encrypted attachments and scans |
| Event backbone | Kafka or Redpanda with an outbox pattern | Event sourcing for the record, ledger and audit |
| Policy engine | AWS **Cedar** or **OPA/Rego** | Declarative, testable ABAC policies |
| Real-time media | **LiveKit** or **mediasoup** SFU + coturn | Self-hostable, supports WebRTC insertable streams for E2EE |
| Client crypto | libsodium / Tink; WebCrypto on web | Audited primitives |
| HSM | FIPS 140-2 Level 3 (or 140-3) network HSM, 2+ nodes | Root keys, signing, break-glass escrow |

---

## 5. Identity & Role-Based Access Control

### 5.1 Identity proofing (Know-Your-Patient / Know-Your-Practitioner)

| Actor | Assurance level | Proofing steps |
|-------|-----------------|----------------|
| Patient (standard) | **IAL2** | Mobile number + SMS OTP → **CIN** (8-digit national ID) capture, front and back, with OCR → selfie liveness match against the CIN photo → device key enrolment (§5.3) |
| Patient (foreign resident) | IAL2 | Passport or residence card instead of CIN, same liveness flow |
| Minor (< 18) | Delegated | Created by a guardian who is IAL2 itself. Birth extract (*extrait de naissance*) uploaded. Control transfers at 18 (§5.6) |
| Physician (private) | **IAL3** | CIN liveness + **CNOM registration number** verified against the Ordre's registry (API, or a manual check with a signed attestation) + specialty diploma + cabinet address. Then TunTrust certificate binding |
| Physician (public) | IAL3 | As for private, plus an affiliation attestation from the establishment (hospital or CSB director). Records the establishment ID and APC authorization, if any |
| Lab / Pharmacy | Organizational | Ministry authorization number + legal entity (RNE) + responsible biologist or pharmacist (CNOPT number). Gets an organization key pair with mTLS client certificates |
| Ops staff | Internal | Corporate IdP, hardware security keys, privileged access management. **No clinical-read role exists for staff** |

⚠ VERIFY: Whether the CNOM offers an API, or only a public list that needs periodic manual reconciliation.

### 5.2 Authentication

- **OIDC/OAuth 2.1** authorization server. Short-lived access tokens (5 min), proof-of-possession with **DPoP**, and refresh tokens rotated on every use.
- **Passkeys (WebAuthn/FIDO2)** are the primary factor for both patients and physicians. SMS OTP is a recovery or fallback factor only, and is never enough on its own to sign a consent.
- Physician sessions require **step-up authentication** (fresh biometric or passkey assertion) to sign a prescription, sign a note, accept a referral, or use break-glass.
- Device binding: each device gets a **device key** (non-exportable, hardware-backed). The user's identity key cross-signs it, so a new device cannot act without approval from an existing device or the recovery flow.

### 5.3 Key hierarchy & cryptographic identity

Every patient and every physician has a cryptographic identity, separate from their login.

```
Patient Identity Key (PIK)        Ed25519 signing + X25519 agreement
 │                                 private part: on device(s), hardware-backed
 │                                 backup: §5.3.3
 ├── Device Keys (DK_n)           one per device, cross-signed by PIK
 ├── Category Keys (CK_cat,epoch) symmetric AES-256 / XChaCha20 keys, one per
 │                                 (record category × key epoch); wrapped to PIK
 │                                 and to every active grantee
 │     └── Data Encryption Keys (DEK_entry)  one per record entry version,
 │                                             wrapped under CK
 └── Emergency Summary Key (ESK)  wraps the emergency summary only;
                                    escrowed in HSM for break-glass (§5.7)

Physician Identity Key (DIK)      Ed25519 + X25519, on device, hardware-backed
 └── TunTrust qualified certificate (X.509) bound to DIK, for legally
     binding signatures on prescriptions and notes
```

**Record categories** are the unit of consent. They are fine enough to protect sensitive data and coarse enough to be usable:

| Category code | Contents | Default sensitivity |
|---|---|---|
| `GEN` | Demographics, allergies, problem list, vaccinations, vitals | Standard |
| `MED` | Prescriptions, medication history | Standard |
| `LAB` | Lab orders and results | Standard |
| `IMG` | Imaging reports | Standard |
| `NOTE` | Clinical notes, consultation reports, discharge summaries | Standard |
| `MH` | Mental health, psychiatry, psychology | **Sensitive**: excluded from "share all" unless ticked explicitly |
| `SRH` | Sexual and reproductive health, HIV, STI, pregnancy termination | **Sensitive** |
| `GEN-T` | Genetic testing | **Sensitive** |
| `EMG` | Emergency summary (a derived view: allergies, blood group, chronic conditions, current meds, emergency contact) | Break-glass eligible |

#### 5.3.1 Encryption of a record entry

1. The author's client generates a random `DEK_entry`.
2. The FHIR payload and attachments are encrypted with `DEK_entry` (AES-256-GCM or XChaCha20-Poly1305), with AAD = `entry_id ‖ version ‖ patient_id ‖ category`.
3. `DEK_entry` is wrapped under the current `CK_cat,epoch`.
   - **Write-only authors** (labs, or a physician with `append` but no `read`) do not hold `CK`. They wrap `DEK_entry` to the **patient's public key** (sealed box) instead. The patient's device re-wraps it under `CK` at the next sync. This "drop-box" path means anyone with a legitimate encounter can *contribute* data without being able to *read* the rest of the record.
4. The author signs `(entry_id, version, hash(ciphertext), hash(prev_version), author_id, timestamp)` with their identity key. Physicians also sign with their TunTrust certificate when the entry is a legal document.

#### 5.3.2 Granting access = key wrapping

When the patient approves a grant for categories {C1…Cn}, the patient's device:
1. Fetches the grantee's DIK public key and **verifies its certificate chain** (E-Doctour practitioner CA → CNOM-verified attestation, optionally TunTrust).
2. For each category in scope, wraps every epoch's `CK_cat,epoch` that falls in the grant's time window to the grantee's X25519 key.
3. Uploads the key envelopes together with the signed **Consent Grant** (§5.4).

The server never sees an unwrapped `CK` or `DEK`.

**Large-record optimization (P1).** For patients with thousands of entries, use **proxy re-encryption** (e.g. Umbral). The patient issues a re-encryption key fragment `rk(P→Dr)` to the server, which transforms envelopes for the physician without seeing plaintext. Threshold PRE (k-of-n proxies) prevents a single server node from re-encrypting on its own.

#### 5.3.3 Patient key recovery (lost or stolen phone)

The patient must choose **at least one** method at onboarding. Two are recommended.

| Method | Mechanism | Trade-off |
|--------|-----------|-----------|
| **Encrypted backup** | PIK encrypted with a key derived from a recovery passphrase (Argon2id, m=256 MiB) and stored on the platform | Patient must remember the passphrase |
| **Social recovery** | PIK split by **Shamir 2-of-3** among trusted contacts (family members who are also users). Shares are encrypted to their keys | Needs other users. Culturally fits family-managed care |
| **Assisted custodial recovery** | A 3rd Shamir share is held in the HSM. It is released only after in-person IAL2 re-proofing at a partner point (e.g. a La Poste office or partner pharmacy, ⚠ VERIFY partnership), plus a 72 h cooling-off period with notification to all of the patient's devices and contacts | Strongest fallback. Adds operational cost |

When recovery completes, every existing device is revoked, a new PIK is generated, and all CKs are rotated to a new epoch.

#### 5.3.4 Assisted mode (no smartphone, or low digital literacy)

For patients without a capable device, the PIK is held in the HSM in a **per-patient custodial partition**. The patient authorizes actions with SMS OTP or a voice call with OTP. The HSM signs grants on the patient's behalf only after receiving that OTP. The mode is marked `assurance=custodial` on every grant and is clearly disclosed. The patient can upgrade to self-custody at any time, which triggers PIK migration and CK rotation.

### 5.4 Consent model

A **Consent Grant** is a patient-signed capability. It is stored on the consent ledger and checked on every access.

```json
{
  "type": "edoctour.consent.grant/v1",
  "grant_id": "cg_01JF8Q4...",
  "patient": { "id": "pat_...", "pik_fpr": "ed25519:9f2c..." },
  "grantee": {
    "kind": "practitioner",            // practitioner | organization | care_team
    "id": "prc_...",
    "dik_fpr": "ed25519:a41b...",
    "org_id": "org_...",               // where the care happens (sector-agnostic)
    "specialty": "cardiology"
  },
  "scope": {
    "categories": ["GEN", "MED", "LAB", "NOTE"],
    "exclude_entries": ["ent_..."],    // patient can hide specific entries
    "time_window": { "from": "2019-01-01", "to": null },   // history visible
    "include_future": true              // entries created while grant is active
  },
  "permissions": ["read", "append", "prescribe", "order_lab", "refer"],
  "purpose": "treatment",              // treatment | referral | second_opinion | emergency
  "context": { "encounter_id": "enc_...", "referral_id": "ref_..." },
  "delegation": { "allowed": false },  // may grantee re-share? default no
  "not_before": "2026-12-13T09:00:00+01:00",
  "expires_at": "2027-03-13T09:00:00+01:00",
  "assurance": "self_custody",          // self_custody | custodial | otp_fallback
  "prev_grant_id": null,                // set when renewing / narrowing
  "nonce": "b64...",
  "sig": { "alg": "EdDSA", "kid": "pik:9f2c...", "value": "b64..." }
}
```

**Rules**

- **Default expiry**: 90 days for `treatment`, 30 days for `second_opinion`, and the encounter's duration + 7 days for one-off teleconsultations. The patient can choose "until revoked" for their *médecin de famille*.
- **Minimum necessary**: the request UI pre-selects categories based on the physician's specialty and purpose (e.g. a cardiologist gets GEN+MED+LAB+NOTE). Sensitive categories are never pre-selected.
- **Narrowing**: the patient can always narrow a requested scope before signing. The requester sees what was granted, not what was refused, to avoid implicit disclosure.
- **Revocation**: a signed `edoctour.consent.revoke/v1` message. The effect is described in §5.5.3.
- **Permissions vocabulary**

| Permission | Allows |
|---|---|
| `read` | Decrypt and view entries in scope |
| `append` | Create new entries (drop-box path if no `read`) |
| `prescribe` | Issue e-prescriptions attached to the record |
| `order_lab` | Create lab orders that labs can fulfil into the record |
| `refer` | *Initiate* a referral handshake. Does **not** let the grantee share data itself (§5.5) |

### 5.5 Access control model

#### 5.5.1 Roles (RBAC) and attributes (ABAC)

RBAC defines **what kind of action** a role can attempt. ABAC, driven by consent, decides **whether this action is allowed on this patient's data now**.

| Capability ↓ / Role → | Patient | Guardian | Physician | Emergency Physician | Lab | Pharmacist | Ops | Auditor (DPO) |
|---|---|---|---|---|---|---|---|---|
| Read own/ward record | ✅ | ✅ (ward) | — | — | — | — | — | — |
| Read patient record | — | — | **Grant required** | **Grant or break-glass** | — | — | ❌ | ❌ (metadata only) |
| Append entry | ✅ (patient-reported) | ✅ | Grant `append` | Break-glass session | Lab order ref or grant `append` | Dispense record only | ❌ | ❌ |
| Issue e-prescription | — | — | Grant `prescribe` | Break-glass session | — | — | ❌ | ❌ |
| Verify prescription | — | — | ✅ (own) | — | — | ✅ (QR token) | ❌ | ❌ |
| Grant/revoke consent | ✅ | ✅ (ward) | — | — | — | — | ❌ | ❌ |
| Initiate referral | — | — | Grant `refer` | — | — | — | ❌ | ❌ |
| View access log | ✅ (own) | ✅ (ward) | Own actions | Own actions | Own actions | Own actions | Metadata, pseudonymized | ✅ full metadata |
| Manage practitioner verification | — | — | — | — | — | — | ✅ | — |
| Financial operations | Own payments | Ward payments | Own payouts | — | — | — | ✅ (ledger, no clinical) | ✅ (read-only) |

#### 5.5.2 Access decision flow

```mermaid
sequenceDiagram
  autonumber
  participant C as Physician client
  participant GW as API Gateway
  participant DMP as Record Service (PEP)
  participant PDP as Policy Engine
  participant CON as Consent & Key Service
  participant AUD as Audit Log

  C->>GW: GET /patients/{pid}/entries?category=LAB  (DPoP token)
  GW->>DMP: forward (authenticated principal, device, IAL)
  DMP->>CON: active grants(pid, practitioner)
  CON-->>DMP: grant cg_… (scope, perms, expiry, revoked?)
  DMP->>PDP: decide(principal, action=read, resource=LAB, grant, context)
  PDP-->>DMP: PERMIT (+ obligations: log, watermark)
  DMP->>AUD: append access_event (permit, purpose, grant_id)
  DMP-->>C: ciphertext entries + DEK envelopes (wrapped under CK)
  C->>CON: GET key envelopes for (CK_LAB, epochs) addressed to my DIK
  CON-->>C: wrapped CKs
  Note over C: Client unwraps CK → DEK → decrypts locally.<br/>Plaintext never leaves the client.
```

Example policy in Cedar:

```cedar
permit (
  principal is Practitioner,
  action == Action::"read",
  resource is RecordEntry
) when {
  principal.verified &&
  principal.ial >= 3 &&
  context.grant.patient == resource.patient &&
  context.grant.grantee == principal &&
  context.grant.permissions.contains("read") &&
  context.grant.scope.categories.contains(resource.category) &&
  !(context.grant.scope.exclude_entries.contains(resource.id)) &&
  resource.effective_date >= context.grant.scope.from &&
  context.now < context.grant.expires_at &&
  !context.grant.revoked
};
```

#### 5.5.3 Revocation semantics

Revocation has to be honest about what cryptography can and cannot undo.

1. **Immediately** (P95 < 5 s): the consent ledger marks the grant revoked and the policy engine denies all further reads. The server stops serving ciphertext and key envelopes to the grantee.
2. **Key rotation**: the patient's device creates a new epoch `CK_cat,epoch+1` for each affected category. New entries use the new epoch, so the revoked party could not decrypt future data even if the server were compromised.
3. **What cannot be undone**: data the physician already viewed, and data they lawfully copied into their own professional record (medical-legal duty). The UI tells the patient this in plain language.
4. Revocation never deletes entries that the revoked physician *authored*. Those belong to the patient's record.

### 5.6 Delegation & lifecycle events

| Event | Behaviour |
|---|---|
| Guardian of minor | Guardian holds a **delegation credential** signed by the platform after proofing, which lets them sign grants for the ward. Two-guardian setups are supported, with either guardian able to sign |
| Minor turns 18 | 30 days in advance, the minor is invited to proof as IAL2. On activation, a new PIK is generated on the minor's device, CKs are rotated, and guardian access ends unless the new adult re-grants it |
| Minor confidentiality (P1) | Adolescents aged 16–17 can mark specific `SRH`/`MH` entries hidden from the guardian, where clinically and legally allowed. ⚠ VERIFY under Tunisian law |
| Caregiver for adult | The adult patient grants a *caregiver* delegation with a limited scope (e.g. book, pay, view `MED` only) |
| Patient death | A death declaration (certificate uploaded by a physician or family) freezes the record to read-only. Access by heirs or physicians follows legal rules. ⚠ VERIFY |
| Physician leaves practice / struck off | All of their grants are suspended automatically. Their signed entries stay valid, and their certificate status is recorded at signing time |

### 5.7 Break-glass emergency access

- **Eligibility**: users with the `EmergencyPhysician` role (verified affiliation with an urgences department or SAMU), **and** a patient who has not opted out of emergency access (opt-out is available but discouraged, with an explanation).
- **Scope**: the `EMG` emergency summary only. Full-record access needs either a normal grant or a second break-glass step that requires co-signature by a second emergency physician (P1).
- **Mechanism**: the `ESK` is escrowed in the HSM. Release requires a step-up authenticated physician, a patient identifier (CIN, QR from a medical card, or a biometric match from the hospital's own system), a reason code and free-text justification, and a **2-person rule** at P1.
- **Afterwards**: the patient (and emergency contact) is notified immediately. A DPO review queue receives the event, and the access is reviewed within 72 h. Any abuse is reported to the CNOM.
- **Time-box**: the session ends after 24 h. A normal consent grant is then required.

### 5.8 Cross-Specialty Transfer — the Referral Handshake

This is the core interaction between physicians. It moves a patient (and the relevant slice of the record) from a **referring physician (A)** to a **receiving physician (B)**, possibly across sectors. The patient stays in control throughout.

#### 5.8.1 Design requirements

- **Patient-authorized**: B gets no data without a patient signature. A cannot share on the patient's behalf, even with the `refer` permission.
- **Minimum necessary, pre-curated**: A proposes the clinically relevant subset. The patient can narrow it, and can never be forced to widen it.
- **Non-repudiation**: every step is signed by its actor, so A, P and B each hold a verifiable receipt.
- **Bound to a recipient**: keys are wrapped to B's verified DIK. They cannot be forwarded or used by anyone else.
- **Asynchronous**: works when the parties are online at different times, with explicit timeouts.

#### 5.8.2 State machine

```mermaid
stateDiagram-v2
  [*] --> DRAFTED : A creates referral
  DRAFTED --> PENDING_PATIENT : A signs & submits
  PENDING_PATIENT --> PATIENT_APPROVED : P signs grant (possibly narrowed)
  PENDING_PATIENT --> DECLINED : P declines
  PENDING_PATIENT --> EXPIRED : no response in 7 days (configurable, urgent = 24 h)
  PATIENT_APPROVED --> ACCEPTED : B signs acceptance
  PATIENT_APPROVED --> REJECTED_BY_RECEIVER : B rejects (reason) → P may redirect
  PATIENT_APPROVED --> EXPIRED : B no response in 7 days
  ACCEPTED --> ACTIVE : first encounter booked / data opened
  ACTIVE --> COMPLETED : B sends response letter (compte-rendu) back
  ACTIVE --> REVOKED : P revokes
  COMPLETED --> [*]
  DECLINED --> [*]
  EXPIRED --> [*]
  REVOKED --> [*]
  REJECTED_BY_RECEIVER --> PENDING_PATIENT : P selects alternate B'
```

#### 5.8.3 Protocol

```mermaid
sequenceDiagram
  autonumber
  participant A as Referring Dr A (client)
  participant S as E-Doctour (Consent & Key Svc)
  participant P as Patient device
  participant B as Receiving Dr B (client)

  Note over A: A holds grant with "refer" permission
  A->>S: ReferralIntent{ref_id, patient, target: B or specialty+filters,<br/>urgency, clinical_question, proposed_scope, letter_ciphertext*},<br/>signed by DIK_A
  Note right of A: *Referral letter encrypted under a fresh DEK,<br/>wrapped to patient PIK (drop-box path)
  S->>S: Verify sig_A, A's grant includes "refer", B verified & active
  S->>P: Push notification "Dr A proposes to refer you to Dr B (Cardiology)"
  P->>S: Fetch intent, B's DIK cert, B's directory profile
  P->>P: Verify sig_A and B's cert chain (CNOM-attested)
  P->>P: Patient reviews scope: toggles categories / hides entries
  P->>P: Build ConsentGrant{grantee=B, purpose=referral,<br/>context.referral_id, scope', expires} and sign with PIK
  P->>P: Wrap CK_cat,epoch for each cat in scope' → DIK_B<br/>Re-wrap referral-letter DEK → DIK_B
  P->>S: Upload grant + key envelopes + PatientApproval{ref_id, hash(grant)} signed by PIK
  S->>S: Verify, persist, state = PATIENT_APPROVED, audit
  S->>B: Notify "New referral from Dr A for patient X"
  B->>S: Fetch intent + grant (sees granted scope only)
  B->>B: Verify sig_A, sig_P, grant hash chain
  B->>S: ReferralAcceptance{ref_id, hash(intent), hash(grant), proposed slot?} signed by DIK_B
  S->>S: state = ACCEPTED, audit
  S-->>A: Receipt{ref_id, accepted_by B, ts} (no info on narrowed scope)
  S-->>P: Receipt + booking link (payment if private, §8)
  Note over B: On consultation, B decrypts scoped data locally.
  B->>S: ResponseLetter (compte-rendu) entry, encrypted & signed,<br/>shared back to A if P's grant to A still active
  S->>S: state = COMPLETED
```

#### 5.8.4 Referral types

| Type | A's access after acceptance | Typical use |
|---|---|---|
| **Consultation referral** (*avis spécialisé*) | Unchanged. A receives B's response letter | GP → cardiologist for an opinion |
| **Transfer of care** | A's grant is downgraded to `read` on `NOTE` from B only, then expires 30 days later unless the patient keeps it | Hand-off to a long-term specialist |
| **Co-management** | Both keep full grants. A **care team** grantee is created | Diabetes managed jointly by GP and endocrinologist |
| **Open referral** (to a specialty, no named B) | Same as consultation | Patient picks any matching B from a filtered directory list. Keys are wrapped only after the patient picks B |

#### 5.8.5 Handshake edge cases

- **B is not on the platform yet**: A can invite B by email or phone. The referral waits in `PENDING_PATIENT` with target "invited", and keys are wrapped only once B is verified (IAL3). The intent expires after 14 days.
- **Patient offline**: SMS with a deep link. If the patient uses assisted mode, consent is given by OTP and the HSM signs (`assurance=custodial`).
- **Urgent referral**: 24 h timeouts, and push and SMS escalation to the patient's emergency contact *asking them to prompt the patient*. Nothing is ever approved on the patient's behalf.
- **A's grant expires during the handshake**: the referral already in flight is unaffected. It is evaluated on the patient's grant to B.
- **Replay or tampering**: every message carries a `ref_id`, a nonce, and the hash of the previous message. The server rejects any out-of-order or duplicate transition.

---

## 6. Shared Medical Record (DMP) Architecture

### 6.1 Design principles

1. **One logical record per patient**, aggregated from every organization in either sector. Organizations are contributors, not owners.
2. **FHIR-aligned content, envelope-wrapped storage.** The clinical payload is a FHIR R4 resource (or bundle) inside an encrypted envelope. The server sees only the minimal cleartext metadata it needs for routing, sync and audit.
3. **Event-sourced and append-only.** Every change is a new signed version. The current state is a projection.
4. **Provenance on everything**: who authored it, in what role, at which organization (with its sector), under which grant, and from which source system.

### 6.2 Envelope model (cleartext vs encrypted)

| Field | Cleartext? | Why |
|---|---|---|
| `entry_id`, `version`, `patient_id` | ✅ | Routing and sync |
| `category` | ✅ | Policy enforcement and key selection |
| `resource_type` (e.g. `MedicationRequest`) | ✅ | Client rendering, and policy for prescriptions |
| `effective_date` (day granularity) | ✅ | Time-window grants and timeline sync |
| `author_practitioner_id`, `author_org_id` | ✅ | Provenance and audit. **The org's sector is derivable, and that is acceptable** |
| `status` (`current`, `amended`, `entered_in_error`) | ✅ | Projection |
| `content_hash`, `prev_version_hash`, signatures | ✅ | Integrity chain |
| Diagnosis codes, drug names, values, free text, attachments | ❌ **encrypted** | Clinical content |
| Searchable tokens (P1) | Blind index (HMAC under a patient-held key) | Lets the patient's own client search server-side (e.g. "HbA1c") without exposing terms to the server |

> **Accepted metadata leakage.** The server learns *that* a patient has, say, an `SRH`-category entry from a given
> clinic on a given day. To reduce this, sensitive categories (`MH`, `SRH`, `GEN-T`) are stored under a single cleartext
> label `SENSITIVE`. The real category sits inside the ciphertext. Policy enforcement for those
> entries relies on the cryptographic layer, plus a server-side grant flag `sensitive_any`.

### 6.3 Logical schema

The schema below describes the platform's **storage** model in PostgreSQL. Clinical payload schemas follow FHIR R4 profiles (§6.4).

```sql
-- Abridged: app_user (auth accounts), appointment/slot, payment and ledger tables
-- are owned by their respective services and omitted here.

-- ─────────────── Identity & directory ───────────────
CREATE TABLE organization (
  org_id            UUID PRIMARY KEY,
  legal_name        TEXT NOT NULL,
  org_type          TEXT NOT NULL CHECK (org_type IN
                    ('cabinet','clinique','hopital_universitaire','hopital_regional',
                     'hopital_circonscription','csb','laboratoire','pharmacie','centre_imagerie')),
  sector            TEXT NOT NULL CHECK (sector IN ('public','private')),  -- directory only
  ministry_auth_no  TEXT,
  rne_id            TEXT,                -- Registre National des Entreprises (private)
  governorate       TEXT NOT NULL,       -- one of 24 gouvernorats
  delegation        TEXT,
  geo               GEOGRAPHY(POINT),
  cnam_convention   BOOLEAN DEFAULT FALSE,
  mtls_cert_fpr     TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE practitioner (
  practitioner_id   UUID PRIMARY KEY,
  user_id           UUID UNIQUE NOT NULL REFERENCES app_user(user_id),
  profession        TEXT NOT NULL CHECK (profession IN
                    ('medecin','dentiste','sage_femme','biologiste','pharmacien','kine','psychologue')),
  cnom_number       TEXT UNIQUE,          -- or CNOPT / other order number
  specialties       TEXT[] NOT NULL,      -- controlled vocabulary
  dik_public        BYTEA NOT NULL,       -- Ed25519/X25519 public identity
  tuntrust_cert     BYTEA,                -- X.509 qualified cert (DER)
  verification      TEXT NOT NULL CHECK (verification IN ('pending','verified','suspended','revoked')),
  verified_at       TIMESTAMPTZ,
  languages         TEXT[] DEFAULT '{ar,fr}'
);

CREATE TABLE practitioner_role (            -- a practitioner can work in several orgs/sectors
  role_id           UUID PRIMARY KEY,
  practitioner_id   UUID NOT NULL REFERENCES practitioner,
  org_id            UUID NOT NULL REFERENCES organization,
  role_kind         TEXT NOT NULL,        -- 'titulaire','assistant','interne','urgentiste','apc'
  teleconsult_enabled BOOLEAN DEFAULT FALSE,
  fee_millimes      INTEGER,              -- consultation fee in millimes (1 TND = 1000)
  payout_target     TEXT CHECK (payout_target IN ('practitioner','organization')),
  valid_from        DATE NOT NULL,
  valid_to          DATE
);

CREATE TABLE patient (
  patient_id        UUID PRIMARY KEY,
  user_id           UUID UNIQUE REFERENCES app_user(user_id),  -- NULL for minors without account
  cin_hash          BYTEA UNIQUE,         -- HMAC-SHA256(CIN, pepper in HSM); no raw CIN stored here
  pik_public        BYTEA NOT NULL,
  custody_mode      TEXT NOT NULL CHECK (custody_mode IN ('self','custodial')),
  emergency_opt_out BOOLEAN DEFAULT FALSE,
  demographics_ct   BYTEA NOT NULL,       -- encrypted (name, DOB, sex, address) under CK_GEN
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE delegation (
  delegation_id     UUID PRIMARY KEY,
  patient_id        UUID NOT NULL REFERENCES patient,
  delegate_user_id  UUID NOT NULL REFERENCES app_user,
  kind              TEXT CHECK (kind IN ('guardian','caregiver','legal_representative')),
  scope             JSONB NOT NULL,
  credential_sig    BYTEA NOT NULL,
  valid_from        TIMESTAMPTZ NOT NULL,
  valid_to          TIMESTAMPTZ
);

-- ─────────────── Consent & keys ───────────────
CREATE TABLE consent_grant (
  grant_id          UUID PRIMARY KEY,
  patient_id        UUID NOT NULL REFERENCES patient,
  grantee_kind      TEXT NOT NULL,
  grantee_id        UUID NOT NULL,
  purpose           TEXT NOT NULL,
  permissions       TEXT[] NOT NULL,
  categories        TEXT[] NOT NULL,
  sensitive_any     BOOLEAN NOT NULL DEFAULT FALSE,
  window_from       DATE,
  include_future    BOOLEAN NOT NULL,
  not_before        TIMESTAMPTZ NOT NULL,
  expires_at        TIMESTAMPTZ,
  assurance         TEXT NOT NULL,
  prev_grant_id     UUID REFERENCES consent_grant,
  signed_document   BYTEA NOT NULL,       -- canonical JSON (JCS) + signature
  revoked_at        TIMESTAMPTZ,
  revocation_doc    BYTEA
);
CREATE INDEX ON consent_grant (patient_id, grantee_id) WHERE revoked_at IS NULL;

CREATE TABLE key_envelope (
  envelope_id       UUID PRIMARY KEY,
  patient_id        UUID NOT NULL,
  key_kind          TEXT NOT NULL CHECK (key_kind IN ('CK','DEK','ESK','LETTER')),
  key_ref           TEXT NOT NULL,        -- e.g. 'CK:LAB:7' or 'DEK:ent_…:v3'
  recipient_kind    TEXT NOT NULL,        -- 'patient','practitioner','org','hsm'
  recipient_id      UUID NOT NULL,
  recipient_key_fpr TEXT NOT NULL,
  wrapped_key       BYTEA NOT NULL,       -- sealed box / HPKE ciphertext
  grant_id          UUID REFERENCES consent_grant,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (key_ref, recipient_id, recipient_key_fpr)
);

-- ─────────────── Clinical record (envelope) ───────────────
CREATE TABLE record_entry (                 -- logical entry (stable identity)
  entry_id          UUID PRIMARY KEY,
  patient_id        UUID NOT NULL REFERENCES patient,
  category_label    TEXT NOT NULL,        -- GEN/MED/LAB/IMG/NOTE/SENSITIVE/EMG
  resource_type     TEXT NOT NULL,        -- FHIR type
  encounter_id      UUID REFERENCES encounter,
  current_version   INTEGER NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('current','amended','entered_in_error','superseded')),
  effective_date    DATE NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE entry_version (                -- immutable; INSERT-only (enforced by trigger + grants)
  entry_id          UUID NOT NULL REFERENCES record_entry,
  version           INTEGER NOT NULL,
  change_kind       TEXT NOT NULL CHECK (change_kind IN
                    ('create','amend','correct','entered_in_error','append_addendum','import')),
  change_reason     TEXT,                 -- required for correct / entered_in_error
  author_kind       TEXT NOT NULL,        -- practitioner | patient | lab | system_import
  author_id         UUID NOT NULL,
  author_org_id     UUID REFERENCES organization,
  grant_id          UUID REFERENCES consent_grant,
  source_system     TEXT,                 -- 'edoctour','his:CHU-SAHLOUL','lis:…','scan'
  ciphertext_uri    TEXT NOT NULL,        -- object store pointer
  ciphertext_hash   BYTEA NOT NULL,       -- SHA-256
  prev_version_hash BYTEA,                -- hash chain within the entry
  key_epoch         INTEGER NOT NULL,
  author_sig        BYTEA NOT NULL,       -- Ed25519 over canonical header
  legal_sig         BYTEA,                -- CAdES/XAdES with TunTrust cert (prescriptions, reports)
  recorded_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (entry_id, version)
);

CREATE TABLE encounter (
  encounter_id      UUID PRIMARY KEY,
  patient_id        UUID NOT NULL REFERENCES patient,
  practitioner_id   UUID NOT NULL REFERENCES practitioner,
  org_id            UUID NOT NULL REFERENCES organization,
  modality          TEXT CHECK (modality IN ('video','audio','in_person','async_message')),
  appointment_id    UUID REFERENCES appointment,
  referral_id       UUID REFERENCES referral,
  started_at        TIMESTAMPTZ,
  ended_at          TIMESTAMPTZ,
  status            TEXT NOT NULL          -- see §7.6
);

CREATE TABLE referral (
  referral_id       UUID PRIMARY KEY,
  patient_id        UUID NOT NULL REFERENCES patient,
  from_practitioner UUID NOT NULL REFERENCES practitioner,
  to_practitioner   UUID REFERENCES practitioner,   -- NULL for open referral until chosen
  to_specialty      TEXT,
  referral_type     TEXT NOT NULL CHECK (referral_type IN ('consultation','transfer','co_management')),
  urgency           TEXT NOT NULL CHECK (urgency IN ('routine','urgent')),
  state             TEXT NOT NULL,
  intent_doc        BYTEA NOT NULL,       -- signed by A
  approval_doc      BYTEA,                -- signed by P
  acceptance_doc    BYTEA,                -- signed by B
  grant_id          UUID REFERENCES consent_grant,
  expires_at        TIMESTAMPTZ NOT NULL,
  updated_at        TIMESTAMPTZ NOT NULL
);

-- ─────────────── e-Prescription index (no clinical content) ───────────────
CREATE TABLE prescription_token (
  rx_id             UUID PRIMARY KEY,
  entry_id          UUID NOT NULL REFERENCES record_entry,
  prescriber_id     UUID NOT NULL REFERENCES practitioner,
  issued_at         TIMESTAMPTZ NOT NULL,
  valid_until       TIMESTAMPTZ NOT NULL,
  renewals_allowed  SMALLINT NOT NULL DEFAULT 0,
  dispense_state    TEXT NOT NULL CHECK (dispense_state IN ('issued','partially_dispensed','dispensed','cancelled','expired')),
  verify_token_hash BYTEA NOT NULL,       -- hash of the QR secret; QR holds secret + DEK for pharmacist view
  legal_sig         BYTEA NOT NULL
);

-- ─────────────── Audit (separate database, append-only) ───────────────
CREATE TABLE audit_event (
  seq               BIGINT PRIMARY KEY,   -- gapless, assigned by log service
  ts                TIMESTAMPTZ NOT NULL,
  actor_kind        TEXT NOT NULL,
  actor_id          UUID NOT NULL,
  actor_org_id      UUID,
  on_behalf_of      UUID,                 -- delegation / custodial
  action            TEXT NOT NULL,        -- read, append, grant, revoke, break_glass, export, sign_rx, login...
  patient_id        UUID,
  resource_ref      TEXT,                 -- 'entry:…:v3', 'grant:…'
  decision          TEXT NOT NULL CHECK (decision IN ('permit','deny')),
  policy_id         TEXT,
  grant_id          UUID,
  purpose           TEXT,
  reason_text_ct    BYTEA,                -- break-glass justification (encrypted to patient + DPO)
  client_ip_trunc   INET,                 -- /24 truncated
  device_id         UUID,
  request_id        UUID NOT NULL,
  prev_hash         BYTEA NOT NULL,
  event_hash        BYTEA NOT NULL        -- SHA-256(prev_hash ‖ canonical(event))
);
```

### 6.4 Clinical content profiles (inside the ciphertext)

| Content | FHIR R4 resource(s) | Coding systems |
|---|---|---|
| Problem list / diagnoses | `Condition` | **ICD-10** (WHO; CIM-10 in the public sector). ICD-11 mapping later (P2) |
| Allergies | `AllergyIntolerance` | Substance → DCI (INN) + local product codes |
| Medications / prescriptions | `MedicationRequest`, `MedicationStatement`, `MedicationDispense` | **DCI/INN** + the **Tunisian medicines nomenclature** (DPM marketing authorizations (*AMM*) / PCT product list) + **ATC**. ⚠ VERIFY data licensing |
| Lab results | `DiagnosticReport` + `Observation` | **LOINC** (mapping tables per partner lab), UCUM units |
| Clinical notes | `Composition` (SOAP sections) + `DocumentReference` | LOINC document types |
| Imaging reports | `DiagnosticReport` + `DocumentReference` (PDF) | LOINC / RadLex (P2) |
| Vitals | `Observation` (vital-signs profile) | LOINC |
| Vaccinations | `Immunization` | National vaccination calendar codes |
| Encounters | `Encounter` | — |
| Referrals | `ServiceRequest` + `Communication` | — |
| Patient-uploaded scans | `DocumentReference` (status `preliminary`, author = patient) | OCR extraction is optional (P1) and done on-device |

**Provenance**: each version also carries a FHIR `Provenance` resource inside the ciphertext. It records agent, role, organization and sector, and the source system.

### 6.5 Versioning rules

| Change kind | When | Effect |
|---|---|---|
| `create` | New entry | v1 |
| `amend` | Author updates content (e.g. adds a missed detail) within 24 h | New version. The previous one is marked `superseded`. The diff is visible |
| `append_addendum` | Any later addition by the author or another granted physician | New version that **adds** a dated addendum section. Prior text is preserved verbatim |
| `correct` | Factual error found after 24 h | Mandatory `change_reason`. Both versions are visible, with the correction flagged |
| `entered_in_error` | Wrong patient, or wrong document | Hidden from the default timeline and kept for audit. Mandatory reason. **Notifies the patient and every grantee who read it** |
| `import` | Bulk import from a HIS/LIS, or a patient scan | Source system recorded. Lower trust badge until a physician confirms it |

- **Only the original author** (or their organization's designated deputy) may `amend` or `correct`. Other physicians may only add addenda.
- A **prescription is never edited**. A change means `cancel` plus a new prescription.
- Every version is signed. Clients **verify the signature and hash chain** before display and show a red integrity banner on failure.

### 6.6 Audit trail

- **Append-only log service** with a gapless sequence and a hash chain (`event_hash = H(prev_hash ‖ event)`).
- Every hour the service builds a **Merkle tree** over the batch and publishes a **Signed Tree Head (STH)**, signed with an HSM key. STHs are mirrored to an independent witness, such as the external auditor or a notary service, so tampering by insiders is detectable.
- **What is logged**: every authentication, every policy decision (permit *and* deny), every key-envelope fetch, grant, revocation, break-glass, signature, export, payment state change, and admin action.
- **Patient-facing access log**: a human-readable timeline ("Dr Ben Salah, cardiologist, Clinique X, viewed your lab results on 12 Dec 2026 at 10:42, under your grant of 3 Dec"), with a "Report suspicious access" button that opens a DPO case.
- **Retention**: audit events are kept at least as long as the record itself. ⚠ VERIFY the legal minimum.
- **Isolation**: the audit DB is a separate cluster with separate credentials. Ops cannot delete from it, not even with DBA rights (write-once storage with object lock for the archives).

### 6.7 Interoperability & ingestion

| Source | Interface | Notes |
|---|---|---|
| Physician app (native) | E-Doctour FHIR API (REST, JSON) with client-side encryption SDK | Reference implementation |
| Private practice software | **SMART on FHIR** app launch + E-Doctour SDK | Lets existing cabinet software read and write with patient consent |
| Labs (LIS) | HL7 v2 ORU^R01 or FHIR `DiagnosticReport`, through an **on-prem connector** that encrypts locally to the patient's key | The lab never needs `read`. It uses the drop-box path with a lab-order reference or a patient-presented QR |
| Public hospitals (HIS) | Same connector pattern. Batch export of discharge summaries | Phase 2. Depends on Ministry partnership |
| Patient scans | Camera → on-device PDF/A + optional OCR → `DocumentReference` | Marked "patient-provided" |
| Export | Patient can export a full **FHIR Bundle (JSON) + PDF summary**, encrypted to a passphrase | Right of access and portability |

---

## 7. Telemedicine & Consultation Workflow

### 7.1 Unified directory & booking

- **One directory for both sectors**, with search by specialty, governorate/city, sector, language, gender, price range, CNAM-conventioned status, teleconsultation availability, next available slot and rating (P1, verified-encounter reviews only).
- **Public-sector listings** show institutional consultations (e.g. hospital outpatient teleconsultation programmes) and any APC private slots, labelled clearly.
- **Slot engine**: practitioners publish availability templates per `practitioner_role`. Slots hold for 10 min while payment completes. Overbooking is prevented with row-level locking. Time zone is **Africa/Tunis** (UTC+1, no DST).
- **Booking types**: video, audio-only, in-person (booking only), or asynchronous second opinion (P1).

### 7.2 Pre-consultation

1. **Payment** (private consultations): authorize or capture upfront through the payment orchestrator (§8). The booking is confirmed only on payment success.
2. **Consent prompt**: when the booking is confirmed, the patient is asked to grant the physician access. Pre-selected scope is based on specialty, and the default expiry is encounter end + 7 days. The patient can skip; the physician then sees only what is shared in-call.
3. **Pre-consult questionnaire**: reason for visit, symptoms, current meds, and optional photo upload (e.g. a dermatology lesion). It is encrypted as a patient-authored entry.
4. **Device check**: camera, mic and bandwidth test. Below 300 kbps the patient is advised that audio-only is recommended.
5. **Reminders**: push + SMS at T-24 h and T-15 min. A Darija or French voice reminder for assisted-mode patients (P1).

### 7.3 Live video consultation

```mermaid
flowchart LR
  P[Patient client] -- WebRTC (DTLS-SRTP) + SFrame E2EE --> SFU[SFU in Tunisia]
  D[Physician client] -- WebRTC (DTLS-SRTP) + SFrame E2EE --> SFU
  SFU -. forwards encrypted frames only .- SFU
  P & D -- signaling (WSS, authenticated) --> SIG[Signaling svc]
  P & D -- fallback relay --> TURN[TURN/TLS 443]
```

| Aspect | Specification |
|---|---|
| Transport | WebRTC. ICE with STUN/TURN. TURN over TLS on 443 for restrictive networks |
| E2EE | **SFrame** (RFC 9605) through insertable streams. The per-call media key is derived from an MLS group or a simple X25519 exchange between the two identity keys and **verified against the DIK/PIK**. The SFU sees only encrypted frames |
| Codecs | Opus (audio, with in-band FEC and DTX). VP8/VP9 SVC or H.264 for video. Simulcast for adaptive quality |
| Bandwidth adaptation | Target ≥ 150 kbps for video at 360p. **Auto-fallback to audio-only** below a threshold, and **auto-reconnect** within 60 s without losing the session |
| Multi-party | Up to 4 participants: patient, physician, interpreter or family member (patient-invited), and a second physician (tele-expertise) |
| In-call features | Encrypted chat. File share (encrypted, saved to the record when the patient agrees). Screen share by the physician to explain results. Patient snapshot capture for dermatology and wounds, with patient consent per capture |
| Recording | **Off by default and not offered in v1.** If added later (P2), it needs explicit dual consent and E2EE storage in the patient's record |
| Identity check at call start | The physician's verified photo and CNOM number are shown to the patient. The patient's identity is confirmed by the physician against the CIN photo on file (a first teleconsult with a new patient needs a visible ID check) |
| Duration controls | Slot length plus a 10 min grace period. Overrun is allowed but warned |
| Emergency handling | A persistent "Emergency?" banner shows **SAMU 190** and the nearest urgences. The physician can trigger an "Escalate to emergency" flow, which creates an urgent referral and notifies the emergency contact |

### 7.4 Real-time e-prescription generation

**Composer (physician client, works during the call)**

1. Search by DCI or brand from the national medicines nomenclature. Shows form, strength, reimbursement category and price where data is available.
2. Structured dosing: dose, unit, route, frequency, duration, quantity, and "do not substitute" flag. Free-text instructions in Arabic and/or French, with auto-translation shown for review (P1).
3. **Safety checks, run locally on decrypted data**: allergies (`AllergyIntolerance`), drug–drug interactions, duplicate therapy, renal and hepatic dose adjustment when lab values are present, pregnancy and lactation flags, and paediatric weight-based dosing. Severity levels are *info / warn / block*. Overriding a *block* requires a reason, which is stored in the record.
4. **Controlled substances**: drugs on the narcotics (*stupéfiants*) and psychotropics schedules are **blocked from teleconsultation prescriptions in v1**. ⚠ VERIFY regulation; Tunisia requires special secured prescription forms for these.
5. **Sign**: step-up auth → the client builds a FHIR `MedicationRequest` bundle → signs it with the DIK **and** the TunTrust qualified certificate (CAdES/PAdES) → encrypts it as a `MED` entry → registers a `prescription_token`.
6. **Deliver**: the patient receives it in the app (structured + PDF). The PDF carries a **QR code** with `rx_id` plus a verification secret plus a DEK that unlocks *only this prescription's* pharmacist view.

**Pharmacist verification flow**

1. Pharmacist scans the QR in the verifier portal (authenticated pharmacy account).
2. The portal checks the signature chain, certificate validity at signing time, `dispense_state`, expiry and renewal count.
3. It decrypts and shows the prescription lines only, not the rest of the record.
4. The pharmacist records dispensing (full or partial, substitutions). This updates `dispense_state` and appends a `MedicationDispense` entry through the drop-box path.
5. A second scan of a fully dispensed prescription shows **"Already dispensed on …"**, which prevents duplicate fills.

**Fallback**: the signed PDF is valid on paper for pharmacies not yet onboarded. Its QR can be checked on a public verification page that confirms authenticity and status only, with no clinical details. ⚠ VERIFY that electronically signed prescriptions are legally accepted by pharmacies and the CNAM.

### 7.5 Automated post-consultation charting

The "ambient scribe" produces a **draft** that the physician must review and sign. Nothing is committed to the record automatically.

| Step | Detail |
|---|---|
| 1. Consent | At call start, the patient sees "Allow automatic note-taking for this consultation?" It is off unless the patient opts in. The decision is logged. Either party can pause it at any time |
| 2. Capture | Audio is captured **on the physician's client** after E2EE decryption, never at the SFU. It streams over an mTLS channel to the in-country STT cluster. Audio is processed in memory and **not persisted**; buffers are destroyed at note signing or after 24 h, whichever is first |
| 3. Speech-to-text | Multilingual ASR tuned for **Tunisian Darija ⇄ French code-switching**, plus Modern Standard Arabic. Speaker diarization (physician/patient). Medical vocabulary boosting using the drug nomenclature and ICD-10 labels |
| 4. Structuring | A clinical NLP or LLM model hosted in-country (no third-party API leaves Tunisia) generates a **SOAP note** (Subjective, Objective, Assessment, Plan), proposed ICD-10 codes, medication changes reconciled against the prescription just signed, follow-up tasks (labs to order, re-consult date), and a **patient-friendly summary** in the patient's language |
| 5. Grounding | Each generated sentence links to transcript timestamps. Statements without support are highlighted. The model is told never to invent vitals or exam findings: the "Objective" section shows only what was said or entered |
| 6. Review UI | Side-by-side transcript and draft note. Accept or edit per section. Codes need explicit confirmation |
| 7. Sign & commit | Step-up auth → signed `Composition` entry (`NOTE` category) + `Condition` updates + `ServiceRequest` (lab orders) → encounter status `SIGNED`. Triggers the payout eligibility clock (§8) |
| 8. Patient summary | Sent to the patient after signing. Includes the prescription, instructions, red-flag symptoms, and a follow-up booking link |
| SLA | Draft ready ≤ 2 min after call end (P95). Physician reminder at 2 h and 24 h if unsigned. **Unsigned at 72 h** → escalation, and payout held |

**When scribe is not used**: structured templates per specialty, with smart-phrases and autofill from the pre-consult questionnaire.

### 7.6 Consultation state machine

```mermaid
stateDiagram-v2
  [*] --> SLOT_HELD
  SLOT_HELD --> BOOKED : payment captured / public (no charge)
  SLOT_HELD --> RELEASED : payment failed / timeout 10 min
  BOOKED --> CANCELLED_BY_PATIENT : ≥ 24 h before → full refund, < 24 h → policy
  BOOKED --> CANCELLED_BY_DOCTOR : full refund + rebook offer
  BOOKED --> WAITING_ROOM : patient joins (T-10 min)
  WAITING_ROOM --> IN_PROGRESS : physician admits
  WAITING_ROOM --> DOCTOR_NO_SHOW : physician absent T+15 min → auto refund
  BOOKED --> PATIENT_NO_SHOW : patient absent T+15 min → fee retained per policy
  IN_PROGRESS --> INTERRUPTED : both disconnected > 60 s
  INTERRUPTED --> IN_PROGRESS : rejoin within 15 min
  INTERRUPTED --> ENDED : timeout → physician decides complete / reschedule free
  IN_PROGRESS --> ENDED
  ENDED --> CHARTING
  CHARTING --> SIGNED : note signed
  SIGNED --> SETTLEMENT_PENDING : dispute window (72 h)
  SETTLEMENT_PENDING --> SETTLED : payout batched
  SETTLEMENT_PENDING --> DISPUTED : patient complaint
  DISPUTED --> SETTLED : resolved (full/partial/no refund)
```

---

## 8. Financial Architecture

### 8.1 Principles

1. **Money is modelled in a double-entry ledger.** Payment provider states are inputs to it. The ledger is the source of truth for balances and payouts.
2. **All amounts are integers in millimes** (TND has 3 decimal places; 1 TND = 1 000 millimes). Currency code `TND`. Floats are never used.
3. **Idempotency everywhere.** Every external call and every webhook carries an idempotency key, and replays are safe.
4. **Provider-agnostic orchestrator.** D17, Flouci and card payments plug in through one adapter interface. Routing rules choose the provider.
5. **Regulatory posture**: E-Doctour **does not hold customer funds on its own balance sheet** unless it is licensed to. ⚠ VERIFY with BCT counsel. The recommended structure is a **segregated escrow/trust account at a partner bank**, or the provider's native marketplace/split-payment feature if one exists.

### 8.2 Payment methods

| Method | Provider | Patient UX | Integration pattern (indicative, ⚠ VERIFY against current merchant docs) |
|---|---|---|---|
| **D17** | La Poste Tunisienne mobile wallet | Pay from the D17 app. Reaches unbanked users who hold postal accounts or e-Dinar | Merchant API or e-payment gateway: create payment → deep link / QR → patient approves in D17 → server-to-server notification → status query to confirm |
| **Flouci** | Flouci wallet (Kaoun) | Pay from the Flouci app or by card through Flouci's checkout | REST: `generate_payment` (amount in millimes, success/fail URLs, tracking id) → redirect → `verify_payment` server-side before marking paid |
| **Bank card** | Card acquirer (ClicToPay/SMT or another acquirer), with 3-D Secure | Visa/Mastercard, local CIB-type cards | Hosted payment page (keeps PCI-DSS scope at SAQ-A) |
| **Konnect / other aggregators** | Optional (P1) | One integration covering wallets and cards | Same adapter interface |
| **Free / institutional** | — | Public-sector consultations with no patient charge | No payment intent. Encounter flagged `billing=institutional` |

**Routing**: the patient picks a method. The orchestrator falls back to another provider when one is degraded (provider health monitoring) and shows the patient the alternatives.

### 8.3 Adapter interface

```kotlin
interface PaymentProvider {
    val id: ProviderId                       // D17, FLOUCI, CARD_SMT, KONNECT
    fun createPayment(req: CreatePayment): ProviderPayment   // returns redirect/deeplink/QR
    fun verifyPayment(providerRef: String): ProviderStatus   // server-side confirmation
    fun refund(providerRef: String, amountMillimes: Long, idemKey: String): RefundResult
    fun parseWebhook(headers: Map<String,String>, body: ByteArray): WebhookEvent  // MUST verify signature / source
    fun settlementReport(date: LocalDate): List<SettlementLine>               // for reconciliation
    fun payout(req: PayoutRequest): PayoutResult?   // only if provider supports disbursement to wallets
}

data class CreatePayment(
    val intentId: UUID, val amountMillimes: Long, val currency: String = "TND",
    val description: String,            // no clinical info, e.g. "Consultation E-Doctour #A7F3"
    val successUrl: String, val failUrl: String, val idemKey: String,
    val expiresInSeconds: Int = 600
)
```

> Payment descriptions and metadata **never contain clinical information** (specialty, reason for visit, physician name for sensitive specialties). Use opaque references only.

### 8.4 Upfront booking flow

```mermaid
sequenceDiagram
  autonumber
  participant P as Patient app
  participant SCH as Scheduling
  participant PO as Payment Orchestrator
  participant PR as Provider (D17/Flouci/Card)
  participant L as Ledger

  P->>SCH: Hold slot (10 min)
  SCH-->>P: hold_id
  P->>PO: Create PaymentIntent(hold_id, method=FLOUCI)
  PO->>PR: createPayment(amount, idemKey)
  PR-->>PO: redirect URL / deeplink
  PO-->>P: open provider
  P->>PR: Approve in wallet / 3DS
  PR-->>PO: webhook (signed) or redirect to successUrl
  Note over PO: Never trust the redirect alone — always verify server-side
  PO->>PR: verifyPayment(ref)
  PR-->>PO: SUCCESS, amount, fee
  PO->>L: post journal (see §8.5)
  PO->>SCH: confirm booking
  SCH-->>P: Booking confirmed + consent prompt
  Note over PO: If verify ≠ SUCCESS within hold window → release slot,<br/>poll provider until terminal, auto-refund if it later succeeds.
```

### 8.5 Ledger design

**Accounts (per currency TND)**

| Account | Type | Purpose |
|---|---|---|
| `provider_clearing:{provider}` | Asset | Money owed to us by the provider until settlement |
| `escrow_bank` | Asset | Segregated escrow/trust account at the partner bank |
| `patient_prepaid:{patient}` | Liability | Paid, but service not yet delivered |
| `practitioner_payable:{payee}` | Liability | Earned by the physician or organization, not yet paid |
| `withholding_tax_payable` | Liability | *Retenue à la source* withheld on honoraria, owed to the tax authority |
| `platform_revenue:commission` | Revenue | E-Doctour commission |
| `vat_payable` | Liability | VAT on the platform's commission (rate per tax counsel) |
| `provider_fees` | Expense | Gateway fees |
| `refunds_payable:{patient}` | Liability | Refund approved, not yet executed |

**Example: a 60.000 TND private teleconsultation, 10 % commission, gateway fee 1.200 TND (illustrative numbers)**

| Event | Debit | Credit | Amount (millimes) |
|---|---|---|---|
| Payment verified | `provider_clearing:flouci` | `patient_prepaid:P` | 60 000 |
| Gateway fee recognized | `provider_fees` | `provider_clearing:flouci` | 1 200 |
| Note signed → dispute window starts | — | — | — |
| Dispute window closes (72 h) → earn | `patient_prepaid:P` | `practitioner_payable:Dr` | 54 000 |
| | `patient_prepaid:P` | `platform_revenue:commission` | 6 000 *(VAT handling per §8.7)* |
| Withholding on honoraria (rate per tax law) | `practitioner_payable:Dr` | `withholding_tax_payable` | *x* |
| Provider settles to bank | `escrow_bank` | `provider_clearing:flouci` | 58 800 |
| Payout executed | `practitioner_payable:Dr` | `escrow_bank` | 54 000 − *x* |

Invariants are checked continuously: every journal balances, no payable goes negative, and Σ(clearing) matches the provider's open balance.

### 8.6 Automated doctor payouts

| Aspect | Specification |
|---|---|
| **Payee onboarding** | Practitioner (or organization, for institutional billing) gives a **RIB** (20-digit Tunisian bank identifier, checksum validated), or a D17/Flouci wallet as payout target, plus **matricule fiscal** and tax regime. Name match with the identity record |
| **Eligibility** | An encounter becomes earnable when it is `SIGNED` (note signed) and the **72 h dispute window** has passed with no open dispute |
| **Schedule** | Weekly by default (configurable: daily for high volume, monthly). Minimum payout threshold 20 TND (configurable) |
| **Execution** | Bank transfers via the partner bank's bulk payment file (or API, if available), signed with an HSM key. Wallet payouts via the provider's disbursement API where supported |
| **Public-sector physicians** | `practitioner_role.payout_target` decides: an **institutional** consultation pays the hospital's account, and an **APC** consultation pays the physician, subject to the institution's share and APC rules. ⚠ VERIFY current APC rules and caps |
| **Statements** | A monthly **note d'honoraires / relevé** per payee: consultations, gross, commission, VAT on commission, withholding, net. Generated as a signed PDF. **E-invoicing** via TTN (Tunisie TradeNet) where mandatory. ⚠ VERIFY scope |
| **Failures** | Bank rejection (bad RIB, closed account) → payout back to `practitioner_payable`, practitioner notified, retry after the RIB is fixed. After 3 consecutive failures the payout is held and Ops reviews it |
| **Controls** | Four-eyes approval on payout batches above a threshold. Payouts are blocked automatically for suspended practitioners. Velocity checks for fraud (e.g. sudden volume spikes from a new account) |

### 8.7 Refunds, disputes, reconciliation & tax

- **Refund policy** (patient-facing, accepted at booking):
  - Doctor no-show or doctor cancellation → 100 % automatic refund, plus a free rebook offer.
  - Patient cancels ≥ 24 h before → 100 %. Under 24 h → 50 % (the physician gets 50 % minus commission). Patient no-show → 0 %.
  - Technical failure on the platform side, verified from call telemetry → 100 %.
- **Refund execution**: through the original provider's refund API where supported. Otherwise a manual credit to the patient's wallet or bank, under an SLA of ≤ 5 business days.
- **Disputes**: the patient opens one within 72 h of the signed note. Ops can see **financial and non-clinical metadata only** (call duration, connection logs, note-signed timestamp), never clinical content. If clinical judgment is needed, the dispute goes to the clinical advisory board through the patient's explicit, time-limited grant.
- **Daily reconciliation**: provider settlement reports vs `provider_clearing`, and bank statement vs `escrow_bank`. Breaks over 0 millimes open an Ops ticket and appear on a dashboard.
- **Tax** (⚠ VERIFY all with a Tunisian tax advisor): withholding tax on fees paid to liberal professions, VAT treatment of medical services (often exempt) versus the platform commission (taxable), the platform's own corporate tax, and stamp duty on invoices.

### 8.8 CNAM reimbursement (P2)

v1 generates a **reimbursement-ready signed consultation document** containing the fields required for the CNAM *bulletin de soins*. The patient submits it themselves. P2 targets direct electronic claims with *tiers payant*, depending on a CNAM partnership and API.

---

## 9. Compliance & Security

### 9.1 Regulatory map (Tunisia)

> ⚠ **This section is a requirements baseline, not legal advice.** It must be validated by Tunisian counsel specialised in
> health law and data protection before any architecture freeze.

| Instrument | What it requires of E-Doctour |
|---|---|
| **Constitution (2022)**: right to privacy and personal data protection | Overall principle |
| **Organic Law No. 2004-63 of 27 July 2004** on the protection of personal data | Prior **declaration** to the **INPDP** for any processing. **Prior authorization** from the INPDP for processing **health data** (a sensitive category), which is restricted to specific purposes and to practitioners bound by professional secrecy or explicit consent. Data minimization and purpose limitation. Data subject rights (access, rectification, opposition). Security obligations. **Restrictions on transfers abroad** (INPDP authorization required). Designation of a person responsible for processing |
| **Convention 108 / 108+** (Council of Europe), which Tunisia has ratified | Alignment with European-level data protection principles. Design to GDPR-equivalent controls to future-proof against an anticipated reform of Law 2004-63 |
| **Telemedicine regulation**: the decree framing telemedicine acts (teleconsultation, tele-expertise, telemonitoring, tele-assistance). ⚠ VERIFY exact reference and current text | Conditions for teleconsultation: identification of both parties, patient consent, traceability, documentation in the patient record, qualified practitioners, secure platforms. Possibly platform approval/registration by the Ministry of Health |
| **Code de déontologie médicale** (Décret n° 93-1155) and CNOM rules | Medical secrecy, free choice of physician, no fee-splitting or commercial solicitation (affects commission design and marketing). Physician independence. ⚠ VERIFY that the commission model complies with anti-fee-splitting rules (often handled as a technology *service fee* billed to the physician rather than a percentage) |
| **Penal Code, Art. 254** (professional secrecy) | Breach of medical secrecy is a criminal offence. Staff contracts carry confidentiality obligations |
| **Law No. 2000-83** on electronic exchanges and commerce, and the electronic signature framework (TunTrust as national CA) | Legal validity of e-prescriptions and signed notes. Qualified certificates. Timestamping |
| **Decree-Law No. 2023-17** on cybersecurity (ANCS, the national cybersecurity agency, replacing ANSI) | Mandatory periodic **security audits by certified auditors** for covered entities. Incident reporting obligations. ⚠ VERIFY applicability thresholds |
| **BCT regulations** (Central Bank of Tunisia) on payment services / payment institutions, and foreign-exchange rules | Holding funds and disbursing to third parties may require licensing or a partner-bank structure (§8.1). All flows are in TND |
| **Tax code / e-invoicing** | Withholding, VAT, and e-invoicing through TTN where applicable (§8.7) |

### 9.2 Compliance controls

| Control | Implementation |
|---|---|
| INPDP authorization | File before the pilot with a full description of purposes, categories, recipients, security measures and retention. **Hard launch gate (P0)** |
| Lawful basis & consent | Explicit, granular, withdrawable consent captured cryptographically (§5.4). Separate consents for the platform account (ToS), record sharing, scribe recording, and research (P2, opt-in only) |
| Data minimization | Clinical content encrypted end-to-end. The server stores only routing metadata. Payment metadata carries no clinical data |
| Purpose limitation | `purpose` field on every grant and audit event. No secondary use (marketing, analytics on clinical data) without separate opt-in consent and INPDP authorization |
| Data subject rights | In-app: access (full export), rectification (patients can annotate; clinical corrections are requested from the author), opposition/withdrawal (revocation), and account closure (§9.6) |
| Data residency | All production data, backups, logs, STT/LLM inference and HSMs in Tunisian data centres. **No foreign SaaS processes clinical or identity data.** Third-party SDKs on the clients are reviewed, with no analytics SDKs on clinical screens |
| DPO / Responsible | Named data protection officer. Records of processing. DPIA before launch and for each major feature (scribe, PRE, research) |
| Practitioner compliance | Ongoing CNOM status checks (monthly reconciliation). Teleconsultation terms aligned with the deontology code |

### 9.3 Encryption specification

| Layer | Mechanism |
|---|---|
| **Transport (external)** | TLS 1.3 only, HSTS, certificate pinning in the mobile apps (with backup pins) |
| **Transport (internal)** | mTLS between all services (service mesh, SPIFFE identities), auto-rotated certs |
| **E2EE: record content** | Client-side encryption: XChaCha20-Poly1305 or AES-256-GCM for data. **HPKE (RFC 9180)** with X25519 + HKDF-SHA256 for key wrapping. Ed25519 signatures. Optional hybrid post-quantum KEM (X25519 + ML-KEM-768) for key wrapping (P1, protects long-lived health data against "harvest now, decrypt later") |
| **E2EE: video** | SFrame over WebRTC insertable streams. Keys bound to verified identities |
| **E2EE: chat & files** | Same envelope model as record entries |
| **At rest (server)** | All databases and object storage encrypted with KMS-managed keys (envelope encryption, HSM root). This is defence-in-depth for metadata, since clinical payloads are already E2EE ciphertext |
| **Identity data** | CIN stored as an HSM-keyed HMAC (for de-duplication). Raw ID document images encrypted under a KYC key, access-restricted, deleted after verification + 90 days unless the law requires longer |
| **Key management** | HSM-held: platform CA, STH signing, payout file signing, break-glass ESK escrow, custodial PIKs, CIN pepper. Key ceremonies with M-of-N custodians. Annual rotation of operational keys |
| **Signatures (legal)** | PAdES/CAdES with TunTrust qualified certificates. RFC 3161 timestamps from a qualified TSA. Long-term validation (LTV) data embedded |

### 9.4 Threat model (STRIDE summary)

| Threat | Example | Mitigation |
|---|---|---|
| **Spoofing** | Fake doctor registers to harvest records | IAL3 proofing + CNOM verification. Patient app verifies the practitioner cert chain before wrapping keys. Unverified practitioners cannot receive grants |
| **Spoofing** | Account takeover by SIM swap | Passkeys are primary. SMS alone cannot sign consent. New-device enrolment needs an existing device or a recovery flow with a cooling-off period |
| **Tampering** | Insider alters a lab result | Signed, hash-chained versions verified by clients. Merkle-anchored audit. DB write paths are insert-only |
| **Repudiation** | Physician denies issuing a prescription | Qualified signature + timestamp + audit event |
| **Information disclosure** | DB dump or cloud admin compromise | E2EE: the server holds ciphertext only. Keys are never on the server in usable form (except HSM-custodial, which is HSM-protected) |
| **Information disclosure** | Ops staff browsing records | No staff role can read clinical data. Even support works on metadata only |
| **Information disclosure** | Malicious but legitimately granted physician scrapes data | Minimum-necessary scopes, expiry, anomaly detection (bulk reads, unusual hours), patient-visible logs, CNOM reporting |
| **Denial of service** | Attack on booking or video | WAF, rate limiting, autoscaling, multi-AZ in-country, CDN for static assets, TURN capacity headroom |
| **Elevation of privilege** | Bug lets a physician bypass policy | Dual enforcement: policy + crypto (no keys → no plaintext). Policy unit tests and property-based tests. Mandatory code review for policy changes |
| **Supply chain** | Compromised client update exfiltrates keys | Reproducible builds, signed releases, app-store integrity checks, SBOM, dependency pinning. Web client protected by Subresource Integrity + a strict CSP (and ideally an installable PWA with pinned code, ⚠ web E2EE has inherent trust-on-delivery limits) |

### 9.5 Security operations

- **Secure SDLC**: threat modelling per epic, SAST/DAST, dependency and secrets scanning, mandatory peer review, separate review for crypto and policy code by a security engineer.
- **Testing**: an **external penetration test and crypto design review** before launch and annually after. Bug bounty after GA. Certified-auditor security audit per national cybersecurity rules.
- **Monitoring**: SIEM with detections for anomalous access patterns, break-glass spikes, mass key-envelope fetches, privilege changes and payout anomalies.
- **Incident response**: runbooks, a 24/7 on-call rota, and forensic logging. Notify the national cybersecurity agency and the INPDP as legally required (⚠ VERIFY timelines). Notify affected patients when their data may be affected.
- **Business continuity**: RPO ≤ 5 min and RTO ≤ 4 h for the record service. A second Tunisian data centre for DR. Encrypted backups tested by quarterly restore drills.
- **Access management**: zero standing production access, just-in-time privileged access with approval and session recording, and hardware keys for all staff.

### 9.6 Data retention & deletion

| Data | Retention | Notes |
|---|---|---|
| Clinical record | Patient's lifetime + *N* years after death. ⚠ VERIFY legal minimum for medical records | Medical-legal duty to keep records conflicts with the right to erasure. **Account closure ≠ record destruction**: the record is frozen, keys stay with the patient, and authors keep their own professional copies |
| Patient-requested deletion | Patient-authored entries and uploads can be deleted (crypto-shredding: destroy DEKs). Physician-authored entries stay unless the law allows deletion | |
| Audit logs | ≥ record retention | |
| KYC images | Verification + 90 days | |
| Scribe audio | Not stored. In-memory only, max 24 h buffers | |
| Transcripts | Deleted when the note is signed, unless the physician attaches the transcript to the note (patient-visible) | |
| Financial records | 10 years (⚠ VERIFY commercial/tax retention) | |

---

## 10. Non-Functional Requirements

| Area | Requirement |
|---|---|
| **Availability** | Record read and consent: 99.95 %. Booking and payments: 99.9 %. Video: 99.9 % (measured as successful call setup) |
| **Latency** | P95 API < 300 ms (in-country). Policy decision P99 < 20 ms. Grant activation after patient signature < 3 s. Video glass-to-glass < 400 ms on 4G |
| **Scale (Y3 design point)** | 3 M patients, 15 k practitioners, 40 k teleconsults/day, peak 2 k concurrent calls, 500 M record entry versions |
| **Low bandwidth** | Patient app usable on 2G/3G for consent, booking, messaging and audio calls. Delta sync. Payload compression. Images resized on device |
| **Devices** | Android 9+ (most of the Tunisian market) and iOS 15+. Web (latest 2 versions of major browsers). Physician desktop app (Electron or Tauri) with keys in the OS keystore |
| **Localization** | Arabic (full RTL), French, English. Patient summaries generated in the patient's preferred language. Darija voice prompts for assisted mode |
| **Accessibility** | WCAG 2.2 AA. Large-text mode. Screen-reader support. Voice-guided flows for low-literacy users |
| **Observability** | OpenTelemetry tracing **without clinical payloads or patient identifiers in traces/logs** (pseudonymous IDs only) |
| **Data portability** | Full FHIR export; import from another DMP-compliant system (P2) |

---

## 11. Prioritized Requirements & Acceptance Criteria

### P0 — Must-have for pilot launch

| ID | Requirement | Acceptance criteria |
|---|---|---|
| **P0-ID-1** | Patient IAL2 onboarding with CIN + liveness + passkey + device-bound PIK | **Given** a new user with a valid CIN, **when** they finish onboarding, **then** a PIK is generated in hardware-backed storage, its public key is registered, and a recovery method is configured. ☐ Onboarding cannot finish without a recovery method. ☐ Duplicate CIN is detected through `cin_hash` and offers account recovery instead |
| **P0-ID-2** | Practitioner IAL3 verification with CNOM check | ☐ An unverified practitioner cannot appear in the directory or receive grants. ☐ A suspended practitioner's active grants stop working within 5 min |
| **P0-ID-3** | Consent Grant signed by patient, enforced by policy engine + key envelopes | **Given** Dr X has no grant, **when** Dr X requests any entry, **then** the API returns 403, logs a deny event, and returns no ciphertext or envelopes. **Given** a grant for `LAB` only, **when** Dr X requests `NOTE`, **then** the request is denied. ☐ A grant with an invalid signature is rejected |
| **P0-ID-4** | Revocation | **Given** an active grant, **when** the patient revokes it, **then** the next read by the grantee is denied within 5 s, a new CK epoch is created for the affected categories, and the patient's access log shows the revocation |
| **P0-ID-5** | Referral handshake (consultation & transfer types) | ☐ B cannot see anything before the patient signs. ☐ The patient can narrow scope, and B sees only the narrowed scope. ☐ A receives an acceptance receipt that does not reveal the excluded scope. ☐ Each transition carries a signature that verifies against the actor's key. ☐ Expiry after 7 days (24 h urgent) |
| **P0-ID-6** | Break-glass for `EMG` summary | ☐ Only `EmergencyPhysician` role + step-up + reason. ☐ The patient is notified in < 1 min. ☐ A DPO review item is created. ☐ The session expires at 24 h. ☐ Patients who opted out → denied, with a message |
| **P0-REC-1** | Envelope storage, append-only versions, signature + hash chain verification on the client | ☐ An UPDATE or DELETE on `entry_version` fails at the DB level. ☐ A tampered ciphertext → the client shows an integrity error and does not render the content |
| **P0-REC-2** | Categories including sensitive (`MH`, `SRH`, `GEN-T`) behind the `SENSITIVE` label, never pre-selected | ☐ "Share all" excludes sensitive categories unless they are ticked separately |
| **P0-REC-3** | Patient access log (human-readable) | ☐ Every permit/deny on the patient's data appears within 60 s. ☐ The "Report" action creates a DPO case |
| **P0-REC-4** | Lab drop-box ingestion (FHIR or HL7v2 via connector) for ≥ 2 pilot labs | ☐ The lab can append without `read`. ☐ The patient receives a notification. ☐ Granted physicians see the result after the patient's device re-wraps it (or immediately via the patient-key path) |
| **P0-REC-5** | Audit log with hash chain and hourly signed tree heads | ☐ An independent verifier tool validates the chain and STHs. ☐ Ops cannot delete events |
| **P0-TEL-1** | Directory (both sectors) + booking + slot holds | ☐ Public and private practitioners are searchable in one query. ☐ The sector filter works. ☐ Double-booking is impossible under concurrency (load test) |
| **P0-TEL-2** | E2EE video with audio fallback and reconnect | ☐ The SFU cannot decode media (verified by test harness). ☐ Below the bandwidth threshold, the call drops to audio-only automatically. ☐ Rejoin within 15 min resumes the same encounter |
| **P0-TEL-3** | E-prescription composer with allergy & interaction checks, qualified signature, QR verification | ☐ A *block*-severity interaction cannot be signed without an override reason. ☐ The verifier portal shows "valid", "already dispensed" or "cancelled" correctly. ☐ A modified PDF fails verification |
| **P0-TEL-4** | Structured note templates + physician signature (no scribe yet) | ☐ An encounter cannot reach `SIGNED` without a signed note. ☐ The patient receives a summary |
| **P0-PAY-1** | Flouci + D17 + card payment with server-side verification and idempotent webhooks | ☐ The booking is confirmed only after `verifyPayment` = success. ☐ A duplicate webhook does not create a duplicate journal. ☐ A provider timeout releases the slot and auto-refunds a late success |
| **P0-PAY-2** | Double-entry ledger with invariants | ☐ Every journal balances (enforced in a DB transaction). ☐ Daily reconciliation report with zero unexplained breaks in UAT |
| **P0-PAY-3** | Automated refunds (doctor no-show/cancel) | ☐ Doctor absent at T+15 → refund initiated automatically, patient notified |
| **P0-PAY-4** | Weekly payouts to RIB with statements | ☐ Only `SIGNED` encounters past the dispute window are paid. ☐ An invalid RIB is caught at onboarding (checksum). ☐ The payout batch file is signed and needs four-eyes approval above the threshold |
| **P0-SEC-1** | INPDP authorization, DPIA, external pentest + crypto review | Launch gate. ☐ No critical or high findings open |
| **P0-SEC-2** | In-country hosting of all data, inference and keys | ☐ Architecture review sign-off. ☐ Egress firewall denies unknown destinations from data-plane services |

### P1 — Fast follow (≤ 6 months after pilot)

| ID | Requirement | Acceptance criteria (summary) |
|---|---|---|
| P1-1 | Ambient scribe (Darija/French/Arabic) with draft SOAP + patient summary | Opt-in consent logged. Draft ≤ 2 min P95. 0 auto-committed notes. Physician edit rate tracked. WER ≤ 20 % on the Darija-French test set |
| P1-2 | Co-management referrals & care teams | Care-team grantee with several members. Membership changes need patient approval |
| P1-3 | Proxy re-encryption for large-record grants | Grant activation < 3 s for records with 5 000 entries |
| P1-4 | Social recovery + assisted custodial recovery at partner points | Recovery end-to-end in under 15 min (social) or 72 h (custodial, with cooling-off) |
| P1-5 | Hybrid PQ key wrapping (X25519 + ML-KEM-768) | New envelopes use hybrid wrapping. Old ones migrate lazily |
| P1-6 | Pharmacy dispensing record + partial fills | `MedicationDispense` appended. Partial quantities tracked |
| P1-7 | Wallet payouts (D17/Flouci) and Konnect aggregator | Payee can pick a wallet. Reconciliation includes the wallet rails |
| P1-8 | Asynchronous second-opinion consultations | 48 h SLA. Patient uploads files. Signed written opinion |
| P1-9 | Blind-index search on the patient's own record | Patient finds "HbA1c" across 5 years in < 1 s |
| P1-10 | Adolescent confidentiality controls | Per legal validation |

### P2 — Future considerations (keep the architecture compatible)

- **CNAM electronic claims / tiers payant** (§8.8). The ledger already models third-party payers as a `payer` dimension.
- **Hospital HIS integration at scale**, and alignment with any **national DMP / national health exchange** the Ministry deploys. FHIR + envelope model chosen for this.
- **Telemonitoring** (glucometers, BP cuffs) through device gateways writing `Observation` entries.
- **Privacy-preserving research** (federated analytics or patient-consented data donation) with a separate INPDP authorization.
- **Imaging (DICOM)** storage and viewer.
- **Regional expansion** (Maghreb, francophone Africa): multi-jurisdiction residency, so the data plane is deployable per country.
- **Consultation recording** with dual consent.

---

## 12. Success Metrics

### Leading indicators (weeks 1–8 after pilot)

| Metric | Target (success / stretch) | Measurement |
|---|---|---|
| Patient onboarding completion (start → PIK + recovery set) | 65 % / 80 % | Funnel events (no PII) |
| Consent approval rate for booked consultations | 75 % / 90 % | Grants created ÷ grant requests |
| Median time request → grant (patient online) | < 90 s / < 30 s | Consent service timestamps |
| Video call setup success | ≥ 97 % / ≥ 99 % | Signaling + ICE telemetry |
| Audio-fallback rescue rate (calls that would otherwise drop) | ≥ 70 % | Call quality telemetry |
| First-attempt payment success | ≥ 92 % / ≥ 97 % | Orchestrator |
| Notes signed ≤ 2 h after call | ≥ 80 % / ≥ 90 % | Encounter state timestamps |

### Lagging indicators (quarters 1–4)

| Metric | Target | Measurement |
|---|---|---|
| Patients with record entries from ≥ 2 organizations | ≥ 40 % at 6 months, ≥ 60 % at 12 months | Record service (metadata) |
| Patients with entries from **both** sectors | ≥ 20 % at 12 months | Org sector on provenance metadata |
| Referrals completed via handshake (vs. outside the platform) | ≥ 50 % of referrals by pilot physicians | Referral state machine |
| Duplicate lab tests avoided (self-reported by physicians + duplicate-order detection) | Baseline established Q1, −15 % by Q4 | P1 duplicate-order flag |
| Physician monthly retention | ≥ 85 % | Active practitioners |
| On-time payouts | ≥ 99 % | Ledger |
| Security incidents (reportable) | 0 | Incident register |
| Patient trust (CSAT on "I feel in control of my data") | ≥ 4.3 / 5 | In-app survey |

---

## 13. Open Questions

| # | Question | Owner | Blocking? |
|---|---|---|---|
| Q1 | Which telemedicine decree and Ministry rules apply today? Does a platform need Ministry approval or registration, and what are the conditions? | Legal | **Blocking** |
| Q2 | INPDP authorization timeline and dossier contents for health data. Is a Tunisia-hosted cloud provider acceptable, or is a specific hosting certification required? | Legal / Infra | **Blocking** |
| Q3 | Does a commission on consultation fees conflict with the CNOM fee-splitting rules? Should it be a fixed SaaS/service fee billed to physicians instead? | Legal / CNOM / Business | **Blocking** for the pricing model |
| Q4 | Can E-Doctour collect funds and pay them out without a BCT payment-institution licence? Which partner bank provides the escrow account? | Legal / Finance | **Blocking** for payments |
| Q5 | Current D17 and Flouci merchant API capabilities: webhooks, refunds, disbursements to wallets, settlement reports, sandbox access, fees | Engineering / Partnerships | Blocking for P0-PAY-1 |
| Q6 | Legal validity of e-signed prescriptions for dispensing and for CNAM reimbursement. TunTrust certificate issuance for individual physicians (cost, lead time, mobile-friendly form factor) | Legal / Partnerships | **Blocking** for P0-TEL-3 |
| Q7 | Legal retention period for medical records, and how erasure requests interact with it | Legal | Non-blocking (design supports any value) |
| Q8 | Public-sector participation: APC rules, institutional billing, and whether Ministry or hospital agreements are needed for public physicians to join | Partnerships / Legal | Blocking for the public-sector pilot |
| Q9 | Data licensing for the Tunisian medicines nomenclature and an interaction database (local vs international vendor) | Product / Clinical | Blocking for P0-TEL-3 |
| Q10 | Darija ASR: build vs. buy (in-country deployable), dataset availability and annotation budget | Data / ML | Non-blocking (P1) |
| Q11 | Is web-client E2EE acceptable for physicians, or should a desktop app be mandatory for clinical access (stronger code-delivery integrity)? | Security / Product | Non-blocking, decide by design freeze |
| Q12 | Minor confidentiality (16–17) and guardian access rules for sensitive categories | Legal / Clinical | Non-blocking (P1) |
| Q13 | Partner network for in-person custodial key recovery (La Poste, pharmacies) | Partnerships | Non-blocking (P1) |

---

## 14. Phasing & Timeline

| Phase | Duration (indicative) | Scope | Exit criteria |
|---|---|---|---|
| **0. Foundations & regulatory** | Months 0–4 | Legal opinions Q1–Q4, Q6. INPDP filing. Partner MoUs (2 labs, 1 bank, D17, Flouci, TunTrust). Crypto design review. Core IAM, consent and key service, audit log | INPDP filing accepted. Crypto review signed off. Partner sandboxes live |
| **1. Private-sector pilot** (Grand Tunis + Sfax) | Months 4–9 | All P0 requirements for the private sector: directory, booking, payments, E2EE video, e-prescription, structured notes, referral handshake, 2 pilot labs, payouts | ~150 physicians, ~10 k patients. P0 metrics at the success threshold. External pentest clean |
| **2. Public-sector & scribe** | Months 9–15 | Public-sector onboarding (1–2 university hospitals + regional CSBs with teleconsult to the interior), APC/institutional billing, ambient scribe (P1-1), care teams, PRE, social recovery | First cross-sector referrals. Scribe at its WER target |
| **3. Scale & ecosystem** | Months 15–24 | National rollout, pharmacy dispensing, wallet payouts, SMART-on-FHIR for practice software, CNAM pilot (P2) | Lagging-indicator targets |

**Hard dependencies**: INPDP authorization (launch gate), TunTrust certificates (e-prescription), payment partner contracts and the escrow structure, and HSM procurement lead time (often 8–12 weeks).

---

## 15. Glossary

| Term | Meaning |
|---|---|
| **DMP** | *Dossier Médical Partagé*: the shared, patient-centric medical record |
| **CIN** | *Carte d'Identité Nationale*: Tunisian national ID (8 digits) |
| **CNOM** | *Conseil National de l'Ordre des Médecins*: medical council and registry |
| **CNOPT** | *Conseil National de l'Ordre des Pharmaciens de Tunisie* |
| **CNAM** | *Caisse Nationale d'Assurance Maladie*: national health insurance fund |
| **INPDP** | *Instance Nationale de Protection des Données Personnelles*: data protection authority |
| **ANCS** | *Agence Nationale de la Cybersécurité*: national cybersecurity agency |
| **BCT** | *Banque Centrale de Tunisie* |
| **TunTrust** | National electronic certification authority (formerly ANCE) |
| **TTN** | *Tunisie TradeNet*: e-invoicing / trade platform |
| **CSB** | *Centre de Santé de Base*: public primary care centre |
| **APC** | *Activité Privée Complémentaire*: regulated private practice by public-hospital physicians |
| **RIB** | *Relevé d'Identité Bancaire*: 20-digit bank account identifier |
| **D17** | La Poste Tunisienne's mobile payment wallet |
| **Flouci** | Tunisian fintech mobile wallet & payment gateway |
| **PIK / DIK** | Patient / Doctor Identity Key |
| **CK / DEK** | Category Key / Data Encryption Key |
| **ESK** | Emergency Summary Key (HSM-escrowed for break-glass) |
| **HPKE** | Hybrid Public Key Encryption (RFC 9180) |
| **SFrame** | Secure Frame (RFC 9605): E2EE for real-time media through an SFU |
| **PRE** | Proxy Re-Encryption |
| **STH** | Signed Tree Head (Merkle-anchored audit checkpoint) |
| **IAL** | Identity Assurance Level (NIST 800-63 terminology) |
| **SOAP** | Subjective / Objective / Assessment / Plan note structure |
| **Millime** | 1/1000 of a Tunisian dinar (TND) |
