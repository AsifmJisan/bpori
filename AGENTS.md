# BPORI.COM: Project Brief & Engineering Rules

## Product
Bpori.com is a centrally managed, multi-institution, subscription-based School Management SaaS for schools in Bangladesh. One platform, many schools. Each school gets an isolated account, dashboard, and public website at bpori.com/<slug>. The central team (Super Admin) controls everything.

## Core modules
1. Super Admin console: institutions, subscriptions & plans, payments, users & approvals, all students, audit logs.
2. Institution management: isolated tenant per school, own dashboard and public site.
3. Students: add/edit/search/profile, photos, guardians, bulk import (CSV).
4. Data entry: the central team enters existing data first; later school staff/teachers manage their own.
5. Academics: classes, sections, groups/streams, subjects, exams, routines, marks, results.
6. Results: marksheets, report cards, merit lists, tabulation.
7. Certificates: testimonial, transfer, character, study, completion; printable.
8. Communication: WhatsApp / call / SMS quick actions from saved numbers, role-gated and logged.
9. Subscriptions: plans, payments, expiry, activation, suspension, per-plan enabled modules.
10. Roles: super_admin, institution_admin (Head Teacher), data_entry, teacher, staff (+ student/guardian later), with granular permissions.

## Non-negotiable requirements
- Strict tenant isolation: every operational table has institution_id and FORCE RLS. Only super admin crosses tenants.
- Never trust the client for authorization. Sensitive/multi-step operations must be Postgres RPCs (security definer, search_path = '') or server routes, never multi-step writes from the browser.
- Bangla-friendly, responsive UI. All user-facing strings go through the i18n layer (en + bn). Use the Hind Siliguri font for Bangla.
- Features must be toggleable from the admin dashboard (plans.enabled_modules / institution_settings), not by code changes. Both the UI nav AND the database/RPC layer must respect enabled modules and subscription validity.
- Secure by default: no secrets in client code, no service_role key in the browser, escape all HTML written via document.write, validate input (Zod) at boundaries.

## Stack & infra
- Next.js 15 App Router + TypeScript + Tailwind v4, in apps/web (pnpm workspace).
- Supabase (Postgres, Auth, Storage, RLS). Migrations in supabase/migrations (never edit applied migrations; add new, numbered ones).
- Deploy: Vercel (Root Directory apps/web, Next.js preset). Server routes may use the Node.js runtime. Repo: github.com/munnaielts/Bpori. Domain: bpori.com.

## Working rules
- Small, reviewable commits: one per task, message "phaseN: <task>".
- After each task run `pnpm typecheck`; before finishing a phase run `pnpm build`.
- Keep existing behavior unless the task says otherwise. No unrelated reformatting or renames.
- Every new table needs: institution_id, RLS enabled + forced, policies, grants, and a test in supabase/tests.
- If something is ambiguous or needs a product decision, stop and ask. Do not guess.
- End every phase with a report: files changed, skipped items and why, bugs noticed but not fixed, typecheck/build results.

## Roadmap (do not start a phase until told)
- Phase 1: foundation cleanup (types, split api layer, env config)
- Phase 2: move business logic into RPCs (payments, enrollment, marks, monthly fees, code generation via sequences)
- Phase 3: shared UI kit (Modal, Field, DataTable, Toast, ConfirmDialog) + migrate pages
- Phase 4: server state with TanStack Query; split super-admin and settings pages
- Phase 5: full Bangla i18n; module gating by plan (UI + DB); communication provider abstraction (SMS gateway)
- Phase 6: report cards/marksheets, certificate templates (print-safe), CSV/Excel import & export, audit logging everywhere
- Phase 7: tests, monitoring, backups, production hardening