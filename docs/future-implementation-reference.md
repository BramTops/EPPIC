# EPPIC Future Implementation Reference

## Status

This document preserves implementation work removed from the lean beta plan and roadmap on 2026-08-03. It is a reference library, not current scope, an architecture mandate, or a release checklist.

Use it when beta evidence exposes a concrete problem. Recheck provider documentation, limits, pricing, and SDK behavior before adopting any design. Prefer the smallest item that resolves the observed problem.

The discovery evidence, product rules, hypotheses, interview notes, and feature priority history remain in `docs/product-brief.md`. This file preserves the implementation-specific designs, alternatives, safeguards, spikes, and operational ideas that no longer belong in the active plan.

## 1. Former architecture direction

The detailed plan proposed:

- React, TypeScript, and Vite SPA on Vercel.
- Supabase Auth, Postgres, private Storage, Realtime, Queues (`pgmq`), Cron, RLS, and database functions.
- Vercel Node Functions in Frankfurt for trusted application APIs, image workers, maintenance, and export.
- Resend through Supabase custom SMTP.
- Sentry for scrubbed client and worker errors.
- Current cloud/online Supabase project treated as private development environment (where things can break/go missing) until production readiness; local Supabase (Docker/Podman) deferred until post-production.
- Browser-safe Supabase project URL and publishable key; all secret/service, token, worker, encryption, S3, and maintenance credentials restricted to server environments.

The proposed server functions were:

- application dispatcher for Auth support, host commands, public capability routes, upload reservation/finalize/status, moderation, slideshow, export tickets, and admin commands;
- authenticated worker endpoint for queue wake/drain;
- ticketed streaming export endpoint;
- authenticated maintenance endpoint for lifecycle, orphan reconciliation, rollups, health, and deletion.

The design deliberately separated browser convenience from authoritative server/database rules. It favored private schemas, explicit grants, RLS, exact-path Storage capabilities, database constraints, atomic state transitions, idempotent jobs, short transactions, and starter infrastructure upgraded only from measured pressure.

### Former major decisions

1. Public join/show possession was treated as a capability rather than a Supabase user identity. Public capability actions went through a server API.
2. Identities, public tokens, jobs, attribution, metrics, and audit records lived in a non-exposed `private` schema.
3. Media remained in private buckets. The server issued exact-path signed upload/read capabilities so photo bytes bypassed Vercel.
4. Upload used reservation, transfer, and finalize stages to distinguish abandoned reservations from received objects.
5. Image processing used durable `pgmq` messages, an application-visible job record, webhook wake-up, Cron recovery, idempotent effects, and conditional terminal transitions.
6. A Postgres-backed semaphore bounded processing concurrency across multiple function invocations.
7. Public Realtime messages were wake hints only; snapshots remained authoritative.
8. Destructive flows used immediate authorization tombstones plus retried, verified physical cleanup because Postgres and Storage cannot commit atomically.
9. Public tokens were candidates for keyed digest lookup plus encrypted recoverable value, with route fragments to reduce logging/referrer leakage.
10. Export preferred sequential, bounded-memory ZIP streaming and considered one reusable cached archive per collection version only when on-demand streaming was unsafe.
11. Operational facts and rollups stayed in Postgres; Sentry held scrubbed actionable errors rather than becoming an operational database.

None of these decisions is automatically required later. They remain coherent options if the corresponding problem appears.

## 2. Broader domain model

The earlier design considered these entities beyond the lean `events` and `photos` tables:

- profiles/account status linked to `auth.users`;
- beta host invitations and pending co-host grants;
- event memberships with owner and co-host roles;
- public event capabilities with independent join/show token records and rotation history;
- photo submissions separate from stored/derived assets;
- processing jobs and durable queue message identifiers;
- guest event-scoped footprints and upload reservations;
- moderation decisions and audit records;
- visual-similarity groups and selected representatives;
- slideshow display accounting;
- collection versions, export tickets, export jobs, and cached archives;
- immutable retention assignments and deletion jobs;
- operational facts, time-bucketed metrics, alert state, and admin audit.

