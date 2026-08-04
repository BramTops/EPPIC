# EPPIC Lean Beta Implementation Plan

## 1. Purpose and authority

This plan defines the smallest useful EPPIC beta: prove that a host can run a shared party-photo slideshow with a small, trusted group.

The plan deliberately optimizes for learning speed, not completeness. It assumes current browsers, reliable connections, cooperative users, and low traffic. A failed upload or manual operator repair is acceptable during the first tests.

`docs/product-brief.md` remains the discovery record. It contains ideas, prior requirements, hypotheses, and later-stage safeguards, but it is not the release contract for this lean beta. This plan and `docs/implementation-roadmap.md` define what is built now. Deferred implementation detail is preserved in `docs/future-implementation-reference.md`.

Decisions may change when implementation or beta evidence gives a better answer. Keep migrations, domain boundaries, private media, and one authorization layer so later growth extends the prototype instead of replacing it.

## 2. Beta outcome

The beta proves one loop:

1. A manually invited host signs in.
2. The host creates an event and receives a join link and show link.
3. The host makes the event live.
4. A guest opens the join link without an account, selects a supported photo, and uploads it.
5. The browser resizes and re-encodes the photo before uploading it.
6. The photo is accepted automatically or waits for host approval.
7. Accepted photos appear in the slideshow within a few polling intervals.
8. The host can reject or delete a photo and end the event.

The beta is successful when this loop works during several small real events and people understand it without developer guidance.

### 2.1 Expected conditions

- A few hosts and tens, not hundreds, of guests.
- Current Safari, Chrome, or Edge on ordinary phones and laptops.
- JPEG, PNG, or WebP still images.
- Stable enough connectivity to complete a normal upload.
- Trusted invitees; deliberate abuse is not a primary test scenario.
- The owner is available to inspect logs and repair data manually.

### 2.2 Essential scope

- React, TypeScript, and Vite single-page application on Vercel.
- Supabase Auth for hosts.
- Supabase Postgres for events and photos.
- One private Supabase Storage bucket for normalized photos.
- One Vercel Node API boundary for all application data and authorization.
- Manual host invitation through Supabase; no invitation-management UI.
- Host event list, create event, open/live/end controls, and link display.
- Anonymous guest join route using a strong event token.
- One browser canvas normalization path for JPEG, PNG, and WebP.
- Signed direct upload to private Storage.
- Automatic or manual moderation.
- A simple polling slideshow.
- Host photo list with approve, reject, and delete actions.
- Host photo deletion plus an owner-run event cleanup procedure.
- English-only UI for the first beta.

### 2.3 Explicitly deferred

The following are not beta blockers:

- HEIC, HEIF, HEVC, animated formats, or video.
- Original-file upload fallback or backend image conversion.
- Queues, image workers, webhooks, Cron recovery, retries, and concurrency controls.
- Visual-similarity grouping or duplicate detection.
- Realtime, offline slideshow caching, synchronized displays, and fairness scheduling.
- Co-hosts, self-service invitations, suspension, and an admin dashboard.
- Scheduled start/end windows, timezones, retention calculations, and capacity pressure logic.
- Automatic retention deletion and verified cross-service cleanup.
- ZIP export, cached archives, collection versioning, or advanced download behavior.
- Dutch localization, extensive accessibility certification, broad browser/device matrices, and embedded-browser handling.
- Sentry, custom operational dashboards, alerts, long-term metrics, and load testing.
- Guest fingerprinting, cooldowns, quotas, CAPTCHA, IP controls, and abuse automation.
- Complex undo, restore, audit, tombstone, and deletion-job workflows.
- Full Terms/Privacy/legal polish for close-friends testing.

These topics are retained in the future reference document and reconsidered from observed need.

## 3. Guiding decisions

| Decision | Lean beta choice | Growth path |
| --- | --- | --- |
| Application | React + TypeScript + Vite SPA | Existing feature boundaries can grow without a framework migration. |
| Backend | Supabase Auth, Postgres, and Storage | Realtime, Queues, Cron, and additional projects can be added later. |
| Trusted logic | One Vercel Node API | Split handlers or workers only when runtime behavior requires it. |
| Data access | Browser calls the API; API calls Postgres using a server secret | Add direct RLS-backed reads only if they materially simplify or improve performance. |
| Guest access | Random join/show tokens validated by the API | Token hashing, rotation history, rate limiting, or capability exchange can be added behind the same routes. |
| Upload transfer | Server reserves an object path and creates a signed upload URL; browser uploads directly | Resumable upload or queue-backed processing can reuse the reservation/finalize boundary. |
| Image handling | Main-thread browser canvas resize and WebP encode | Server fallback can be inserted after reservation without changing the guest/event model. |
| Media privacy | One private bucket and short-lived signed read URLs | Same bucket/path model supports stricter policies and derived assets later. |
| Slideshow updates | Poll a snapshot endpoint every five seconds | Replace polling with Realtime wake signals while keeping snapshots authoritative. |
| Moderation | `pending`, `accepted`, `rejected`, `deleted` | Extra states and audit history can be added by migration. |
| Event timing | Manual `draft`, `live`, and `ended` states | Scheduled windows can later drive the same state transitions. |
| Operations | Provider logs plus manual database inspection | Add Sentry, metrics, alerts, and admin tools after failures justify them. |
| Deletion | Hide immediately, then attempt Storage deletion once | Add durable deletion jobs and verification if misses appear. |

