-- ============================================================================
-- Bpori.com (বই পড়ি) — Security Hardening (0010)
-- 1. Align private.has_institution_permission defaults with TS permissions.ts
-- 2. Guard public.institution_members against self-role/deactivation & invalid roles
-- ============================================================================

-- Keep in sync with ROLE_DEFAULT_PERMISSIONS in apps/web/src/lib/tenant/permissions.ts.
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
            'view_students',
            'add_students',
            'edit_students',
            'bulk_import',
            'manage_admissions',
            'manage_classes',
            'enter_marks',
            'view_results'
          )
          when im.role = 'teacher' then p_permission in (
            'view_students',
            'manage_attendance',
            'manage_assignments',
            'manage_exams',
            'enter_marks',
            'view_results',
            'generate_marksheets',
            'send_communications'
          )
          when im.role = 'staff' then p_permission in (
            'view_students',
            'add_students',
            'edit_students',
            'manage_admissions',
            'generate_marksheets',
            'manage_certificates',
            'send_communications',
            'manage_payments',
            'view_reports',
            'manage_notices'
          )
          when im.role in ('student', 'guardian') then p_permission in (
            'view_results'
          )
          else false
        end
      )
  );
$$;

-- Prevent non-super-admins from changing their own role, deactivating themselves,
-- or assigning roles outside ('institution_admin', 'data_entry', 'staff', 'teacher').
create or replace function private.guard_institution_member_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role')
     or (select auth.role()) = 'service_role'
     or (select private.is_super_admin()) then
    return new;
  end if;

  if new.role not in ('institution_admin', 'data_entry', 'staff', 'teacher') then
    raise exception 'Only super admins can assign role %', new.role;
  end if;

  if tg_op = 'UPDATE' then
    if old.user_id = (select auth.uid()) and new.role is distinct from old.role then
      raise exception 'Users cannot change their own role';
    end if;

    if old.user_id = (select auth.uid()) and old.is_active = true and new.is_active = false then
      raise exception 'Users cannot deactivate themselves';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_institution_members_guard on public.institution_members;
create trigger trg_institution_members_guard
  before insert or update on public.institution_members
  for each row execute function private.guard_institution_member_mutation();
