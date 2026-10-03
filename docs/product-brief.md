# EPPIC Product Brief

> Living discovery document. It records confirmed requirements, prototype evidence,
> hypotheses, and open questions separately. Update it as product decisions are made.

> **Lean beta scope update (2026-08-03):** This document preserves the earlier,
> fuller beta hypothesis and its research. Labels such as “required,” “current,” and
> “before real users” below do not define the active prototype release contract.
> `docs/implementation-plan.md` and `docs/implementation-roadmap.md` supersede them
> for the lean beta. Deferred implementation designs are retained in
> `docs/future-implementation-reference.md` for evidence-triggered follow-up work.

## Status

- Phase: lean beta implementation; discovery is complete. Current progress lives in
  `docs/implementation-roadmap.md` ("Current status"). The rest of this section is
  the original discovery record.
- Product name: EPPIC (working name)
- Project type: for-fun web application
- Initial release: invite-only beta
- Providers: Supabase for backend/data; Vercel for application hosting and
  asynchronous image-job compute
- Source control and deployment: public GitHub repository, connected to Vercel for
  automatic preview and production deployments. Repository visibility may change later.
- Backend platform: Supabase (Auth, Postgres, Storage, Realtime, RLS)
- Transactional email: Resend, configured as Supabase custom SMTP for passwordless
  authentication and invitation email
- Beta domain: `eppic.webnetics.nl`, configured in Vercel, Supabase Auth allowed
  redirects, and Resend sender-domain verification.
- Primary region: Supabase Central EU (Frankfurt, `eu-central-1`); Vercel image-worker
  functions pinned to Frankfurt (`fra1`) near the database and Storage.
- Bootstrap administrator: `bramtops@outlook.com`; beta administrator access remains a
  manually managed email allowlist with no self-service admin management UI.
- Framework: React + TypeScript + Vite single-page application. SEO and SSR are not
  requirements; lightweight browser delivery takes precedence over a server framework.
- Image pipeline: evaluate browser-first normalization as the preferred path. A
  capable guest browser applies orientation, downsizes the selected image, encodes a
  normalized WebP, and uploads it directly to Supabase Storage. A bounded,
  asynchronous Vercel Node.js worker authoritatively validates every uploaded asset
  and performs only the remaining lightweight work when browser normalization
  succeeded. Unsupported formats, browsers, resource limits, and client-processing
  failures fall back to uploading the temporary original for full worker processing.
  Supabase Queues (Postgres-native `pgmq`) remains the durable queue and source of job
  state while this approach is evaluated. When an upload is finalized and its durable
  queue message becomes ready, an asynchronous Supabase Database Webhook wakes the
  Vercel consumer so it can drain available work without continuous polling. The
  webhook is only a low-latency signal: workers claim jobs from `pgmq`, and a periodic
  fallback invocation recovers work after a delayed or failed webhook.
- License: AGPL-3.0-only. The initial repository is public.

### Initial testing and environment strategy

- Initial releases use one Supabase project and one Vercel production deployment.
  The owner will test changes manually between events with close friends; a separate
  managed development environment is not justified at initial beta volume.
- Local development runs Vite and the API handlers locally against the online
  Supabase project, which serves as the development environment. A local Supabase
  stack (Docker) was tried and dropped.
- Local development does not fully verify Vercel runtime limits, Resend delivery, or DNS.
  Keep a small production smoke test before releasing a change.
- Keep database migrations and non-secret Supabase configuration in the repository from
  the beginning. This keeps a later separate cloud development environment routine
  rather than a data/configuration migration project.

### Beta operational defaults

- The sole bootstrap admin is `bramtops@outlook.com`. The beta has no second
  break-glass administrator account.
- Sentry sends actionable production-error and sustained image-processing-failure
  alerts to `bramtops@outlook.com`. Do not enable session replay or collect photo,
  email, upload-metadata, join-token, or show-token data in Sentry.
- Use provider-standard backups only. EPPIC creates no independent database, Storage,
  or collection backup process during the beta; that would add cost and undermine
  intentional short retention.

## Feature priority map

This is the planning taxonomy for the beta. A requirement is listed once at its
dominant priority; detailed rules in its linked section inherit that priority. This
is a priority map, not a build sequence: category 3 safeguards are still required
before exposing the beta to real users.

### 1 — Foundations / build blockers

Definitions that must be settled before implementation can begin. They establish
the application boundary, data model, authorization model, and irreversible data
handling.

- **Product boundary and architecture:** browser-only party-photo slideshow; invite-only
  beta; public landing page; target capacity of 100 simultaneous guests; supported
  browsers; and the still-open choices of web framework, hosting/deployment,
  Supabase project setup, background-processing mechanism, and production domain.
- **Identity and authorization model:** email-only passwordless host identity;
  invitations; owner/co-host relationship; one original owner; protected admin
  access; anonymous guest identity; and the exact access boundaries for host,
  co-host, admin, join, and show routes.
- **Event and URL model:** event ownership; distinct, unguessable, independently
  rotatable join and show tokens; availability toggle; IANA timezone and UTC storage;
  slideshow and guest-upload windows; 12-hour maximum duration; eight-week creation
  horizon; and seven-day host-preload window.
- **Photo and storage model:** submission state machine; guest limits and idempotency;
  permitted source formats; upload-size and megapixel limits; authoritative server
  validation; orientation handling; metadata stripping; browser-first normalization
  with an original-upload fallback; normalized WebP assets; visual near-duplicate
  grouping and slideshow suppression; temporary originals; and all deletion paths.
- **Safety, privacy, and retention model:** guest privacy acknowledgement; protected
  attribution metadata; event retention deadline; automatic deletion; account deletion
  cascade; moderation authorization; and the security/RLS design required to enforce
  these policies.

### 2 — Core beta experience

Features users need for EPPIC to fulfil its central promise: host an event, let
guests contribute photos, and show them together.

- **Host access and event management:** shared sign-in/registration entry flow;
  magic-link and OTP login; host event list; create and edit events; required internal
  name; optional public title and subtitle; owner/co-host labels; co-host grants by
  email; host/co-host uploads; event enable/disable; and event rescheduling.
- **Guest participation:** join route; camera and library choices; one in-flight
  upload; file pre-validation; landscape guidance; configured cooldown and photo
  allowance; upload status and retry; manual-versus-automatic acceptance; and clear
  before-open/after-close join states.
- **Slideshow and display:** show route; active-window, waiting, and thank-you states;
  accepted-photo selection; eight-second default display duration with host range;
  500 ms crossfade; responsive cover rendering; and the show-page join invitation.
- **Human moderation and library:** automatic acceptance default; manual pending queue;
  owner/co-host approval, rejection, and deletion; approval/rejection confirmations;
  three-second undoable photo deletion; mobile-friendly moderation grid; host-upload
  bypass; and post-event access to the photo library.
- **Post-event collection:** owner/co-host ZIP download after event end, containing
  accepted normalized images and reflecting later library changes.

### 3 — Safe, operable beta