The important architectural investment is not extra infrastructure. It is stable boundaries: all authorization in one server layer, private objects, immutable object paths, explicit state columns, migrations, and small domain modules.

## 4. System architecture

```text
Host or guest browser
  ├─ Supabase Auth SDK (host sign-in only)
  ├─ EPPIC Vercel API (all event/photo commands and snapshots)
  └─ Supabase Storage signed URLs (photo upload/read bytes only)

EPPIC Vercel API
  ├─ verifies host access token or public event token
  ├─ applies event/photo authorization
  ├─ reads and writes Postgres with a server-only Supabase client
  └─ creates exact-path signed Storage URLs

Supabase
  ├─ Auth
  ├─ private application tables
  └─ private `event-photos` bucket
```

### 4.1 Why this is the simplest useful design

- There is one authorization implementation instead of a mixture of API checks, public RLS policies, privileged functions, and Realtime policies.
- Photo bytes do not pass through Vercel, avoiding request-size and memory complications.
- Browser normalization removes the immediate need for an image worker.
- Polling removes public Realtime authorization and reconnect logic.
- Provider logs and manual inspection are sufficient while the owner attends each test.
- Postgres migrations and private Storage remain production-shaped foundations.

Use a small set of root `api/*.ts` Vercel Functions that delegate to the same shared server modules. Define each filesystem route explicitly; do not assume `api/app.ts` automatically receives every `/api/*` path. These files form one logical API boundary, not separate services.

### 4.2 Repository shape

```text
api/
  events.ts              # event commands
  photos.ts              # moderation commands
  join.ts                # join-token resolution
  uploads.ts             # reserve/finalize commands
  show.ts                # show snapshot
server/                  # shared authorization, data, and Storage helpers
src/
  app/                   # router, providers, layouts
  features/
    auth/
    events/
    join/
    moderation/
    slideshow/
  domain/                # shared states, DTOs, validation
  lib/                   # Supabase browser client and HTTP helpers
  styles/
supabase/
  config.toml
  migrations/
docs/
  product-brief.md
  implementation-plan.md
  implementation-roadmap.md
  future-implementation-reference.md
vercel.json              # function settings and SPA fallback
```

Exact filenames may change. Preserve feature ownership and keep browser-only code separate from server secrets.

### 4.3 Environment model

Start with:

- local Vite application;
- current cloud/online Supabase project treated as private development environment (where things are allowed to break and/or go missing) until a production-ready environment is established;
- consideration of local Supabase (Docker/Podman) deferred until after achieving a production-ready environment (at which point separate dev environments will be decided);
- one Vercel production project;
- Vercel Node Functions placed in Frankfurt (`fra1`) near Supabase;
- preview deployments without production server secrets unless deliberately enabled for a test.

Configure `vercel.json` so real `/api/*` functions remain reachable and every non-API SPA path falls back to `index.html`. Direct navigation and hard refresh must work for `/join`, `/show`, host routes, and the Auth redirect route.

Required browser values:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_APP_ORIGIN`

Required server values:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`

Never expose the secret key through a `VITE_*` variable. Pin package versions and commit the lockfile when implementation starts.

## 5. Authentication and public access

### 5.1 Host access

Use Supabase passwordless email authentication. For the initial beta:

1. Disable open public sign-up.
2. Invite each host manually from Supabase or create the account through the admin tooling.
3. Configure Resend as custom SMTP before sending authentication email to real beta users.
4. Let the browser establish a Supabase session.
5. Send the access token to the EPPIC API in the Authorization header.
6. On every host request, the API verifies the user with Supabase Auth and then checks event ownership in Postgres.

For passwordless sign-in, explicitly disable automatic user creation (`shouldCreateUser: false` in the current JavaScript client) and recheck the exact option when implementation starts. There is no beta invitation table or invitation UI. Supabase holds the small host list. If managing hosts becomes tedious, add an application allowlist and admin screen later.

### 5.2 Event ownership

Each event has one owner. No co-hosts are implemented initially. Every host command checks `events.owner_id` against the verified Auth user ID.

Ownership checks live in one server helper so later co-host membership can extend one decision point instead of touching every handler.

### 5.3 Join and show links

Creating an event generates two independent random tokens:

- join token: allows guest upload and limited upload-status reads;
- show token: allows accepted-photo slideshow snapshots.

Use at least 32 random bytes per token. Do not derive one token from the other or from the event ID.

For the prototype, tokens may be stored in server-only columns/table whose Data API grants permit only the server secret role. This is less elaborate than digest lookup plus encryption and acceptable for a close, trusted beta. The storage choice is isolated behind token lookup so hashing/encryption can be added later without changing URLs or consumers.

Prefer URL fragments:

- `https://eppic.webnetics.nl/join#<token>`
- `https://eppic.webnetics.nl/show#<token>`

Fragments are read by the SPA and sent to the API in a POST body; they are not included in normal HTTP paths or referrers. Do not log request bodies containing tokens.

