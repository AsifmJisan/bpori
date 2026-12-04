-- ============================================================================
-- Bpori.com (বই পড়ি) — Phase 2 Row Level Security & Multi-Tenant Isolation
-- Every institution-owned table enforces strict institution_id isolation.
-- Super Admin uses public.platform_admins (never user_metadata or client flags).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PRIVATE SECURITY HELPERS (non-exposed schema, explicit auth.uid() checks)
-- ----------------------------------------------------------------------------
create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins pa
    where pa.user_id = (select auth.uid())
      and pa.is_active = true
  );
$$;

create or replace function private.is_institution_member(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.institution_members im
    join public.institutions inst on inst.id = im.institution_id
    where im.institution_id = p_institution_id
      and im.user_id = (select auth.uid())
      and im.is_active = true
      and inst.status = 'active'
  );
$$;

create or replace function private.has_institution_role(p_institution_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.institution_members im
    join public.institutions inst on inst.id = im.institution_id
    where im.institution_id = p_institution_id
      and im.user_id = (select auth.uid())
      and im.is_active = true
      and im.role = any(p_roles)
      and inst.status = 'active'
  );
$$;

create or replace function private.has_institution_permission(p_institution_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.institution_members im
    join public.institutions inst on inst.id = im.institution_id
    where im.institution_id = p_institution_id
      and im.user_id = (select auth.uid())
      and im.is_active = true
      and inst.status = 'active'
      and (
        im.role = 'institution_admin'
        or coalesce((im.permissions ->> p_permission)::boolean, false) = true
      )
  );
$$;

create or replace function private.has_valid_subscription(p_institution_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.subscriptions s
    where s.institution_id = p_institution_id
      and s.status in ('trial', 'active')
      and s.expires_at > timezone('utc', now())
  )
  or not exists (
    -- Allow pilot/newly approved institutions without a subscription row yet
    -- only if explicitly marked active; once a subscription row exists, expiry is enforced.
    select 1 from public.subscriptions s2 where s2.institution_id = p_institution_id
  );
$$;

create or replace function private.is_teacher_assigned_to_class(p_institution_id uuid, p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teacher_assignments ta
    join public.teachers t on t.id = ta.teacher_id
    join public.institution_members im on im.id = t.member_id
    where ta.institution_id = p_institution_id
      and ta.class_id = p_class_id
      and im.user_id = (select auth.uid())
      and im.is_active = true
      and im.role = 'teacher'
  );
$$;

create or replace function private.is_teacher_assigned_to_exam_subject(
  p_institution_id uuid,
  p_exam_subject_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.exam_subjects es
    join public.examinations ex on ex.id = es.examination_id
    join public.teacher_assignments ta
      on ta.institution_id = p_institution_id
     and ta.class_id = ex.class_id
     and ta.subject_id = es.subject_id
    join public.teachers t on t.id = ta.teacher_id
    join public.institution_members im on im.id = t.member_id
    where es.id = p_exam_subject_id
      and es.institution_id = p_institution_id
      and im.user_id = (select auth.uid())
      and im.is_active = true
      and im.role = 'teacher'
  );
$$;

-- Allow authenticated RLS evaluation to invoke private predicate helpers,
-- while keeping anon and PUBLIC completely blocked.
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- ----------------------------------------------------------------------------
-- 2. ENABLE & FORCE ROW LEVEL SECURITY ON EVERY PUBLIC TABLE
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.platform_admins enable row level security;
alter table public.platform_admins force row level security;

alter table public.subscription_plans enable row level security;
alter table public.subscription_plans force row level security;

alter table public.institutions enable row level security;
alter table public.institutions force row level security;

alter table public.institution_members enable row level security;
alter table public.institution_members force row level security;

alter table public.subscriptions enable row level security;
alter table public.subscriptions force row level security;

alter table public.payments enable row level security;
alter table public.payments force row level security;

alter table public.institution_settings enable row level security;
alter table public.institution_settings force row level security;