Features that make the core experience trustworthy and feasible to operate. They may
not sell the product directly, but are required before inviting real users.

- **Abuse and processing controls:** event-wide emergency toggle; guest upload limits;
  visual near-duplicate detection and slideshow suppression; file decoding and pixel
  limits; bounded image-worker concurrency; processing retries; orphan cleanup; and
  no-IP/no-CAPTCHA beta policy.
- **Data lifecycle and recovery:** immediate deletion of source originals; rejected and
  deleted-photo cleanup; immutable per-event retention deadline; capacity-driven
  retention assignment; host deletion notices; schedule-change photo deletion preview
  and confirmation; and cascading deletion when an account is administratively
  deleted.
- **Privacy and account protection:** mandatory guest notice; stripped EXIF/GPS/device
  metadata; event-scoped anonymous footprints; hidden protected attribution; generic
  non-enumerating auth responses; immutable account email; session revocation; and
  soft-deleted-account behavior.
- **Operational control:** protected admin interface; invitation revocation; account
  suspension/restore; event enable/disable; destructive-action confirmation; global
  usage, storage, queue, processing, and failure metrics; plus 1/3/6-month history.
- **Resilience and performance transparency:** asynchronous image processing; average
  processing-delay reporting; idempotent transport retry; slideshow cache/offline
  behavior; reconnection refresh; and no persistent ZIP per download click.

### 4 — Quality and usability polish

Features that materially improve confidence, clarity, and delight, while an early
beta could function in a reduced form without them.

- English and Dutch localization with browser detection, visible language switch,
  remembered preference, and localization keys.
- Curated independent title/subtitle typography presets, shadow/outline variations,
  live show-page style updates, and branded empty-slideshow state.
- Join-invitation modes (URL, QR, both, hidden), fixed bottom-right placement, and
  readable landscape-photo guidance.
- Reliable byte-progress bar where available, otherwise indeterminate upload state;
  clear feedback when an accepted upload is grouped and suppressed as visually
  redundant; active guest-limit usage display; and graceful embedded-browser warning
  with **Continue anyway**.
- Fairness- and freshness-biased slideshow scheduler, event-global display accounting,
  repetition suppression, and support for multiple independently advancing displays.
- Moderation thumbnails, bulk actions, tabs/filters/order, generic host-upload badge,
  and precise post-event deletion date beside download.

### 5 — Deferred differentiation / nice-to-haves

Valuable future capabilities that are intentionally outside the initial beta. Users
will not miss them before the core workflow is proven.

- AI moderation, category/threshold policy, and automated content decisions.
- Video, short-animation, animated-photo, and multi-frame presentation support.
- AI image upscaling, focal-point detection, and portrait-aware slideshow cropping.
- Paid tiers, longer retention, free-tier photo pruning, billing, and pricing controls.
- Authenticated/non-anonymous guests, guest identity display, guest blocking, and
  account-level abuse controls.
- Fine-grained co-host roles, advanced emergency/moderation controls, account email
  changes, and richer account recovery.
- Advanced slideshow controls: synchronization, alternative transitions, custom
  invitation placement, host weighting/fairness controls, and richer template/styling
  customization.
- Additional languages, export variants, richer analytics/drill-downs, competitor
  research, and further scale optimization after real usage demonstrates the need.

## Category 4/5 default decisions

These are intentionally chosen defaults, not additional beta interview blockers.
They can be changed after real events reveal a reason.

### Category 4 — quality, usability, and legal defaults

- **Product visual design:** use a clean, modern, high-contrast responsive interface
  with large touch targets. Do not block the beta on a bespoke brand system, custom
  illustration set, or animation-heavy UI.
- **Landing page:** explain the three-step host/guest/show flow and invite-only-beta
  status. Use a host sign-in/registration call to action; do not add pricing,
  testimonials, blog content, or SEO work.
- **Help and support:** provide no in-app support centre, feedback system, or chat.
  Operational, privacy, and deletion requests are handled by email at
  `bramtops@outlook.com`.
- **Legal material:** all formal terms, privacy-policy wording, copyright/complaint
  procedure, and broader consent requirements are category 4. Before invitations
  expand beyond the owner's close network, publish concise public Terms and Privacy
  pages identifying Webnetics as controller and the email contact above. Do not add
  a host terms-acceptance gate during the initial close beta.
- **Privacy-respecting telemetry:** use no product analytics, advertising trackers,
  or marketing cookies in the beta. Necessary browser state for language, guest
  notice acceptance, and anonymous event-scoped guest limits is allowed. Sentry is
  error monitoring only, with URL-token and sensitive-data scrubbing.
- **Public-route indexing:** show and join routes must use `noindex`; the landing
  page may be indexed only when wider public promotion becomes useful.
- **Email presentation:** use functional bilingual Resend/Supabase email templates;
  no custom email campaign system or advanced template editor.
- **Accessibility baseline:** use semantic controls, keyboard-operable host/admin
  interfaces, visible focus treatment, adequate contrast, and text alternatives for
  essential non-text content. Full formal accessibility certification is out of
  scope for the beta.

### Category 5 — deliberately absent from the beta

- No native mobile app, desktop app, browser extension, public API, customer-facing
  webhooks, or third-party integrations. Internal processing webhooks remain allowed.
- No social feed, comments, likes, guest profiles, guest gallery browsing, or
  long-term photo archive.
- No host branding uploads, custom themes, templates, music, video, or complex
  display-layout controls.
- No automated marketing, referral programme, self-service billing, coupons, or
  payment flow.
- Keep future possibilities behind clean data and authorization boundaries; do not
  build dormant UI, tables, or infrastructure for them yet.

## Product concept

EPPIC lets party guests contribute photos to an almost real-time shared slideshow.
The host displays the slideshow on any device with a web browser. Guests join through
a private event URL on their phones and either take a new photo or select an existing
photo. The product is intended to create shared entertainment and conversation during
an event, not to serve as permanent photo storage.

## Users

### Host

- Must receive an invitation before registering during the beta.
- Creates an account using a low-friction, email-only, passwordless flow supporting
  both magic links and one-time codes.
- Each authentication request sends one email containing both a clickable magic link
  and a one-time code; the user may complete either path.
- Login and registration share one email-entry flow rather than separate forms.
- After email verification, the system signs in an existing active account or creates
  an account only when the normalized email has valid beta-registration eligibility.
- Submitting an unknown or uninvited email returns the same generic success response
  as an eligible email: **“If this email is eligible, check your inbox.”**
- No authentication email is sent to an ineligible address, and the response does not
  disclose whether an account or invitation exists.
- Email identity matching trims surrounding whitespace and compares
  case-insensitively.
- It does not remove plus-address tags, rewrite provider-specific aliases, or remove
  dots from Gmail addresses.
- Account email addresses are immutable during the beta. Neither hosts nor
  administrators can change them.
- Email-change support and its ownership/co-host migration behavior are deferred.
- **Category 4 — beta profile scope:** a host account contains only its verified email
  address. No name, avatar, or editable profile fields are needed for the beta.
- Host sessions persist across browser restarts until the host explicitly signs out or
  the session is administratively revoked.
