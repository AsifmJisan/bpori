# Schema Drift Report

Comparison of the live database snapshot ([`supabase/schema_snapshot.json`](../supabase/schema_snapshot.json)) against:
1. Migrations `0001`–`0010` (`supabase/migrations/*.sql`)
2. Initial hand-written TypeScript types (`apps/web/src/lib/supabase/database.types.ts` from Phase 1)

---

## 1. Live Snapshot vs Migrations `0001`–`0010`

- **Tables only in live snapshot (1)**: `user_memberships` (legacy pre-Phase-1 membership table still queried as a fallback in `lib/supabase/client.ts`).
- **Tables only in migrations (0)**: None.
- **Column-name differences across all 33 migration-defined tables (0)**: All 33 tables defined in migrations `0001`–`0010` match the column names in `supabase/schema_snapshot.json`.
- **Conclusion**: No `0011_schema_reconcile.sql` migration is required to alter live tables; the live database already has all columns required by migrations `0001`–`0010` and the application code.

---

## 2. Live Snapshot vs Phase 1 `database.types.ts` (Reconciled)

The hand-written `database.types.ts` from Phase 1 had **1 missing table** and **92 column-name/shape differences** compared to `supabase/schema_snapshot.json`, which had previously required `unknown` casts in `lib/tenant/api/routes/*` and `app/super-admin/page.tsx`:

- `user_memberships`: missing from `database.types.ts`.
- `academic_years`: missing `is_archived`.
- `attendance`: missing `check_in_at`, `check_out_at`, `source`.
- `audit_logs`: had `entity_type`, `entity_id` instead of `target_table`, `target_id`.
- `certificates`: had `certificate_no`, `issued_on`, `remarks` instead of `serial_no`, `issued_date`, `payload`.
- `classes`: had `numeric_level`, `academic_group` instead of `academic_year_id`, `category`, `sort_order`, `capacity`.
- `communication_logs`: had `recipient_name`, `student_id`, `message_preview`, `created_at` instead of `recipient_type`, `recipient_id`, `message`, `sent_at`.
- `fee_records`: had `fee_type` instead of `category`, `payment_method` (and `due_date` is nullable in live DB, `status` defaults to `'unpaid'`).
- `institution_settings`: had `academic_year`, `grading_system`, `sms_enabled`, `whatsapp_enabled`, `public_portal_enabled`, `custom_config` instead of `enabled_modules`, `marksheet_config`, `certificate_templates`, `communication_config`.
- `institutions`: missing `desired_plan_code`, `approved_by`, `approved_at`.
- `notices`: had `body`, `audience`, `created_by` instead of `content`, `category`, `published_by`.
- `payments`: had `amount`, `currency`, `paid_at` instead of `plan_id`, `amount_bdt`, `sender_number`, `receipt_path`, `submitted_by`, `updated_at`.
- `platform_admins`: missing `mfa_enforced`, `granted_by`, `updated_at`.
- `sections`: had `capacity` instead of `room_number`.
- `staff`: had `role_title`, `monthly_salary`, `join_date` instead of `job_title`, `salary`, `shift`, `joined_at`.
- `subscription_plans`: had `price_monthly`, `price_yearly`, `max_students`, `max_staff` instead of `price_bdt`, `duration_days`, `student_limit`, `staff_limit`, `storage_limit_mb`, `sort_order`.
- `subscriptions`: had `billing_cycle`, `notes` instead of `auto_renew`, `custom_limits`.
- `support_tickets`: missing `resolved_at`.
- `teachers`: had `subject_specialty`, `monthly_salary`, `join_date` instead of `primary_subject`, `salary`, `joined_at`.

`apps/web/src/lib/supabase/database.types.ts` has been regenerated directly from `supabase/schema_snapshot.json`, and all workaround `unknown` casts in `lib/tenant/api/routes/*`, `lib/supabase/client.ts`, and `app/super-admin/page.tsx` have been removed.
