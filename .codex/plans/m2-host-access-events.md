# Deliver M2 Host Access and Events

This plan is a living document. Maintain sections `Progress`, `Surprises & Discoveries`, `Decision Log`, and `Outcomes & Retrospective` continuously.

Reference: `PLANS.md`

## Purpose / Big Picture

M2 replaces the M1 host placeholders with passwordless access and owner-only event management. An invited host can sign in, create and edit an event, move it from draft to live to ended, and copy separate guest-join and slideshow links; a different authenticated user cannot read or mutate that event.

## Progress

- [x] (2026-08-04 18:17Z) Read milestone, roadmap, project constraints, applicable Supabase/Vercel guidance, and current M1 architecture.
- [x] (2026-08-04 18:17Z) Run the unchanged M1 verification gate; all checks passed.
- [x] (2026-08-04 18:24Z) Add the M2 `events` migration and local Auth configuration/documentation.
- [x] (2026-08-04 18:26Z) Add shared event contracts, request validation, host authentication, ownership checks, and event data operations.
- [x] (2026-08-04 18:26Z) Replace `/api/events` smoke behavior with authenticated list/get/create/update/start/end behavior.
- [x] (2026-08-04 18:29Z) Build passwordless sign-in, Auth callback, event list, event creation, and event management browser routes.
- [x] (2026-08-04 18:32Z) Review all changed React components against the React best-practices checklist.
- [x] (2026-08-04 18:33Z) Run static/build/config/route/security checks and unauthenticated API validation.
- [x] (2026-08-04 18:39Z) Update existing Function and dev-server checks from the M1 smoke contract to the M2 authorization contract.
- [x] (2026-08-04 18:40Z) Run the complete `npm run verify` gate; all checks passed.
- [ ] Run fresh-database and two-user owner-isolation validation (blocked: Docker/Podman unavailable).
- [x] (2026-08-04 18:33Z) Record final evidence, gaps, and retrospective.

## Surprises & Discoveries

- Observation: Local Supabase validation is unavailable because neither Docker nor Podman is installed/on `PATH`.
  Evidence: `npm run supabase:status` returned `docker: command not found (podman also not found)`.
- Observation: Existing Function and dev-server checks encoded the superseded M1 unauthenticated `200` contract for `/api/events`.
  Evidence: After explicit authorization, both checks were updated to require `401 unauthorized` for host requests without a bearer token and `405` for unsupported methods; the full gate passes.

## Decision Log

- Decision: Keep application tables server-only: explicit `service_role` grants, revoked browser roles, RLS enabled, and no browser policies.
  Rationale: This preserves the M1 security boundary and keeps all ownership checks in one API layer.
  Date/Author: 2026-08-04 / Codex
- Decision: Store independent plaintext 32-byte random join/show tokens in server-only columns and expose only complete fragment-based share URLs to the owner.
  Rationale: This is the lean M2 contract; token hashing/rotation is explicitly deferred.
  Date/Author: 2026-08-04 / Codex
- Decision: Use conditional updates for lifecycle transitions and never allow reopening an ended event.
  Rationale: Conditional writes make repeated/concurrent clicks safe and preserve the documented state machine.
  Date/Author: 2026-08-04 / Codex
- Decision: Do not mutate a managed Supabase project or send an external invitation.
  Rationale: M2 can provide local configuration and a manual runbook; remote writes require separate explicit scope and host email choice.
  Date/Author: 2026-08-04 / Codex
- Decision: Keep React request effects dependent on primitive access-token/event-ID values and keep components at module scope.
  Rationale: This follows the React review guidance and avoids refetching/overwriting form state from unrelated session object changes.
  Date/Author: 2026-08-04 / Codex

## Outcomes & Retrospective

M2 code is complete: invite-only local Auth settings and dual-mode passwordless email, a server-only `events` schema, authenticated owner-scoped API operations, legal conditional lifecycle changes, and responsive host event screens are implemented. The complete repository verification gate passes with M2-aware Function and dev-server assertions. Fresh migration and two-user end-to-end acceptance remain unverified because this machine has no Docker/Podman.

## Context and Orientation

* **Current State:** M1 has a React/Vite SPA with route placeholders, a browser Supabase client, five explicit Vercel Function entry points, a shared server secret client, and no application tables.
* **Key Files:**
  * `supabase/config.toml`: local Auth, redirect, and Storage settings.
  * `supabase/migrations/20260803174039_foundation_server_only_defaults.sql`: explicit future table-grant convention.
  * `api/events.ts`: explicit Vercel Function entry point to replace with M2 behavior.
  * `server/authorization.ts`: bearer parsing foundation; will own verified-host and owner checks.
  * `server/data.ts`: current server data-client alias; will gain event queries/transitions.
  * `server/responses.ts`: current M1 envelopes; will gain stable M2 JSON errors.
  * `src/lib/supabase.ts`: browser Auth client.
  * `src/app/App.tsx`: placeholder route shell; will route to M2 host screens.