- Hosts cannot delete their own accounts during the beta.
- Account deletion is an administrator-only operation.
- The account itself is soft-deleted: access and sessions are revoked immediately,
  while an administrator may reactivate the account in a future version.
- Administrative account deletion immediately and permanently deletes every event
  owned by that account and all data belonging to those events, including photos and
  storage objects. It does not wait for normal event expiry.
- A later account reactivation cannot restore those deleted events, photos, or
  storage objects.
- Account deletion also removes that account's co-host grants and authenticated
  uploader attribution from events owned by other accounts.
- Photos uploaded by the deleted account to another owner's event are not deleted;
  they remain part of that event and follow its lifecycle after attribution is
  removed.
- Less destructive account-suspension and moderation options may be expanded in later
  versions.
- Can invite new people to register as hosts.
- Owns events they create.
- Can add or remove event co-hosts by email address.
- Creates and configures an event.
- Opens the event slideshow on a suitable browser-equipped device.
- Moderates or deletes unwanted photos during the event.
- Can download the complete photo collection after the event.

### Guest

- Does not currently need an account.
- Remains anonymous during the beta; no display name or guest account is required.
- Receives or discovers the event's private join URL.
- Opens the join page on a phone.
- Takes a new photo or selects an existing photo, subject to event rules.
- Uploads the photo into the event's moderation or slideshow queue.

### Viewer

- Watches the slideshow through its event-specific show URL.
- May be the host, a guest, or anyone able to see the display.
- Does not require dedicated display hardware; display setup is outside product scope.

### Co-host

- Receives access to a specific event through an email-address grant created by the
  event owner.
- Does not need to have an EPPIC account when the grant is created.
- Being added as a co-host also grants permission to register during the invite-only
  beta; no separate host invitation is needed.
- Automatically gains access when an account with the matching verified email address
  later registers.
- Can access, edit, upload to, and moderate the event as if it were their own.
- Can enable or disable the event.
- Can delete photos through the moderation interface.
- Cannot add or remove co-hosts; only the original event owner can manage co-host
  membership.
- Sees the event in their normal event list, clearly marked as **Co-host** rather than
  **Owner**.
- Uses the same broad permission set as the owner for the beta, apart from co-host
  membership management. More granular roles may be added later.

## Core experience

### Public landing page

A one-page marketing page explains the purpose and core functions.

### Host flow

1. The host signs in using email-only passwordless authentication, choosing either a
   magic link or a one-time code entered in the current browser.
2. The host creates an event.
3. The host enters basic event parameters:
   - a required host-only internal name used to identify the event in management
     screens and unique within the owning host's events;
   - an optional independent public slideshow title;
   - an optional independent public slideshow subtitle;
   - slideshow start and end times;
   - guest-upload start and end times;
   - photo acceptance and moderation rules.
   Internal-name uniqueness is checked after trimming surrounding whitespace and
   normalizing case, so names such as `Wedding` and ` wedding ` conflict.
   Internal names and public titles are limited to 40 characters. Public subtitles
   are limited to 80 characters.
4. EPPIC generates unique, hard-to-guess event URLs.
5. During the event, the host opens the event dashboard to moderate or delete photos.
6. The host opens the show URL on a browser-equipped display.
7. After the event, the host can download the complete collection.
8. The event and its photos are automatically deleted after the service's current
   retention period.

### Guest flow

1. The guest opens the event's join URL.
2. The guest chooses **Add photo** to invoke the phone camera, or **Add from library**
   to select an existing photo.
3. The join screen recommends landscape photos for the best slideshow result while
   still accepting portrait photos.
4. The browser uploads the photo.
5. Depending on event settings, the photo is either accepted automatically or held
   for moderation.
6. Accepted photos enter the slideshow selection pool.

### Slideshow flow

- Each event has a unique show URL, conceptually `/show/{random-token}`.
- The slideshow randomly selects accepted photos.
- Recent photos receive substantially more selection weight.
- Each photo is displayed for eight seconds by default.
- The host can configure display duration from three through 30 seconds.
- Slides use a fixed 500 ms crossfade during the beta. Alternative transitions and
  host transition controls are deferred.
- The host controls how the event's join invitation is presented on the show page;
  QR-code and readable-URL visibility are not fixed globally.
- Available modes are **URL only**, **QR code only**, **both**, and **hidden**.
- New events default to **URL only**.
- The join invitation is fixed to the bottom-right corner during the beta. Custom
  placement is deferred.
- The public event title appears in the top-left corner.
- The public event subtitle appears in the bottom-left corner.
- Both fields may wrap. The beta does not attempt to prevent unattractive host-written
  copy beyond enforcing the configured character limits.
- Title and subtitle styling uses a small curated set of classic, modern, and
  timeless presets. Presets control font, size, and color; arbitrary styling is not
  required for the beta.
- Title and subtitle each have their own independently selected typography preset.
- Legibility treatments use text shadows and/or outlines, not translucent text
  backgrounds.
- Shadow/outline variations are selected independently from the typography style
  preset so a host can combine either treatment with any available font, size, and
  color preset.
- Title and subtitle each have their own independently selected shadow/outline
  setting.
- Changes to the public title, subtitle, typography, and shadow/outline settings
  propagate to every active show page live, without requiring a browser reload.
- Updates should appear almost in real time.
- The beta targets mostly 16:9 displays but must remain usable on 4:3, 21:9, and other
  browser viewport ratios.
- Photos use cover-style rendering to fill the slideshow viewport. Cropping is
  acceptable in the beta, including for portrait photos.
- The beta uses the photo center as the cover-crop focal point.
- While the slideshow window is active but no accepted photos are available, the
  show page displays a branded waiting state instead of an empty viewport.
- This waiting state retains the public title, subtitle, their configured styling,
  and the configured join invitation.
- The waiting-state message uses fixed product copy during the beta. Hosts cannot
  edit it; the public title and subtitle provide event-specific customization.

## Localization

- The beta supports English and Dutch throughout the public site, host interface,
  show pages, and join pages.
- The initial language is selected from the browser's preferred languages, falling
  back to English when neither supported language matches.
- Users can always override the detected language through a visible language switch.
- A manual choice is remembered in that browser using local storage or a cookie and
  takes precedence over browser-language detection on later visits.
- Product copy must use localization keys rather than hard-coded interface strings so
  additional languages can be added later.

## Browser support

- The beta targets current versions of:
  - Safari on iOS;
  - Chrome on Android;
  - Chrome, Edge, Firefox, and Safari on desktop.
- Internet Explorer is unsupported.
- Embedded browsers and webviews inside social-media or messaging applications are
  unsupported.
- When an embedded browser is detected, the join page advises the guest to open the
  URL in Safari or Chrome.
- The warning includes a **Continue anyway** action because some embedded browsers
  may still support the required flow.

## Slideshow scheduling

### Beta goals

- Selection should feel random rather than chronological or repetitive.
- Recently accepted photos should have a substantially higher chance of appearing.
- An accepted, slideshow-ready photo should enter the candidate pool on open show
  pages within one configured photo-display interval; the default allowance is eight
  seconds.