Suggested conventions were UUID primary keys, UTC `timestamptz` instants, IANA timezone names for display/scheduling, lowercase identifiers, explicit enums/check constraints for stable state, unique immutable object paths, and indexes driven by real query paths.

### Former submission states

The detailed upload design distinguished states similar to:

```text
reserved → uploaded/received → queued → processing
                                ├─→ pending
                                ├─→ accepted
                                └─→ failed

pending → accepted | rejected | deleted
accepted → rejected | deleted
failed/rejected/deleted → cleanup
```

Separate processing jobs tracked ready, claimed/processing, retryable, complete, and terminal failure. Legal transitions were enforced in narrow database commands, not trusted to UI state.

The richer model supported idempotent upload attempts, one in-flight submission per anonymous guest, cooldown/count enforcement, late webhook delivery, retry visibility, and cleanup diagnostics. Add only the states required by the failure actually observed.

## 3. Authorization and data exposure

The detailed authorization matrix covered:

- owner;
- co-host;
- bootstrap/admin allowlist;
- authenticated non-member;
- anonymous join-token holder;
- anonymous show-token holder;
- worker;
- maintenance/cleanup actor.

Former rules included:

- owners and co-hosts could access only their event resources;
- co-hosts had broad event-operation permissions but could not transfer ownership or perform owner-only account operations;
- admins used a protected API and private allowlist, not user-editable metadata;
- join tokens could resolve a sanitized event view, reserve/finalize an upload, and read minimal submission status only;
- show tokens could retrieve sanitized slideshow state and signed accepted-photo reads only;
- workers and cleanup actors used narrow authenticated commands rather than general browser access;
- cross-event object paths, claimed IDs, MIME types, Storage `owner_id`, filenames, and client metadata never granted authorization.

For direct browser data access, the old plan required explicit grants and RLS on every exposed object. Authentication alone was never authorization: `TO authenticated` also needed ownership predicates. Update policies needed both `USING` and `WITH CHECK`, plus compatible select policies. Views needed `security_invoker = true` on supported Postgres versions or removal from exposed schemas. `SECURITY DEFINER` functions were exceptional, private, had an explicit `auth.uid()` check, a safe `search_path`, and revoked default `PUBLIC` execute access.

The lean plan avoids most of this surface by keeping application data server-only. Revisit the matrix if direct Data API access, co-hosts, admin tools, or privileged functions are added.

### Token lifecycle ideas

The old token design used independent 256-bit random values. A keyed HMAC digest enabled indexed lookup without plaintext, while AEAD ciphertext allowed an authorized host to retrieve an existing share link. Tokens could be rotated independently; old tokens became unusable immediately. Raw tokens preferred URL fragments and were omitted from logs, analytics, errors, and Sentry.

This design is useful if database-reading roles, broader operations access, link rotation, or incident response make plaintext capability storage unacceptable.

## 4. Authentication and invitations

The fuller beta design included:

- one shared sign-in/registration entry;
- case-insensitive normalized eligible-email checks;
- a generic response for eligible and ineligible addresses to resist enumeration;
- invitation or pending co-host eligibility before registration;
- one email containing both magic-link and OTP options;
- immutable account email during beta;
- session revocation on suspension or administrative deletion;
- soft-deleted account behavior;
- no authorization from `user_metadata`;
- testing whether callers could bypass the EPPIC eligibility endpoint and reach raw Supabase Auth behavior.

Resend setup included sender-domain verification, SPF, DKIM and preferably DMARC, bilingual templates, Auth redirect testing, magic link and OTP expiry/retry behavior, and disabled email link tracking where it could rewrite single-use Auth links.

Add the allowlist and custom eligibility flow when manual Supabase invitation becomes a real operating burden or when open Auth endpoints create unacceptable email abuse.

## 5. Event lifecycle and co-hosts

The detailed event model supported:

- one immutable original owner plus co-host membership;
- pending co-host grants by normalized email;
- distinct internal name, public title, and subtitle;
- event availability emergency toggle;
- join/show token rotation;
- event timezone stored as an IANA identifier with UTC instants for comparisons;
- maximum scheduling horizon and duration;
- separate guest-upload and slideshow windows;
- host preload access before an event;
- rescheduling validation;
- confirmation when a schedule change would remove photos or make them invalid;
- immutable retention deadline assigned when the event ended.

Former browser timers rendered state only. Server/database time authorized open, live, and closed behavior. State-changing database functions rechecked membership, current time, event availability, and legal transitions atomically.

If unattended operation becomes necessary, extend the lean manual states with start/end timestamps while preserving `draft/live/ended` as the application-level result. Avoid building the former full scheduling matrix before hosts demonstrate the need.

## 6. Media processing and fallback

### Browser-first design

The full design evaluated browser normalization as an optimization:

- decode JPEG, PNG, WebP, HEIC, and HEIF where possible;
- select the primary image or first frame;
- apply orientation;
- fit within a 3840×2160 bounding box without enlargement;
- encode full WebP at quality 82;
- create a moderation thumbnail within 480×480 at quality 75;
- strip EXIF, GPS, device, capture, and other metadata;
- upload normalized output directly;
- run in a terminable Web Worker where supported;
- measure processing time, responsiveness, output size, visual quality, memory failure, and upload savings across device classes.

### Backend fallback design

Unsupported formats, browser failures, resource limits, or unsafe client output would upload a temporary source original for asynchronous worker normalization. The backend would:

- cap original size at 25 MB and source pixels near 50 megapixels;
- sniff and decode content instead of trusting extension/MIME;
- bound decoded memory and concurrency;
- apply orientation and extract the intended still frame;
- strip metadata;
- produce normalized full and thumbnail WebP assets;
- delete the temporary original immediately after success or terminal failure;
- remove abandoned originals older than an hour;
- retry transient processing failures twice with increasing delay;
- mark permanent validation failures without retry.

Even browser-normalized assets were to receive authoritative backend validation for decodability, dimensions, metadata, expected path/submission, and safety bounds before moderation or display.

### Deferred spike matrix

The proposed corpus covered:

- JPEG/PNG/WebP/HEIC/HEIF;
- EXIF orientation variants;
- multi-image and multi-frame containers;
- 12–50 megapixel sources;
- large compressed and decoded-memory cases;
- current iOS/Android and desktop browsers;
- low-memory devices and embedded browsers;
- native or WASM worker codec support and bundle/runtime behavior.

Only run the parts corresponding to actual failures. HEIC/HEIF support alone does not require every fallback safeguard at once.

## 7. Queue, worker, and recovery

The full delivery path was:

1. Finalize an uploaded object in an atomic database command.
2. Mark its processing job ready and add one durable `pgmq` message.
3. Emit a Database Webhook as a best-effort low-latency wake signal.
4. Authenticate the Vercel worker wake endpoint and return quickly or drain within a bounded budget.
5. Read and claim authoritative work from the queue; never treat webhook payload as job truth.
6. Acquire a global database-backed processing lease/semaphore.
7. Process outside a long database transaction.
8. Complete conditionally and acknowledge, or release/retry after failure.
9. Recover duplicate, delayed, reordered, or missing wake signals through idempotency and a periodic Supabase Cron drain.
10. Detect poison/stuck jobs and expose queue age, attempts, and last error safely.

Measurements would choose visibility timeout, batch size, global slots, retry delay, execution budget, and alert thresholds. Per-function concurrency alone was considered insufficient because many simultaneous invocations could each process images.

Introduce this system only after backend processing exists or orphan/backlog evidence proves a durable queue is needed.

## 8. Realtime and slideshow resilience

The richer slideshow included:

- snapshot-first loading;
- private authenticated Broadcast for host/admin wake signals;
- safe polling baseline for join/show token routes pending a capability/realtime spike;
- accepted-photo publication only;
- random/freshness/fairness-biased selection;
- event-global display accounting;
- avoidance of immediate repetition;
- support for multiple independently advancing show pages;
- eight-second default duration, configurable range, and 500 ms crossfade;
- waiting, active, outage, reconnect, and thank-you states;
- memory-only cache of already loaded object URLs/photos;
- continued playback through short disconnections;
- visible outage signal after roughly 15 seconds;
- authoritative snapshot refresh on reconnect.

