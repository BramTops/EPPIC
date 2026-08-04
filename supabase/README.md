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
analytics are disabled because they are outside M1.

## Future server-only table convention

Every application-table migration in M2 and later must keep its table in an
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
must perform authorization before using the data client. M1 creates no
application tables and no browser policies.

## Managed project setup

Do not link, push, or deploy from this repository without explicit approval.
For a managed project, create the same private `event-photos` bucket in Storage
with a 5 MiB limit and only `image/webp`, then configure browser publishable and
server secret keys in their proper Vercel environment scopes.