- A newly eligible photo is not forced to become the next slide. It participates in
  the same freshness-biased randomized scheduler as other eligible photos.
- Every eligible photo must eventually be shown; randomness must not leave a photo
  unseen indefinitely.
- Photos shown recently must be temporarily excluded or strongly suppressed to avoid
  quick repeats.
- Per-photo scheduling state should include a display count and last-shown
  information, or equivalent state that achieves the same behavior.
- Hosts do not receive fine-grained weighting or fairness controls during the beta.

### Candidate beta algorithm

A simple two-lane scheduler can satisfy these goals:

- A recent lane selects randomly using a freshness-weighted score.
- A fairness lane selects among the least-shown photos, preferring the photo with the
  oldest last-shown time.
- Both lanes exclude a rolling history of recently shown photo IDs.
- Fixed beta ratios and history size can be tuned from observed behavior without
  exposing them as host settings.

The exact scheduler remains an implementation decision, provided automated tests
demonstrate freshness bias, bounded repetition, and eventual coverage.

### Multiple show pages

- Multiple show pages for one event may be synchronized or may advance independently.
- Screen synchronization is not a beta requirement; choose whichever implementation
  is simpler and more reliable.
- Display accounting is event-global. Showing a photo on any screen increments its
  shared display count and updates shared last-shown/recent-history state.
- Selection across all screens must preserve the same freshness, fairness, repetition,
  and eventual-coverage goals.

### Temporary connectivity loss

- A show page that temporarily loses backend connectivity continues cycling eligible
  photos already cached in that browser.
- The page retries its backend connection in the background.
- After 15 continuous seconds without backend connectivity, the show page displays a
  small, unobtrusive connection-warning icon.
- The warning disappears automatically after reconnection.
- After reconnecting, it refreshes event availability and photo eligibility before
  adding further slides from backend state.
- Brief connectivity loss must not replace the slideshow with an error screen while
  usable cached photos remain.

## Event controls currently envisioned

- Configure separate slideshow and guest-upload time windows.
- Change either time window while the event is active.
- Enable or disable the complete event.
- Automatically accept uploads, or require host approval first.
- New events use automatic acceptance by default.
- Allow or reject photos newly captured through the phone camera.
- Allow or reject existing photos selected from the device library.
- At least one of camera capture or photo-library selection must remain enabled;
  event settings that disable both are invalid.
- New events allow both camera capture and photo-library selection by default.
- Delete individual unwanted photos.
- Automatically expire the event and stored photos.
- Events cannot be manually deleted by either the owner or a co-host.

These controls are product intentions, not final specifications.

## Moderation

### Beta modes

Each event supports two guest-photo moderation modes:

- **Automatic acceptance:** every valid, successfully processed guest photo becomes
  slideshow-eligible without host approval.
- **Manual approval:** every valid, successfully processed guest photo remains pending
  until an owner or co-host approves it.
- Moderation-mode changes apply to future uploads only. Switching from manual approval
  to automatic acceptance does not release the existing pending queue; those photos
  still require explicit approval or rejection.

Owners and co-hosts can moderate photos and delete any photo. AI moderation is not
required for the first usable beta.

- Owner and co-host uploads always bypass guest moderation, regardless of the event's
  current moderation mode. After successful processing, they become
  slideshow-eligible immediately.
- Management and moderation views label these submissions as **Host upload**. Public
  show pages do not display uploader attribution.
- The beta interface does not distinguish which owner or co-host submitted a host
  upload; it shows only the generic badge.
- Rejecting a pending photo immediately deletes its normalized asset and removes its
  database record; rejected photos are not retained until event expiry.
- Deleting an accepted photo propagates to every active show page only after its
  three-second undo period expires. If it is currently displayed when deletion is
  committed, that show page advances immediately rather than completing the remaining
  display interval.
- The beta moderation interface supports both fast single-photo approve/reject
  actions and multi-select bulk approval/rejection.
- The beta uses one mobile-first responsive thumbnail grid rather than multiple
  switchable list layouts.
- Status tabs provide **Pending**, **Accepted**, and **All** views. Manual-moderation
  events open on **Pending** by default, ordered newest first; accepted photos remain
  accessible through their filter.
- Alternative layouts, filters, and sort controls are deferred until observed beta
  usage shows which changes matter.
- Single-photo and bulk approval or rejection require explicit confirmation.
  Confirmations cannot be skipped merely because an action affects one photo.
- Photo deletion does not use a confirmation dialog. Single-photo and bulk delete
  actions instead open a floating toast banner with an **Undo** action for three
  seconds.
- During those three seconds, deletion remains pending: no database record or Storage
  object is deleted, and no deletion is propagated to active show pages.
- Selecting **Undo** cancels the pending deletion. If the toast expires, the service
  commits the deletion and applies the normal asset cleanup and live-show update.
- Moderation is commonly performed in a distracting party environment, so approval
  and rejection confirmations plus a short reversible deletion window protect against
  accidental actions without interrupting deletion with a modal.
- Moderation availability is independent of the slideshow and guest-upload windows.
- The library never becomes frozen at event end. Owners and co-hosts may continue
  approving, rejecting, and deleting photos until automatic event deletion.
- Moderation is mobile-first and must be intuitive and efficient on a phone during an
  active event.
- The same workflow must remain fully usable in laptop and normal desktop browsers
  through responsive layout, not a separate moderation product.

### Later-version hypothesis

- AI may classify or reject inappropriate, unsafe, or otherwise unwanted photos.
- AI moderation categories, confidence thresholds, host overrides, and pricing are
  deferred until the core upload and human-moderation pipeline has been validated.

## Event timing and route behavior

### Event time envelope

- Events commonly cross midnight; all timing logic and controls must support this
  without ambiguity.
- Every event stores an IANA timezone.
- The timezone defaults to the host browser's detected timezone during event creation
  and remains editable by the host.
- Event timestamps are stored as UTC instants but displayed and edited in the event's
  timezone.
- Changing the event timezone preserves the entered local date and clock times. The
  corresponding stored UTC instants are recalculated for the new timezone.
- Time calculations must respect daylight-saving transitions in the selected
  timezone.
- The event envelope is identical to the slideshow window.
- The host configures one event start datetime and one duration.
- A host may create an event no more than eight weeks before its slideshow start.
- A host may also create an event after its slideshow has started, provided the
  configured slideshow end is still in the future.
- An event whose slideshow has already ended cannot be created.
- The duration control is capped at 12 hours.
- The resulting event end datetime is the slideshow end.
- Guest-upload start and end default to the event envelope and remain independently
  editable within that envelope.
- The host interface should use a datetime picker for the event start and a duration
  control, such as a slider, that clearly handles crossing midnight.

### Slideshow window

- Each event has a host-configurable slideshow start and end time.
- Before the slideshow starts, the show route displays no photos and does not present
  the join URL.
- During the slideshow window, the show route displays eligible photos and presents
  the join URL.
