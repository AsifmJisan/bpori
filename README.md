# Bpori (বই পড়ি) — Multi-Institution Education Management SaaS

Unified multi-tenant SaaS platform built with **Next.js 15 + TypeScript + Tailwind CSS v4** (`apps/web`) and **Supabase PostgreSQL + Auth + Storage + Row Level Security** (`supabase/migrations/`).

Every registered institution (e.g. `fisc`, `oxford`, `greenwood`) gets its own isolated school website and management portal at `https://bpori.com/<school-slug>` without touching any code.

## Repository Structure

```text
Bpori/
├── apps/
│   └── web/                          # Unified Next.js 15 Multi-Tenant SaaS App
│       └── src/app/
│           ├── page.tsx              # Bpori branded login (Supabase Auth)
│           ├── dashboard/            # Platform workspace dashboard
│           ├── super-admin/          # Super Admin Tenant CRUD, Plans & Payments
│           ├── auth-callback/        # Supabase OAuth / PKCE callback
│           ├── reset-password/       # Supabase password recovery
│           ├── api/super-admin/      # Server-side admin provisioning helper
│           └── [schoolSlug]/         # Dynamic tenant portal (bpori.com/<slug>/*)
│               ├── page.tsx          # School management dashboard
│               ├── school/           # Public school website & online admission
│               ├── login/            # Tenant portal login
│               ├── students/         # Student directory, WhatsApp/Call/SMS & profiles
│               ├── admissions/       # Admission queue & enrollment
│               ├── admit-cards/      # Printable admit cards with QR verification
│               ├── attendance/       # Daily class attendance
│               ├── assignments/      # Class assignments
│               ├── exams/            # Examinations & results
│               ├── teachers/         # Teachers directory
│               ├── staff/            # Staff directory
│               ├── finance/          # Fee dues & collection summary
│               ├── payments/         # Fee payment collection & printable receipts
│               ├── transactions/     # Bulk receipt printing & ledger
│               ├── accounting/       # Income vs expense ledger
│               ├── settings/         # Per-tenant branding, classes & notices
│               └── verify/           # Public QR verification for admit cards & receipts
├── supabase/
│   ├── migrations/                   # Multi-tenant schema, RLS, storage & portal RPCs
│   └── tests/                        # Cross-institution RLS isolation test suite
└── docs/                             # Architecture, schema & RLS verification guides
```

## Quick Start

```bash
pnpm install
cp .env.example .env
pnpm dev
```

- **Bpori Portal**: http://localhost:3005
- **Super Admin Console**: http://localhost:3005/super-admin
- **Pilot Tenant (`fisc`)**: http://localhost:3005/fisc and http://localhost:3005/fisc/school
