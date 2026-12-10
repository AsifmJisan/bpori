# Phase 2 RLS Security Test Guide

The test script [`supabase/tests/rls_isolation_test.sql`](../supabase/tests/rls_isolation_test.sql) validates multi-tenant data isolation directly in PostgreSQL using `BEGIN ... ROLLBACK` (no test data is left behind).

## Scenarios Verified

1. **Anonymous Denial**: `SET LOCAL ROLE anon` returns `0` rows from `public.students`.
2. **Cross-Tenant Read Isolation**: Institution A Admin (`admin-a@bpori.com`) reads only Institution A's student (`STU-A-001`) and sees `0` rows for Institution B.
3. **Cross-Tenant Write Blocking**: Institution A Admin attempting to `INSERT` a student with `institution_id = <Institution B>` raises `insufficient_privilege`.
4. **Staff Permission Enforcement**: Staff A with `{"view_students": true, "edit_students": false}` can read Institution A students, but an `UPDATE` modifies `0` rows.
5. **Super Admin Visibility**: User registered in `public.platform_admins` can inspect records across both institutions.

## Running Against Supabase

### Option 1: Supabase SQL Editor
1. Apply the five migration files in `supabase/migrations/` in numeric order (`0001`, `0002`, `0003`, `0004`, `0005`).
2. Paste the contents of `supabase/tests/rls_isolation_test.sql` into the Supabase SQL Editor and run it.
3. Confirm the output notices `ALL PHASE 2 RLS ISOLATION TESTS PASSED!`.

### Option 2: `psql` / Supabase CLI
```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612040001_phase1_phase2_core_schema.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612040002_rls_policies_and_isolation.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612040003_storage_buckets_and_policies.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612040004_table_grants.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/202612040005_multi_tenant_school_portal.sql
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_isolation_test.sql
```

## Permissions & Member Guard Tests

The test script [`supabase/tests/permissions_test.sql`](../supabase/tests/permissions_test.sql) validates role-based permission defaults and `institution_members` mutation guards (after applying migrations through `202612100010_security_hardening.sql`):

1. **Teacher Default Permissions**: Verifies `teacher` has `enter_marks`, `manage_assignments`, `manage_exams` (and lacks `manage_payments`, `manage_staff`), and can insert into `public.marks`.
2. **Staff Marks Denial**: Verifies `staff` lacks `enter_marks` and is blocked from inserting/updating `public.marks`.
3. **Institution Admin Self-Mutation & Role Guards**: Verifies `institution_admin` cannot change their own `role`, deactivate themselves (`is_active = false`), or assign roles outside `('institution_admin', 'data_entry', 'staff', 'teacher')`.

Run via `psql`:
```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/permissions_test.sql
```
Confirm the output notices `ALL PERMISSIONS AND MEMBER GUARD TESTS PASSED!`.

## Seeding Your First Super Admin

After creating or signing in with your owner account via Supabase Auth (Email or Google), backfill `public.profiles` (in case the account existed prior to migration `0001`) and register the user in `public.platform_admins`:

```sql
insert into public.profiles (id, email, full_name)
select id, coalesce(email, ''), coalesce(raw_user_meta_data ->> 'full_name', '')
from auth.users
where email = 'your-owner-email@bpori.com'
on conflict (id) do nothing;

insert into public.platform_admins (user_id, is_active, notes)
select id, true, 'Platform Owner'
from auth.users
where email = 'your-owner-email@bpori.com'
on conflict (user_id) do update set is_active = true;
```
