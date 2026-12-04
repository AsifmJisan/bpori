-- ============================================================================
-- Bpori.com (বই পড়ি) — Phase 2 Explicit Role Grants for Data API & RLS
-- Grants table privileges to `authenticated` (and catalog read to `anon`)
-- while revoking `anon` access from all tenant/private tables.
-- ============================================================================

grant usage on schema public to anon, authenticated;

-- Public subscription catalog
revoke all on public.subscription_plans from anon;
grant select on public.subscription_plans to anon, authenticated;
grant insert, update, delete on public.subscription_plans to authenticated;

-- Super Admin registry (read-only for own row via RLS; never writable by clients)
revoke all on public.platform_admins from anon;
revoke insert, update, delete on public.platform_admins from authenticated;
grant select on public.platform_admins to authenticated;

-- Append-only audit logs
revoke all on public.audit_logs from anon;
revoke update, delete on public.audit_logs from authenticated;
grant select, insert on public.audit_logs to authenticated;

-- All tenant & profile tables (RLS policies enforce exact row-level isolation)
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'institutions',
    'institution_members',
    'subscriptions',
    'payments',
    'institution_settings',
    'academic_years',
    'classes',
    'sections',
    'guardians',
    'students',
    'teachers',
    'staff',
    'subjects',
    'teacher_assignments',
    'grading_scales',
    'examinations',
    'exam_subjects',
    'marks',
    'attendance',
    'fee_records',
    'notices',
    'communication_logs',
    'certificates',
    'support_tickets'
  ]
  loop
    execute format('revoke all on public.%I from anon', tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tbl);
  end loop;
end $$;
