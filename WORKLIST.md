# EPPIC worklist

Branch: `feature/full-brief-overhaul`. Full product brief with a lean refactor and
hero landing page. The UX overhaul is skipped; other screens keep the existing style.
Planning docs and ADRs were removed. This file tracks implementation and release work.

## Implementation complete

- [x] Shared rules, contracts and slideshow scheduler
- [x] Server/API: invitation-gated accounts, scheduled events, owner/co-host access,
      guest reservations, moderation, similarity groups, display accounting,
      accepted-photo ZIP export, admin and retention cleanup
- [x] Validate and decode WebP pixels; compute similarity hashes on the server
- [x] Page database reads past the 1,000-row cap; batch storage operations
- [x] Guard suspension, account deletion and ticketed downloads; serialize event creation
      against account deletion and assign end-now retention atomically
- [x] Apply schema and upload/account-lifecycle migrations to the linked dev database
- [x] Vite API plugin loads the same handlers as Vercel
- [x] Lazy client routes, EN/NL translations and remembered language, API client,
      optional lazy Sentry with private request data scrubbed
- [x] Hero landing: six self-hosted WebP/AVIF photos, responsive layout and credits
- [x] Host sign-in link/code, callback, sign-out and invitation management
- [x] Host events: timezone and schedule, upload window, links/QR, token rotation,
      enable/disable, end now, retention deadline, co-hosts, settings and ZIP download
- [x] Moderation: Pending/Accepted/All, bulk approval/rejection, undo deletion,
      host uploads, representative promotion and group separation
- [x] Guest join: privacy gate, embedded-browser notice, camera/library, orientation
      tip, native/WASM HEIC fallback, WebP normalization and thumbnail, byte progress,
      status history, cooldown/limit and abortable uploads
- [x] Show: scheduler, display reporting, 500 ms crossfade, title/subtitle styles,
      link/QR invitation, upcoming/live/ended states, offline indicator and wake lock
- [x] Admin: period stats, host suspend/restore/delete, invitation revocation,
      event availability
- [x] EN/NL privacy and terms reflect actual storage, monitoring and cleanup behavior
- [x] Vercel cron/function settings, private-route noindex and security headers
- [x] Short README, environment example and consolidated verification scripts

## Verified

- [x] Typecheck, ESLint, 31 unit/regression tests and production build
- [x] Dev integration: invitation/access/RLS, owner/co-host controls, real normalized
      uploads, idempotent reservations, pending gate, moderation/grouping, show counts,
      admin suspension/rotation, end-now retention, ZIP export and ticket revocation
- [x] Dev integration fixtures and storage cleaned after the run; browser test session removed
- [x] Browser: EN/NL landing and legal pages on desktop and phone-sized viewports;
      all six hero scenes, language persistence, photo credits and links
- [x] Browser: host settings on a phone-sized viewport, guest upload and preview,
      pending upload gate, host approval, refreshed guest controls and slideshow layers

## External setup and release checks

- [ ] Set Vercel env per scope: matching Supabase URLs/keys and `VITE_APP_ORIGIN`,
      `ADMIN_EMAILS`, random `CRON_SECRET`; optional `SENTRY_DSN`/`VITE_SENTRY_DSN`.
      Admin, cron and Sentry values are absent from the current local environment.
- [ ] Review and apply Supabase Auth configuration separately from migrations.
      The linked project's Auth URL is `https://eppic.webnetics.nl/`, while the local
      declaration uses `http://localhost:5173`. Preserve the intended hosted URL;
      add exact hosted/local callback URLs instead of blindly pushing the local config.
      Remote sign-up is enabled and OTP length is eight; the declaration disables
      public sign-up and uses six. The UI accepts six to eight digits.
- [ ] Configure Resend SMTP and verified sender domain; apply the bilingual email
      template and test both link and code delivery without leaking host eligibility.
- [ ] Confirm private 10 MiB WebP bucket configuration, production domain and Auth callbacks.
- [ ] Run `npm run verify:production-config` with production environment values.
- [ ] Test camera/library and HEIC on physical iOS/Android phones and a projected display.
- [ ] Run the authenticated daily cleanup in the deployed environment and monitor failures.
      Access ends at the assigned deadline; successful daily cleanup can remove data
      up to 24 hours later. Signed photo URLs expire within one hour.

No AI moderation is enabled in this beta. The existing Vercel Analytics/Speed Insights
integrations remain, with query strings and fragments stripped before reporting.