* **Definitions:**
  * **Owner:** Verified Supabase Auth user whose UUID equals `events.owner_id`.
  * **Join/show token:** Independent high-entropy bearer capability used later by guest and display APIs.
  * **RLS:** Postgres row-level security. M2 enables it without browser policies because the server secret role is the sole application-table client.

## Plan of Work

### Supabase schema and Auth
- **Files:** `supabase/config.toml`, new `supabase/migrations/*_host_events.sql`, `supabase/README.md`
- **Action:** Disable public email sign-up locally; create constrained/indexed `public.events`; revoke `anon`/`authenticated`; grant only required operations to `service_role`; enable RLS without browser policies; document manual invitation and hosted settings.

### Shared server domain and API
- **Files:** `server/events.ts`, `server/authorization.ts`, `server/responses.ts`, `server/http.ts`, `api/events.ts`
- **Action:** Define DTOs and runtime validation; verify bearer tokens through `auth.getUser(token)`; generate tokens with `crypto.randomBytes(32)`; query only owned rows; conditionally transition states; return stable no-store JSON responses.

### Browser Auth and event management
- **Files:** `src/app/App.tsx`, new modules under `src/features/auth`, `src/features/events`, `src/lib/http.ts`, `src/styles.css`
- **Action:** Add session provider/state, passwordless email + OTP flow with `shouldCreateUser: false`, Auth callback handling, protected event list/create/manage screens, explicit start/end controls, confirmation before ending, copy buttons, and sign-out.

## Concrete Steps

* **Working Directory:** repository root.
* **Baseline:** `npm run verify` -> all M1 checks pass.
* **Migration validation:** `npm run supabase:reset` -> migrations and seed apply cleanly when Docker is available.
* **Static validation:** `npm run typecheck`, `npm run lint`, `npm run build`, `npm run verify:boundaries`, `npm run verify:function-builds`, `npm run verify:config`, `npm run verify:routes`, `npm run verify:secrets` -> exit 0.
* **Behavioral API validation:** start local Supabase and the Vite dev adapter; create two local Auth users; verify owner CRUD/transitions and wrong-owner denial.

## Validation and Acceptance

* Invited/existing host requests a magic link/OTP without auto-creating unknown users.
* Authenticated host creates an event and receives distinct `/join#...` and `/show#...` links.
* Owner lists, reads, and edits only their own events.
* `draft → live → ended` succeeds; any other transition returns `conflict`.
* A second valid Auth user receives `not_found` for the first owner's event.
* No unauthenticated or browser-role Data API access to `public.events` exists.
* Existing build, lint, boundary, route, and secret checks pass. No new test files are created.

## Idempotence and Recovery

* **Idempotency:** Supabase migrations run on a fresh reset; list/get calls are read-only; lifecycle updates use expected-current-state conditions; duplicate start/end requests return current success or conflict without illegal state.
* **Rollback:** Revert only M2 files with an ordinary inverse patch. No remote project mutation or production deployment occurs.
* **Partial failures:** Event creation is one database insert containing both generated tokens; a failed insert returns no token/link response.

## Artifacts and Notes

* Baseline `npm run verify`: passed at 2026-08-04 18:17Z.
* Local Supabase integration validation is blocked until Docker Desktop or Podman is available.
* M2 passing checks at 2026-08-04 18:33Z: `npm run typecheck`, `npm run lint`, `npm run build`, `npm run verify:boundaries`, `npm run verify:function-builds`, `npm run verify:config`, `npm run verify:routes`, `npm run verify:secrets`, `git diff --check`, and an in-memory unauthenticated/method API probe.
* Updated existing checks: `npm run verify:functions` and `npm run verify:dev-server` now assert M2 authorization while retaining foundation checks for deferred endpoints.
* Full `npm run verify`: passed at 2026-08-04 18:40Z.

## Interfaces and Dependencies

* **Installed SDK:** `@supabase/supabase-js@2.112.0`.
* **Auth calls:** `signInWithOtp({ email, options: { emailRedirectTo, shouldCreateUser: false } })`, `verifyOtp({ email, token, type: 'email' })`, `getUser(accessToken)`.
* **Host API:**
  * `GET /api/events[?id=<uuid>]`
  * `POST /api/events` with `{ action: 'create' | 'update' | 'start' | 'end', ... }`
* **Event states:** `draft | live | ended`.
* **Moderation modes:** `automatic | manual`.

**Revision (2026-08-04):** Recorded completed M2 implementation, React review decisions, available validation evidence, and environment/legacy-check gaps.

**Revision (2026-08-04):** Updated existing verification tests after explicit user authorization and recorded the passing full gate.