Only a live event accepts uploads. A draft or ended event returns a plain unavailable state. The show route displays accepted photos only when the event is live; after it ends it shows a thank-you state.

## 6. Minimal data model

Use hand-authored, reviewed Supabase migrations from the start. UUID primary keys and UTC `timestamptz` timestamps are enough.

### 6.1 `events`

Minimum fields:

- `id`
- `owner_id` referencing `auth.users`
- `internal_name`
- `public_title` nullable
- `status`: `draft | live | ended`
- `moderation_mode`: `automatic | manual`
- `join_token`
- `show_token`
- `created_at`
- `updated_at`

Constraints:

- one valid owner per event;
- join and show tokens are unique and non-null;
- only declared states and moderation modes are accepted;
- public title and internal name have practical length limits.

Add indexes on `owner_id`, `join_token`, and `show_token`. If token digests replace plaintext later, those indexes move to digest columns.

### 6.2 `photos`

Minimum fields:

- `id`
- `event_id`
- `object_path`
- `status`: `reserved | pending | accepted | rejected | deleted`
- `width`
- `height`
- `byte_size`
- `created_at`
- `updated_at`
- `deleted_at` nullable

Rules:

- every photo belongs to one event;
- object paths are unique and immutable;
- only accepted photos can appear in slideshow responses;
- deleted photos never return to guest, host-library, or show responses;
- automatic moderation finalizes to `accepted`; manual moderation finalizes to `pending`;
- only `pending` may be approved or rejected;
- accepted, pending, or rejected photos may be marked deleted by their event owner.

Keep dimensions and size because they are cheap, useful for layout, and useful evidence if image problems appear. Do not store source filenames, EXIF, IP addresses, device details, guest identifiers, or temporary originals.

### 6.3 Exposure and RLS

The browser does not use the Data API for application tables in the lean beta. Because the Vercel server client uses `supabase-js`, keep the tables in a Data API-exposed schema such as `public`, grant only the server secret/service role the required table and sequence privileges, and revoke application-table privileges from `anon` and `authenticated`. Enable RLS as defense in depth and provide no browser policies.

The Vercel API uses a server-only secret client and remains responsible for authorization. The Supabase secret/service credential never enters browser code.

This deliberately small API surface matches current Supabase guidance: Postgres grants determine whether an object is reachable, while RLS determines which rows are reachable. Do not assume a new table is exposed or protected by defaults; migrations state grants and RLS explicitly.

## 7. API surface

Use a small, explicit command/snapshot API. Names may change, but responsibilities should not spread.

### 7.1 Host endpoints

- `GET /api/events` — list owned events, or return one owned event when an `id` query is present.
- `POST /api/events` — execute a validated `create`, `update`, `start`, or `end` action and generate tokens during creation.
- `GET /api/photos?event_id=…` — list non-deleted photos for one owned event.
- `POST /api/photos` — execute a validated `accept`, `reject`, or `delete` action for one photo.

Every endpoint verifies the Auth bearer token and event ownership. Avoid generic table CRUD endpoints.

### 7.2 Guest endpoints

- `POST /api/join` — validate a `resolve` action with the join token and return event title, status, and moderation mode.
- `POST /api/uploads` with `action: reserve` — validate join token/live state, create reserved photo and immutable object path, and return a signed upload token.
- `POST /api/uploads` with `action: finalize` — validate the same token and reservation, use the Storage API to inspect the expected object, compare actual byte size and content type with the permitted WebP contract, validate claimed dimensions against the canvas bound, and set `pending` or `accepted`.

Finalize is idempotent for one photo ID: repeating it returns the current result instead of creating another row.

### 7.3 Show endpoints

- `POST /api/show` — validate a `snapshot` action with the show token and return the complete accepted-photo ID set plus signed read URLs only for new or near-expiry IDs identified by the client.

Return only fields required by the slideshow. The client caches each URL by photo ID and its expiry, passes that cache summary on the next poll, and keeps valid URLs instead of replacing them every five seconds. Signed read URLs should still be short-lived. A deleted object may remain readable through an already issued signed URL until expiry; that short window is an accepted prototype limitation.

### 7.4 Error behavior

Use a small stable set of errors:

- `unauthorized`
- `not_found`
- `event_not_live`
- `invalid_photo`
- `upload_failed`
- `conflict`
- `internal_error`

Guest errors must be understandable: choose another photo, retry, or tell the host. Do not expose provider errors, object paths, secrets, stack traces, or database details.

## 8. Product surface and interaction contract

The prototype needs few routes, but each route must have complete ordinary states. Avoid placeholder pages that force later navigation changes.

### 8.1 Public landing (`/`)

Purpose: explain EPPIC in one short paragraph and direct hosts to sign in. It does not need SEO work, pricing, a marketing CMS, testimonials, or an interactive demo.

Required elements:

- product name and one-sentence explanation;
- host sign-in link;
- brief note that guest participation happens through a private event link;
- support/contact link if one already exists.

The landing page does not accept a guest code. Guests arrive through the full join URL, removing a second public access flow.

### 8.2 Host sign-in (`/host/sign-in`)

Purpose: establish a Supabase passwordless session for a manually invited host.

States:

- email input;
- email sent;
- invalid/expired link or OTP;
- authenticated redirect to `/host/events`;
- signed-in user with no EPPIC access, if a manually created Auth user is not an approved beta host.

Use Supabase’s ordinary passwordless flow. Do not create passwords, social providers, account recovery screens, or profile settings.

### 8.3 Event list (`/host/events`)

Purpose: show events owned by the current host and create another one.

Each row/card shows:

- internal event name;
- current state (`draft`, `live`, or `ended`);
- creation date;
- link to event management.

The empty state contains one create button. No search, pagination, sorting controls, archive tabs, aggregate statistics, or co-host labels are needed.

### 8.4 Event create/manage (`/host/events/new`, `/host/events/:id`)

Create fields:

- required internal name;
- optional public title;
- automatic or manual moderation choice.

Manage view:

- edit these fields while the event is draft or live;
- display current state;
- show separate copy buttons for join and show links;
- start/live and end actions appropriate to current state;
- navigate to the photo list;
- explain that event cleanup is performed by the owner after the test.

Do not expose raw database identifiers, raw Storage paths, token columns, or provider details. The share links may contain tokens because that is their purpose; keep them out of analytics and logging.

Starting an event should be a deliberate button press. Ending requires a confirmation because the lean lifecycle does not support reopening. If real hosts need accidental-end recovery, add a narrow reopen rule later rather than a general event-state engine now. Self-service event deletion is deferred because already-issued signed upload URLs can remain usable after an event ends.

### 8.5 Moderation (`/host/events/:id/photos`)

Purpose: inspect all non-deleted photos for the owned event.

Required behavior:

- newest photos first;
- visible status for pending, accepted, or rejected;
- accept/reject buttons for pending items;
- delete for any retained item;
- simple refresh button in addition to ordinary refetching;
- helpful empty state.

Use a signed thumbnail/full image URL from the same stored normalized WebP. Generating a separate thumbnail is deferred; browser CSS sizing is acceptable for the small beta collection. If grids become slow, thumbnail generation becomes a measured improvement.

### 8.6 Guest join (`/join#<token>`)

Purpose: let an anonymous guest submit one photo at a time with minimal friction.

Required behavior:

- resolve and validate the token on load;
- show public event title when present;
- show a short privacy notice before selection;
- open one ordinary image picker;
- explain accepted types;
- show processing/upload state;
- show whether the photo is live or awaiting approval;
- allow another upload after the current attempt finishes;
- show unavailable state when draft or ended.

Do not ask for a name, email, guest account, consent profile, or device permissions beyond the file picker. Camera capture may work through the browser picker where supported, but separate camera and library integrations are not required.

### 8.7 Show (`/show#<token>`)

Purpose: run unattended on a display after it loads successfully.

Required behavior:

- resolve token and state;
- waiting screen for a live event without photos;
- full-viewport accepted photo display;
- public event title where it does not obstruct the photo;
- local eight-second rotation;
- simple transition;
- small connection warning after repeated snapshot failures;
- ended/thank-you screen.

The show page does not provide moderation, event controls, download, or join-token access. A QR code can be added later if guests repeatedly struggle to receive the join link.

### 8.8 Shared UI rules

- Mobile-first layout for join and moderation; landscape/full-screen layout for show.
- Native controls and semantic HTML before custom components.
- Visible labels, focus states, keyboard operation for host controls, and useful alt text/status text.
- Respect `prefers-reduced-motion` by reducing or removing the crossfade.
- Plain English strings in components are acceptable initially; avoid a premature localization framework.
- Every network command disables only the affected control and prevents accidental duplicate submission.
- Destructive actions state what will disappear.
- Error messages tell the user what they can do next.

This is a pragmatic accessibility floor, not a certification program. Fix issues found by the real participants and devices used in testing.

## 9. State and invariant contract

Keeping a few state rules explicit prevents the lean implementation from becoming disposable.

### 9.1 Event transitions

| Current | Action | Next | Rule |
| --- | --- | --- | --- |
| `draft` | start | `live` | Owner only. |
| `live` | end | `ended` | Owner only; stops new reservations immediately. |

No other transition is legal. In particular, the first beta does not reopen ended events. The API checks the current stored state and updates conditionally so two clicks cannot create an invalid result.

### 9.2 Photo transitions

| Current | Action | Next | Rule |
| --- | --- | --- | --- |
| none | reserve | `reserved` | Valid join token and live event. |
| `reserved` | finalize, automatic mode | `accepted` | Expected object exists; request matches reservation. |
| `reserved` | finalize, manual mode | `pending` | Expected object exists; request matches reservation. |
| `pending` | accept | `accepted` | Event owner only. |
| `pending` | reject | `rejected` | Event owner only. |
| `pending` | delete | `deleted` | Event owner only. |
| `accepted` | delete | `deleted` | Event owner only. |
| `rejected` | delete | `deleted` | Event owner only. |

Repeat finalize, accept, reject, or delete calls should return the already achieved result when safe. Conflicting transitions return `conflict`; handlers do not silently coerce state.

### 9.3 Reservation invariants

