-- ============================================================================
-- Bpori.com (বই পড়ি) — Core Features: Data Entry Role, Role-Based Defaults,
-- Academic Groups, Certificates & Communication Permissions (0009)
-- ============================================================================

-- 1. Allow 'data_entry' role in institution_members
do $$
declare
  v_conname text;
begin
  select c.conname into v_conname
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'institution_members'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%institution_admin%';
  if v_conname is not null then
    execute format('alter table public.institution_members drop constraint %I', v_conname);
  end if;
end $$;

alter table public.institution_members
  add constraint institution_members_role_check
  check (role in ('institution_admin', 'data_entry', 'staff', 'teacher', 'student', 'guardian'));

-- 2. Add academic_groups to institution_settings
alter table public.institution_settings
  add column if not exists academic_groups jsonb not null default '["General","Science","Commerce","Humanities"]'::jsonb;

-- 3. Update private.has_institution_permission with role-based defaults + explicit overrides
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
        or case
          when im.permissions ? p_permission then coalesce((im.permissions ->> p_permission)::boolean, false)
          when im.role = 'data_entry' then p_permission in (
            'view_students', 'add_students', 'edit_students', 'bulk_import', 'enter_marks'
          )
          when im.role = 'teacher' then p_permission in (
            'view_students', 'manage_attendance', 'enter_marks', 'view_results',
            'generate_marksheets', 'send_communications'
          )
          when im.role = 'staff' then p_permission in (
            'view_students', 'add_students', 'edit_students', 'manage_payments',
            'view_reports', 'generate_marksheets', 'manage_notices', 'send_communications'
          )
          else false
        end
      )
  );
$$;

-- 4. Allow data_entry / teachers with enter_marks permission to insert/update marks
drop policy if exists marks_manage_staff on public.marks;
create policy marks_manage_staff on public.marks
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
    or (select private.has_institution_permission(institution_id, 'enter_marks'))
  )
  with check (
    (select private.is_super_admin())
    or (select private.has_institution_role(institution_id, array['institution_admin']))
    or (select private.has_institution_permission(institution_id, 'enter_marks'))
  );

-- 5. Update communication_logs RLS to check send_communications permission
drop policy if exists communication_logs_select on public.communication_logs;
create policy communication_logs_select on public.communication_logs
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'send_communications'))
    or (select private.has_institution_permission(institution_id, 'view_students'))
  );

drop policy if exists communication_logs_insert on public.communication_logs;
create policy communication_logs_insert on public.communication_logs
  for insert to authenticated
  with check (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'send_communications'))
  );

-- 6. Update assign_institution_member_by_email to support 'data_entry'
create or replace function public.assign_institution_member_by_email(
  p_institution_id uuid,
  p_email text,
  p_role text default 'teacher',
  p_designation text default 'Assistant Teacher',
  p_subject text default 'General',
  p_phone text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_super boolean := (select private.is_super_admin());
  v_target public.profiles%rowtype;
  v_member_id uuid;
  v_emp_code text;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  if not v_is_super and not (select private.has_institution_role(p_institution_id, array['institution_admin'])) then
    raise exception 'Only Super Admin or Head Teacher can assign institution members';
  end if;

  if p_role not in ('institution_admin', 'data_entry', 'staff', 'teacher') then
    raise exception 'Invalid role: %', p_role;
  end if;

  select * into v_target
  from public.profiles
  where lower(email) = lower(trim(p_email))
  limit 1;

  if v_target.id is null then
    raise exception 'No user account found for email %', p_email;
  end if;

  if not v_target.is_active then
    raise exception 'User account % is inactive', p_email;
  end if;

  insert into public.institution_members (institution_id, user_id, role, is_active, invited_by)
  values (p_institution_id, v_target.id, p_role, true, v_caller)
  on conflict (institution_id, user_id) do update
    set role = excluded.role,
        is_active = true,
        invited_by = excluded.invited_by
  returning id into v_member_id;

  if p_role = 'teacher' then
    v_emp_code := 'TCH-' || floor(100 + random() * 899)::int::text;
    if exists (select 1 from public.teachers where institution_id = p_institution_id and member_id = v_member_id) then
      update public.teachers
      set status = 'active',
          designation = coalesce(nullif(trim(p_designation), ''), designation),
          primary_subject = coalesce(nullif(trim(p_subject), ''), primary_subject)
      where institution_id = p_institution_id and member_id = v_member_id;
    else
      insert into public.teachers (
        institution_id, member_id, employee_code, full_name, designation,
        primary_subject, phone, email, status
      )
      values (
        p_institution_id,
        v_member_id,
        v_emp_code,
        coalesce(nullif(trim(v_target.full_name), ''), split_part(v_target.email, '@', 1)),
        coalesce(nullif(trim(p_designation), ''), 'Assistant Teacher'),
        coalesce(nullif(trim(p_subject), ''), 'General'),
        coalesce(nullif(trim(p_phone), ''), nullif(trim(v_target.phone), ''), 'N/A'),
        v_target.email,
        'active'
      );
    end if;
  end if;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    p_institution_id,
    v_caller,
    case when v_is_super then 'super_admin' else 'institution_admin' end,
    'assign_member',
    'institution_members',
    v_member_id::text,
    jsonb_build_object('email', v_target.email, 'role', p_role)
  );

  return jsonb_build_object(
    'member_id', v_member_id,
    'user_id', v_target.id,
    'email', v_target.email,
    'full_name', v_target.full_name,
    'role', p_role,
    'is_active', true
  );
end;
$$;

revoke all on function public.assign_institution_member_by_email(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.assign_institution_member_by_email(uuid, text, text, text, text, text) to authenticated;