alter table public.academic_years enable row level security;
alter table public.academic_years force row level security;

alter table public.classes enable row level security;
alter table public.classes force row level security;

alter table public.sections enable row level security;
alter table public.sections force row level security;

alter table public.guardians enable row level security;
alter table public.guardians force row level security;

alter table public.students enable row level security;
alter table public.students force row level security;

alter table public.teachers enable row level security;
alter table public.teachers force row level security;

alter table public.staff enable row level security;
alter table public.staff force row level security;

alter table public.subjects enable row level security;
alter table public.subjects force row level security;

alter table public.teacher_assignments enable row level security;
alter table public.teacher_assignments force row level security;

alter table public.grading_scales enable row level security;
alter table public.grading_scales force row level security;

alter table public.examinations enable row level security;
alter table public.examinations force row level security;

alter table public.exam_subjects enable row level security;
alter table public.exam_subjects force row level security;

alter table public.marks enable row level security;
alter table public.marks force row level security;

alter table public.attendance enable row level security;
alter table public.attendance force row level security;

alter table public.fee_records enable row level security;
alter table public.fee_records force row level security;

alter table public.notices enable row level security;
alter table public.notices force row level security;

alter table public.communication_logs enable row level security;
alter table public.communication_logs force row level security;

alter table public.certificates enable row level security;
alter table public.certificates force row level security;

alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

alter table public.support_tickets enable row level security;
alter table public.support_tickets force row level security;

-- ----------------------------------------------------------------------------
-- 3. TABLE POLICIES
-- ----------------------------------------------------------------------------

-- PROFILES
create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_super_admin()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select private.is_super_admin()))
  with check (id = (select auth.uid()) or (select private.is_super_admin()));

-- PLATFORM ADMINS (read own row only; writes only via service_role / postgres)
create policy platform_admins_select_own on public.platform_admins
  for select to authenticated
  using (user_id = (select auth.uid()));

-- SUBSCRIPTION PLANS (public catalog read; Super Admin manages)
create policy subscription_plans_public_read on public.subscription_plans
  for select to anon, authenticated
  using (is_active = true or (select private.is_super_admin()));

create policy subscription_plans_super_admin_write on public.subscription_plans
  for all to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

-- INSTITUTIONS
create policy institutions_select on public.institutions
  for select to authenticated
  using (
    (select private.is_super_admin())
    or created_by = (select auth.uid())
    or (select private.is_institution_member(id))
  );

-- Institution registration creates a pending application ONLY; never active directly
create policy institutions_insert_pending on public.institutions
  for insert to authenticated
  with check (
    (select private.is_super_admin())
    or (status = 'pending' and approved_by is null and approved_at is null and created_by = (select auth.uid()))
  );

create policy institutions_update on public.institutions
  for update to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(id, array['institution_admin']))
  )
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_institution_role(id, array['institution_admin']))
      -- Institution admins cannot self-approve or reactivate a suspended account
      and status = 'active'
    )
  );

create policy institutions_delete_super_admin on public.institutions
  for delete to authenticated
  using ((select private.is_super_admin()));

-- INSTITUTION MEMBERS
create policy institution_members_select on public.institution_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'manage_staff'))
  );

create policy institution_members_manage on public.institution_members
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  )
  with check (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

-- SUBSCRIPTIONS
create policy subscriptions_select on public.subscriptions
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

create policy subscriptions_super_admin_write on public.subscriptions
  for all to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

-- PAYMENTS (SaaS billing payments)
create policy payments_select on public.payments
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

create policy payments_insert on public.payments
  for insert to authenticated
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_institution_role(institution_id, array['institution_admin']))
      and status = 'pending'
      and verified_by is null
      and verified_at is null
    )
  );

create policy payments_super_admin_update on public.payments
  for update to authenticated
  using ((select private.is_super_admin()))
  with check ((select private.is_super_admin()));

-- INSTITUTION SETTINGS
create policy institution_settings_select on public.institution_settings
  for select to authenticated
  using ((select private.is_super_admin()) or (select private.is_institution_member(institution_id)));

