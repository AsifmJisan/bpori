-- ============================================================================
-- Bpori.com — End-to-End 6-Step Multi-Tenant Lifecycle Verification
-- Tests:
--   1. New account signup -> starts as 'pending' and cannot create a school
--   2. Super Admin approves account -> status becomes 'approved'
--   3. Approved account creates a brand-new school (/test-saas-academy) & becomes Head Teacher
--   4. Second account created & assigned as teacher by Super Admin, then fired
--   5. Head Teacher re-assigns the fired teacher back to the school
--   6. Clean up (delete teacher, school, and head teacher) — wrapped in ROLLBACK
-- ============================================================================

begin;

do $$
declare
  v_super_admin  uuid := '00000000-0000-0000-0000-000000000091';
  v_head_teacher uuid := '00000000-0000-0000-0000-000000000092';
  v_teacher      uuid := '00000000-0000-0000-0000-000000000093';
  v_inst_json    jsonb;
  v_inst_id      uuid;
  v_status       text;
  v_active       boolean;
  v_blocked      boolean := false;
begin
  -- Seed Super Admin fixture
  insert into auth.users (id, email, raw_user_meta_data)
  values (v_super_admin, 'e2e-owner@bpori.com', '{"full_name":"E2E Owner"}'::jsonb)
  on conflict (id) do nothing;

  insert into public.profiles (id, email, full_name, approval_status)
  values (v_super_admin, 'e2e-owner@bpori.com', 'E2E Owner', 'approved')
  on conflict (id) do update set approval_status = 'approved';

  insert into public.platform_admins (user_id, is_active, notes)
  values (v_super_admin, true, 'E2E Test Owner')
  on conflict (user_id) do update set is_active = true;

  -- STEP 1: Create Head Teacher account (starts pending via handle_new_auth_user)
  insert into auth.users (id, email, raw_user_meta_data)
  values (v_head_teacher, 'e2e-head@bpori.com', '{"full_name":"Head Teacher Test"}'::jsonb);

  select approval_status into v_status from public.profiles where id = v_head_teacher;
  if v_status <> 'pending' then
    raise exception 'FAIL STEP 1: expected pending profile, got %', v_status;
  end if;

  -- Verify pending user CANNOT create a school yet
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_head_teacher::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_head_teacher, 'role', 'authenticated')::text, true);

  begin
    perform public.create_my_institution('Blocked School', 'blocked-school');
    v_blocked := false;
  exception when others then
    v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL STEP 1b: pending user was able to create a school!';
  end if;

  -- STEP 2: Super Admin approves Head Teacher account
  perform set_config('request.jwt.claim.sub', v_super_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super_admin, 'role', 'authenticated')::text, true);

  update public.profiles
  set approval_status = 'approved', is_active = true, approved_by = v_super_admin, approved_at = now()
  where id = v_head_teacher;

  -- STEP 3: Approved account creates its own school under bpori.com/test-saas-academy
  perform set_config('request.jwt.claim.sub', v_head_teacher::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_head_teacher, 'role', 'authenticated')::text, true);

  v_inst_json := public.create_my_institution(
    'Test SaaS Academy',
    'test-saas-academy',
    'school',
    '01700000001',
    'e2e-head@bpori.com',
    'Dhaka',
    'Modern SaaS School',
    true
  );
  v_inst_id := (v_inst_json ->> 'id')::uuid;

  if not exists (
    select 1 from public.institution_members
    where institution_id = v_inst_id and user_id = v_head_teacher and role = 'institution_admin' and is_active = true
  ) then
    raise exception 'FAIL STEP 3: creator was not made institution_admin';
  end if;

  -- STEP 4: Create Teacher account, Super Admin assigns as teacher, then fires him
  reset role;
  insert into auth.users (id, email, raw_user_meta_data)
  values (v_teacher, 'e2e-teacher@bpori.com', '{"full_name":"Teacher Test"}'::jsonb);

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_super_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super_admin, 'role', 'authenticated')::text, true);

  update public.profiles set approval_status = 'approved', is_active = true where id = v_teacher;

  perform public.assign_institution_member_by_email(
    v_inst_id, 'e2e-teacher@bpori.com', 'teacher', 'Senior Teacher', 'Mathematics'
  );

  select is_active into v_active from public.institution_members
  where institution_id = v_inst_id and user_id = v_teacher;
  if not coalesce(v_active, false) then
    raise exception 'FAIL STEP 4a: teacher not active after Super Admin assignment';
  end if;

  perform public.fire_institution_member(v_inst_id, v_teacher, false);

  select is_active into v_active from public.institution_members
  where institution_id = v_inst_id and user_id = v_teacher;
  if v_active then
    raise exception 'FAIL STEP 4b: teacher still active after firing';
  end if;

  -- STEP 5: Head Teacher re-assigns the fired teacher
  perform set_config('request.jwt.claim.sub', v_head_teacher::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_head_teacher, 'role', 'authenticated')::text, true);

  perform public.assign_institution_member_by_email(
    v_inst_id, 'e2e-teacher@bpori.com', 'teacher', 'Senior Teacher', 'Mathematics'
  );

  select is_active into v_active from public.institution_members
  where institution_id = v_inst_id and user_id = v_teacher;
  if not coalesce(v_active, false) then
    raise exception 'FAIL STEP 5: teacher not active after Head Teacher re-assignment';
  end if;

  -- STEP 6: Clean up (delete teacher membership, school, teacher user, head teacher user)
  perform set_config('request.jwt.claim.sub', v_super_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super_admin, 'role', 'authenticated')::text, true);

  perform public.fire_institution_member(v_inst_id, v_teacher, true);
  delete from public.institutions where id = v_inst_id;
  delete from public.profiles where id in (v_teacher, v_head_teacher);

  reset role;
  delete from auth.users where id in (v_teacher, v_head_teacher, v_super_admin);

  raise notice 'ALL 6 E2E WORKFLOW STEPS PASSED & CLEANED UP!';
end $$;

rollback;
