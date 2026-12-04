# Bpori (বই পড়ি) — Multi-Institution Education Management SaaS

Unified monorepo for **Bpori.com** (`apps/web` — Next.js 15 + TypeScript + Tailwind CSS) and the integrated **Future International School & College (FISC)** portal at `https://bpori.com/fisc` (`apps/web/src/app/fisc` + `apps/fisc-api`).

## Repository Structure

```text
Bpori/
├── apps/
│   ├── web/                     # Unified Next.js 15 frontend (Bpori + /fisc)
│   │   └── src/app/
│   │       ├── page.tsx         # Bpori branded login (Supabase Auth)
│   │       ├── dashboard/       # Bpori workspace dashboard
│   │       ├── auth-callback/   # Supabase OAuth / PKCE callback
│   │       ├── reset-password/  # Supabase password recovery
│   │       └── fisc/            # Integrated FISC portal (/fisc/*)
│   └── fisc-api/                # FISC Hono REST API + Drizzle ORM (Neon / Docker Postgres)
├── supabase/
│   ├── migrations/              # Phase 1 & 2 multi-tenant schema, RLS & storage policies
│   └── tests/                   # Cross-institution RLS isolation test suite
├── docs/
│   ├── ARCHITECTURE.md          # Unified architecture, deployment & migration plan
│   ├── DATABASE_SCHEMA.md       # Complete Supabase schema & security model reference
│   └── RLS_TEST_GUIDE.md        # Instructions to verify cross-institution isolation
├── docker-compose.yml           # Local PostgreSQL 16 for FISC API development
└── neon.ts                      # Neon project config for FISC API
```

## Quick Start

```bash
pnpm install
cp .env.example .env
# Start local PostgreSQL for FISC API (or configure Neon DATABASE_URL in .env)
pnpm fisc:db:up
pnpm fisc:db:push
pnpm fisc:db:seed
pnpm dev
```

- **Bpori Portal**: http://localhost:3005
- **FISC Sub-Portal**: http://localhost:3005/fisc
- **FISC Public Landing Page**: http://localhost:3005/fisc/school
- **FISC Hono API**: http://localhost:4005/health
