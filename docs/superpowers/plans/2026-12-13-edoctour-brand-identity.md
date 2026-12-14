# E-Doctour Brand Identity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Produce E-Doctour's brand identity: strategy and voice, logo assets, design tokens, and a published brand guidelines page. The MVP app will consume all of it.

**Architecture:** Everything lives under `brand/`. `tokens.json` is the single source of truth. A dependency-free Node script generates `tokens.css` and a Tailwind preset from it. Logos are hand-written SVGs that use only token colours. The guidelines page is one static HTML file that reads the generated CSS.

**Tech Stack:** Node 22 (`node:test`, no npm dependencies), hand-authored SVG, Playwright (pre-installed) for render checks, Google Fonts: IBM Plex Sans + IBM Plex Sans Arabic.

**Spec:** `docs/superpowers/specs/2026-12-13-edoctour-brand-and-mvp-design.md` (product context: `docs/e-doctour/FUNCTIONAL_SPECIFICATION.md`)

## Global Constraints

- Name: **E-Doctour** (Latin). Arabic rendering: **إي-دكتور** (my call; flag it to the user for confirmation).
- Palette (exact hex):
  - Teal 900 `#0B3B3A` (deep ink and dark backgrounds)
  - Teal 700 `#0E5E5A` (primary)
  - Teal 500 `#1F8A82`
  - Teal 100 `#D7EEEB`
  - Off-white `#FBF7F2` (canvas)
  - Coral 500 `#FF6B57` (accent: never body text on off-white)
  - Coral 700 `#D9442F`
  - Neutral 600 `#5B6B6A`
  - Error `#C62828`
  - Success `#2E7D32`
- Type: IBM Plex Sans (Latin) and IBM Plex Sans Arabic, weights 400/500/600. Fallback `system-ui, sans-serif`.
- Logo concept: a speech bubble (the consultation) whose tail is a key bit, or that encloses a keyhole (a record the patient owns). Must stay legible at 16 px.
- Voice: calm, plain, respectful. Arabic (MSA, Darija for spoken), French, English. No medical fear tactics, no hype words ("revolutionary", "AI-powered").
- Every body-text pairing in the tokens must meet WCAG 2.2 AA (contrast ≥ 4.5:1). Large text and UI elements need ≥ 3:1.
- No trademark checks are claimed. Note in BRAND.md that a TN/INNORPI trademark search is outstanding.

## Review Focus

1. **RTL rendering**: the Arabic wordmark and lockup must not mirror the mark itself. Pinned by Task 2's render check of the `rtl` lockup.
2. **Coral used as text** on off-white: 3.0:1 fails AA. Pinned by Task 3's contrast test, which asserts coral is listed only under `accentOnly`.
3. **Tiny sizes**: favicon and app icon at 16 px lose detail. Pinned by Task 2's render at 16 px, which must show ≥ 2 distinct colours in the mark area.
4. **Dark mode**: tokens need a dark set that also passes contrast. Pinned by Task 3's contrast test, which iterates both themes.
5. **Missing fonts offline**: the guidelines page must stay readable with the fallback font. Pinned by Task 4's check that no text overflows its container at 390 px.

---

### Task 1: Brand strategy & voice

**Files:**
- Create: `brand/BRAND.md`

**Interfaces:**
- Produces: the sections `Positioning`, `Personality`, `Voice & tone`, `Messaging pillars`, `Naming & Arabic rendering`, `Open items`. Task 4 renders them.

- [ ] **Step 1:** Invoke the `brand-identity` skill. Write `brand/BRAND.md` covering:
  - positioning: one sentence, built on "patient-owned record across public and private care"
  - three personality traits, each with "is / is not"
  - voice rules
  - 3 messaging pillars: Your record, your keys · One record, every doctor · Care that reaches you
  - sample copy in AR/FR/EN for 4 moments: onboarding headline, consent request, payment confirmed, error "connection lost"
- [ ] **Step 2:** Verify with `grep -c "^## " brand/BRAND.md`. Expected: `6`. All 12 sample strings are present (4 moments × 3 languages).
- [ ] **Step 3:** Commit: `git add brand/BRAND.md && git commit -m "brand: strategy and voice"`.

### Task 2: Logo assets

**Files:**
- Create: `brand/logo/mark.svg`, `brand/logo/mark-mono.svg`, `brand/logo/lockup-ltr.svg`, `brand/logo/lockup-rtl.svg`, `brand/logo/app-icon.svg`, `brand/logo/favicon.svg`
- Test: `brand/test/logo.test.mjs`

**Interfaces:**
- Produces: `brand/logo/*.svg`. Each has a `viewBox`, no external references, and only fills/strokes drawn from the palette (or `currentColor` in the mono version).