- The server generates `photo_id`, `event_id` association, and `object_path` together.
- The public caller cannot choose or replace the object path.
- One reservation maps to one immutable object path.
- Signed upload creation uses no upsert.
- Finalize loads the reservation by photo ID and independently rechecks the join token’s event.
- Finalize never accepts a client-provided event ID as authority.
- Finalize uses the Storage API `info` operation for the reserved path and verifies actual object byte size and `image/webp` content type.
- Stored dimensions are positive and no greater than the canvas output bound.
- Stored byte size comes from inspected Storage metadata, is positive, and is within the bucket/application limit.
- A reservation already finalized does not create a second photo.

The beta does not guarantee cleanup of abandoned reservations. They remain invisible and can be removed manually. If they accumulate, a simple age-based cleanup is the next step.

### 9.4 Slideshow invariants

- Only `accepted` photos for the token’s event are returned.
- Deleted/rejected/pending/reserved photos are never returned.
- An ended event returns its state but no live rotation instruction.
- The API signs only object paths obtained from authorized accepted rows.
- The client treats each successful snapshot as complete authoritative state; items absent from the new snapshot are removed from the rotation.
- The client caches read URLs by photo ID and expiry; each poll requests URLs only for new or near-expiry accepted IDs.
- A failed poll does not invent state changes.

### 9.5 Ownership invariants

- Auth identity comes from Supabase token verification, not a request-body user ID.
- Event ownership comes from the database row, not a route parameter alone.
- Photo ownership is derived by joining the photo to its event.
- A valid host session without ownership receives not-found or forbidden behavior consistently.
- Public event tokens never authorize host actions.
- Join and show tokens are not interchangeable.

Put these checks in reusable server functions and call them from every handler. Do not rely on route guards in the React application for security.

## 10. Server and browser module boundaries

### 10.1 Browser modules

- `auth`: Supabase session establishment and bearer-token retrieval.
- `events`: host pages and typed calls to owner endpoints.
- `join`: token extraction, event resolution, picker, canvas pipeline, and upload orchestration.
- `moderation`: host photo snapshot and commands.
- `slideshow`: token extraction, snapshot polling, in-memory rotation.
- `http`: JSON request helper, stable error parsing, and abort behavior.

The browser Supabase client is used for Auth and signed Storage upload only. Application table access stays out of browser feature code.

### 10.2 Server modules

- `config`: parse required environment values once and fail clearly at startup.
- `auth`: verify host bearer token through current Supabase server APIs.
- `authorization`: load owned events/photos and validate public tokens.
- `events`: event queries and legal transitions.
- `photos`: reservation, finalize, moderation, snapshot queries, and soft deletion.
- `storage`: exact-path signed upload/read creation, existence checks, and deletion.
- `responses`: stable success/error envelopes and safe structured logs.

These are code ownership boundaries, not separate services or classes. A module may be one small file until size justifies splitting.

### 10.3 API conventions

- JSON for application requests and responses; photo bytes go directly to Storage.
- Bearer Auth header for hosts; public token in POST JSON body for join/show actions.
- Validate every body with one lightweight runtime schema approach.
- Use server-generated IDs and timestamps.
- Return `Cache-Control: no-store` for token-bearing or host-private API responses.
- Enforce an application origin where practical, while recognizing CORS is not authorization.
- Use request timeouts/abort signals for provider calls so functions do not hang indefinitely.
- Log operation name, safe random request ID, duration, outcome, and provider error category—not sensitive payload values.

Avoid a generated public API specification, GraphQL layer, RPC framework, event bus, or repository abstraction until a real consumer requires it.

## 11. Browser image and upload flow

There is exactly one image-processing path in the first beta.

### 11.1 Supported input

- JPEG
- PNG
- WebP
- one file at a time
- a conservative source file-size precheck, initially 20 MB

The file picker advertises only these formats. HEIC/HEIF and other inputs are rejected with a concise “Choose a JPEG, PNG, or WebP photo” message.

### 11.2 Canvas normalization

Use the ordinary browser image and canvas APIs on the main thread:

1. Create an object URL for the selected file.
2. Decode it into an `HTMLImageElement`.
3. Calculate dimensions that preserve aspect ratio and fit within a 2560-pixel longest side.
4. Draw it once to an HTML canvas.
5. Encode with `canvas.toBlob('image/webp', 0.82)`.
6. Require a non-null blob whose reported type is `image/webp`; browsers may otherwise fall back to another format.
7. Revoke the object URL and release the canvas reference.
8. Reject the upload if decode or WebP encoding fails.

Do not add a worker, codec library, alternate encoder, original-upload fallback, adaptive quality loop, or device-specific branch. Current target browsers are expected to handle the path. Drawing and re-encoding through canvas removes source metadata from the uploaded result.

Test visual orientation on the actual target phones before the first event. If a chosen current browser does not honor source orientation through this path, fix that concrete case; do not pre-build a general codec matrix.

### 11.3 Reservation and transfer

After canvas output exists:

1. Call reserve with the join token.
2. The API creates a `reserved` photo ID and exact object path such as `events/<event-id>/<photo-id>.webp`.
3. The API creates a signed upload URL/token for that path with no upsert.
4. The browser uploads the WebP directly to the private bucket.
5. The browser calls finalize with the photo ID, encoded width, height, and byte size.
6. The API confirms that the expected object exists and moves the photo to `accepted` or `pending`.

