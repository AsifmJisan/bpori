-- ============================================================================
-- Bpori.com (বই পড়ি) — Account Approval, Self-Service School Creation &
-- Head Teacher / Super Admin Member Management (0006)
-- ============================================================================

-- 1. Add account approval columns to profiles
alter table public.profiles
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('pending', 'approved', 'rejected', 'suspended')),
  add column if not exists approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists approved_at timestamptz;

create index if not exists profiles_approval_status_idx on public.profiles (approval_status);

-- Protect approval_status & is_active from self-modification by non-Super-Admins
create or replace function public.protect_profile_approval_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role')
     and not (select private.is_super_admin()) then
    new.approval_status := old.approval_status;
    new.approved_by := old.approved_by;
    new.approved_at := old.approved_at;
    new.is_active := old.is_active;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_approval on public.profiles;
create trigger trg_profiles_protect_approval
  before update on public.profiles
  for each row execute function public.protect_profile_approval_fields();

-- New signups start as 'pending' until Super Admin approves them
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, approval_status)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'pending'
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case
          when public.profiles.full_name = '' then excluded.full_name
          else public.profiles.full_name
        end;
  return new;
end;
$$;

-- Allow Super Admin to delete non-admin profiles during cleanup
drop policy if exists profiles_delete_super_admin on public.profiles;
create policy profiles_delete_super_admin on public.profiles
  for delete to authenticated
  using ((select private.is_super_admin()) and id <> (select auth.uid()));