- After the slideshow ends, the show route displays a thank-you message.

### Guest-upload window

- Each event has a separate host-configurable guest-upload start and end time.
- The join route itself remains reachable at all times.
- Before guest uploads open, the join route shows an “opens in X minutes” state.
- During the guest-upload window, guests can submit photos subject to event rules.
- After guest uploads close, the join route shows a closed state.

### Host behavior

- The host can upload photos outside the guest-upload window.
- The host can preload photos before the event to establish the slideshow's tone and
  influence the kinds of photos guests contribute.
- Host and co-host uploads open seven days before the configured slideshow start.
- Before that seven-day preload window opens, neither the owner nor co-hosts can
  upload photos to the event.
- Existing photos do not prevent the owner or a co-host from moving the event.
- After a schedule change, any preloaded photo whose upload time falls outside the
  recalculated seven-day preload window is deleted.
- Before saving such a schedule change, the interface shows the exact number of
  photos that will be permanently deleted and requires explicit confirmation.
- The host can continue taking or uploading photos during the event.
- The host can edit slideshow and guest-upload start/end times while the event is
  active.
- Once the slideshow end passes, all event timing and timezone fields become
  read-only.
- Other event settings and the photo library remain editable after the slideshow
  ends until automatic deletion.

The slideshow and guest-upload windows are distinct. Their validation and allowed
relationship are defined by the enclosing event/slideshow window.

### Event availability toggle

- The owner and all co-hosts can enable or disable the event.
- Disabling an event immediately makes both show and join routes unavailable, behaving
  externally as though the event does not exist.
- Disabling is reversible; the stored event and photos are not deleted.
- Disabling affects access only. It does not pause, shift, or extend the slideshow
  window, guest-upload window, event end, retention calculation, or deletion
  deadline.
- Neither the owner nor co-hosts can manually delete an event.
- Automatic deletion after the retention deadline remains the only event-deletion
  mechanism currently specified.
- The owner and co-hosts may delete any or all photos through moderation without
  deleting the event itself.

### Public access URLs

- Every event has separate, independently generated, unguessable tokens for its show
  and join routes.
- Possession of a join URL grants guest-upload access only while the event and
  guest-upload window allow it.
- Possession of a show URL grants slideshow-view access only while the event and
  slideshow window allow it.
- A join token must not be usable to derive the show token, and a show token must not
  be usable to derive the join token.
- Owners and co-hosts can rotate the show token and join token independently.
- Rotating a token immediately invalidates its previous URL without changing the
  other route's token.

## Scope boundaries

- Web-based only for the initial product.
- Native mobile applications are out of scope.
- Display hardware and the connection between a device and a TV, projector, or
  beamer are outside product scope.
- EPPIC is not intended as permanent photo storage.

## Evidence from the earlier prototype

An earlier, working version was trialled in several real settings.

### Small gatherings: approximately 4–10 people

- The experience was fun even at small scale.
- Guests uploaded old photos.
- Individual photos prompted stories and discussions.

### House parties: approximately 10–30 people

- Guests mixed nostalgic photos with live photos from the party.
- The slideshow supported both conversation and documentation of the event.

### Weddings and corporate parties: approximately 100 people

- The concept became more valuable with more participants.
- Many useful and entertaining live-event photos were collected.
- Downloading the complete collection afterward was valuable to the host.

### Local disco: more than 200 people

- The experience was initially entertaining.
- Photo quality declined as lighting worsened and smoke increased.
- Inappropriate uploads increased as guests became intoxicated.
- Heavy moderation was necessary.

## Product learnings

- The product works across a wider range of event sizes than initially expected.
- Its value is not limited to capturing current activity; old photos can generate
  social interaction.
- Large or public events increase both engagement and abuse risk.
- Moderation is a core system capability, not an optional administrative feature.
- Low-light image quality affects slideshow quality in nightlife environments.
- Post-event bulk download is an important host outcome.
- Modern phone cameras improve the likely quality of new uploads compared with the
  original prototype.
- AI-assisted moderation may now reduce the host's workload.

## Beta access model

- The first releasable version is invite-only.
- An invited person can register as a host.
- Every registered host can invite additional people to become hosts.
- Registered hosts may issue an unlimited number of invitations.
- Each invitation is tied to a specific email address; invitations are not generic
  shareable links.
- Unused invitations remain valid indefinitely.
- The inviting host cannot revoke an unused invitation.
- Soft-deleting the inviting account does not revoke its unused invitations.
- An EPPIC operator/admin can revoke invitations and suspend host accounts.
- This creates controlled but transitive growth rather than a fixed tester list.

## Operator/admin interface

- The beta includes a protected internal operator/admin interface rather than relying
  on routine direct database operations.
- Authorized operators/admins can:
  - search and inspect host accounts;
  - suspend and restore host accounts;
  - inspect and revoke beta invitations;
  - inspect events and protected diagnostic metadata, including event-scoped upload
    footprints;
  - enable or disable individual events;
  - view platform usage statistics.
- Administrative capabilities and diagnostic data are never exposed through host,
  co-host, guest, show, or join interfaces.
- Beta admin access is granted through a manually maintained email allowlist.
- There is no beta UI for granting, changing, or removing administrator access.
- Suspending a host blocks that account from signing in or performing authenticated
  actions but does not change their events.
- Suspension immediately invalidates all existing sessions belonging to that host.
- Events owned by a suspended host continue according to their existing availability
  and schedule, and their co-hosts retain access.
- Account suspension and event disabling are separate administrative actions.
- Destructive or access-changing admin actions require explicit confirmation.
- The initial usage dashboard should focus on operational capacity and observed beta
  behavior.
- Global platform-wide statistics are sufficient for the beta. Per-host and
  per-event usage drill-downs are deferred.
- The initial global dashboard includes:
  - hosts: total, active, and suspended;
  - invitations: issued, accepted, and revoked;
  - events: upcoming, active, and ended;
  - photos: uploaded, processing, pending, accepted, rejected, failed, and deleted;
  - current storage usage;
  - image-processing queue depth, average processing time, and failure rate.
- Historical dashboard metrics support rolling 1-month, 3-month, and 6-month ranges.
  The 1-month range is selected by default.
- Current-state metrics such as storage usage and queue depth remain live rather than
  being constrained by the selected historical range.

## Event ownership and authorization

- Every event has one original owner.
- Ownership and co-host membership are distinct and visible to users.
- Only the original owner can add or remove co-hosts.
- A co-host grant is keyed by normalized email address and may exist before the
  corresponding account.
- Creating a co-host grant for an unknown email also creates beta-registration
  eligibility for that email.
- After an account registers with and verifies that email address, matching pending
  grants become effective automatically.
- Co-hosts otherwise have the same event-management capabilities as the owner during
  the beta.
- This includes toggling event availability and deleting photos through moderation.
- It does not include manually deleting the event because manual event deletion is
  unavailable to every event role.
- Fine-grained event roles and permission layers are deferred.

## Guest identity

### Beta

- Guests participate anonymously.
- The guest flow does not require an account or display name.
- Hosts cannot attribute a beta upload to a durable guest account.

