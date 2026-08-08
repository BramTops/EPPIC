# Supabase local foundation

This project uses imperative, hand-reviewed migrations.

## Local workflow

1. Start Docker Desktop.
2. Run `npm run supabase:start`.
3. Run `npm run supabase:reset` to recreate the local database from migrations.
4. Run `npm run supabase:migrations` to inspect applied local migrations.
5. Run `npm run supabase:stop` when finished.

The local `event-photos` bucket is declared in `config.toml`. It is private,
accepts only `image/webp`, and limits each object to 5 MiB. Realtime and local
analytics are disabled because they are outside the lean beta.

## M2 host access

Public email sign-up is disabled in `config.toml`. Hosts must exist in Supabase
Auth before the browser passwordless flow will send a magic link or one-time
code. The application also calls `signInWithOtp` with `shouldCreateUser: false`
so this boundary is enforced by both local Auth configuration and the client.

For local development, start Supabase, open Studio at `http://127.0.0.1:54323`,
and invite or create the test host under Authentication. Mail is captured by
Mailpit at `http://127.0.0.1:54324`; the M2 magic-link template includes both a
clickable link and a six-digit code. Keep a second local Auth user available for
the wrong-owner authorization check.

For a managed project, disable public email sign-up, allow the exact production
and preview `/auth/callback` redirects needed for the test, and invite beta hosts
manually in the Supabase dashboard. Do not send invitations to external hosts
until M5 configures and verifies Resend custom SMTP.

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

## Managed project setup

Do not link, push, or deploy from this repository without explicit approval.
For a managed project, create the same private `event-photos` bucket in Storage
with a 5 MiB limit and only `image/webp`, then configure browser publishable and
server secret keys in their proper Vercel environment scopes.