-- 2. Approved user creates their own school website & becomes its Head Teacher (institution_admin)
create or replace function public.create_my_institution(
  p_name text,
  p_slug text,
  p_institution_type text default 'school',
  p_phone text default '',
  p_email text default '',
  p_address text default '',
  p_tagline text default '',
  p_seed_sample_classes boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile record;
  v_clean_slug text;
  v_short text;
  v_code text;
  v_inst public.institutions%rowtype;
  v_plan_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select id, email, full_name, is_active, approval_status
  into v_profile
  from public.profiles
  where id = v_uid;

  if v_profile.id is null or not v_profile.is_active then
    raise exception 'Account is inactive';
  end if;

  if v_profile.approval_status <> 'approved' and not (select private.is_super_admin()) then
    raise exception 'Your account must be approved by the Bpori Super Admin before creating a school';
  end if;

  v_clean_slug := lower(regexp_replace(trim(p_slug), '[^a-zA-Z0-9]+', '-', 'g'));
  v_clean_slug := trim(both '-' from v_clean_slug);

  if v_clean_slug = '' or v_clean_slug in (
    'api', 'auth', 'auth-callback', 'dashboard', 'login',
    'register', 'reset-password', 'super-admin', 'admin', '_next'
  ) then
    raise exception 'Invalid or reserved school URL slug';
  end if;

  v_short := upper(left(regexp_replace(trim(p_name), '[^a-zA-Z0-9]', '', 'g'), 5));
  if v_short = '' then v_short := upper(left(v_clean_slug, 5)); end if;
  v_code := 'BPORI-' || v_short || '-' || floor(100 + random() * 899)::int::text;

  insert into public.institutions (
    slug, code, name, short_name, tagline, institution_type,
    contact_person, phone, email, address, website,
    established_year, current_session, hero_title, hero_subtitle,
    desired_plan_code, status, admission_open,
    approved_by, approved_at, created_by
  )
  values (
    v_clean_slug,
    v_code,
    trim(p_name),
    v_short,
    coalesce(nullif(trim(p_tagline), ''), 'Quality Education & Modern Campus Management'),
    coalesce(nullif(trim(p_institution_type), ''), 'school'),
    coalesce(nullif(trim(v_profile.full_name), ''), split_part(v_profile.email, '@', 1)),
    coalesce(nullif(trim(p_phone), ''), 'N/A'),
    coalesce(nullif(trim(p_email), ''), v_profile.email),
    coalesce(nullif(trim(p_address), ''), 'Bangladesh'),
    'https://bpori.com/' || v_clean_slug,
    extract(year from now())::int::text,
    extract(year from now())::int::text,
    trim(p_name),
    coalesce(nullif(trim(p_tagline), ''), trim(p_name) || ' — Official Academic Portal'),
    'basic',
    'active',
    true,
    v_uid,
    timezone('utc', now()),
    v_uid
  )
  returning * into v_inst;

  -- Make creator the Head Teacher / Institution Admin
  insert into public.institution_members (institution_id, user_id, role, is_active, invited_by)
  values (v_inst.id, v_uid, 'institution_admin', true, v_uid)
  on conflict (institution_id, user_id) do update
    set role = 'institution_admin', is_active = true;

  -- Provision settings, academic year, grading scale & starter classes
  perform public.provision_institution_defaults(v_inst.id, p_seed_sample_classes);

  select id into v_plan_id from public.subscription_plans where code = 'basic' limit 1;
  if v_plan_id is not null then
    insert into public.subscriptions (institution_id, plan_id, status, expires_at)
    values (v_inst.id, v_plan_id, 'trial', timezone('utc', now()) + interval '30 days');
  end if;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (v_inst.id, v_uid, 'institution_admin', 'create_my_institution', 'institutions', v_inst.id::text, jsonb_build_object('slug', v_clean_slug));

  return to_jsonb(v_inst);
end;
$$;

revoke all on function public.create_my_institution(text, text, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.create_my_institution(text, text, text, text, text, text, text, boolean) to authenticated;

-- 3. Assign / Re-assign a registered user as Teacher, Staff, or Institution Admin by email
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

  if p_role not in ('institution_admin', 'staff', 'teacher') then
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

-- 4. Fire / remove a member from an institution (by Super Admin or Head Teacher)
create or replace function public.fire_institution_member(
  p_institution_id uuid,
  p_user_id uuid,
  p_hard_delete boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_super boolean := (select private.is_super_admin());
  v_member_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  if not v_is_super and not (select private.has_institution_role(p_institution_id, array['institution_admin'])) then
    raise exception 'Only Super Admin or Head Teacher can remove members';
  end if;

  if not v_is_super and p_user_id = v_caller then
    raise exception 'Head Teacher cannot remove themselves';
  end if;

  select id into v_member_id
  from public.institution_members
  where institution_id = p_institution_id and user_id = p_user_id;

  if v_member_id is null then
    return;
  end if;

  if p_hard_delete then
    delete from public.teachers where institution_id = p_institution_id and member_id = v_member_id;
    delete from public.staff where institution_id = p_institution_id and member_id = v_member_id;
    delete from public.institution_members where id = v_member_id;
  else
    update public.teachers set status = 'inactive' where institution_id = p_institution_id and member_id = v_member_id;
    update public.staff set status = 'inactive' where institution_id = p_institution_id and member_id = v_member_id;
    update public.institution_members set is_active = false where id = v_member_id;
  end if;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    p_institution_id,
    v_caller,
    case when v_is_super then 'super_admin' else 'institution_admin' end,
    case when p_hard_delete then 'delete_member' else 'fire_member' end,
    'institution_members',
    v_member_id::text,
    jsonb_build_object('target_user_id', p_user_id)
  );
end;
$$;

revoke all on function public.fire_institution_member(uuid, uuid, boolean) from public, anon;
grant execute on function public.fire_institution_member(uuid, uuid, boolean) to authenticated;

-- 5. List institution members with profile name/email (Super Admin or Head Teacher)
create or replace function public.list_institution_members(p_institution_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if not (select private.is_super_admin())
     and not (select private.has_institution_role(p_institution_id, array['institution_admin'])) then
    raise exception 'Not authorized';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'member_id', im.id,
    'user_id', im.user_id,
    'role', im.role,
    'is_active', im.is_active,
    'created_at', im.created_at,
    'email', p.email,
    'full_name', p.full_name,
    'approval_status', p.approval_status
  ) order by im.is_active desc, im.created_at desc), '[]'::jsonb)
  into v_rows
  from public.institution_members im
  join public.profiles p on p.id = im.user_id
  where im.institution_id = p_institution_id;

  return v_rows;
end;
$$;

revoke all on function public.list_institution_members(uuid) from public, anon;
grant execute on function public.list_institution_members(uuid) to authenticated;
