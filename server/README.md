# Server boundary

Everything in this directory is server-only and may use `SUPABASE_SECRET_KEY`.
Browser modules under `src/` are blocked from importing this directory by both
ESLint and the Vite boundary plugin.

M1 provides only shared configuration, response, bearer-token parsing, and data
client foundations. Authorization decisions, ownership checks, and application
queries belong to M2 and later milestones.
