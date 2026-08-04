# Server boundary

Everything in this directory is server-only and may use `SUPABASE_SECRET_KEY`.
Browser modules under `src/` are blocked from importing this directory by both
ESLint and the Vite boundary plugin.

M2 adds verified host identity, event ownership checks, request validation, and
event queries/transitions for `/api/events`. Other Function routes remain safe
milestone placeholders until their guest, upload, photo, and show slices arrive.

Every host events request supplies a Supabase access token as a bearer token.
`server/authorization.ts` verifies that token with Supabase Auth; `server/events.ts`
then scopes every query or conditional update by the verified user ID. Browser
route guards are user experience only and never replace these server checks.