### Guest privacy acknowledgement

- A guest's first visit to a join route opens with a mandatory privacy-notice screen
  before any camera or library upload controls are shown.
- The notice explains that uploaded photos may appear on the event display, can be
  downloaded by the event's owner and co-hosts, and are automatically deleted no
  later than seven days after the event ends.
- It also states that uploading confirms the guest has permission to share the photo.
- The screen provides one action: accept and continue.
- Until accepted, the guest cannot reach or use the upload controls.
- Acceptance is remembered in a browser cookie with local storage as backup.
- Privacy acceptance is browser-wide, not event-scoped. Once accepted in that browser,
  visiting a different event does not show the notice again.
- This browser-wide acceptance state is separate from the anonymous guest
  session/footprint identifier, which remains event-scoped.
- Beta acceptance is not versioned. Notice changes do not force browsers that already
  accepted it to accept again.

### Upload attribution and diagnostics

- Every photo submission records its uploader session or footprint identifier.
- When the uploader is authenticated, the photo also records the uploader's account
  identifier and email address at submission time.
- Anonymous guest photos have no account or email attribution but retain their
  session/footprint identifier.
- Anonymous session/footprint identifiers are scoped to one event and must not enable
  cross-event guest tracking.
- Photo attribution metadata is deleted with its photo and, at the latest, with the
  event's automatic deletion.
- Attribution is internal metadata for debugging, abuse investigation, and future
  audit capabilities. The beta UI continues to show only the generic **Host upload**
  badge for authenticated owner/co-host submissions.
- Anonymous footprint identifiers are not exposed to owners or co-hosts during the
  beta. Access is restricted to authorized operator/admin diagnostics.
- Attribution belongs in protected database metadata, not in the normalized image
  file or public slideshow payload.

### Anonymous guest upload limits

- Limits are scoped per anonymous guest and per event.
- The default minimum interval between guest photo submissions is 60 seconds.
- The host can configure the interval but cannot reduce it below 30 seconds.
- The cooldown starts when the server receives the upload, not when processing or
  moderation reaches a terminal state.
- Upload controls become available only when both conditions are satisfied: the
  current upload is terminal and the cooldown has elapsed.
- Processing and moderation time count toward the cooldown. If they outlast it, the
  guest can upload again immediately after the terminal result.
- The default maximum is 50 photos per guest per event.
- The host can configure the maximum but cannot raise it above 100 photos.
- Host and co-host uploads are not guest uploads and are not subject to these limits.
- Limits must be enforced server-side; frontend cooldowns are only user feedback.
- The join screen shows the active cooldown, photo limit, current usage, and remaining
  allowance.
- Every upload received by the service counts toward the guest's limit, regardless of
  later processing, AI moderation, or human moderation outcomes.
- Every logical submission has an idempotency identifier.
- Automatic transport retries for an interrupted submission reuse that identifier,
  cannot create duplicate photo records, and count only once toward the guest limit.
- A manual retry after the original submission reaches terminal **Failed** status is
  a new submission with a new identifier and counts as another attempt.
- Files rejected locally before upload do not count because the service never
  receives them.
- Because guests are anonymous, “guest” is tracked per event through browser cookies
  with local storage as a backup. This is considered strong enough for the beta.

Confirmed implementation constraints:

- Allow only one in-flight upload per anonymous guest.
- Do not use IP-based guest tracking or throttling in the beta.
- Do not use CAPTCHA in the beta.
- Pre-validate files client-side as far as practical so only genuine photos are
  uploaded.
- Repeat validation server-side using actual file content; client-side checks are not
  a security boundary.
- The web client may request camera capture or restrict picker choices, but it cannot
  reliably prove that an image was newly captured rather than selected or supplied
  through a modified client. “New photo only” is therefore a UX policy, not a strong
  security guarantee.
- Use the existing event availability toggle as the beta-wide emergency stop. More
  granular emergency controls are deferred.

### Guest upload status

- The join screen shows live status for uploads made by its current anonymous browser
  session.
- Common visible states include **Uploading**, **Processing**, and **Accepted**.
- During **Uploading**, the join screen shows measured byte-level percentage and a
  progress bar when the chosen client/server upload mechanism exposes reliable
  progress.
- When reliable progress is unavailable, **Uploading** uses an indeterminate progress
  indicator rather than inventing an estimate.
- The beta does not provide a cancel action after an upload begins.
- **Processing** remains separate from transfer progress and may show the current
  average processing-delay estimate.
- **Awaiting approval** and **Rejected** are visible only when the event uses manual
  moderation.
- In automatic-acceptance mode, moderation-specific states are not shown.
- A guest cannot start another upload while the current upload is in a non-terminal
  state.
- The next upload becomes available only after the current upload reaches
  **Accepted**, **Rejected**, or **Failed**, subject to the configured cooldown and
  photo limit.
- **Failed** is a terminal status used when the server reports failure or the client
  detects a timeout, network error, or other unrecoverable problem.
- A failed upload unlocks the controls and offers a retry path.
- If the service received the upload attempt, it counts toward the guest's limit even
  when its final status is **Failed**. A file that never reached the service does not
  count.

### Later-version hypothesis

- A host may be able to require non-anonymous guests for an event.
- Authenticated guest uploads could be attributed to their accounts in moderation.
- A host could reject all submissions from one account and prevent that account from
  uploading more photos to the event.
- This identity and blocking model is explicitly outside beta scope.

## Product principles inferred from current evidence

These are hypotheses to validate during discovery:

- Guest participation should require minimal friction.
- The display should continue operating without host interaction.
- Fresh uploads should become visible quickly enough to create a feedback loop.
- Hosts must retain final control over visible content.
- Abuse prevention should be layered; a private URL alone is not sufficient.
- Storage retention and deletion should be explicit and predictable.
- The experience should degrade safely when uploads, moderation, or connectivity are
  delayed.

## Media input and normalization

- The beta must accept JPEG, PNG, WebP, HEIC, and HEIF photo inputs.
- HEIC/HEIF support is required for reliable iPhone photo-library participation.
- Browser-first normalization is a candidate optimization, not a security boundary.
  It becomes the default path only if a representative device-and-format spike shows
  that it is reliable and keeps the guest interface responsive.
- When supported, the guest browser decodes the selected image, selects its designated
  primary image or first frame, applies orientation, downsizes it, encodes it as WebP,
  and uploads the normalized result directly to Supabase Storage.
- When browser decoding or normalization is unsupported, fails, exceeds a local
  resource/time budget, or cannot safely handle the selected format, the client falls
  back automatically to uploading the temporary original for asynchronous backend
  normalization. A guest must not need to understand or manually select the path.
- HEIC/HEIF acceptance therefore does not depend exclusively on browser-native decode
  support. The backend fallback remains capable of processing every required input
  format.
- If an accepted container contains multiple images or frames, processing extracts
  its designated primary image when available; otherwise it uses the first frame.
- The beta stores and displays only that still image. Animated-photo and video
  support is deferred to a later version.