- [ ] **Step 1: Write the failing test** `brand/test/logo.test.mjs`:
  - `all logos exist and declare a viewBox`
  - `logos use only palette colours`: extracts every `#[0-9A-Fa-f]{6}` and asserts each is in the Global Constraints palette
  - `no external hrefs`: asserts no `http` in any file
  - `mark renders legibly at 16px`: Playwright renders `favicon.svg` at 16×16 and asserts ≥ 2 distinct non-transparent colours
  - `rtl lockup renders Arabic wordmark`: renders `lockup-rtl.svg` and asserts the text bbox width > 0
- [ ] **Step 2:** Run `node --test brand/test/logo.test.mjs`. Expected: FAIL (files missing).
- [ ] **Step 3:** Invoke the `logo-design` skill. Draw the mark on a 64×64 grid:
  - teal 700 bubble
  - off-white keyhole cut-out
  - coral 500 dot as the "online" accent
  - Lockups: mark plus a wordmark set in IBM Plex Sans 600 / IBM Plex Sans Arabic 600, with text kept as `<text>` and a font-family fallback
  - App icon: the mark on a teal 900 rounded square
- [ ] **Step 4:** Run `node --test brand/test/logo.test.mjs`. Expected: PASS (5 tests).
- [ ] **Step 5:** Commit: `git add brand/logo brand/test/logo.test.mjs && git commit -m "brand: logo assets"`.

### Task 3: Design tokens

**Files:**
- Create: `brand/tokens/tokens.json`, `brand/tokens/build.mjs`
- Generate: `brand/tokens/tokens.css`, `brand/tokens/tailwind-preset.cjs`
- Test: `brand/test/tokens.test.mjs`

**Interfaces:**
- Produces:
  - `tokens.json` shape: `{ color: { light: {bg, surface, ink, inkMuted, primary, primaryInk, accent, border, error, success}, dark: {…same keys} }, accentOnly: ["accent"], font: {sans, arabic}, size: {xs…3xl}, space: {1…12}, radius: {sm, md, lg, pill} }`
  - `tokens.css`: CSS variables `--ed-color-<key>` under `:root` (light) and `[data-theme=dark]`, plus `--ed-font-sans`, `--ed-font-arabic`, `--ed-size-*`, `--ed-space-*`, `--ed-radius-*`
  - `tailwind-preset.cjs`: exports `{ theme: { extend: { colors: { ed: {…var refs} }, fontFamily, borderRadius } } }`
  - `build.mjs`: running `node brand/tokens/build.mjs` writes both generated files
- [ ] **Step 1: Write the failing test** `brand/test/tokens.test.mjs`:
  - `text pairs pass AA in both themes`: for each theme, `contrast(ink,bg)`, `contrast(ink,surface)`, `contrast(inkMuted,bg)` and `contrast(primaryInk,primary)` are each ≥ 4.5
  - `accent is never a text colour`: asserts `accentOnly` includes `"accent"` and that `contrast(accent,bg) ≥ 3`
  - `css matches json`: runs build, then asserts every colour key appears as `--ed-color-<key>` in `tokens.css`
- [ ] **Step 2:** Run `node --test brand/test/tokens.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Write `tokens.json` from the palette.
  - Light: bg off-white, ink teal 900, primary teal 700, primaryInk off-white.
  - Dark: bg teal 900, ink off-white, primary teal 500, primaryInk teal 900.
  - Implement `build.mjs` and the `contrast(hexA, hexB): number` helper (WCAG relative luminance), exported from `build.mjs`.
- [ ] **Step 4:** Run `node --test brand/test/tokens.test.mjs`. Expected: PASS. If a pair fails, adjust only that token's shade within the same hue, and note it in BRAND.md.
- [ ] **Step 5:** Commit: `git add brand/tokens brand/test/tokens.test.mjs && git commit -m "brand: design tokens"`.

### Task 4: Brand guidelines page

**Files:**
- Create: `brand/guidelines/index.html`
- Test: `brand/test/guidelines.test.mjs`

**Interfaces:**
- Consumes:
  - BRAND.md sections (Task 1)
  - `brand/logo/*.svg` (Task 2), inlined
  - `tokens.css` (Task 3), inlined for single-file publishing
- [ ] **Step 1: Write the failing test** `brand/test/guidelines.test.mjs`. Using Playwright at 1240 px and 390 px widths:
  - `no horizontal overflow` (`scrollWidth === viewport width`)
  - `has sections Logo, Colour, Typography, Voice, In use`
  - `dark theme toggles via data-theme`: background colour changes
- [ ] **Step 2:** Run `node --test brand/test/guidelines.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Build the page:
  - hero with the lockup on a teal band
  - logo do/don't rules
  - colour swatches with hex values and contrast ratios
  - type specimen in AR and FR/EN side by side
  - voice samples from BRAND.md
  - "In use": a phone-size consent-request card and an e-prescription card in the brand
- [ ] **Step 4:** Run `node --test brand/test/guidelines.test.mjs`. Expected: PASS. Take a screenshot and look at it once.
- [ ] **Step 5:** Commit, then publish the page as a private artifact (`publish_files`, title "E-Doctour brand guidelines") and give the user the link.
