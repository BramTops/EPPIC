# Deliver M3 Browser Upload Slice

## Purpose & References

* **Goal**: Let an anonymous guest use a private join link to normalize one JPEG, PNG, or WebP in the browser, upload the resulting WebP directly to private Storage, and finalize it for host visibility. M3 is complete when the server preserves reservation/finalization invariants, the guest sees clear states, and the owner can list finalized photos.
* **Doc References**:
  * Active contract: [`docs/implementation-plan.md`](file:///C:/Users/bram/Projects/EPPIC/docs/implementation-plan.md)
  * Milestone sequence: [`docs/implementation-roadmap.md`](file:///C:/Users/bram/Projects/EPPIC/docs/implementation-roadmap.md)
  * Deferred options only: [`docs/future-implementation-reference.md`](file:///C:/Users/bram/Projects/EPPIC/docs/future-implementation-reference.md)

## Context & Architecture

* **Current State**: M2 provides invite-only host Auth, owner-scoped events, strong fragment-based join/show links, placeholder guest/photo Functions, and a private `event-photos` bucket limited to 5 MiB WebP objects. Browser code calls explicit `/api/*` Vercel Functions; only the server secret client accesses application tables.
* **Key Files & Types**:
  * [`server/events.ts`](file:///C:/Users/bram/Projects/EPPIC/server/events.ts): event rows, join-token lookup insertion point, moderation mode/state.
  * [`server/events-handler.ts`](file:///C:/Users/bram/Projects/EPPIC/server/events-handler.ts): established JSON validation, origin, error, and safe-log patterns.
  * [`api/join.ts`](file:///C:/Users/bram/Projects/EPPIC/api/join.ts), [`api/uploads.ts`](file:///C:/Users/bram/Projects/EPPIC/api/uploads.ts), [`api/photos.ts`](file:///C:/Users/bram/Projects/EPPIC/api/photos.ts): M3 Function placeholders.
  * [`src/app/App.tsx`](file:///C:/Users/bram/Projects/EPPIC/src/app/App.tsx): replaces `/join` and host-photo placeholders.
  * [`supabase/config.toml`](file:///C:/Users/bram/Projects/EPPIC/supabase/config.toml): private bucket, WebP-only, 5 MiB object limit.
* **Verification Gate**: `npm run verify`; baseline passed on 2026-08-08 before edits. Fresh local migration/device checks remain environment-dependent.

## Execution Plan & Contracts

1. **Photos schema**: Add one narrow imperative migration for `public.photos`.
   * **Target**: [`supabase/migrations`](file:///C:/Users/bram/Projects/EPPIC/supabase/migrations)
   * **Behavioral Contract**: UUID ID; indexed event FK; unique immutable `object_path`; legal status check; nullable dimensions/size only while reserved; positive bounded finalized metadata; timestamps/deleted marker; explicit revoked browser grants, minimal `service_role` grants, RLS enabled, no browser policies.

2. **Guest authorization, photo domain, and Storage boundary**: Resolve join tokens, reserve rows/paths, create no-upsert signed uploads, inspect exact objects, finalize conditionally/idempotently, and list owner photos.
   * **Target**: [`server`](file:///C:/Users/bram/Projects/EPPIC/server), [`api`](file:///C:/Users/bram/Projects/EPPIC/api)
   * **Behavioral Contract**: Public token stays in POST JSON; reserve requires a live event; server creates `events/<event-id>/<photo-id>.webp`; finalize derives event/path from reservation, rechecks token/event, validates width/height `1..2560`, claimed and actual size `1..5 MiB`, and actual `image/webp`; automatic becomes accepted, manual becomes pending; repeat matching finalize returns achieved state; host list verifies bearer token plus ownership and excludes reserved/deleted photos.

3. **Browser normalization and guest flow**: Replace `/join` placeholder with token resolution, supported picker, one canvas conversion path, signed upload, finalize, and actionable UI states.
   * **Target**: [`src/features/join`](file:///C:/Users/bram/Projects/EPPIC/src/features/join), [`src/lib`](file:///C:/Users/bram/Projects/EPPIC/src/lib), [`src/app/App.tsx`](file:///C:/Users/bram/Projects/EPPIC/src/app/App.tsx)
   * **Behavioral Contract**: Token comes only from the URL fragment and never enters a request URL; accept JPEG/PNG/WebP up to 20 MiB; decode with `HTMLImageElement`; preserve aspect ratio within 2560 px without enlargement; draw once; encode WebP quality 0.82; always revoke object URL/release canvas; upload directly using the pinned Supabase client and returned exact path/token; expose ready, processing, uploading, accepted, pending, unavailable, and retryable failure states.

4. **Host photo list and milestone copy**: Replace host placeholder with authenticated owner list, newest-first status cards, refresh, and useful empty/error states; keep M4 moderation/image-read actions deferred.
   * **Target**: [`src/features/events`](file:///C:/Users/bram/Projects/EPPIC/src/features/events), [`src/styles.css`](file:///C:/Users/bram/Projects/EPPIC/src/styles.css)
   * **Behavioral Contract**: Host sees finalized non-deleted metadata only; no private object paths or raw IDs are displayed; M3 list does not issue signed read URLs or moderation commands.

5. **Verification and review**: Review changed React modules, update superseded M2 smoke assertions under explicit test-change authorization, run static/build/API gates, and attempt available migration/browser checks.
   * **Target**: [`scripts`](file:///C:/Users/bram/Projects/EPPIC/scripts)
   * **Behavioral Contract**: M3 Function methods, auth failures, invalid bodies, SPA routing, normalization dimensions, and photos migration invariants have deterministic local checks; the full static/build/security gate and `git diff --check` pass; remote Supabase and real-phone writes require explicit/environment authority and are reported separately.

## Living Log

- [x] (2026-08-08 08:56Z) Confirm M3 scope, read project/skill rules and active contracts, inspect M2 architecture, verify pinned Supabase Storage signatures, and pass unchanged `npm run verify` baseline.
- [x] (2026-08-08 09:07Z) Add constrained photos migration, live-event-locking finalize function, join/reserve/finalize handlers, exact Storage inspection, and owner-scoped photo list.
- [x] (2026-08-08 09:12Z) Add guest normalization/direct-upload UI and metadata-only host photo list; replace M3 placeholders and stale event copy.
- [x] (2026-08-08 09:18Z) Apply React checklist and two independent diff reviews; fix event-end/finalize race and finalize-retry orphan behavior; follow-up review reports no issues.
- [x] (2026-08-08 09:23Z) Run available static/build/security/API/browser checks and record unavailable/stale checks.
- [x] (2026-08-08 09:35Z) With explicit test-change authorization, replace obsolete M2 Function/dev-server assertions, add focused normalization and M3 schema contract checks, and pass the complete `npm run verify` gate.
  > Decision: Return only Storage upload `path` and `token`; do not expose redundant signed URL or object path outside the exact upload contract.
  > Decision: Host list in M3 is metadata-only because signed private reads and moderation actions belong to M4.
  > Decision: Finalize uses a least-privilege Postgres function that locks the live event row before conditionally transitioning the reservation, serializing it with host end/mode updates.
  > Decision: Keep a successfully uploaded reservation/Blob in component memory so retry repeats finalize before creating another reservation; persistence across reload remains deferred.
  > Surprise: The pinned `@supabase/storage-js` exposes `info(path)` with camel-cased `size`/`contentType`; current official docs confirm signed upload tokens are valid for two hours and no-upsert is the default.
  > Surprise: PostgreSQL `CHECK` accepts unknown, so finalized/deleted branches require explicit non-null predicates before range checks.
  > Surprise: The M2 `verify:functions` and `verify:dev-server` checks required placeholder responses after M3 replaced those routes; explicit authorization allowed them to be updated to the implemented method/auth/validation contracts.
  > Gap: Local migration/Storage/API integration remains unavailable because Docker and Podman are absent; `npm run supabase:status` confirms the same container blocker as M2.
  > Gap: Real upload orientation/quality and the M3 phone exit condition require a configured Supabase environment and target phone.

## Outcomes & Retrospective

M3 implementation is complete in the worktree: anonymous join resolution, one browser canvas/WebP path, immutable signed direct uploads, atomic/idempotent finalization, clear guest states, and an owner-only finalized-photo list. The complete `npm run verify` gate passes, including typecheck, lint, production build, boundaries, Function bundles, M3 API behavior, photos schema invariants, browser normalization dimensions, local dev routing, production routes, and secret scanning; independent follow-up review reports no issues.

The milestone exit condition is not yet empirically proven. Fresh migration/Storage integration is blocked by missing Docker/Podman, and real-phone orientation/quality needs the target device and configured Supabase project. Verification scripts were updated only after explicit authorization; the work is organized into atomic commits on `main`, and no remote project deployment was created.
