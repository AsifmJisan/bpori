# Bpori.com — Unified Multi-Tenant SaaS Architecture

## 1. True Multi-Tenant Route Topology (`bpori.com`)

Bpori runs as a single Next.js 15 App Router application (`apps/web`) backed by Supabase PostgreSQL + Row Level Security. No tenant has hardcoded filesystem routes or a separate database; every tenant is a row in `public.institutions` served dynamically via `apps/web/src/app/[schoolSlug]/`.

| Route | Purpose | Backend / Auth |
| --- | --- | --- |
| `/` | Bpori branded Login page | Supabase Auth |
| `/dashboard` | Role-aware Bpori dashboard & list of accessible schools | Supabase Auth + `platform_admins` / `institution_members` |
| `/super-admin` | Central Super Admin Tenant CRUD (Create/Edit/Approve/Suspend/Delete schools, Plans, Payments, Assign Admins) | Supabase RLS + `/api/super-admin/provision-admin` |
| `/[schoolSlug]` | Tenant management dashboard (e.g. `/fisc`, `/oxford`) | Supabase RLS scoped by `institution_id` |
| `/[schoolSlug]/school` | Tenant public website & online admission form | `get_public_school_landing` & `submit_public_admission` RPCs |
| `/[schoolSlug]/login` | Tenant-branded Supabase Auth login | Supabase Auth |
| `/[schoolSlug]/students`, `admissions`, `admit-cards`, `attendance`, `assignments`, `exams`, `teachers`, `staff`, `finance`, `payments`, `transactions`, `accounting`, `settings` | Full school operations per tenant | Supabase RLS + `institution-assets` Storage |
| `/[schoolSlug]/verify/*` | Public QR verification for admit cards and receipts | `verify_admit_card` & `verify_fee_receipt` RPCs |

## 2. Multi-Tenant Isolation & Security

1. **Row Level Security (`institution_id`)**: Every operational table is scoped by `institution_id` with `ENABLE` + `FORCE ROW LEVEL SECURITY`.
2. **Public Website Isolation**: Unauthenticated visitors (`anon`) have zero direct table access to `students`, `admissions`, `fee_records`, or `student_fee_payments`. Public landing pages and QR verifications execute tightly scoped `SECURITY DEFINER` RPCs filtered by active `slug`.
3. **Zero Client Secret Exposure**: Browser code only uses `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. `SUPABASE_SERVICE_ROLE_KEY` is optional and server-only inside `/api/super-admin/provision-admin`.

## 3. Deployment (Vercel / Cloudflare)

- **Vercel**: Import repository with **Root Directory = `apps/web`** and **Framework Preset = `Next.js`**. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, and optionally `SUPABASE_SERVICE_ROLE_KEY`.
- **Cloudflare Workers (`@opennextjs/cloudflare`)**: Build `pnpm install --frozen-lockfile && pnpm --filter @bpori/web build:cloudflare` and deploy `pnpm --filter @bpori/web exec wrangler deploy`.
- **Supabase Redirect URLs**: Allow `https://bpori.com/auth-callback`, `https://www.bpori.com/auth-callback`, `https://<your-vercel-app>.vercel.app/**`, and `http://localhost:3005/**`.