Configure the bucket to accept WebP only and cap object size. Use new immutable paths rather than overwriting objects. If upload succeeds but finalize fails, the owner may clean the orphan manually during beta. Add reconciliation only if this occurs often enough to matter.

### 11.4 Guest UI states

Keep the join screen small:

- event unavailable;
- ready to choose a photo;
- processing in browser;
- uploading;
- uploaded and accepted;
- uploaded and waiting for host approval;
- failed with retry or choose-another-photo action.

No byte-perfect progress bar is required. Do not promise background completion after the page closes.

## 12. Moderation and slideshow

### 12.1 Moderation

An event selects one mode:

- automatic: finalized photos become accepted;
- manual: finalized photos become pending until the host accepts or rejects them.

The host view shows a simple responsive list/grid ordered newest first. Each card needs the image, status, accept/reject actions when pending, and delete.

No bulk actions, filters, similarity groups, contributor identities, undo timer, or audit history are required. Deletion asks for a lightweight confirmation because recovery is not implemented.

### 12.2 Slideshow

The show page polls `/api/show` with `action: snapshot` every five seconds. It sends its cached photo IDs and URL expiries, receives the complete accepted ID set plus only required new URLs, and keeps the most recent successful state in memory. It:

- shows a waiting state when the event is live but has no accepted photos;
- cycles accepted photos locally every eight seconds;
- uses a simple crossfade or immediate switch;
- randomizes the initial order and reshuffles after each pass;
- avoids showing the same photo twice in a row when more than one exists;
- shows a thank-you state when the event ends.

Multiple show pages advance independently. No global display accounting, fairness, synchronization, or offline guarantee is attempted.

On one failed poll, keep showing the current in-memory photos and try again at the next interval. A small connection message may appear after repeated failures. Full reconnect state machines are deferred.

### 12.3 Read access

Snapshots contain accepted rows only and short-lived signed URLs from the private bucket. The show token grants no write capability. The join token grants no slideshow or host-library access unless a route explicitly needs minimal event data.

## 13. Deletion and lifecycle

### 13.1 Photo deletion

When the host deletes a photo:

1. Verify host ownership.
2. Mark the photo `deleted` so new snapshots exclude it immediately.
3. Attempt to delete its Storage object.
4. Record a structured error if Storage deletion fails.

There is no automatic retry. During beta, the owner checks failed requests and removes any orphan manually. The database row remains as a minimal diagnostic record without personal metadata.

### 13.2 Event cleanup

Self-service event deletion is not implemented. A signed upload URL is usable without another API authorization check until it expires, so deleting an event while a reservation exists can create a late untracked object.

The host ends the event. Later, the owner inspects the exact event rows and Storage prefix, confirms no upload is in flight and issued upload tokens have expired, removes the objects through the Storage API/dashboard, then removes or marks the database records deleted. Keep reservation/path records until object cleanup is complete. If this manual sequence becomes burdensome, replace it with a durable soft-delete cleanup job from the future reference rather than a one-shot host request.

### 13.3 Retention

No dynamic or automatic retention system is built initially. The owner manually deletes test events after confirming the host no longer needs them. Show this limitation clearly to hosts invited to the close beta.

If manual cleanup becomes unreliable, the first upgrade is one scheduled cleanup job using an explicit `delete_after` timestamp—not a capacity-pressure algorithm.

### 13.4 Downloads

The first beta may offer individual photo download links to the event owner using signed URLs. ZIP creation is not required to validate the live-event loop. Add ZIP export only when a real host needs it and representative event sizes are known.

## 14. Security floor

Lean does not mean exposing secrets or removing ownership checks. The following are mandatory from the first implementation:

- Keep all media in a private bucket.
- Keep Supabase secret/service credentials server-only.
- Use strong independent join and show tokens.
- Do not authorize from filenames, client metadata, or claimed event IDs.
- Verify the host Auth token on every host API request.
- Verify event ownership on every host event/photo mutation.
- Verify the appropriate event token on every guest/show request.
- Generate object paths on the server and use no-upsert signed uploads.
- Return signed read URLs only after authorization.
- Revoke broad `anon` and `authenticated` database grants and enable RLS on application tables.
- Do not base authorization on user-editable Auth metadata.
- Validate request shapes and text lengths on the server.
- Avoid logging tokens, email addresses, photo bytes, signed URLs, or request bodies.
- Configure allowed browser origins and reject unexpected methods/content types.
- Store only normalized photo output; do not retain original files or EXIF metadata.

For a small trusted beta, no CAPTCHA, guest fingerprint, sophisticated rate limiter, token encryption, server image validation, or security operations dashboard is required. Reconsider these before widening access beyond people known to the owner or hosts.

## 15. Verification proportional to the beta

### 15.1 Automated checks

Keep the build gate small:

- formatting/linting;
- TypeScript type check;
- production build;
- focused unit checks for dimension calculation and legal state transitions;
- focused API authorization checks for owner, wrong owner, missing token, wrong join token, and wrong show token.

Do not build a broad device farm, load suite, fault-injection system, or exhaustive provider emulator before real use.

### 15.2 Manual end-to-end checklist

Before each beta event, verify on the production deployment:

