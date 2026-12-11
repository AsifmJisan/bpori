-- ============================================================================
-- Bpori.com — Phase 2 Transactional Business RPC Test Suite
-- Runs inside a rolled-back transaction (BEGIN ... ROLLBACK) so no test data persists.
-- Verifies (after migration 202612100011_business_rpcs.sql):
--   1. Payment allocated across 3 invoices; failure rolls everything back.
--   2. Two sequential payments get different receipt numbers.
--   3. Double monthly billing is blocked.
--   4. Staff without manage_payments is denied.
--   5. Cross-institution student id is rejected.
--   6. Expired subscription blocks writes.
--   7. Marks above max are rejected.
--   8. Enrolling the same admission twice is rejected.
--   9. Bulk import dry-run reports errors and inserts nothing.
--  10. Teacher cannot save marks for an unassigned class.
-- ============================================================================

begin;

do $$
declare
  v_admin_a      uuid := '00000000-0000-0000-0000-000000000201';
  v_staff_a      uuid := '00000000-0000-0000-0000-000000000202';
  v_teacher_a    uuid := '00000000-0000-0000-0000-000000000203';
  v_admin_b      uuid := '00000000-0000-0000-0000-000000000204';
  v_inst_a       uuid := '11111111-1111-1111-1111-111111111201';
  v_inst_b       uuid := '11111111-1111-1111-1111-111111111202';
  v_plan_id      uuid := '22222222-2222-2222-2222-222222222201';
  v_class_a1     uuid := '33333333-3333-3333-3333-333333333201';
  v_class_a2     uuid := '33333333-3333-3333-3333-333333333202';
  v_class_b      uuid := '33333333-3333-3333-3333-333333333203';
  v_subj_a1      uuid := '44444444-4444-4444-4444-444444444201';
  v_subj_a2      uuid := '44444444-4444-4444-4444-444444444202';
  v_exam_a1      uuid := '55555555-5555-5555-5555-555555555201';
  v_exam_a2      uuid := '55555555-5555-5555-5555-555555555202';
  v_stu_a        uuid := '66666666-6666-6666-6666-666666666201';
  v_stu_b        uuid := '66666666-6666-6666-6666-666666666202';
  v_stu_a2       uuid := '66666666-6666-6666-6666-666666666203';
  v_staff_add    uuid := '00000000-0000-0000-0000-000000000205';
  v_adm_a        uuid := '77777777-7777-7777-7777-777777777201';
  v_teacher_row  uuid := '88888888-8888-8888-8888-888888888201';
  v_member_tch   uuid;
  v_inv1         uuid := '99999999-9999-9999-9999-999999999201';
  v_inv2         uuid := '99999999-9999-9999-9999-999999999202';
  v_inv3         uuid := '99999999-9999-9999-9999-999999999203';
  v_res1         jsonb;
  v_res2         jsonb;
  v_r1           text;
  v_r2           text;
  v_paid1        numeric;
  v_paid2        numeric;
  v_paid3        numeric;
  v_count        integer;
  v_att_status   text;
  v_failed       boolean := false;
