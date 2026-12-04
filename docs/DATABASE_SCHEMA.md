# Bpori.com — Multi-Tenant Database Schema & RLS Security Model

This document describes the Phase 1 & Phase 2 Supabase PostgreSQL architecture defined in:

- [`supabase/migrations/202612040001_phase1_phase2_core_schema.sql`](../supabase/migrations/202612040001_phase1_phase2_core_schema.sql)
- [`supabase/migrations/202612040002_rls_policies_and_isolation.sql`](../supabase/migrations/202612040002_rls_policies_and_isolation.sql)
- [`supabase/migrations/202612040003_storage_buckets_and_policies.sql`](../supabase/migrations/202612040003_storage_buckets_and_policies.sql)
- [`supabase/migrations/202612040004_table_grants.sql`](../supabase/migrations/202612040004_table_grants.sql)

## 1. Core Security Principles

1. **Zero Client Trust**: Roles are never read from client input or Supabase `user_metadata`.
2. **Central Super Admin Isolation**: Super Admin privilege is stored in `public.platform_admins` (`user_id` FK to `public.profiles`). No `anon` or `authenticated` RLS policy permits writes to `platform_admins`.
3. **Institution-Specific Memberships**: A single user can belong to multiple institutions with distinct roles and JSONB permission flags in `public.institution_members` (`unique (institution_id, user_id)`).
4. **Forced Row Level Security**: Every public table has both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` enabled.
5. **Non-Exposed Helper Schema (`private`)**: `SECURITY DEFINER` predicate functions live inside `private` (outside PostgREST's exposed `public` schema), run with `set search_path = ''`, and explicitly verify `(select auth.uid())`.
6. **Subscription Validity Enforcement**: Operational inserts/updates (students, marks, attendance, fees, certificates) verify `private.has_valid_subscription(institution_id)` at the database layer.

## 2. Table Inventory & Relationships

### Identity, Platform & Billing

| Table | Purpose | Key Constraints / FKs |
| --- | --- | --- |
| `profiles` | User profile synced from `auth.users` via `handle_new_auth_user()` | PK `id -> auth.users(id)` |
| `platform_admins` | Central Super Admin registry | PK `user_id -> profiles(id)` |
| `subscription_plans` | SaaS plans (`basic`, `standard`, `premium`, `custom`) | Unique `code` |
| `institutions` | Tenant registry (includes seeded `fisc` pilot) | Unique `slug`, `code` |
| `institution_members` | User-to-institution role & granular `permissions` JSONB | Unique `(institution_id, user_id)` |
| `subscriptions` | Active/trial/expired plan tracking per institution | FK `institution_id`, `plan_id` |
| `payments` | Manual (bKash, Nagad, Bank, QR) & gateway subscription payments | FK `institution_id`, `subscription_id`, `plan_id` |
| `institution_settings` | Module visibility, marksheet, certificate & communication config | PK `institution_id` |

### Academic, Student, Finance & Governance (All Tenant-Scoped by `institution_id`)

| Table | Purpose | Key Constraints / FKs |
| --- | --- | --- |
| `academic_years` | Academic sessions & archival state | Unique `(institution_id, name)` |
| `classes` | Classes / batches with monthly fee & capacity | Unique `(institution_id, name)` |
| `sections` | Class sections + optional class teacher member | Unique `(institution_id, class_id, name)` |
| `guardians` | Parent / guardian directory | FK `institution_id`, optional `user_id` |
| `students` | Student master record + configurable `extra_fields` JSONB | Unique `(institution_id, student_code)` |
| `teachers` | Teacher profiles linked to `institution_members` | Unique `(institution_id, employee_code)` |
| `staff` | Administrative / data-entry staff profiles | Unique `(institution_id, employee_code)` |
| `subjects` | Class subjects with max/pass/practical marks & weightage | Unique `(institution_id, class_id, name)` |
| `teacher_assignments` | Teacher ↔ Class ↔ Section ↔ Subject mapping | Unique `(institution_id, teacher_id, class_id, section_id, subject_id)` |
| `grading_scales` | Institution-configurable grade/GPA rules JSONB | Unique `(institution_id, name)` |
| `examinations` | Term/model/weekly exams per class | Unique `(institution_id, class_id, name)` |
| `exam_subjects` | Subject schedule & mark bounds per examination | Unique `(institution_id, examination_id, subject_id)` |
| `marks` | Student marks with generated `total_marks`, entry/edit/approval audit columns | Unique `(institution_id, exam_subject_id, student_id)` |
| `attendance` | Student, teacher, and staff attendance (`manual` or `biometric`) | Partial unique indexes per target & day |
| `fee_records` | Student fee dues & payment receipts | FK `institution_id`, `student_id` |
| `notices` | Institutional announcements | FK `institution_id` |
| `communication_logs` | Audit trail for WhatsApp / Call / SMS / Email outreach | FK `institution_id` |
| `certificates` | Testimonial, transfer, character, study & completion certificates | Unique `(institution_id, serial_no)` |
| `audit_logs` | Append-only platform & institution activity log (including Super Admin support access) | FK `institution_id`, `actor_user_id` |
| `support_tickets` | Institution support requests | FK `institution_id` |

## 3. Role & Permission Matrix (Enforced by RLS)

| Capability | Super Admin | Institution Admin | Staff (with JSONB flag) | Teacher |
| --- | --- | --- | --- | --- |
| Manage all institutions & subscriptions | Yes | No | No | No |
| Submit pending institution application | Yes | Self (`status='pending'`) | No | No |
| Manage institution staff & permissions | Yes | Own institution | Only if `manage_staff` | No |
| View / Add / Edit students | Yes | Own institution | Only with `view_students` / `add_students` / `edit_students` | View assigned classes only |
| Enter & edit draft/submitted marks | Yes | Own institution | No | Assigned class & subject only |
| Approve / publish marks | Yes | Own institution | No | No (`approved_by` locked to null for teachers) |
| Manage fees & payments | Yes | Own institution | Only if `manage_payments` | No |
| Generate marksheets & certificates | Yes | Own institution | Only if `generate_marksheets` | No |

## 4. Storage Isolation (`202612040003_storage_buckets_and_policies.sql`)

Two private buckets are created:
- `institution-assets` (logos, student photos, generated PDFs)
- `payment-receipts` (manual payment proof uploads)

Every object key must follow `<institution_id>/<category>/<filename>`. RLS extracts `(storage.foldername(name))[1]::uuid` and checks active membership/permissions for that exact institution.