1. Invited host can receive the email and sign in.
2. Non-owner cannot access another event.
3. Host can create an event and copy distinct join/show links.
4. Draft event rejects guest upload.
5. Live event accepts a JPEG from the target iPhone/Android device.
6. Canvas output is correctly oriented, reasonably sharp, and contains no visible source issue.
7. Automatic-mode photo appears in the slideshow.
8. Manual-mode photo remains hidden until accepted.
9. Rejected and deleted photos disappear from new slideshow snapshots.
10. Ending the event stops uploads and shows the end state.
11. No application table or private object is broadly accessible without the API/token.
12. Provider logs contain no raw public tokens or photo data.

Run one ordinary Chrome desktop path and the actual phones expected at the event. Fix observed failures; do not expand the matrix speculatively.

### 15.3 Release gate

The prototype is ready for a first owner-attended event when:

- database migrations apply cleanly to a fresh local stack;
- production build and type checks pass;
- the complete loop above works in production;
- negative authorization checks pass;
- secrets are correctly scoped;
- custom SMTP delivers to the invited host;
- the owner knows how to inspect and manually clean failed uploads/events;
- known limitations are explained to the test host.

## 16. Ordered implementation milestones

### M1 — Foundation

Deliver:

- Vite React/TypeScript scaffold;
- environment validation;
- Supabase browser and server clients;
- explicit root Vercel API route files and shared server modules;
- `vercel.json` with `fra1` Function placement and SPA fallback that preserves `/api/*`;
- cloud Supabase dev environment migration workflow (local Docker/Podman deferred until post-production);
- Data API grants/RLS convention for server-only application tables;
- private Storage bucket configuration;
- production deployment smoke page.

Exit when the app builds, deploys, can make one authenticated server request without exposing server credentials, and direct navigation/hard refresh works on `/join`, `/show`, the host area, and Auth redirect route.

### M2 — Host access and events

Deliver:

- manual Supabase host invitation;
- passwordless sign-in;
- `events` migration;
- owner-only event list/create/edit;
- draft/live/ended transitions;
- independent join/show link generation and display.

Exit when one local or owner/team test host can create and operate an event and another user cannot access it. External host email delivery waits for M5 custom SMTP.

### M3 — Browser upload vertical slice

Deliver:

- join route and token resolution;
- JPEG/PNG/WebP picker;
- one canvas resize/WebP encoding function;
- `photos` migration;
- reserve/signed-upload/finalize endpoints;
- guest success and failure states;
- host photo list.

Exit when a current target phone uploads a correctly oriented normalized photo to the private bucket and the host sees it.

### M4 — Moderation and slideshow

Deliver:

- automatic/manual moderation mode;
- accept, reject, and delete actions;
- show-token snapshot endpoint;
- polling slideshow with waiting/live/ended states;
- signed private photo reads.

Exit when both moderation modes work and accepted photos appear/disappear as expected.

### M5 — Production beta preparation

Deliver:

- Resend custom SMTP and final Auth redirect settings;
- production domain;
- concise guest privacy notice and beta limitation notice;
- structured error logging without sensitive values;
- event/photo cleanup procedure;
- production manual test checklist;
- authorization review and fixes.

Exit when the release gate in §15.3 passes.

### M6 — Owner-attended tests

Run:

- private owner-only test;
- small multi-device test;
- one real close-friends event.

After each event, record what failed, what was confusing, upload counts, rough upload time, browser/format involved in failures, moderation behavior, slideshow freshness, and manual cleanup required. Only then choose the next engineering work from the roadmap evaluation triggers.

## 17. Development, deployment, and operator workflow

The lean beta still needs a repeatable path from code to the event. Keep that path short and written down.

### 17.1 Local development

Use the same application and API handlers locally that deploy to Vercel, connecting directly to the current cloud/online Supabase project acting as our private development environment (where things are allowed to break and/or go missing). Installing/using local Supabase (Docker/Podman) is deferred until after achieving a production-ready environment. Once promoted to production, a separate development environment setup will be determined.

Minimum local loop:

1. Install pinned dependencies from the committed lockfile.
2. Connect to the cloud dev Supabase environment.
3. Apply/verify migrations against the cloud dev instance.
4. Start Vite and the local API adapter.
5. Use one synthetic host and event for development.
6. Upload disposable, non-sensitive fixture photos.
7. Run type check, lint, focused checks, and production build before deployment.

Do not require local Docker/Podman for the initial development phase. The current cloud instance acts as the sandbox environment until production promotion.

### 17.2 Migration workflow

Before the first schema edit, confirm whether the repository uses declarative schema files or imperative migrations. Follow the selected Supabase workflow consistently.

Every migration should be narrow and reviewable. It includes the table change, constraints, indexes, RLS setting, and grants that belong together. Do not make schema changes only through the production dashboard. Dashboard configuration that cannot live in migrations—Auth URLs, SMTP, bucket settings, and secrets—belongs in a short setup checklist.

For each migration:

- apply it to a fresh local database;
- inspect the resulting schema and grants;
- exercise the changed API flow;
- verify no `anon` or `authenticated` application-table access was accidentally introduced;
- record any production configuration prerequisite.

There is no need for elaborate zero-downtime migration machinery while no active public workload exists. Before a real event, avoid deployments that change schema or application contracts. Make changes between events and verify them as one unit.