Public Realtime events were never the source of truth because messages may duplicate, arrive late, or be missed. Realtime should be added as invalidation/wake signaling around the existing snapshot endpoint, not as a replacement for it.

## 9. Visual similarity

The former product goal was visual redundancy control, not exact-file deduplication. The proposed system would:

- derive a visual fingerprint from decoded normalized pixels;
- compare candidates only within the same event;
- group conservative near-duplicates such as bursts;
- keep one representative slideshow-eligible;
- suppress accepted variants from rotation without deleting them;
- retain all accepted variants in the downloadable collection;
- let hosts choose another representative or separate incorrect groups.

The spike required a labeled corpus of real event photos and compared fingerprint techniques, candidate selection, thresholds, false-positive tolerance, representative rules, and event-size performance. False-positive prevention took priority over aggressive grouping.

Do not scaffold similarity tables until repetition is observed and a corpus exists.

## 10. Retention, cleanup, and deletion

The fuller policy considered:

- retention measured from event end;
- seven-day goal, reducible to 24 hours for newly assigned deadlines under storage pressure;
- immutable `delete_after` once assigned;
- exact deletion date shown after the event;
- immediate authorization tombstone followed by asynchronous physical cleanup;
- inspectable/dry-run candidate selection;
- idempotent deletion jobs covering database rows, Storage objects, temporary sources, and cached exports;
- retries with durable state and final verification;
- account-deletion cascade and session revocation;
- event/photo/source/orphan/export-specific cleanup paths;
- preservation of safe diagnostic state without exposing deleted content.

Cross-provider deletion cannot be atomic. The former design prioritized immediate inaccessibility and resumable convergence. If manual cleanup misses appear, first add one `delete_after` field and one scheduled job. Add capacity formulas, account cascades, and detailed job types only when needed.

## 11. Collection export

The detailed export design offered post-event owner/co-host ZIP download containing accepted normalized assets, including accepted variants suppressed from slideshow.

Proposed flow:

1. Authenticated API creates a short-lived opaque export ticket bound to account, event, and collection version.
2. Export endpoint validates and consumes the ticket before response headers.
3. A manifest captures one collection version.
4. The Node function fetches private assets sequentially.
5. WebP entries use ZIP `STORE` rather than redundant compression.
6. Backpressure propagates; no complete archive or photo is intentionally buffered.
7. Browser navigates to the download endpoint instead of calling `response.blob()`.
8. Failures after bytes begin produce an incomplete download and a clean retry option.

Because streaming does not bypass function duration, CPU, bandwidth, connection, or Storage limits, the plan considered one reusable cached archive per collection version when prediction showed streaming unsafe. Concurrent requests shared one idempotent build job. Moderation/deletion changed the collection version and invalidated the archive.

The required spike measured representative collection sizes, manifest size, sequential Storage throughput, Vercel duration/memory/response limits, and cache-generation feasibility. Real collection sizes should exist before choosing this design.

## 12. Operations and observability

The old plan separated structured logs, privacy-safe facts, rollups, alerts, and admin views.

Potential metrics included:

- active events and guests;
- upload attempts, received/finalized counts, and success rate;
- input formats, megapixel ranges, output sizes, and browser fallback rate;
- processing latency percentiles, queue depth/age, retries, and terminal failures;
- webhook failures and Cron recoveries;
- Storage usage by asset type;
- deletion backlog, retries, and verification failures;
- slideshow disconnect/recovery events;
- similarity false-positive/negative feedback;
- export duration, size, cache use, and failure;
- current plus 1/3/6-month rollups.

Logs used random correlation IDs rather than event, token, submission, email, filename, or object-path values. Sentry was to capture actionable client/worker errors only, with session replay disabled and explicit scrubbing of emails, photo data, upload metadata, join/show tokens, URLs, and Storage signatures.

