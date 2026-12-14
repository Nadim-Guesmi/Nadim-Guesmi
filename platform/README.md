# E-Doctour platform: MVP slice

A working vertical slice of the [functional specification](../docs/e-doctour/FUNCTIONAL_SPECIFICATION.md), built on the [brand identity](../brand/BRAND.md). It covers one patient, one doctor and one pharmacy, end to end:

1. A patient creates a record. Keys are generated in the browser and never leave it.
2. The patient books a doctor from a directory that mixes the public and private sectors.
3. A private consultation is paid with D17 or Flouci (simulated), and the booking is confirmed only after server-side verification.
4. The doctor asks for access. The patient picks the categories (mental and sexual health stay unticked by default), signs a consent grant and wraps the keys to the doctor.
5. The doctor reads the shared parts, decrypted in their browser, writes a note and signs a prescription. The prescription becomes a QR code.
6. A pharmacy checks the code, re-verifies the signature and dispenses it once.
7. The patient sees every access in a log that cannot be edited.

## Stack

| Part | Path | Tech |
|---|---|---|
| Crypto core | `packages/crypto` | TypeScript, libsodium (Ed25519, X25519 sealed boxes, XChaCha20-Poly1305) |
| API | `apps/api` | Fastify 5, PostgreSQL (PGlite in-memory for dev and tests, `pg` for a real server) |
| Web | `apps/web` | Next.js 16 (App Router), React 19, brand tokens from `../brand/tokens/tokens.css` |
| Tests | `*/test`, `apps/web/e2e` | Vitest (unit and API), Playwright with `node:test` (end to end) |

## Run it

```bash
cd platform
npm install
npm run build        # builds the web app
npm run dev:e2e      # web on :3100 with the API inside it at /api (in-memory PGlite, seeded)
# or: npm run dev    # same with `next dev`;  add --split to run the API as its own process on :4100
```

Open http://localhost:3100.

- **Patient:** "Create my record". The SMS code is shown on screen.
- **Doctor:** "Doctor sign-in" with a sample number from `+21650000001` (Dr Leila Ben Salah, cardiology, private) to `+21650000006`.
- **Pharmacist:** "Register a pharmacist".

To keep data between restarts, set `DATABASE_URL=file:///absolute/path/db` (PGlite on disk) or `DATABASE_URL=postgres://…`.

## Test it

```bash
npm test            # crypto + API + web unit tests (Vitest)
npm run typecheck
npm run e2e         # builds, starts both servers, drives three browsers through the full journey
E2E_SHOTS=/tmp/shots npm run e2e   # also saves screenshots of the key screens
```

Port 3100 must be free before `npm run e2e`.

## Deploy (Vercel)

One Vercel project, root directory `platform/apps/web` (framework Next.js). The API is served by the same app at `/api` (`app/api/[...path]/route.ts`).

- Without `DATABASE_URL`, it runs on in-memory PGlite: a public demo whose data resets whenever the server instance restarts. A banner says so.
- For persistent data, set `DATABASE_URL` to a Postgres URL (for example Neon from the Vercel Marketplace).
- Before any real use, gate the simulated SMS code: the API returns it to the browser.

## What the server can and cannot see

- **Never sees:** clinical content, the medicines on a prescription, which sensitive category (mental vs sexual health) an entry belongs to, or any private or category key.
- **Sees:** who has an appointment with whom, entry labels (`GEN`, `MED`, `LAB`, `NOTE`, `SENSITIVE`), resource type and date, consent grants (signed by the patient), keys wrapped to a recipient's public key, and prescription tokens (ids, validity and a hash of the content).
- **Enforcement is double:** a policy check on every read and write (logged as permit or deny in a hash-chained, append-only audit table), and keys the reader must hold to decrypt.
- A test scans every table for a drug name after a prescription is issued (`server never stores plaintext`).

## Simulated in this slice

All simulated parts are labelled "Simulated" in the interface.

| Area | MVP | Production |
|---|---|---|
| SMS / OTP | Code returned by the API and shown on screen | SMS gateway, rate limits |
| Identity proofing | Doctors seeded as verified | CIN OCR + liveness, CNOM registry check |
| D17, Flouci | `SimulatedD17Provider`, `SimulatedFlouciProvider` behind the `PaymentProvider` interface | Real merchant adapters (same interface), BCT-compliant settlement |
| Prescription legal signature | Ed25519 with the doctor's E-Doctour key ("TunTrust pending") | TunTrust qualified signature |
| Video, scribe | Not in this slice | SFrame E2EE video, ambient scribe (spec §7) |

## Known limits (next steps)

- **Key recovery:** a patient on a new device cannot open their record yet (spec §5.2 recovery kit).
- **Key epochs:** revoking a grant removes the doctor's key envelopes and blocks reads. Keys already opened are only made useless by epoch rotation (spec §5.3.3).
- **Doctor key history:** prescriptions verify against the prescriber's current key, so re-keying a doctor needs a kid → key history.
- **Interface languages:** French and English. Arabic (RTL) is next, using the IBM Plex Sans Arabic tokens already in the brand.