- Browser or backend processing, according to the active path, must read and apply
  orientation before generating normalized slideshow assets.
- Output pixels must have the intended visual orientation and must not depend on
  clients honoring EXIF rotation metadata.
- After applying orientation, normalization strips all EXIF and other source metadata,
  including GPS, device, and capture details. The backend verifies the uploaded
  normalized asset rather than trusting the client to have stripped metadata.
- Normalized photos must fit within a 3840-pixel-wide by 2160-pixel-high bounding box
  while preserving aspect ratio.
- This bound applies regardless of orientation: landscape images may reach 3840
  pixels wide, while portrait images may reach 2160 pixels high.
- Photos already below the limit are never enlarged.
- The normalized photo is encoded as WebP before persistent storage and slideshow
  delivery.
- Full slideshow assets use WebP quality 82 during the beta.
- Quality 82 is an encoding setting, not a fixed file-size guarantee. Browser-spike
  measurements determine realistic output-size distributions and whether adaptive
  dimensions or quality are necessary.
- Successful processing also creates a WebP moderation thumbnail fitted within a
  480-by-480-pixel bounding box while preserving aspect ratio.
- Moderation thumbnails use WebP quality 75.
- Thumbnails are never enlarged from smaller source images.
- Moderation grids use the thumbnail rather than loading the full normalized
  slideshow asset.
- The backend authoritatively decodes and validates every uploaded asset before it can
  become pending, accepted, downloadable, or slideshow-eligible. Client-originated
  claims about format, dimensions, processing, metadata, or hashes are not trusted.
- For a browser-normalized upload, backend validation confirms that the content is a
  decodable WebP, fits the permitted dimensions and decoded-memory bounds, contains no
  prohibited metadata, and belongs to the expected submission. A valid asset need not
  be resized or encoded again.
- Source originals exist only on the fallback path and are temporary processing inputs.
- Original fallback uploads are capped at 25 MB per photo, enforced before upload
  where possible and authoritatively by the service. Client-normalized uploads receive
  separate normalized-asset byte and decoded-pixel limits determined by the spike.
- The 50-megapixel source limit protects the fallback worker. The browser path applies
  an equivalent local safety check where the source dimensions can be determined
  safely, but the service cannot authoritatively assert properties of an original it
  never receives.
- After successful fallback normalization, the original upload is deleted immediately
  and only the normalized asset remains in persistent event storage.
- A temporary source is deleted immediately when processing reaches a known terminal
  failure.
- An hourly cleanup removes abandoned or orphaned temporary originals older than one
  hour so they cannot accumulate indefinitely.
- Compressed file size alone is not a sufficient processing-safety limit. Source pixel
  count and decoded-memory cost must also be bounded.
- Image workers must use bounded concurrency so simultaneous high-resolution decodes
  cannot exhaust available memory.
- Finalizing an uploaded asset atomically marks its processing job ready and enqueues
  the corresponding durable `pgmq` message. A Database Webhook on that application
  state change invokes an authenticated Vercel drain endpoint as a best-effort wake-up.
- The webhook payload is not authoritative job state. The consumer reads and claims
  work from `pgmq`, uses the submission idempotency identifier, and safely tolerates
  duplicate, delayed, reordered, or missing webhook deliveries.
- A low-frequency scheduled fallback invokes the same queue-drain path so stranded
  messages are processed even when no webhook reaches Vercel. Queue age and webhook
  invocation failures contribute to backlog monitoring and alerts.
- Transient image-processing failures are retried automatically up to two times, with
  a short increasing delay between attempts.
- Permanent validation failures are not retried.
- After retries are exhausted, the upload becomes **Failed** and its temporary source
  is deleted.
- Fallback source images above 50 megapixels are rejected before expensive
  transformation work. The limit is provisional and should be refined from beta
  observations, including rejection frequency, worker memory use, and processing
  latency.
- WebP is the beta's normalized output format.

### Visual redundancy control

- Deduplication is defined by visual redundancy, not byte identity. The target case
  includes bursts of technically different photos that show almost the same moment and
  add no slideshow variety.
- The backend derives a visual fingerprint from decoded, normalized pixels and compares
  it only with photos from the same event. Exact byte hashes may be retained as an
  optional fast path, but they do not define whether photos are duplicates.
- Visually similar photos are grouped. One representative remains slideshow-eligible;
  accepted variants are suppressed from slideshow rotation rather than immediately
  deleted.
- Accepted suppressed variants remain in the post-event collection. A host or co-host
  can select a different representative or separate photos that were grouped
  incorrectly.
- Similar uploads still count toward anonymous guest limits because the service
  received them. They are not processing failures or moderation rejections.
- The fingerprint technique, candidate-comparison strategy, similarity threshold, and
  representative-selection rule must be validated against representative event photos.
  False-positive prevention takes priority over aggressive automatic suppression.

Future pricing hypothesis:

- Paid tiers might optionally apply AI upscaling to smaller photos.
- Paid tiers might use AI to detect important focal regions such as faces and provide
  focal-point coordinates for better cover cropping of portrait photos.
- AI upscaling is outside beta scope.

## Performance and scaling direction

### Confirmed constraints

- The beta capacity target is at most 100 simultaneous guests across the entire
  service, distributed over any number of active events.
- The guest join screen must be lightweight and run smoothly on mid- to-low-spec
  phones.
- Receiving, validating, and resizing original uploads is expected to dominate backend
  compute. Reliable browser normalization could remove most backend resizing and
  encoding work while also reducing guest upload bandwidth.
- Browser processing must not make the join experience fragile. It must remain
  responsive, expose honest progress, recover from allocation/decode/encode failures,
  and fall back automatically without losing the selected photo.
- Backend validation and any fallback resizing should run asynchronously.
- Image processing does not need to complete immediately.
- Target upload-to-ready latency is under 15 seconds during normal operation and up
  to 60 seconds during bursts.
- The host and guest interfaces should communicate the current average processing
  time when uploads are delayed.
- A known delay is acceptable when the interface sets an accurate expectation.
- Usage is expected to be bursty, especially on weekend nights.
- The beta should deliberately start with the simplest suitable starter setup.
- The product should first encounter real starter-setup limits before infrastructure
  or capacity is expanded.
- Expansion is warranted when those limits are reached often enough to affect normal
  use, not in anticipation of possible future load.
- Upgrading the Supabase tier is acceptable when real adoption requires it.
- Paid product plans or other monetization options can be considered when actual
  usage and costs justify them.

### Not yet quantified

- Maximum concurrent active events.
- Expected uploads per minute during a peak event.
- Required slideshow update latency after a photo becomes eligible.
- Browser-normalization success and fallback rates by browser, device class, source
  format, megapixel count, and embedded-browser environment.
- Browser-normalization processing time, memory-failure rate, output-size distribution,
  upload-time reduction, visual quality, and backend compute savings.

The initial architecture should support asynchronous processing and future scaling
without adding speculative infrastructure before usage warrants it.

## Retention and storage policy

### Beta policy