create policy institution_settings_manage on public.institution_settings
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  )
  with check (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

-- ACADEMIC YEARS, CLASSES, SECTIONS, SUBJECTS, GRADING SCALES, EXAMINATIONS, EXAM_SUBJECTS
-- Read by active institution members; managed by institution_admin (or Super Admin)
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'academic_years',
    'classes',
    'sections',
    'subjects',
    'grading_scales',
    'examinations',
    'exam_subjects'
  ]
  loop
    execute format($p$
      create policy %I_select on public.%I
        for select to authenticated
        using ((select private.is_super_admin()) or (select private.is_institution_member(institution_id)));

      create policy %I_manage on public.%I
        for all to authenticated
        using (
          (select private.is_super_admin())
          or (
            (select private.has_institution_role(institution_id, array['institution_admin']))
            and (select private.has_valid_subscription(institution_id))
          )
        )
        with check (
          (select private.is_super_admin())
          or (
            (select private.has_institution_role(institution_id, array['institution_admin']))
            and (select private.has_valid_subscription(institution_id))
          )
        );
    $p$, tbl, tbl, tbl, tbl);
  end loop;
end $$;

-- GUARDIANS
create policy guardians_select on public.guardians
  for select to authenticated
  using (
    (select private.is_super_admin())
    or user_id = (select auth.uid())
    or (select private.has_institution_permission(institution_id, 'view_students'))
  );

create policy guardians_manage on public.guardians
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'edit_students'))
      and (select private.has_valid_subscription(institution_id))
    )
  )
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'add_students'))
      and (select private.has_valid_subscription(institution_id))
    )
  );

-- STUDENTS (Critical tenant isolation + teacher class scope + staff permission enforcement)
create policy students_select on public.students
  for select to authenticated
  using (
    (select private.is_super_admin())
    or user_id = (select auth.uid())
    or (select private.has_institution_permission(institution_id, 'view_students'))
    or (select private.is_teacher_assigned_to_class(institution_id, class_id))
  );

create policy students_insert on public.students
  for insert to authenticated
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'add_students'))
      and (select private.has_valid_subscription(institution_id))
    )
  );

create policy students_update on public.students
  for update to authenticated
  using (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'edit_students'))
      and (select private.has_valid_subscription(institution_id))
    )
  )
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'edit_students'))
      and (select private.has_valid_subscription(institution_id))
    )
  );

create policy students_delete on public.students
  for delete to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

-- TEACHERS, STAFF & TEACHER ASSIGNMENTS
create policy teachers_select on public.teachers
  for select to authenticated
  using ((select private.is_super_admin()) or (select private.is_institution_member(institution_id)));

create policy teachers_manage on public.teachers
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  )
  with check (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

create policy staff_select on public.staff
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'manage_staff'))
    or exists (
      select 1 from public.institution_members im
      where im.id = staff.member_id and im.user_id = (select auth.uid()) and im.is_active = true
    )
  );

create policy staff_manage on public.staff
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  )
  with check (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

create policy teacher_assignments_select on public.teacher_assignments
  for select to authenticated
  using ((select private.is_super_admin()) or (select private.is_institution_member(institution_id)));

create policy teacher_assignments_manage on public.teacher_assignments
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  )
  with check (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

-- MARKS (Teachers can insert/update ONLY their assigned exam_subjects and CANNOT approve; Admin approves)
create policy marks_select on public.marks
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
    or (select private.has_institution_permission(institution_id, 'generate_marksheets'))
    or (select private.is_teacher_assigned_to_exam_subject(institution_id, exam_subject_id))
  );

create policy marks_insert on public.marks
  for insert to authenticated
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_valid_subscription(institution_id))
      and (
        (select private.has_institution_role(institution_id, array['institution_admin']))
        or (
          (select private.is_teacher_assigned_to_exam_subject(institution_id, exam_subject_id))
          and status in ('draft', 'submitted')
          and approved_by is null
        )
      )
    )
  );

