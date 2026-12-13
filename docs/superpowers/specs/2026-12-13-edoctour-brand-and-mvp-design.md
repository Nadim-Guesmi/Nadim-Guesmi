# E-Doctour — Brand identity + MVP vertical slice (design)

Approved in conversation on 2026-12-13 ("Start").

## Intent
Turn the functional spec (docs/e-doctour/FUNCTIONAL_SPECIFICATION.md) into something tangible:
first a brand identity, then a working, branded first version of the core patient–doctor–pharmacist journey.

## Goals
1. Brand identity: name kept ("E-Doctour"), logo (consultation bubble + key/shield = patient-owned record),
   palette (deep teal, warm off-white, coral accent), bilingual type (IBM Plex Sans Arabic + IBM Plex Sans),
   calm plain-spoken voice in AR/FR/EN. Delivered as brand guidelines page + SVG logo assets + design tokens.
2. MVP vertical slice using the brand:
   patient sign-up with client-side keys → unified directory (public/private) → booking →
   simulated D17/Flouci payment → patient-signed consent grant → doctor decrypts record locally →
   signed e-prescription with QR → pharmacist verifies QR.

## Non-goals (this round)
Video calls, ambient scribe, real gateway/TunTrust/CNOM integrations (simulated adapters only),
mobile native apps, production hosting.

## Anti-goals
- Server ever able to read clinical content.
- Fake integrations presented as real: simulated adapters are labelled as such in UI and code.

## Constraints
- GitHub push blocked until the user reconnects GitHub; work stays local/committed.
- Real partner APIs need contracts; adapters follow the spec's interface so real ones drop in later.

## Approaches considered
- **TypeScript end-to-end (chosen, my call):** Next.js web apps + NestJS API + PostgreSQL + libsodium in browser.
  One language, shared types and crypto code between client and server, fastest to a working slice.
- Kotlin/Spring backend + React front end (spec's "recommended" baseline): stronger for the ledger long-term,
  but two languages and slower for a first slice.
- Clickable static prototype only: fastest to show, but nothing real underneath (no crypto, no data).

## Left to the builder
Exact screen layouts, module boundaries, test strategy, seed data (marked as sample).
