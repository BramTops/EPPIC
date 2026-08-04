---
name: supabase
description: >-
  Use this skill when managing Supabase databases, migrations, RLS policies, authentication, client initialization, or using the Supabase CLI.
---

# Supabase Development & Integration Skill

Guide for working with Supabase database, auth, storage, edge functions, and CLI.

## Key Capabilities & Procedures

### 1. Supabase CLI Commands
- **Initialization**: `npx supabase init`
- **Local Development**: `npx supabase start` / `npx supabase stop`
- **Database Migrations**:
  - Create migration: `npx supabase migration new <migration_name>`
  - Apply migrations locally: `npx supabase db reset`
  - Push migrations to remote: `npx supabase db push`
- **TypeScript Type Generation**:
  - Generate types: `npx supabase gen types typescript --local > types/supabase.ts`

### 2. Environment Variables
Ensure the following variables are defined in `.env.local` / `.env`:
- `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (Server-only admin key)

### 3. Row Level Security (RLS) Best Practices
- Enable RLS on all tables: `ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;`
- Create policies using `auth.uid()` for user-owned data isolation.

### 4. Client Integration
- Use `@supabase/supabase-js` or `@supabase/ssr`.
- Keep service role client isolated on backend/server components.
