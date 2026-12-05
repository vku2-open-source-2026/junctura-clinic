<!-- SPDX-FileCopyrightText: 2026 Junctura Contributors -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# Changelog

All notable changes to Junctura Clinic are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow
[Semantic Versioning](https://semver.org/).

## Unreleased

## 0.6.0

- Use the shared Junctura Suite version for the component release.
- Include full browser dependency and font license notices in the built application and verify them in the runtime image.
- Suggest diagnoses from the Health sample catalog while preserving manual entry.

## 0.3.1

- Document referral handoff and include web font notices and the runtime project license.

- Show both copyable Hospital lookup codes on referral slips for authorized staff and offer account switching on access errors.
- Show copyable phone numbers on overdue vaccination reminders for staff with patient record access.
- Finish or discard called tickets from reception.
- Show exam notes, vaccine lot numbers, and phone numbers on records and support searching by phone or insurance number.
- Edit patient demographics from the record and audit changes.
- Confirm referral cancellations, mark cancelled printouts, and exclude cancelled referrals from capability lookups.
- Validate phone numbers and diagnosis names and localize audit details.
- Preserve recorded allergies during replacement writes, use shared allergy matching, and refresh allergy warnings in prescribing and vaccination forms.

## [0.3.0] - 2026-12-04

- Add provenance links to patient and referral details when the Junctura console is configured.
- Answer capability calls from one read of the Core state and number audit lines from the audit collection alone, so `referral-summary` answers inside its 3-second timeout.

## [0.2.1] - 2026-12-01

### Fixed

- Storage goes through Junctura DX-OS `/v2/data` (`clinic_*` collections declared at startup, `Idempotency-Key` on creates, `If-Match` on updates); local SQLite, `CLINIC_DB`, the data directory and the data volume are gone. Demo records are loaded with `npm run seed`.

## [0.2.0] - 2026-12-01

- Requires Junctura DX-OS 0.3.0.
- Upgrade to Junctura DX-OS 0.3: capability tickets accept the 0.3 `exceptionalAccess` context.
- `0.0.0` was a development scaffold and was never tagged or released; `0.1.0` was released as `v0.1.0`.

## 0.1.0 - 2026-11-12

### Changed

- **Web UI aligned with the Junctura Console** (`@junctura/health-ui` 0.3.0): floating side bar, top bar with
  breadcrumbs (the open patient's name is the last level) and a demo-data pill, stat cards with icons and hints
  on the Today screen, `rounded-lg` everywhere.
- Public page: a full landing page (benefits, how it works, who it is for, trust, questions, call to action).
  "Đăng nhập" goes straight to the Junctura sign-in page (no extra step); a Console-style notice page appears
  only when a sign-in fails or a session expires. Credentials are still entered only on the Junctura page.

### Added

- **Docker**: `Dockerfile` (multi-stage, non-root runtime) and `compose.yaml` to run Clinic next to a local
  Junctura DX-OS. New optional `JUNCTURA_ISSUER_INTERNAL` lets the server fetch signing keys from an address
  other than the public issuer (tokens are still checked against the public issuer).
- **Project policies**: `SECURITY.md`, `CODE_OF_CONDUCT.md`, `THIRD-PARTY.md`; NOTICE points to it.
- **Reception**: insurance (BHYT) number on the record; automatic priority for children under 6 and people
  aged 60+; self-service ticket page `/lay-so` (QR for phones) and a waiting-room board `/bang-so` that show
  ticket numbers only. Public endpoints are rate-limited and answer only when name and birth year match
  exactly one record.
- **Referral tracking**: status (issued, received, completed, cancelled) and whether, how often and when the
  hospital read the referral through Junctura (derived from answered `referral-summary` calls).
- **Catalogs**: ICD-10 and medicine suggestions in the exam form (short demo lists).
- **Reports** (station managers, new `report` permission): cases per day, disease groups, ward, age band,
  vaccinations; counts only; CSV download.
- **Stations**: several working points per facility, each with its own queue; management page.
- **Optional AI summary frame**: off by default; needs `AI_SUMMARY_URL/KEY/MODEL`; de-identified prompt;
  labelled "needs review"; falls back to the template summary on error. New dependency `qrcode` (MIT).

- **"Nhật ký Junctura" tab** (station managers): every capability call other apps made through Junctura, with
  the capability, purpose, emergency mark, the person's record and how it ended (answered, refused and why, no
  record). New `GET /api/junctura-calls` (needs `audit.read`). Calls are recorded as structured audit lines
  (capability, purpose, outcome; never record content) and no longer appear in the staff action log.
- **Clinic provides its four capabilities through Junctura**: `pre-visit-summary`, `allergy-list`,
  `vaccination-history` and `referral-summary` (`POST /capabilities/<slug>`, HTTPS). Each call redeems the
  one-use ticket (`@junctura/server-client`), checks purpose and emergency rules and the person named by the
  ticket, and answers exactly `{ output }` shaped by `@junctura/health-contracts` 1.1.0. Empty allergy lists are
  reported as `not-recorded` unless staff confirmed "no known allergies" (`none-known`). Every call is written
  to the audit log with its purpose, never with medical content. Enabled by `PROVIDER_TLS_CERT`/`PROVIDER_TLS_KEY`
  plus the demo credentials; without them the app runs as before.
- First runtime dependencies: `@junctura/server-client` and `@junctura/health-contracts`, locked in
  `package-lock.json` (`npm ci`).
- **Clinic is now a working station** (Issue #5): data is saved in SQLite (`node:sqlite`, no new dependency;
  `CLINIC_DB`), seeded once; reception queue (new patient with duplicate warning, daily ticket numbers, call,
  cancel); exam records (vitals, diagnosis, prescriptions, advice) with an allergy-conflict guard that needs a
  reason to override; allergy, chronic condition and medication editing ("not recorded" is never shown as
  "none"); vaccination recording with automatic dose number; referral creation with a printable slip; an audit
  log (who, when, what, which record) and its page; settings (AI summary off by default, rule-based
  summary, no model); role permissions (reception cannot write exams); Vietnamese validation errors; server
  and UI tests.
- **Clinic web rebuilt on `@junctura/health-ui`**: landing page, app shell with quick patient
  search (`/` or Ctrl+K), a **Today** screen (counts, things to act on, recent visits and
  referrals), a filterable patient list (allergy, elderly, young children), a patient record
  with tabs (overview, medications, vaccinations, referrals, history) and the allergy banner
  always on top, plus Vaccinations and Referrals lists. Light and dark themes, text size,
  phone layout.
- **Read APIs** `GET /api/overview`, `/api/vaccinations`, `/api/referrals`. Vaccinations due
  follow a small demo schedule (not clinical guidance).
- **Allergy rule**: an empty allergy list is shown as "not recorded", never as "no allergies".

- **Clinic server and web UI**: Junctura sign-in (OpenID Connect with PKCE, RS256 token
  verification against the issuer's keys, clinic staff only), patient list with
  diacritic-insensitive search and patient record (allergies with severe-allergy alert,
  chronic conditions, medications, encounters, vaccinations, referrals). Reads the
  synthetic dataset from a junctura-health checkout and moves its dates to today. The
  server has no runtime dependencies; the UI uses React 19, Vite and Tailwind CSS, installed
  from `web/package-lock.json`.

- **Repository foundation**: Apache-2.0 license with SPDX headers and REUSE metadata,
  NOTICE, hygiene checks (`npm run check`, `npm run check:reuse`), CI, issue and
  pull request templates, contribution guide.