- Retention is measured from the event's end.
- The initial retention goal is seven days.
- The service may dynamically reduce retention as low as 24 hours when event volume
  or storage pressure requires more capacity.
- The event receives its deletion deadline when the event ends, based on the
  retention policy active at that time.
- The slideshow end time defines when the event ends and triggers deletion-deadline
  calculation.
- Once an event receives a deletion deadline, that deadline is immutable and cannot
  be moved earlier.
- Capacity pressure affects only newly created events, which may receive stricter
  retention deadlines.
- The initial retention calculation may be deliberately rough and should use a wide
  safety margin.
- More sophisticated capacity calculations can wait until sustained heavy usage or
  paid tiers justify them.
- Retention should help the beta remain within starter-tier limits long enough to
  observe real usage.
- The host must have an opportunity to download the event collection before deletion.
- Before the event ends, the host interface states only that deletion occurs no later
  than seven days after the event.
- After the event ends and its immutable deletion deadline is assigned, the host
  interface shows the exact deletion date and time beside the collection-download
  action.
- The beta does not show a live retention countdown.
- The initial beta sends no event-end, collection-download, or impending-deletion
  notification emails. Deadline information is available in the host interface only.

### Future pricing hypothesis

Not part of the beta requirements:

- A future free event might retain only its 50 most recent photos and automatically
  prune older photos.
- Paid options could provide longer retention or broader collection history.
- Pricing decisions should follow observed usage and actual resource limits.

## Collection download

- Collection download becomes available only after the slideshow/event has ended.
- Owners and co-hosts can download the event's available photo library until its
  deletion deadline.
- The collection is delivered as a ZIP archive containing normalized assets; source
  originals no longer exist.
- The ZIP contains only approved/accepted photos. Pending and rejected photos are
  excluded. Accepted variants suppressed from the slideshow as visually redundant
  remain included.
- Alternative export scopes and export variants are deferred until after the beta.
- The implementation must never create and retain a new ZIP archive for every download
  click.
- On-demand HTTP streaming is the default delivery path. An authenticated Vercel
  Node.js Function, pinned near Supabase Storage in Frankfurt, captures a manifest for
  the current collection version, fetches its normalized assets sequentially from the
  private Storage bucket, and writes them into a streaming ZIP response.
- Normalized assets are already compressed WebP files. ZIP entries use `STORE` rather
  than applying redundant DEFLATE compression and consuming extra CPU.
- The streaming implementation must propagate backpressure and must not buffer a full
  photo or the complete archive. Server memory remains bounded by runtime, network,
  ZIP-stream, and central-directory metadata buffers; no fixed memory figure is
  guaranteed.
- The host first requests a short-lived, opaque export ticket through an authenticated
  API call. The ticket is bound to the requesting account, event, and collection
  version; no Supabase access token, service credential, join token, or show token is
  placed in the download URL. The application then starts normal browser navigation
  to the ticketed endpoint, which returns `Content-Disposition: attachment`.
  Application JavaScript must not call `response.blob()` or otherwise materialize the
  complete ZIP in browser memory. Transport framing is left to the hosting platform
  rather than explicitly setting `Transfer-Encoding`.
- Streaming avoids whole-response buffering but does not bypass function wall-clock,
  CPU, connection, bandwidth, or upstream Storage limits. If the collection manifest
  predicts that an on-demand stream cannot complete safely within the active Vercel
  plan's limits, the service creates one reusable cached archive for that collection
  version and serves it through a signed Storage URL.
- ZIP creation is idempotent per collection version. Concurrent requests for the same
  cached version must share one archive-generation job rather than creating duplicate
  archives.
- Post-event moderation or deletion changes the collection version. Any cached archive
  must be invalidated and deleted so later downloads reflect the current library.
- Ticket validation, authorization, and manifest creation complete before the HTTP
  response begins. A failure after response bytes have been sent is logged as a failed
  export; the browser may receive an incomplete ZIP and the host is offered a clean
  retry.

## Candidate domain concepts

These concepts are provisional and do not yet define a database schema:

- Host account
- Event
- Event owner/co-host membership
- Pending email-based co-host grant
- Event access token or public identifier
- Photo submission
- Stored photo asset
- Visual-similarity group and slideshow representative
- Moderation decision
- Slideshow eligibility/state
- Event configuration
- Retention/deletion job
- Collection export

## Important unresolved areas

Most original discovery questions are now resolved. The following refinements should
be decided from implementation constraints or beta evidence, rather than delaying
the first build.

### Category 3 operational thresholds

- Exact Sentry alert thresholds for “sustained” processing failure and backlog.
- Capacity-safety formula that assigns a 24-hour rather than seven-day retention
  deadline to newly ended events under storage pressure.
- Concrete concurrency values and expected uploads-per-minute limits, based on the
  selected Vercel function/runtime and early real image measurements.
- Browser-normalization go/no-go criteria and fallback policy, based on tests covering
  JPEG, PNG, WebP, HEIC, HEIF, orientation variants, 12-to-50-megapixel sources,
  low-memory phones, iOS and Android browsers, and common embedded browsers.
- Visual-fingerprint method, comparison scope, similarity threshold, false-positive
  tolerance, and representative-selection rule, based on a labeled event-photo corpus.
- Exact manifest-size and predicted-duration thresholds for switching from on-demand
  streaming to one cached archive per collection version, based on the active Vercel
  plan, measured Storage throughput, observed collection sizes, and export failures.

### Category 4 refinement

- Exact visual identity, landing-page copy, wording of empty/error states, and final
  email templates.
- Formal public Terms and Privacy page text before invitations expand beyond the
  initial close network.
- Exact operational response for inappropriate/illegal content and support emails.
- Accessibility refinements found during device testing.

### Category 5 research

- Competitor and adjacent-product research after early use establishes meaningful
  comparison criteria.
- AI moderation, paid tiers, and scale optimization only after beta observations
  show a concrete need.

## Interview log

### Initial description

Captured from the project owner on 2026-07-30. The concept and prototype learnings
above reflect that description. No architectural choices should be inferred from
this entry.

### Browser normalization and visual redundancy clarification

Captured from the project owner on 2026-08-01:

- Earlier architecture choices are background and may change when a better end result
  warrants it.
- Exact-file hashing was only a possible means, not the product goal. The intended
  outcome is to prevent visually near-identical photos, including burst sequences,
  from adding repetition to the slideshow.
- Near-duplicates should be grouped and suppressed from slideshow rotation without
  irreversible automatic deletion; accepted variants remain downloadable.
- Browser-side downscaling and WebP encoding are worth evaluating because they may
  remove substantial upload and backend-processing work, provided device testing shows
  acceptable reliability and the backend retains authoritative validation and an
  automatic original-upload fallback.

### Photo-moderation deletion interaction

Captured from the project owner on 2026-08-01:

- Photo deletion in moderation does not use a confirmation dialog. It remains pending
  for three seconds while a floating **Undo** toast is shown, and deletion occurs only
  after the toast expires.
- Account deletion and schedule changes that delete photos retain their explicit
  confirmation dialogs.