Provisional alerts covered sustained processing failure, queue age/backlog, deletion verification, Storage pressure, Auth email delivery, and export failures. Thresholds were to be refined from real baseline data rather than invented.

The protected admin surface considered invitation management, account suspension/restore/deletion, session revocation, event availability, job inspection/retry, retention candidates, operational metrics, and audit. Manual dashboard/SQL work remains preferable until repeated operator tasks justify UI.

## 13. Testing and release hardening

The former comprehensive strategy included:

- unit tests for validators, states, time rules, and selection logic;
- component tests for critical UI states;
- browser end-to-end flows;
- SQL/pgTAP authorization tests;
- cross-user, cross-event, join/show-token, worker, admin, and cleanup negative tests;
- Storage path and signed-capability tests;
- Auth invitation, non-enumeration, OTP, link, expiry, and revocation tests;
- image/metadata corpus tests;
- duplicate queue delivery, visibility timeout, retry, crash, webhook loss, and orphan tests;
- Realtime disconnect/reconnect tests;
- destructive lifecycle and deletion-verification tests;
- iOS/Android/desktop/device/accessibility/localization matrix;
- 100-simultaneous-guest burst target;
- export duration/memory/backpressure tests;
- migration, rollback, production smoke, and provider-limit checks.

Category 3 safeguards were to ship with each risky capability, followed by an independent final audit rather than a late first implementation. For the lean beta, select only tests that protect the implemented boundary. Expand in response to the corresponding feature or failure.

## 14. Product polish and later research

Preserved quality ideas:

- English/Dutch localization, browser detection, visible language control, and remembered preference;
- accessible focus, labels, keyboard behavior, contrast, reduced motion, and device testing;
- title/subtitle typography and show-page styling;
- QR/link invitation controls;
- accurate byte progress where available;
- landscape guidance and embedded-browser warning;
- moderation thumbnails, filters, bulk actions, and host-upload badges;
- exact retention messaging and deletion date;
- concise Terms, Privacy, support, and inappropriate-content procedures.

Preserved later research:

- AI moderation, upscaling, and focal-point detection;
- video, animation, and animated-photo support;
- authenticated guests, identity display, account blocking, and richer abuse controls;
- paid tiers, billing, longer retention, and free-tier pruning;
- fine-grained co-host roles;
- advanced slideshow synchronization, transitions, theming, and host weighting;
- export variants and public API/webhooks;
- competitor research and scaling optimization.

Do not create dormant schemas, infrastructure, flags, or UI for these ideas.

## 15. Provider and deployment notes to recheck

Prior work identified these implementation-time checks:

- Supabase breaking changes, especially Data API exposure/default grants.
- Current Supabase CLI commands through `--help`; do not guess syntax.
- Whether the repository uses declarative `supabase/schemas/` or imperative migrations before editing schema.
- Current Supabase, Vercel, Resend, and Sentry plan limits.
- Vercel Node runtime duration, memory, body/response, streaming, and Frankfurt region settings.
- Supabase Auth SMTP requirements and rate limits.
- Supabase Cron versus Vercel Cron frequency limits.
- Storage signed upload/read URL behavior and revocation limitations.
- HEIC support in actual deployed native/WASM image binaries, not package marketing alone.
- Queue and database extension availability in the chosen Supabase project.

The previous plan assumed Free/Hobby starter infrastructure where possible and prohibited architecture that silently required a paid tier. That remains a useful default, but current pricing and limits must be checked when the feature is selected.

## 16. Upgrade discipline

When a roadmap trigger fires:

1. Capture the failed user flow and frequency.
2. Identify the smallest missing capability.
3. Read only the relevant section above and current official provider docs.
4. Run the narrow spike needed to choose values or technology.
5. Add the minimal data/API seam through a migration and explicit contract.
6. Verify the failure is resolved.
7. Stop; do not automatically implement adjacent reference sections.

This keeps the research useful without letting old completeness goals retake control of the beta.