### 17.3 Production deployment order

Use this order when a release includes database or configuration changes:

1. Confirm no event is currently live.
2. Save the current deployed version identifier and review changed environment needs.
3. Apply backward-compatible database migration where possible.
4. Update non-secret provider configuration.
5. deploy the application/API;
6. run the focused production smoke test;
7. invite or notify the test host only after smoke passes.

If application code depends on a newly added nullable column/table, create it before deployment. If removing something later, stop code use first and remove it in a separate change. These simple expand-then-contract habits keep future growth possible without building a release platform.

### 17.4 Rollback expectation

Application rollback means redeploying the last known good Vercel version. Database rollback is not `git reset` or an ad hoc destructive reversal. Prefer a forward migration that corrects the problem, especially after production data exists.

For the initial owner-attended tests, stop the event if a release breaks the core flow. Preserve the affected rows/objects, capture safe error details, restore the prior application version if compatible, and repair between events. The product does not promise uninterrupted service during this phase.

Before any migration that removes or rewrites data, export or inspect the exact affected beta records and obtain an explicit decision. Routine additive migrations need no heavy backup system beyond provider facilities and disposable local verification.

### 17.5 Production smoke test

After deployment, use a dedicated disposable event:

- open and hard-refresh `/join`, `/show`, the host route, and Auth redirect route to verify SPA fallback while confirming `/api/*` still reaches Functions;
- sign in as the invited smoke-test host;
- create the event and confirm its links differ;
- make it live;
- upload one small known JPEG through the join route;
- confirm the Storage object is private;
- accept it if manual mode is selected;
- open the show link in a separate browser context;
- confirm the image appears;
- delete the photo and confirm it disappears from a fresh snapshot;
- end the event and clean the disposable event through the documented owner procedure;
- scan provider logs for unexpected errors or sensitive values.

This tests real Auth redirects, Vercel environment scope, API connectivity, database migration, Storage signing, browser upload, and the production domain without manufacturing a broad integration environment.

### 17.6 Event-day operator checklist

Before the event:

- confirm the current deployment already passed smoke;
- confirm the host can sign in and has copied both links;
- verify the intended moderation mode;
- open the show link on the actual display and prevent the device from sleeping;
- upload one test photo from the expected phone;
- remove the test photo if it should not remain;
- keep Supabase and Vercel dashboards accessible to the owner.

During the event:

- watch only when a guest/host reports a problem or the show visibly stops updating;
- first retry the affected browser action once;
- inspect safe API and provider errors by time/request ID;
- avoid live schema changes or broad data edits;
- if necessary, switch from manual to automatic moderation or end the event through the normal host UI;
- record failures and devices instead of attempting speculative infrastructure fixes mid-event.

After the event:

- confirm the event is ended;
- let the host save any individually needed photos;
- inspect reserved rows, finalized photos, and Storage objects for obvious divergence;
- remove disposable/orphaned content manually;
- record cleanup time and any provider errors;
- add only reproducible, meaningful issues to the next iteration.

### 17.7 Manual repair boundaries

Manual repair is acceptable but should remain controlled:

- Read and identify exact event/photo records before changing anything.
- Prefer application/API actions when they work.
- Never change Auth ownership, token values, event IDs, or object paths casually.
- Never expose a private bucket to make a broken signed URL work.
- Never put the Supabase secret key into the browser to bypass an API failure.
- Preserve enough safe evidence to reproduce the defect.
- Tell the affected host if content could not be recovered or was manually removed.

Repeated repair of the same class is evidence for automation. One orphan suggests a cleanup instruction; recurring orphans justify reconciliation. One failed canvas decode suggests a documented limitation; frequent failures on supported devices justify a fallback. This boundary is central to keeping the beta lean without normalizing avoidable operational pain.

## 18. Change rules

During implementation:

- Prefer the smallest solution that passes the current milestone.
- Do not implement a deferred subsystem because it might be useful.
- Add an abstraction only when two real implementations or consumers exist.
- Keep API and data transitions explicit even when recovery is manual.
- Use migrations for every schema/security change.
- Do not combine unrelated future hardening with a core feature.
- When a beta failure appears, reproduce it, measure frequency/impact, then use the future reference to choose a proven upgrade path.

The intended result is a credible prototype, not a miniature production platform.

## 19. Current official technical basis

Checked 2026-08-03:

- Supabase supports server-created signed upload URLs consumed through `uploadToSignedUrl` in the browser.
- Private Storage objects can be served with expiring signed URLs.
- Bucket-level content-type and file-size restrictions plus object `info` inspection are available.
- Supabase Data API grants and RLS are separate controls; migrations must configure both deliberately.
- New-table exposure defaults are changing, so the plan does not rely on provider defaults.
- Supabase Auth passwordless email to real external users requires custom SMTP; Resend remains the selected provider.
- Vercel Vite SPAs require an explicit `index.html` fallback for deep links, while API Functions must remain separately routed.
- Vercel Node Functions default outside Europe; set `fra1` near the Frankfurt Supabase project.

Recheck the Supabase changelog and the exact SDK methods when implementation starts. Do not copy remembered API signatures into code without current documentation.