create policy marks_update on public.marks
  for update to authenticated
  using (
    (select private.is_super_admin())
    or (
      (select private.has_valid_subscription(institution_id))
      and (
        (select private.has_institution_role(institution_id, array['institution_admin']))
        or (
          (select private.is_teacher_assigned_to_exam_subject(institution_id, exam_subject_id))
          and status in ('draft', 'submitted')
        )
      )
    )
  )
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_valid_subscription(institution_id))
      and (
        (select private.has_institution_role(institution_id, array['institution_admin']))
        or (
          (select private.is_teacher_assigned_to_exam_subject(institution_id, exam_subject_id))
          and status in ('draft', 'submitted')
          and approved_by is null
        )
      )
    )
  );

create policy marks_delete on public.marks
  for delete to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

-- ATTENDANCE
create policy attendance_select on public.attendance
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'manage_attendance'))
    or (select private.has_institution_permission(institution_id, 'view_reports'))
    or (class_id is not null and (select private.is_teacher_assigned_to_class(institution_id, class_id)))
  );

create policy attendance_manage on public.attendance
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (
      (select private.has_valid_subscription(institution_id))
      and (
        (select private.has_institution_permission(institution_id, 'manage_attendance'))
        or (class_id is not null and (select private.is_teacher_assigned_to_class(institution_id, class_id)))
      )
    )
  )
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_valid_subscription(institution_id))
      and (
        (select private.has_institution_permission(institution_id, 'manage_attendance'))
        or (class_id is not null and (select private.is_teacher_assigned_to_class(institution_id, class_id)))
      )
    )
  );

-- FEE RECORDS
create policy fee_records_select on public.fee_records
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'manage_payments'))
    or (select private.has_institution_permission(institution_id, 'view_reports'))
  );

create policy fee_records_manage on public.fee_records
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'manage_payments'))
      and (select private.has_valid_subscription(institution_id))
    )
  )
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'manage_payments'))
      and (select private.has_valid_subscription(institution_id))
    )
  );

-- NOTICES
create policy notices_select on public.notices
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (
      (select private.is_institution_member(institution_id))
      and (is_published = true or (select private.has_institution_permission(institution_id, 'manage_notices')))
    )
  );

create policy notices_manage on public.notices
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'manage_notices'))
  )
  with check (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'manage_notices'))
  );

-- COMMUNICATION LOGS
create policy communication_logs_select on public.communication_logs
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'view_students'))
  );

create policy communication_logs_insert on public.communication_logs
  for insert to authenticated
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'view_students'))
      and sent_by = (select auth.uid())
    )
  );

-- CERTIFICATES
create policy certificates_select on public.certificates
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'generate_marksheets'))
  );

create policy certificates_manage on public.certificates
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'generate_marksheets'))
      and (select private.has_valid_subscription(institution_id))
    )
  )
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_institution_permission(institution_id, 'generate_marksheets'))
      and (select private.has_valid_subscription(institution_id))
    )
  );

-- AUDIT LOGS (append-only; Super Admin sees all, Institution Admin sees own institution)
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (
      institution_id is not null
      and (select private.has_institution_role(institution_id, array['institution_admin']))
    )
  );

create policy audit_logs_insert on public.audit_logs
  for insert to authenticated
  with check (
    actor_user_id = (select auth.uid())
    and (
      (select private.is_super_admin())
      or (
        is_super_admin_support_access = false
        and institution_id is not null
        and (select private.is_institution_member(institution_id))
      )
    )
  );

-- SUPPORT TICKETS
create policy support_tickets_select on public.support_tickets
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

create policy support_tickets_insert on public.support_tickets
  for insert to authenticated
  with check (
    (select private.is_super_admin())
    or (
      (select private.has_institution_role(institution_id, array['institution_admin']))
      and created_by = (select auth.uid())
    )
  );

create policy support_tickets_update on public.support_tickets
  for update to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  )
  with check (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );
