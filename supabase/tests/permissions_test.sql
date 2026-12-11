-- ============================================================================
-- Bpori.com — Permissions & Institution Member Guard Test Suite
-- Runs inside a rolled-back transaction (BEGIN ... ROLLBACK) so no test data persists.
-- Verifies (after migration 202612100010_security_hardening.sql):
--   1. Teacher default permissions match ROLE_DEFAULT_PERMISSIONS (enter_marks,
--      manage_assignments, manage_exams = true; manage_payments, manage_staff = false)
--      and teacher can insert marks.
--   2. Staff cannot enter marks (has_institution_permission = false, INSERT blocked).
--   3. Institution admin cannot change their own role, deactivate themselves, or
--      assign roles outside ('institution_admin', 'data_entry', 'staff', 'teacher').
-- ============================================================================

begin;

do $$
declare
  v_admin       uuid := '00000000-0000-0000-0000-000000000101';
  v_teacher     uuid := '00000000-0000-0000-0000-000000000102';
  v_staff       uuid := '00000000-0000-0000-0000-000000000103';
  v_other       uuid := '00000000-0000-0000-0000-000000000104';
  v_pending     uuid := '00000000-0000-0000-0000-000000000105';
  v_inst        uuid := '11111111-1111-1111-1111-111111111101';
  v_class       uuid := '33333333-3333-3333-3333-333333333101';
  v_subject     uuid := '44444444-4444-4444-4444-444444444101';
  v_exam        uuid := '55555555-5555-5555-5555-555555555101';
  v_exam_subj   uuid := '66666666-6666-6666-6666-666666666101';
  v_student     uuid := '77777777-7777-7777-7777-777777777101';
  v_count       integer;
  v_prof        public.profiles%rowtype;
  v_failed      boolean := false;
begin
  -- Seed auth.users fixtures
  insert into auth.users (id, email) values
    (v_admin, 'perm-admin@bpori.com'),
    (v_teacher, 'perm-teacher@bpori.com'),
    (v_staff, 'perm-staff@bpori.com'),
    (v_other, 'perm-other@bpori.com'),
    (v_pending, 'perm-pending@bpori.com')
  on conflict (id) do nothing;

  insert into public.profiles (id, email, full_name, approval_status, is_active)
  values (v_pending, 'perm-pending@bpori.com', 'Pending User', 'pending', false)
  on conflict (id) do update
    set approval_status = 'pending',
        is_active = false,
        approved_by = null;

  insert into public.institutions (id, slug, code, name, contact_person, phone, email, address, status)
  values (v_inst, 'perm-test-inst', 'PERM-1', 'Perm Test School', 'Admin', '01700000000', 'perm@bpori.com', 'Dhaka', 'active');

  insert into public.institution_members (institution_id, user_id, role, permissions, is_active)
  values
    (v_inst, v_admin, 'institution_admin', '{}'::jsonb, true),
    (v_inst, v_teacher, 'teacher', '{}'::jsonb, true),
    (v_inst, v_staff, 'staff', '{}'::jsonb, true);

  insert into public.classes (id, institution_id, name)
  values (v_class, v_inst, 'Class 10');

  insert into public.subjects (id, institution_id, class_id, name)
  values (v_subject, v_inst, v_class, 'Mathematics');

  insert into public.examinations (id, institution_id, class_id, name, exam_type)
  values (v_exam, v_inst, v_class, 'Half Yearly 2026', 'half_yearly');

  insert into public.exam_subjects (id, institution_id, examination_id, subject_id, full_marks, pass_marks)
  values (v_exam_subj, v_inst, v_exam, v_subject, 100, 33);

  insert into public.students (id, institution_id, student_code, full_name, class_id, roll_number)
  values (v_student, v_inst, 'PERM-STU-01', 'Test Student', v_class, '1');

  -- TEST 1: Teacher default permissions & ability to enter marks
  reset role;
  perform set_config('request.jwt.claim.sub', v_teacher::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_teacher, 'role', 'authenticated')::text, true);

  if not (select private.has_institution_permission(v_inst, 'enter_marks')) then
    raise exception 'FAIL TEST 1a: Teacher should have enter_marks by default';
  end if;
  if not (select private.has_institution_permission(v_inst, 'manage_assignments')) then
    raise exception 'FAIL TEST 1b: Teacher should have manage_assignments by default';
  end if;
  if not (select private.has_institution_permission(v_inst, 'manage_exams')) then
    raise exception 'FAIL TEST 1c: Teacher should have manage_exams by default';
  end if;
  if (select private.has_institution_permission(v_inst, 'manage_payments')) then
    raise exception 'FAIL TEST 1d: Teacher must NOT have manage_payments by default';
  end if;
  if (select private.has_institution_permission(v_inst, 'manage_staff')) then
    raise exception 'FAIL TEST 1e: Teacher must NOT have manage_staff by default';
  end if;

  set local role authenticated;
  insert into public.marks (institution_id, examination_id, exam_subject_id, student_id, marks_obtained)
  values (v_inst, v_exam, v_exam_subj, v_student, 85);

  -- TEST 2: Staff cannot enter marks
  reset role;
  perform set_config('request.jwt.claim.sub', v_staff::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff, 'role', 'authenticated')::text, true);

  if (select private.has_institution_permission(v_inst, 'enter_marks')) then
    raise exception 'FAIL TEST 2a: Staff must NOT have enter_marks by default';
  end if;
  if not (select private.has_institution_permission(v_inst, 'manage_payments')) then
    raise exception 'FAIL TEST 2b: Staff should have manage_payments by default';
  end if;

  set local role authenticated;
  begin
    insert into public.marks (institution_id, examination_id, exam_subject_id, student_id, marks_obtained)
    values (v_inst, v_exam, v_exam_subj, v_student, 90)
    on conflict (institution_id, exam_subject_id, student_id)
    do update set marks_obtained = 90;
    v_failed := false;
  exception when insufficient_privilege then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 2c: Staff was able to insert/update marks!';
  end if;

  -- TEST 3: Institution admin cannot change own role, deactivate self, or assign non-staff roles
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  begin
    update public.institution_members
    set role = 'staff'
    where institution_id = v_inst and user_id = v_admin;
    v_failed := false;
  exception when raise_exception then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 3a: institution_admin was able to change their own role!';
  end if;

  begin
    update public.institution_members
    set is_active = false
    where institution_id = v_inst and user_id = v_admin;
    v_failed := false;
  exception when raise_exception then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 3b: institution_admin was able to deactivate themselves!';
  end if;

  begin
    insert into public.institution_members (institution_id, user_id, role)
    values (v_inst, v_other, 'student');
    v_failed := false;
  exception when raise_exception then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 3c: institution_admin was able to assign disallowed role student!';
  end if;

  begin
    update public.institution_members
    set role = 'super_admin'
    where institution_id = v_inst and user_id = v_admin;
    v_failed := false;
  exception when raise_exception then
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 3d: institution_admin was able to set role super_admin!';
  end if;

  -- TEST 4: Pending user cannot set own profiles.approval_status / is_active / approved_by
  perform set_config('request.jwt.claim.sub', v_pending::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_pending, 'role', 'authenticated')::text, true);

  update public.profiles
  set approval_status = 'approved',
      is_active = true,
      approved_by = v_pending
  where id = v_pending;

  select * into v_prof from public.profiles where id = v_pending;
  if v_prof.approval_status <> 'pending' or v_prof.is_active <> false or v_prof.approved_by is not null then
    raise exception 'FAIL TEST 4: Pending user modified own approval fields (status=%, active=%, approved_by=%)',
      v_prof.approval_status, v_prof.is_active, v_prof.approved_by;
  end if;

  -- TEST 5: Teacher cannot update institution_members at all
  perform set_config('request.jwt.claim.sub', v_teacher::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_teacher, 'role', 'authenticated')::text, true);

  update public.institution_members
  set role = 'institution_admin'
  where institution_id = v_inst and user_id = v_teacher;
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'FAIL TEST 5: Teacher updated % institution_members rows!', v_count;
  end if;

  reset role;
  raise notice 'ALL PERMISSIONS AND MEMBER GUARD TESTS PASSED!';
end $$;

rollback;
