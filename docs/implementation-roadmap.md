# EPPIC Lean Beta Roadmap

## Purpose

This roadmap sequences the lean beta defined in `docs/implementation-plan.md`. The goal is to learn from a working party-photo loop as quickly as possible, under favorable conditions and with the owner available to intervene.

The detailed product brief is discovery context, not a checklist for this release. Deferred architecture and hardening are preserved in `docs/future-implementation-reference.md`.

## Sequence

| Phase | Build | Exit condition |
| --- | --- | --- |
| 1. Foundation | Vite app, explicit Vercel API routes, SPA fallback, repository migrations, Auth clients, private Storage, production deployment. | Browser and server communicate without exposing secrets; direct share links resolve. |
| 2. Host and event | Manual host invite, passwordless sign-in, event create/edit, manual lifecycle, join/show tokens. | One host can create and operate an event; another user cannot. |
| 3. Upload slice | Join route, one canvas resize/WebP path, photo reservation, signed direct upload, finalize, host photo list. | A target phone uploads a supported photo and the host sees it. |
| 4. Shared experience | Automatic/manual moderation, approve/reject/delete, polling slideshow, waiting/live/ended states. | Accepted photos appear; hidden photos stay hidden. |
| 5. Beta preparation | SMTP, domain, privacy/limitation copy, authorization review, logs, cleanup instructions, production smoke. | Lean plan release gate passes. |
| 6. Closed tests | Owner test, small multi-device test, real close-friends event. | Evidence identifies what deserves the next iteration. |

## Current status

Updated 2026-09-27.

| Phase | Status |
| --- | --- |
| 1–4 | Done. |
| 5 | Code done: privacy/limitation copy, log sanitization, authorization review, cleanup runbook (`docs/production-runbook.md`), and `npm run verify:production-config`. |
| 6 | Not started. |

Open before the Phase 5 release gate passes:

- Restore the online Supabase project if paused and confirm all migrations are applied.
- Configure Resend custom SMTP and verify the sender domain.
- Connect `eppic.webnetics.nl` in Vercel.
- Set production Auth Site URL and exact `/auth/callback` redirects; keep public sign-up disabled.
- Decide whether production uses the current online project or a separate one.
- Run `npm run verify:production-config` against production-scoped values.
- Run the production checklist in `docs/production-runbook.md` on the target phones.

## Phase 1 — Foundation

- Scaffold React, TypeScript, and Vite.
- Add explicit root `api/*.ts` Vercel Functions backed by one shared server authorization/data layer.
- Configure browser-safe and server-only environment variables.
- Establish Supabase CLI migrations targeting the online Supabase development project (no local Supabase stack).
- Create one private `event-photos` bucket with WebP type and size limits.
- Define the server-only table convention: exposed schema for the server `supabase-js` client, server-role grants, RLS enabled, and no `anon`/`authenticated` privileges or policies. Apply it with each table migration in Phases 2–3.
- Add `vercel.json`: place Node Functions in `fra1`, preserve `/api/*`, and fall back non-API paths to `index.html` for Vite SPA deep links.
- Deploy the empty authenticated path to Vercel.

Do not add Queues, Cron, Realtime, Sentry, an image worker, an admin application, or a broad design system.

## Phase 2 — Host and event

- Configure passwordless Supabase Auth.
- Invite beta hosts manually; keep public sign-up disabled.
- Set passwordless sign-in to avoid automatic user creation.
- Create the minimal `events` migration.
- Implement host event list, creation, basic editing, and `draft → live → ended` transitions.
- Generate independent strong join and show tokens.
- Display copyable join and show links to the owner.
- Centralize Auth verification and ownership checks in the API.

Use an owner/team account in this phase; external host delivery waits for Phase 5 custom SMTP. Use manual event state changes. Scheduling, timezones, co-hosts, token rotation history, and invitation management wait for evidence.

## Phase 3 — Upload vertical slice

- Resolve the join token and event state.
- Accept JPEG, PNG, and WebP only.
- Decode through an `HTMLImageElement`, resize once with canvas, and encode WebP.
- Create the minimal `photos` migration and legal states.
- Reserve an immutable Storage path through the API.
- Upload browser output directly with a signed upload token.
- Finalize idempotently after Storage `info` confirms actual size and `image/webp` content type.
- Show clear processing, upload, success, pending, and failure states.
- Verify image orientation and quality on the phones intended for the first event.

