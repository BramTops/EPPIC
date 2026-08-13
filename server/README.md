# Server boundary

Everything in this directory is server-only and may use `SUPABASE_SECRET_KEY`.
Browser modules under `src/` are blocked from importing this directory by both
ESLint and the Vite boundary plugin.

M2 adds verified host identity, event ownership checks, request validation, and
event queries/transitions for `/api/events`. M3 adds join-token resolution,
private signed upload reservation/finalization, and owner-scoped photo listing.
M4 adds owner-only photo moderation and show-token snapshots with private signed reads.

Every host events request supplies a Supabase access token as a bearer token.
`server/authorization.ts` verifies that token with Supabase Auth; `server/events.ts`
then scopes every query or conditional update by the verified user ID. Browser
route guards are user experience only and never replace these server checks.

Guest join tokens are sent only in POST JSON bodies. The upload API creates the
photo ID and immutable Storage path, and finalize reloads that reservation before
inspecting the exact private object. The browser never chooses an event ID or
object path as authorization evidence.
