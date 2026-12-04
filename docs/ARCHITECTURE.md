# Bpori.com — Technical Architecture (Phase 1 & Phase 2 + FISC Integration)

## 1. Unified Framework Refactor

Bpori has been refactored from standalone static HTML/CSS/JS into a **pnpm monorepo** powered by **Next.js 15 (App Router), React 19, TypeScript, and Tailwind CSS v4** (`apps/web`), matching the FISC (`fasc`) application stack.

### Route Topology (`bpori.com`)

| Route | Purpose | Backend / Auth |
| --- | --- | --- |
| `/` | Bpori branded Login page (preserving original SVG logo, corner waves, glass card, Remember Me, Google OAuth, Forgot Password) | Supabase Auth (`@supabase/supabase-js`) |
| `/dashboard` | Bpori role-aware workspace dashboard & link to `/fisc` | Supabase Auth + `platform_admins` / `institution_members` |
| `/auth-callback` (and `/auth-callback.html` redirect) | Supabase PKCE & OAuth callback handler | Supabase Auth |
| `/reset-password` (and `/reset-password.html` redirect) | Password reset completion | Supabase Auth |
| `/fisc` & `/fisc/*` | Future International School & College (FISC) management portal | `/api/fisc/*` -> `apps/fisc-api` (Hono + Drizzle + Neon/PostgreSQL) |
| `/fisc/school` | FISC public landing page & online admission inquiry | `/api/fisc/public/*` |
| `/fisc/verify/*` | Public QR verification for admit cards and fee receipts | `/api/fisc/public/verify/*` |

## 2. Backend & Database Strategy

1. **Bpori Multi-Tenant SaaS Platform (Supabase)**:
   - Planned master database in `supabase/migrations/` enforces strict tenant isolation via `institution_id` and PostgreSQL Row Level Security (RLS).
   - Frontend uses only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. The `service_role` key is never exposed to browser code.
   - Super Admin authorization lives exclusively in `public.platform_admins` (managed server-side / via SQL admin), never in client flags or `user_metadata`.

2. **FISC Portal (`/fisc` + `apps/fisc-api`)**:
   - Preserves FISC's working Hono REST API (`apps/fisc-api`), Drizzle ORM schema, Neon Postgres (`DATABASE_URL`), and Neon Object Storage (`uploads` bucket) for immediate continuity.
   - `apps/web/next.config.ts` proxies `/api/fisc/:path*` to `FISC_API_INTERNAL_URL` (default `http://localhost:4005`).
   - FISC is also pre-seeded as pilot tenant `slug = 'fisc'` (`BPORI-FISC-001`) in `public.institutions` so it can be migrated onto Bpori's unified Supabase backend in later phases without changing URLs.

## 3. Environment Variables

See [`.env.example`](../.env.example).

| Variable | Visibility | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public (browser) | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public (browser) | Supabase publishable/anon key (protected by RLS) |
| `NEXT_PUBLIC_SITE_URL` | Public (browser) | Canonical site origin (`https://www.bpori.com`) |
| `FISC_API_INTERNAL_URL` | Server-only (Next.js rewrite) | URL of `apps/fisc-api` Hono server |
| `DATABASE_URL` / `DATABASE_URL_UNPOOLED` | Server-only (`apps/fisc-api`) | Postgres connection strings for FISC |
| `JWT_SECRET` | Server-only (`apps/fisc-api`) | Signing key for FISC Hono session tokens |

## 4. Deployment Notes (Cloudflare + FISC API)

- **Frontend (`apps/web`)**:
  - Configured with [`apps/web/open-next.config.ts`](../apps/web/open-next.config.ts) and [`apps/web/wrangler.jsonc`](../apps/web/wrangler.jsonc) using `@opennextjs/cloudflare` + `wrangler`.
  - Build command: `pnpm --filter @bpori/web build:cloudflare` (generates `.open-next/worker.js` + `.open-next/assets`).
  - Deploy command: `pnpm --filter @bpori/web deploy:cloudflare` (or connect Cloudflare Workers Builds / Pages CI to `apps/web` and set `FISC_API_INTERNAL_URL` in Cloudflare secrets/variables to your hosted `apps/fisc-api` origin).
- **FISC API (`apps/fisc-api`)**: Build via `pnpm --filter @bpori/fisc-api build` (`tsc`) and run `node dist/index.js` on Node hosting (Render, Fly.io, Railway, or Cloudflare Containers).
- **Supabase Redirect URLs**: Ensure `https://bpori.com/auth-callback`, `https://www.bpori.com/auth-callback`, `https://bpori.com/reset-password`, and `https://www.bpori.com/reset-password` (plus legacy `.html` paths during transition) are allowed in Supabase Auth URL Configuration.
