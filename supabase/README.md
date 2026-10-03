# Supabase

This project uses imperative, hand-reviewed migrations. The linked online
Supabase project (`EPPIC`, Central EU) is the development environment: things
may break or go missing there. There is no local Supabase stack; Docker is not
used.

## Development workflow

1. Link once with `supabase link --project-ref <project-ref>` (stored in the
   ignored `supabase/.temp/`).
2. Run `npm run supabase:migrations` to compare repository migrations with the
   online project.
3. Run `npm run supabase:push:dry-run`, review the pending migrations, then run
   `npm run supabase:push`.
4. Point `.env.local` at the same project (see `.env.example`) and run
   `npm run dev`.

Free-plan projects pause after inactivity. Restore a paused project from the
Supabase dashboard before running CLI or application requests.

`config.toml` declares the intended Auth and Storage settings for the online
project. `supabase config push` shows a diff and asks for confirmation; review
it so it does not overwrite dashboard-only values such as Auth URLs or SMTP.
The `event-photos` bucket is private, accepts only `image/webp`, and limits
each object to 5 MiB. Realtime is disabled because it is outside the lean beta.

## M2 host access

Public email sign-up is disabled in `config.toml`. Hosts must exist in Supabase
Auth before the browser passwordless flow will send a magic link or one-time
code. The application also calls `signInWithOtp` with `shouldCreateUser: false`
so this boundary is enforced by both the Auth configuration and the client.

Invite or create the test host under Authentication in the Supabase dashboard.
Until custom SMTP is configured, the built-in email service only delivers to
project team members and is heavily rate limited. The magic-link template
includes both a clickable link and a six-digit code. Keep a second Auth user
available for the wrong-owner authorization check.

Disable public email sign-up, allow only the exact `/auth/callback` redirects
needed (`http://localhost:5173/auth/callback` for development, plus production
and deliberately used preview URLs), and invite beta hosts manually in the
Supabase dashboard. Do not send invitations to external hosts until M5
configures and verifies Resend custom SMTP.

## Server-only table convention

Every application-table migration must keep its table in an
exposed schema used by the server `supabase-js` client and include all of these
controls in the same migration:

```sql
revoke all on table public.example from anon, authenticated;
grant select, insert, update, delete on table public.example to service_role;
alter table public.example enable row level security;
-- Intentionally create no policies for anon or authenticated.
```

Grant sequence privileges to `service_role` only when a table uses sequences.
The server secret maps to `service_role`, which bypasses RLS; Vercel Functions
must perform authorization before using the data client. M2 applies this model
to `public.events`; M3 applies it to `public.photos`. Neither table has browser
policies. Photo rows keep reservation metadata nullable until finalize, then
database constraints require bounded dimensions and byte size.

## Online project setup

Do not push migrations, push configuration, or deploy without explicit
approval. For a new online project, create the same private `event-photos`
bucket in Storage with a 5 MiB limit and only `image/webp`, then configure
browser publishable and server secret keys in their proper Vercel environment
scopes.