If a photo cannot be decoded or encoded, show failure. Do not add original upload or backend conversion fallback in this phase.

## Phase 4 — Moderation and slideshow

- Add automatic and manual moderation modes.
- Add host accept, reject, and delete actions.
- Return accepted photos through a show-token snapshot endpoint.
- Create short-lived read URLs for private objects and reuse them by photo ID until near expiry.
- Poll every five seconds and cycle photos locally.
- Add waiting, live, temporary connection failure, and ended states.

Do not add Realtime, duplicate detection, multi-display coordination, advanced scheduling, offline persistence, or bulk moderation.

## Phase 5 — Beta preparation

- Configure Resend custom SMTP and final Auth redirects.
- Connect `eppic.webnetics.nl`.
- Add concise guest privacy and known-limitation copy.
- Check that logs exclude tokens, signed URLs, emails, and photo data.
- Run focused negative authorization checks.
- Document manual cleanup for orphaned uploads and partially deleted events.
- Keep self-service event deletion out of the prototype; end events first and clean them after signed upload tokens expire.
- Run the production end-to-end checklist from the implementation plan.

The owner must know how to inspect Supabase/Vercel logs and repair a failed test. Automated recovery is not required yet.

## Phase 6 — Closed tests

Run in increasing realism:

1. Owner-only desktop and phone test.
2. A few trusted guests on mixed current devices.
3. One close-friends event with the owner present.

After each test, record:

- attempted and successful uploads;
- source format and browser for failures;
- rough canvas and upload time;
- wrong orientation or poor output quality;
- upload rows without objects or objects without finalized rows;
- moderation confusion or mistakes;
- delay before accepted photos appear;
- slideshow/display failures;
- manual cleanup and support time;
- feature requests repeated by actual users.

Fix blockers between tests. Do not expand scope from one hypothetical concern or one low-impact anomaly.

## Evaluate after the beta

Choose follow-up work from observed triggers:

| Evidence | First response | Reference area |
| --- | --- | --- |
| Guests regularly choose unsupported iPhone formats | Add HEIC/HEIF support or one backend original-processing path. | Media processing |
| Canvas crashes, stalls, rotates incorrectly, or fails on target phones | Reproduce the concrete device case; then consider a worker, codec, or backend fallback. | Media processing |
| Frequent interrupted uploads | Add resumable transfer or retry UX before adding a general queue. | Upload reliability |
| Objects and photo rows often diverge | Add an orphan reconciliation job and explicit processing state. | Jobs and cleanup |
| Uploads require backend processing or become backlogged | Introduce durable queue, bounded worker, retry, and backlog metrics. | Queue/worker architecture |
| Polling creates visible delay or excess requests | Add Realtime as a wake signal; keep snapshots authoritative. | Realtime and slideshow |
| Snapshot payloads or signed-URL creation become noisy | Reuse cached URLs by photo ID and sign only new/near-expiry photos before changing transport. | Storage delivery |
| Show pages must survive network outages | Add an intentional in-memory/offline cache and reconnect behavior. | Slideshow resilience |
| Hosts repeatedly need shared control | Add event membership and co-host grants. | Identity and authorization |
| Hosts need scheduled unattended operation | Add UTC schedule fields and derive lifecycle transitions. | Event scheduling |
| Manual deletion is missed or consumes time | Add `delete_after`, scheduled cleanup, retries, and verification. | Retention/deletion |
| Hosts need all photos after events | Add the smallest viable ZIP export measured against real collection sizes. | Collection export |
| Similar photos make slideshows repetitive | Spike conservative visual grouping against real event photos. | Similarity |
| Unauthorized use or spam appears | Add token rotation, guest limits, rate controls, and abuse defenses in that order. | Security/abuse |
| Diagnosis is slow or failures go unnoticed | Add Sentry and a few actionable metrics/alerts. | Operations |
| Dutch users struggle with English | Add localization after strings and flows stabilize. | Product polish |
| Usage approaches provider/runtime limits | Measure the actual constraint, then upgrade or split only that component. | Scaling |

If none of these triggers appears, keep the architecture small and improve the core flow instead.

## Roadmap rule

Each new subsystem needs a concrete beta observation, a narrow success criterion, and an owner. Existing research is a menu of prepared options—not a promise to build them.