begin
  -- Seed fixtures as postgres
  insert into auth.users (id, email) values
    (v_admin_a, 'rpc-admin-a@bpori.com'),
    (v_staff_a, 'rpc-staff-a@bpori.com'),
    (v_teacher_a, 'rpc-teacher-a@bpori.com'),
    (v_admin_b, 'rpc-admin-b@bpori.com'),
    (v_staff_add, 'rpc-staff-add@bpori.com')
  on conflict (id) do nothing;

  insert into public.subscription_plans (id, code, name, price_bdt, duration_days, student_limit, staff_limit)
  values (v_plan_id, 'rpc-test-plan', 'RPC Test Plan', 1000, 30, 500, 50)
  on conflict (id) do nothing;

  insert into public.institutions (id, slug, code, short_name, name, contact_person, phone, email, address, status)
  values
    (v_inst_a, 'rpc-inst-a', 'RPCA', 'RPCA', 'RPC School A', 'Admin A', '01710000001', 'a@rpc.bpori.com', 'Dhaka', 'active'),
    (v_inst_b, 'rpc-inst-b', 'RPCB', 'RPCB', 'RPC School B', 'Admin B', '01710000002', 'b@rpc.bpori.com', 'Dhaka', 'active');

  insert into public.subscriptions (institution_id, plan_id, status, expires_at)
  values
    (v_inst_a, v_plan_id, 'active', timezone('utc', now()) + interval '30 days'),
    (v_inst_b, v_plan_id, 'expired', timezone('utc', now()) - interval '1 day');

  insert into public.institution_members (institution_id, user_id, role, permissions, is_active)
  values
    (v_inst_a, v_admin_a, 'institution_admin', '{}'::jsonb, true),
    (v_inst_a, v_staff_a, 'staff', '{"manage_payments": false, "bulk_import": false, "add_students": false}'::jsonb, true),
    (v_inst_a, v_staff_add, 'staff', '{"bulk_import": false, "add_students": true}'::jsonb, true),
    (v_inst_b, v_admin_b, 'institution_admin', '{}'::jsonb, true);

  insert into public.institution_members (institution_id, user_id, role, permissions, is_active)
  values (v_inst_a, v_teacher_a, 'teacher', '{}'::jsonb, true)
  returning id into v_member_tch;

  insert into public.classes (id, institution_id, name, monthly_fee)
  values
    (v_class_a1, v_inst_a, 'Class 6', 1500),
    (v_class_a2, v_inst_a, 'Class 7', 1600),
    (v_class_b, v_inst_b, 'Class 8', 1700);

  insert into public.subjects (id, institution_id, class_id, name, max_marks, pass_marks, practical_marks)
  values
    (v_subj_a1, v_inst_a, v_class_a1, 'Bangla', 100, 33, 0),
    (v_subj_a2, v_inst_a, v_class_a2, 'English', 100, 33, 0);

  insert into public.teachers (id, institution_id, member_id, employee_code, full_name, designation, primary_subject, phone)
  values (v_teacher_row, v_inst_a, v_member_tch, 'TCH-RPC-1', 'Teacher A', 'Lecturer', 'Bangla', '01700000000');

  insert into public.teacher_assignments (institution_id, teacher_id, class_id, subject_id)
  values (v_inst_a, v_teacher_row, v_class_a1, v_subj_a1);

  insert into public.examinations (id, institution_id, class_id, name, exam_type)
  values
    (v_exam_a1, v_inst_a, v_class_a1, 'Midterm A1', 'half_yearly'),
    (v_exam_a2, v_inst_a, v_class_a2, 'Midterm A2', 'half_yearly');

  insert into public.students (id, institution_id, student_code, full_name, class_id, roll_number, status)
  values
    (v_stu_a, v_inst_a, 'RPCA-001', 'Student A', v_class_a1, '1', 'active'),
    (v_stu_a2, v_inst_a, 'RPCA-002', 'Student A2', v_class_a2, '1', 'active'),
    (v_stu_b, v_inst_b, 'RPCB-001', 'Student B', v_class_b, '1', 'active');

  insert into public.fee_records (id, institution_id, student_id, title, category, billing_month, amount, paid_amount, status, created_at)
  values
    (v_inv1, v_inst_a, v_stu_a, 'Jan Fee', 'admission', '2026-01', 500, 0, 'unpaid', timezone('utc', now()) - interval '3 days'),
    (v_inv2, v_inst_a, v_stu_a, 'Feb Fee', 'exam', '2026-02', 500, 0, 'unpaid', timezone('utc', now()) - interval '2 days'),
    (v_inv3, v_inst_a, v_stu_a, 'Mar Fee', 'library', '2026-03', 500, 0, 'unpaid', timezone('utc', now()) - interval '1 day');

  insert into public.admissions (id, institution_id, applicant_name, applying_class_id, guardian_name, guardian_phone, status)
  values (v_adm_a, v_inst_a, 'Applicant A', v_class_a1, 'Parent A', '01799999999', 'approved');

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_admin_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_a, 'role', 'authenticated')::text, true);

  -- TEST 1: Payment allocated across 3 invoices; failure rolls everything back
  begin
    -- Overpayment without allow_advance should fail and leave all 3 invoices untouched
    perform public.collect_payment(v_inst_a, v_stu_a, 2000, 'cash', 'Overpay test', false);
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%exceeds total due%' then
      raise exception 'FAIL TEST 1a: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 1a: Overpayment without allow_advance should have failed!';
  end if;

  select paid_amount into v_paid1 from public.fee_records where id = v_inv1;
  if v_paid1 <> 0 then
    raise exception 'FAIL TEST 1b: Failed payment did not roll back invoice 1!';
  end if;

  v_res1 := public.collect_payment(v_inst_a, v_stu_a, 1200, 'cash', 'Installment 1', false);
  select paid_amount into v_paid1 from public.fee_records where id = v_inv1;
  select paid_amount into v_paid2 from public.fee_records where id = v_inv2;
  select paid_amount into v_paid3 from public.fee_records where id = v_inv3;
  if v_paid1 <> 500 or v_paid2 <> 500 or v_paid3 <> 200 then
    raise exception 'FAIL TEST 1c: Expected 500/500/200 allocation, got %/%/%', v_paid1, v_paid2, v_paid3;
  end if;

  -- TEST 2: Two sequential payments get different receipt numbers
  v_res2 := public.collect_payment(v_inst_a, v_stu_a, 300, 'bkash', 'Installment 2', false);
  v_r1 := v_res1 -> 'payment' ->> 'receiptNo';
  v_r2 := v_res2 -> 'payment' ->> 'receiptNo';
  if v_r1 is null or v_r2 is null or v_r1 = v_r2 then
    raise exception 'FAIL TEST 2: Sequential payments did not get distinct receipt numbers (% vs %)', v_r1, v_r2;
  end if;

  -- TEST 3: Double monthly billing blocked (second call skips already billed student)
  v_res1 := public.generate_monthly_fees(v_inst_a, '2026-04', v_class_a1, null);
  v_res2 := public.generate_monthly_fees(v_inst_a, '2026-04', v_class_a1, null);
  if (v_res1 ->> 'createdCount')::int <> 1 or (v_res2 ->> 'createdCount')::int <> 0 or (v_res2 ->> 'skippedCount')::int <> 1 then
    raise exception 'FAIL TEST 3: Double monthly billing check failed: % / %', v_res1, v_res2;
  end if;

  -- TEST 4: Staff without manage_payments is denied
  perform set_config('request.jwt.claim.sub', v_staff_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff_a, 'role', 'authenticated')::text, true);
  begin
    perform public.collect_payment(v_inst_a, v_stu_a, 100, 'cash', 'Unauthorized', true);
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%Permission denied: manage_payments%' then
      raise exception 'FAIL TEST 4: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 4: Staff without manage_payments was able to collect payment!';
  end if;

  -- TEST 5: Cross-institution student id rejected
  perform set_config('request.jwt.claim.sub', v_admin_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_a, 'role', 'authenticated')::text, true);
  begin
    perform public.collect_payment(v_inst_a, v_stu_b, 100, 'cash', 'Cross tenant', true);
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%Student not found in this institution%' then
      raise exception 'FAIL TEST 5: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 5: Cross-institution student ID was accepted!';
  end if;

  -- TEST 6: Expired subscription blocks writes
  perform set_config('request.jwt.claim.sub', v_admin_b::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_b, 'role', 'authenticated')::text, true);
  begin
    perform public.generate_monthly_fees(v_inst_b, '2026-04', v_class_b, null);
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%subscription is suspended or expired%' then
      raise exception 'FAIL TEST 6: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 6: Expired subscription did not block write!';
  end if;

  -- TEST 7: Marks above max rejected
  perform set_config('request.jwt.claim.sub', v_admin_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_a, 'role', 'authenticated')::text, true);
  begin
    perform public.save_marks_bulk(
      v_inst_a,
      v_exam_a1,
      v_subj_a1,
      jsonb_build_array(jsonb_build_object('studentId', v_stu_a, 'marksObtained', 150))
    );
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%Written marks must be between 0 and%' then
      raise exception 'FAIL TEST 7: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 7: Marks above max_marks were accepted!';
  end if;

  -- TEST 8: Enrolling the same admission twice is rejected
  perform public.enroll_admission(v_inst_a, v_adm_a, v_class_a1, null, null, 'General', null, 500);
  begin
    perform public.enroll_admission(v_inst_a, v_adm_a, v_class_a1, null, null, 'General', null, 500);
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%already enrolled%' then
      raise exception 'FAIL TEST 8: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 8: Enrolling same admission twice was allowed!';
  end if;

  -- TEST 9: Bulk import dry-run reports errors and inserts nothing
  select count(*) into v_count from public.students where institution_id = v_inst_a;
  v_res1 := public.bulk_import_students(
    v_inst_a,
    v_class_a1,
    null,
    jsonb_build_array(
      jsonb_build_object('fullName', 'Valid Student', 'gender', 'ছেলে'),
      jsonb_build_object('fullName', '', 'gender', 'female')
    ),
    true
  );
  if (v_res1 ->> 'valid')::boolean <> false or jsonb_array_length(v_res1 -> 'errors') <> 1 then
    raise exception 'FAIL TEST 9a: Dry-run did not report expected row error: %', v_res1;
  end if;
  if (select count(*) from public.students where institution_id = v_inst_a) <> v_count then
    raise exception 'FAIL TEST 9b: Dry-run inserted rows!';
  end if;

  -- TEST 10: Teacher cannot save marks for an unassigned class
  perform set_config('request.jwt.claim.sub', v_teacher_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_teacher_a, 'role', 'authenticated')::text, true);
  begin
    perform public.save_marks_bulk(
      v_inst_a,
      v_exam_a2,
      v_subj_a2,
      jsonb_build_array(jsonb_build_object('studentId', v_stu_a, 'marksObtained', 75))
    );
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%not assigned%' then
      raise exception 'FAIL TEST 10: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 10: Teacher saved marks for an unassigned class!';
  end if;

  -- TEST 11 (2a): save_marks_bulk rejects student in wrong class & malformed studentId
  perform set_config('request.jwt.claim.sub', v_admin_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin_a, 'role', 'authenticated')::text, true);

  begin
    perform public.save_marks_bulk(
      v_inst_a,
      v_exam_a1,
      v_subj_a1,
      jsonb_build_array(jsonb_build_object('studentId', v_stu_a2, 'marksObtained', 75))
    );
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%is not in the class of this subject%' then
      raise exception 'FAIL TEST 11a: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 11a: Student from wrong class was accepted in save_marks_bulk!';
  end if;

  begin
    perform public.save_marks_bulk(
      v_inst_a,
      v_exam_a1,
      v_subj_a1,
      jsonb_build_array(jsonb_build_object('studentId', 'not-a-uuid', 'marksObtained', 75))
    );
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%Invalid studentId in entries%' then
      raise exception 'FAIL TEST 11b: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 11b: Malformed studentId was accepted!';
  end if;

  -- TEST 12 (2b): save_attendance_bulk requires p_class_id and maps excused -> leave
  begin
    perform public.save_attendance_bulk(
      v_inst_a,
      null,
      null,
      current_date,
      jsonb_build_array(jsonb_build_object('studentId', v_stu_a, 'status', 'present'))
    );
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%Class ID is required%' then
      raise exception 'FAIL TEST 12a: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 12a: Null p_class_id was accepted!';
  end if;

  perform public.save_attendance_bulk(
    v_inst_a,
    v_class_a1,
    null,
    current_date,
    jsonb_build_array(jsonb_build_object('studentId', v_stu_a, 'status', 'excused'))
  );
  select status into v_att_status
  from public.attendance
  where institution_id = v_inst_a and student_id = v_stu_a and attendance_date = current_date;
  if v_att_status <> 'leave' then
    raise exception 'FAIL TEST 12b: Expected excused to map to leave, got %', v_att_status;
  end if;

  -- TEST 13 (2c): bulk_import_students allows add_students OR bulk_import, and denies when neither
  perform set_config('request.jwt.claim.sub', v_staff_add::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff_add, 'role', 'authenticated')::text, true);
  v_res1 := public.bulk_import_students(
    v_inst_a,
    v_class_a1,
    null,
    jsonb_build_array(jsonb_build_object('fullName', 'Added By Staff', 'gender', 'female')),
    true
  );
  if (v_res1 ->> 'valid')::boolean <> true then
    raise exception 'FAIL TEST 13a: Staff with add_students should be allowed: %', v_res1;
  end if;

  perform set_config('request.jwt.claim.sub', v_staff_a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_staff_a, 'role', 'authenticated')::text, true);
  begin
    perform public.bulk_import_students(
      v_inst_a,
      v_class_a1,
      null,
      jsonb_build_array(jsonb_build_object('fullName', 'Denied Student')),
      true
    );
    v_failed := false;
  exception when raise_exception then
    if sqlerrm not like '%Permission denied: bulk_import%' then
      raise exception 'FAIL TEST 13b: Unexpected error: %', sqlerrm;
    end if;
    v_failed := true;
  end;
  if not v_failed then
    raise exception 'FAIL TEST 13b: Staff without bulk_import/add_students was allowed!';
  end if;

  reset role;
  raise notice 'ALL PHASE 2 RPC TESTS PASSED!';
end $$;

rollback;
