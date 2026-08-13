# M5 production beta runbook

This runbook covers the owner-attended, invite-only beta. It keeps provider
configuration and manual recovery explicit without adding an admin application
or automatic retention job.

## Production configuration

Configure these values in the production scopes only:

- Browser: `VITE_APP_ORIGIN=https://eppic.webnetics.nl`, the production
  Supabase URL, and the publishable browser key.
- Server: the production Supabase URL and server-only secret key. Never expose
  `SUPABASE_SECRET_KEY` as a `VITE_*` variable or browser bundle value.
- Vercel: production domain `eppic.webnetics.nl`, `fra1` Functions, and the
  build command from `vercel.json`.
- Supabase Auth: disable public sign-up, set the production Site URL, and
  allow only the exact production and deliberately used preview
  `/auth/callback` URLs.
- Supabase Auth SMTP: configure and verify the Resend sender domain before
  inviting an external host. Keep link tracking disabled if it can rewrite
  single-use Auth links.

After pulling the production-scoped Vercel environment values into a secure
local shell, run `npm run verify:production-config`. The command checks origin,
project alignment, required variable presence, and browser/server secret
separation without printing values. It must not be run against the local
`.env.local` file.

Do not store SMTP credentials, Supabase secrets, or provider API keys in this
repository. Verify the exact provider values in their dashboards immediately
before the first production invite.

## Before each beta event

- [ ] The invited host receives the passwordless email and can sign in.
- [ ] A non-owner cannot open another owner's event or photo list.
- [ ] The host can create an event and copy distinct join and show links.
- [ ] Draft events reject guest uploads.
- [ ] A target iPhone and Android device can upload a JPEG, PNG, or WebP.
- [ ] The normalized photo is correctly oriented and contains no source metadata.
- [ ] Automatic-mode photos appear in the slideshow.
- [ ] Manual-mode photos stay hidden until accepted.
- [ ] Rejected and deleted photos disappear from new slideshow snapshots.
- [ ] Ending the event stops uploads and shows the ended state.
- [ ] Direct access to application tables, private objects, and signed reads is
      unavailable without the intended API or event capability.
- [ ] Provider logs contain no raw tokens, email addresses, signed URLs, photo
      bytes, request bodies, or Storage paths.

Record the deployment URL, test date, device/browser, result, and any request
IDs needed to investigate failures. Do not record capability tokens, email
addresses, signed URLs, or photo contents.

## Manual event cleanup

Self-service event deletion is intentionally not part of the beta. Use this
sequence after the host no longer needs the event:

1. End the event from the host UI.
2. Confirm no upload is in flight and wait until every issued signed upload
   link has expired. Do not remove objects while a guest may still finalize.
3. Copy the event UUID from the host URL or the owner-scoped event record.
4. Inspect `public.photos` for that exact `event_id`. Keep reservation/path
   records until Storage cleanup is complete.
5. In the private `event-photos` bucket, inspect and remove the exact
   `events/<event-id>/` prefix. If an object removal fails, retain its database
   row and retry the object removal manually; the structured log contains only
   a request ID and safe operation category.
6. After all objects are removed, delete or mark the corresponding photo rows
   as deleted, then remove the event row if it is no longer needed. The photo
   foreign key is restrictive, so deleting photo rows precedes deleting the
   event row.
7. Recheck the Storage prefix and database rows. Record cleanup duration and
   any failed object removals without copying object paths into support notes.

If repeated cleanup is missed or becomes burdensome, add one explicit
`delete_after` field and a scheduled cleanup job. Do not add broad retention or
capacity logic before beta evidence requires it.

## Known beta limitations to tell hosts

- The beta is invite-only and owner-attended.
- Uploads can fail on an unsupported browser, connection, or unusually large
  source file; retrying is the supported recovery.
- The original file stays on the guest device. EPPIC stores a resized WebP
  copy without source metadata.
- Approved photos are visible to the event host and slideshow.
- The owner manually cleans up event photos after testing. No automatic
  retention guarantee is provided.
