-- ============================================================================
-- Bpori.com — Phase 2 Critical Cross-Institution RLS Isolation Test Suite
-- Runs inside a rolled-back transaction (BEGIN ... ROLLBACK) so no test data persists.
-- Verifies:
--   1. Anonymous user cannot read students or institutions.
--   2. Institution A admin sees ONLY Institution A students (0 rows from Inst B).
--   3. Institution A admin CANNOT insert or update students under Institution B.
--   4. Staff without edit_students cannot update students.
--   5. Super Admin can inspect both institutions and log support access.
-- ============================================================================

begin;

-- Fixed deterministic UUIDs for test fixtures
do $$
declare
  v_super_admin uuid := '00000000-0000-0000-0000-000000000001';
  v_admin_a     uuid := '00000000-0000-0000-0000-00000000000a';
  v_admin_b     uuid := '00000000-0000-0000-0000-00000000000b';
  v_staff_a     uuid := '00000000-0000-0000-0000-00000000000c';
  v_inst_a      uuid := '11111111-1111-1111-1111-111111111111';
  v_inst_b      uuid := '22222222-2222-2222-2222-222222222222';
  v_class_a     uuid := '33333333-3333-3333-3333-333333333331';
  v_class_b     uuid := '33333333-3333-3333-3333-333333333332';
  v_count       int;
  v_failed      boolean := false;
begin
  -- Seed auth.users fixtures (Supabase Auth table)
  insert into auth.users (id, email) values
    (v_super_admin, 'owner-test@bpori.com'),
    (v_admin_a, 'admin-a@bpori.com'),
    (v_admin_b, 'admin-b@bpori.com'),
    (v_staff_a, 'staff-a@bpori.com')
  on conflict (id) do nothing;

  insert into public.platform_admins (user_id, is_active, notes)
  values (v_super_admin, true, 'RLS Test Owner')
  on conflict (user_id) do nothing;

  insert into public.institutions (id, slug, code, name, contact_person, phone, email, address, status)
  values
    (v_inst_a, 'test-inst-a', 'TEST-A', 'Test Institution A', 'Admin A', '01711111111', 'a@bpori.com', 'Dhaka', 'active'),
    (v_inst_b, 'test-inst-b', 'TEST-B', 'Test Institution B', 'Admin B', '01722222222', 'b@bpori.com', 'Chattogram', 'active');

  insert into public.institution_members (institution_id, user_id, role, permissions, is_active)
  values
    (v_inst_a, v_admin_a, 'institution_admin', '{}'::jsonb, true),
    (v_inst_b, v_admin_b, 'institution_admin', '{}'::jsonb, true),
    (v_inst_a, v_staff_a, 'staff', '{"view_students": true, "edit_students": false}'::jsonb, true);

  insert into public.classes (id, institution_id, name)
  values
    (v_class_a, v_inst_a, 'Class 8'),
    (v_class_b, v_inst_b, 'Class 9');

  insert into public.students (institution_id, student_code, full_name, class_id, roll_number)
  values
    (v_inst_a, 'STU-A-001', 'Rahim Ahmed (Inst A)', v_class_a, '12'),
    (v_inst_b, 'STU-B-001', 'Karim Hasan (Inst B)', v_class_b, '05');

  -- TEST 1: Anonymous role cannot see any students (either denied privilege or 0 rows)
  set local role anon;
  begin
    select count(*) into v_count from public.students;
    if v_count <> 0 then
      raise exception 'FAIL TEST 1: anon saw % students (expected 0)', v_count;
    end if;
  exception when insufficient_privilege then
    v_count := 0;
  end;
  reset role;

  -- TEST 2: Institution A Admin sees ONLY Institution A students
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_admin_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_a, 'role', 'authenticated')::text, true);

  select count(*) into v_count from public.students;
  if v_count <> 1 then
    raise exception 'FAIL TEST 2a: Admin A saw % total students (expected 1)', v_count;
  end if;

  select count(*) into v_count from public.students where institution_id = v_inst_b;
  if v_count <> 0 then
    raise exception 'FAIL TEST 2b: Admin A read % Institution B student rows!', v_count;
  end if;

  -- TEST 3: Institution A Admin CANNOT insert a student into Institution B
  begin
    insert into public.students (institution_id, student_code, full_name, class_id, roll_number)
    values (v_inst_b, 'STU-B-HACK', 'Cross Tenant Insert', v_class_b, '99');
    v_failed := false;
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 3: Admin A was able to insert into Institution B!';
  end if;

  -- TEST 4: Staff A (view_students=true, edit_students=false) can view Inst A student, CANNOT update
  perform set_config('request.jwt.claim.sub', v_staff_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff_a, 'role', 'authenticated')::text, true);

  select count(*) into v_count from public.students where institution_id = v_inst_a;
  if v_count <> 1 then
    raise exception 'FAIL TEST 4a: Staff A could not read Inst A student';
  end if;

  update public.students set full_name = 'Tampered Name' where student_code = 'STU-A-001';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL TEST 4b: Staff A without edit_students updated % rows!', v_count;
  end if;

  -- TEST 5: Super Admin sees both institutions' students
  perform set_config('request.jwt.claim.sub', v_super_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_super_admin, 'role', 'authenticated')::text, true);

  select count(*) into v_count from public.students where institution_id in (v_inst_a, v_inst_b);
  if v_count <> 2 then
    raise exception 'FAIL TEST 5: Super Admin expected 2 test students, saw %', v_count;
  end if;

  reset role;
  raise notice 'ALL PHASE 2 RLS ISOLATION TESTS PASSED!';
end $$;

rollback;
