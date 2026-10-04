# EPPIC

Event photos from guests' phones, moderated by hosts and shown on a live slideshow.
English and Dutch. Host access is invitation-only; operators are listed in `ADMIN_EMAILS`.

## Development

Use Node 22.12+ and `npm ci`. Copy `.env.example` to `.env.local` and configure the
linked **development** Supabase project, then run `npm run dev`. Vite serves the same
`api/*.ts` handlers used on Vercel. Never expose the server key in a `VITE_*` variable.

`npm run verify` runs typecheck, lint, unit/regression tests and the production build.
`npm run test:dev` runs an opt-in integration test against the linked dev project:
disposable accounts/events/photos are created and removed without sending email.
Review migrations with `npm run supabase:push:dry-run` before applying them.

## Operations

- Review `supabase config push`: public sign-up off, callback URLs, private 10 MiB
  WebP bucket and bilingual magic-link template. Supabase Auth uses Resend SMTP
  (`smtp.resend.com:465`, user `resend`, API key as password). Host invitations use
  the Resend API through server-only `RESEND_API_KEY` and `RESEND_FROM_EMAIL`.
  Production sends as `EPPIC <no-reply@eppic.webnetics.nl>`; test both the email link and sign-in code.
  The browser accepts six to eight digits; the linked project currently sends eight.
- Keep the Resend key outside this repository, including ignored environment files.
  Production stores it as a Vercel Secret and Supabase SMTP password. The local
  backup is Windows DPAPI-encrypted under `%LOCALAPPDATA%/EPPIC/secrets/`, with
  access limited to the current user and SYSTEM. Inject it into a local API
  process only when testing mail; never use a `VITE_*` variable for this key.
  Invitations grant access before sending. A delivery failure allows a retry;
  Resend deduplicates the invitation for 24 hours using its email and creation time.
- Configure matching Supabase browser/server URLs, publishable/server keys and
  `VITE_APP_ORIGIN` for each Vercel scope. Set `ADMIN_EMAILS` and a random `CRON_SECRET`.
  Optional Sentry DSNs enable error monitoring with private request data scrubbed.
- Set the production domain and its exact Auth callback URL. Run
  `npm run verify:production-config` in the production environment before release.
- Verify guest camera/library and HEIC on physical phones, slideshow projection,
  moderation, downloads and the authenticated cleanup job before inviting hosts.

Access stops at each event's assigned deletion deadline (normally seven days after
ending; one day under storage pressure). The daily authenticated cleanup removes
objects and rows afterward. [Vercel Hobby cron runs at most daily](https://vercel.com/docs/cron-jobs/usage-and-pricing),
so physical deletion may follow the deadline by up to 24 hours when the job succeeds.
Monitor cleanup failures and retries. Existing signed photo URLs expire within one hour.

The browser prepares metadata-free WebP files; the server decodes and validates both
images and computes its own similarity hash. There is no AI moderation in this beta.
Near-duplicates share a slideshow representative but remain downloadable. Collection
ZIPs stream accepted photos after the event ends. Analytics/Speed Insights retain only
bare URLs; optional Sentry does not collect request bodies or account identity.

Current progress and external setup items: [WORKLIST.md](WORKLIST.md).
