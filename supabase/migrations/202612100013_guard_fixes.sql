-- ============================================================================
-- Bpori.com (বই পড়ি) — Guard Trigger Fixes & RPC Hardening (0013)
-- 1. Fix SECURITY DEFINER guard triggers that checked current_user instead of auth.uid()
-- 2. Harden save_marks_bulk, save_attendance_bulk, bulk_import_students, create_fee_invoices
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Fix guard triggers (auth.uid() instead of current_user)
-- ----------------------------------------------------------------------------
create or replace function public.protect_profile_approval_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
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

create or replace function private.guard_institution_member_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
     or (select private.is_super_admin()) then
    return new;
  end if;

  if new.role not in ('institution_admin', 'data_entry', 'staff', 'teacher') then
    raise exception 'Only super admins can assign role %', new.role;
  end if;

  if tg_op = 'UPDATE' then
    if new.institution_id is distinct from old.institution_id then
      raise exception 'Cannot change institution_id on an existing membership';
    end if;

    if new.user_id is distinct from old.user_id then
      raise exception 'Cannot change user_id on an existing membership';
    end if;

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

-- ----------------------------------------------------------------------------
-- 2a. save_marks_bulk (validate student class & UUID format)
-- ----------------------------------------------------------------------------
create or replace function public.save_marks_bulk(
  p_institution_id uuid,
  p_exam_id uuid,
  p_subject_id uuid,
  p_entries jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_actor_role text;
  v_exam public.examinations%rowtype;
  v_subj public.subjects%rowtype;
  v_exam_subj public.exam_subjects%rowtype;
  v_rules jsonb;
  v_full_marks numeric;
  v_pass_marks numeric;
  v_max_practical numeric;
  v_max_written numeric;
  v_mark_status text;
  v_entry jsonb;
  v_student_id uuid;
  v_student_class_id uuid;
  v_written numeric;
  v_practical numeric;
  v_total numeric;
  v_grade text;
  v_gpa numeric;
  v_count integer := 0;
  v_has_assignments boolean := false;
begin
  v_actor_role := private.require_institution_permission(p_institution_id, 'enter_marks');

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    raise exception 'Enter marks for at least one student.';
  end if;

  select * into v_exam
  from public.examinations
  where id = p_exam_id and institution_id = p_institution_id;

  if v_exam.id is null then
    raise exception 'Examination not found in this institution.';
  end if;

  select * into v_subj
  from public.subjects
  where id = p_subject_id and institution_id = p_institution_id;

  if v_subj.id is null then
    raise exception 'Subject not found in this institution.';
  end if;

  if v_actor_role = 'teacher' then
    select exists (
      select 1
      from public.teacher_assignments ta
      join public.teachers t on t.id = ta.teacher_id
      join public.institution_members im on im.id = t.member_id
      where ta.institution_id = p_institution_id
        and im.institution_id = p_institution_id
        and im.user_id = v_caller
        and im.is_active = true
    ) into v_has_assignments;

    if v_has_assignments then
      if not exists (
        select 1
        from public.teacher_assignments ta
        join public.teachers t on t.id = ta.teacher_id
        join public.institution_members im on im.id = t.member_id
        where ta.institution_id = p_institution_id
          and im.institution_id = p_institution_id
          and im.user_id = v_caller
          and im.is_active = true
          and ta.class_id = v_subj.class_id
          and (ta.subject_id = p_subject_id or ta.subject_id is null)
      ) then
        raise exception 'You are not assigned to enter marks for this class or subject.';
      end if;
    end if;
  end if;

  select gs.rules into v_rules
  from public.grading_scales gs
  where gs.institution_id = p_institution_id
  order by gs.is_default desc
  limit 1;

  v_full_marks := coalesce(v_subj.max_marks, 100);
  v_pass_marks := coalesce(v_subj.pass_marks, 33);
  v_max_practical := coalesce(v_subj.practical_marks, 0);
  v_max_written := greatest(0, v_full_marks - v_max_practical);

  select * into v_exam_subj
  from public.exam_subjects
  where institution_id = p_institution_id
    and examination_id = p_exam_id
    and subject_id = p_subject_id;

  if v_exam_subj.id is null then
    insert into public.exam_subjects (
      institution_id,
      examination_id,
      subject_id,
      full_marks,
      pass_marks,
      practical_full_marks
    )
    values (
      p_institution_id,
      p_exam_id,
      p_subject_id,
      round(v_full_marks)::integer,
      round(v_pass_marks)::integer,
      round(v_max_practical)::integer
    )
    on conflict (institution_id, examination_id, subject_id) do update
      set full_marks = excluded.full_marks
    returning * into v_exam_subj;
  end if;

  v_mark_status := case when v_actor_role = 'teacher' then 'submitted' else 'published' end;

  for v_entry in select * from jsonb_array_elements(p_entries)
  loop
    begin
      v_student_id := (v_entry ->> 'studentId')::uuid;
    exception when invalid_text_representation then
      raise exception 'Invalid studentId in entries.';
    end;

    if v_student_id is null then
      raise exception 'Invalid studentId in entries.';
    end if;

    select s.class_id into v_student_class_id
    from public.students s
    where s.id = v_student_id and s.institution_id = p_institution_id;

    if v_student_class_id is null then
      raise exception 'Student % does not belong to this institution.', v_student_id;
    end if;

    if v_student_class_id <> v_subj.class_id then
      raise exception 'Student % is not in the class of this subject.', v_student_id;
    end if;

    v_written := coalesce((v_entry ->> 'marksObtained')::numeric, 0);
    v_practical := case when v_max_practical > 0 then coalesce((v_entry ->> 'practicalMarks')::numeric, 0) else 0 end;

    if v_written < 0 or v_written > (case when v_max_practical > 0 then v_max_written else v_full_marks end) then
      raise exception 'Written marks must be between 0 and %.', (case when v_max_practical > 0 then v_max_written else v_full_marks end);
    end if;

    if v_practical < 0 or v_practical > v_max_practical then
      raise exception 'Practical marks must be between 0 and %.', v_max_practical;
    end if;

    v_total := v_written + v_practical;
    select g.grade, g.gpa into v_grade, v_gpa
    from private.grade_for(v_total, coalesce(nullif(v_exam_subj.full_marks, 0), v_full_marks), coalesce(v_exam_subj.pass_marks, v_pass_marks), v_rules) g;

    insert into public.marks (
      institution_id,
      examination_id,
      exam_subject_id,
      student_id,
      marks_obtained,
      practical_marks,
      grade,
      gpa,
      status,
      entered_by,
      edited_by
    )
    values (
      p_institution_id,
      p_exam_id,
      v_exam_subj.id,
      v_student_id,
      v_written,
      v_practical,
      v_grade,
      v_gpa,
      v_mark_status,
      v_caller,
      v_caller
    )
    on conflict (institution_id, exam_subject_id, student_id) do update
      set marks_obtained = excluded.marks_obtained,
          practical_marks = excluded.practical_marks,
          grade = excluded.grade,
          gpa = excluded.gpa,
          status = excluded.status,
          edited_by = excluded.edited_by;

    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    p_institution_id,
    v_caller,
    v_actor_role,
    'save_marks_bulk',
    'marks',
    p_exam_id::text,
    jsonb_build_object('exam_id', p_exam_id, 'subject_id', p_subject_id, 'count', v_count)
  );

  return jsonb_build_object('ok', true, 'count', v_count);
end;
$$;

revoke all on function public.save_marks_bulk(uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.save_marks_bulk(uuid, uuid, uuid, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- 2b. save_attendance_bulk (require p_class_id not null; map excused -> leave)
-- ----------------------------------------------------------------------------
create or replace function public.save_attendance_bulk(
  p_institution_id uuid,
  p_class_id uuid,
  p_section_id uuid default null,
  p_date date default current_date,
  p_entries jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_actor_role text;
  v_date date := coalesce(p_date, timezone('utc', now())::date);
  v_bad_count integer := 0;
  v_count integer := 0;
begin
  v_actor_role := private.require_institution_permission(p_institution_id, 'manage_attendance');

  if p_class_id is null then
    raise exception 'Class ID is required.';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    return jsonb_build_object('ok', true, 'count', 0);
  end if;

  if not exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.institution_id = p_institution_id
  ) then
    raise exception 'Class not found in this institution.';
  end if;

  if p_section_id is not null and not exists (
    select 1 from public.sections s
    where s.id = p_section_id and s.institution_id = p_institution_id
      and s.class_id = p_class_id
  ) then
    raise exception 'Section does not belong to this class and institution.';
  end if;

  select count(*) into v_bad_count
  from jsonb_array_elements(p_entries) e
  left join public.students s
    on s.id = (e ->> 'studentId')::uuid
   and s.institution_id = p_institution_id
   and s.class_id = p_class_id
  where s.id is null;

  if v_bad_count > 0 then
    raise exception 'One or more students do not belong to the selected class and institution.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_entries) e
    where case lower(coalesce(e ->> 'status', ''))
      when 'excused' then 'leave'
      else lower(coalesce(e ->> 'status', ''))
    end not in ('present', 'absent', 'late', 'leave')
  ) then
    raise exception 'Invalid attendance status in entries.';
  end if;

  insert into public.attendance (
    institution_id,
    attendance_date,
    target_type,
    student_id,
    class_id,
    section_id,
    status,
    marked_by
  )
  select
    p_institution_id,
    v_date,
    'student',
    (e ->> 'studentId')::uuid,
    p_class_id,
    p_section_id,
    case lower(e ->> 'status')
      when 'excused' then 'leave'
      else lower(e ->> 'status')
    end,
    v_caller
  from jsonb_array_elements(p_entries) e
  on conflict (institution_id, student_id, attendance_date) where student_id is not null do update
    set status = excluded.status,
        class_id = excluded.class_id,
        section_id = excluded.section_id,
        marked_by = excluded.marked_by;

  get diagnostics v_count = row_count;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    p_institution_id,
    v_caller,
    v_actor_role,
    'save_attendance_bulk',
    'attendance',
    v_date::text,
    jsonb_build_object('class_id', p_class_id, 'section_id', p_section_id, 'date', v_date, 'count', v_count)
  );

  return jsonb_build_object('ok', true, 'count', v_count);
end;
$$;

revoke all on function public.save_attendance_bulk(uuid, uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.save_attendance_bulk(uuid, uuid, uuid, date, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- 2c. bulk_import_students (allow bulk_import OR add_students)
-- ----------------------------------------------------------------------------
create or replace function public.bulk_import_students(
  p_institution_id uuid,
  p_class_id uuid,
  p_section_id uuid default null,
  p_rows jsonb default '[]'::jsonb,
  p_dry_run boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_actor_role text;
  v_inst public.institutions%rowtype;
  v_ay_id uuid;
  v_row jsonb;
  v_idx integer := 0;
  v_full_name text;
  v_status text;
  v_gender_raw text;
  v_gender text;
  v_guardian_name text;
  v_guardian_phone text;
  v_guardian_id uuid;
  v_code text;
  v_errors jsonb := '[]'::jsonb;
  v_created jsonb := '[]'::jsonb;
  v_stu record;
begin
  begin
    v_actor_role := private.require_institution_permission(p_institution_id, 'bulk_import');
  exception when raise_exception then
    if sqlerrm like 'Permission denied:%' then
      begin
        v_actor_role := private.require_institution_permission(p_institution_id, 'add_students');
      exception when raise_exception then
        if sqlerrm like 'Permission denied:%' then
          raise exception 'Permission denied: bulk_import';
        end if;
        raise;
      end;
    else
      raise;
    end if;
  end;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'No student rows provided.';
  end if;

  select * into v_inst
  from public.institutions
  where id = p_institution_id;

  if v_inst.id is null then
    raise exception 'Institution not found';
  end if;

  if not exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.institution_id = p_institution_id
  ) then
    raise exception 'Class not found in this institution.';
  end if;

  if p_section_id is not null and not exists (
    select 1 from public.sections s
    where s.id = p_section_id and s.institution_id = p_institution_id and s.class_id = p_class_id
  ) then
    raise exception 'Section does not belong to the selected class and institution.';
  end if;

  -- Pass 1: validate every row before inserting anything
  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    v_idx := v_idx + 1;
    v_full_name := trim(coalesce(v_row ->> 'fullName', ''));
    v_status := lower(trim(coalesce(nullif(v_row ->> 'status', ''), 'active')));

    if v_full_name = '' then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'row', v_idx,
        'fullName', '',
        'error', 'Student name is required'
      ));
      continue;
    end if;

    if v_status not in ('active', 'inactive', 'transferred', 'graduated') then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'row', v_idx,
        'fullName', v_full_name,
        'error', 'Invalid status: ' || v_status
      ));
    end if;
  end loop;

  if jsonb_array_length(v_errors) > 0 or coalesce(p_dry_run, false) then
    return jsonb_build_object(
      'dryRun', coalesce(p_dry_run, false),
      'valid', jsonb_array_length(v_errors) = 0,
      'totalRows', jsonb_array_length(p_rows),
      'validCount', jsonb_array_length(p_rows) - jsonb_array_length(v_errors),
      'errors', v_errors,
      'count', 0,
      'skipped', 0,
      'students', '[]'::jsonb
    );
  end if;

  select ay.id into v_ay_id
  from public.academic_years ay
  where ay.institution_id = p_institution_id
  order by ay.is_current desc
  limit 1;

  -- Pass 2: insert all rows atomically
  for v_row in select * from jsonb_array_elements(p_rows)
  loop
    v_full_name := trim(coalesce(v_row ->> 'fullName', ''));
    v_status := lower(trim(coalesce(nullif(v_row ->> 'status', ''), 'active')));
    v_gender_raw := lower(trim(coalesce(nullif(v_row ->> 'gender', ''), 'male')));
    v_gender := case
      when v_gender_raw in ('male', 'm', 'ছেলে') then 'Male'
      when v_gender_raw in ('female', 'f', 'মেয়ে', 'মেয়ে') then 'Female'
      else 'Other'
    end;

    v_guardian_name := trim(coalesce(v_row ->> 'guardianName', ''));
    v_guardian_phone := trim(coalesce(v_row ->> 'guardianPhone', ''));
    v_guardian_id := null;

    if v_guardian_name <> '' or v_guardian_phone <> '' then
      insert into public.guardians (institution_id, full_name, phone)
      values (
        p_institution_id,
        coalesce(nullif(v_guardian_name, ''), v_full_name || '''s Guardian'),
        v_guardian_phone
      )
      returning id into v_guardian_id;
    end if;

    v_code := private.next_code(
      p_institution_id,
      'student_code',
      coalesce(nullif(v_inst.short_name, ''), 'STU')
    );

    insert into public.students (
      institution_id,
      student_code,
      full_name,
      class_id,
      section_id,
      academic_year_id,
      guardian_id,
      roll_number,
      academic_group,
      gender,
      phone,
      guardian_phone,
      address,
      status
    )
    values (
      p_institution_id,
      v_code,
      v_full_name,
      p_class_id,
      p_section_id,
      v_ay_id,
      v_guardian_id,
      trim(coalesce(v_row ->> 'rollNumber', '')),
      coalesce(nullif(trim(coalesce(v_row ->> 'academicGroup', v_row ->> 'department', '')), ''), 'General'),
      v_gender,
      trim(coalesce(v_row ->> 'phone', '')),
      v_guardian_phone,
      trim(coalesce(v_row ->> 'address', '')),
      v_status
    )
    returning id, student_code, full_name, roll_number into v_stu;

    v_created := v_created || jsonb_build_array(jsonb_build_object(
      'id', v_stu.id,
      'student_code', v_stu.student_code,
      'full_name', v_stu.full_name,
      'roll_number', v_stu.roll_number
    ));
  end loop;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    p_institution_id,
    v_caller,
    v_actor_role,
    'bulk_import_students',
    'students',
    p_class_id::text,
    jsonb_build_object('class_id', p_class_id, 'section_id', p_section_id, 'count', jsonb_array_length(v_created))
  );

  return jsonb_build_object(
    'dryRun', false,
    'valid', true,
    'totalRows', jsonb_array_length(p_rows),
    'validCount', jsonb_array_length(v_created),
    'errors', '[]'::jsonb,
    'count', jsonb_array_length(v_created),
    'skipped', 0,
    'students', v_created
  );
end;
$$;

revoke all on function public.bulk_import_students(uuid, uuid, uuid, jsonb, boolean) from public, anon;
grant execute on function public.bulk_import_students(uuid, uuid, uuid, jsonb, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- 2d. create_fee_invoices (clearer error when 0 rows inserted)
-- ----------------------------------------------------------------------------
create or replace function public.create_fee_invoices(
  p_institution_id uuid,
  p_student_id uuid default null,
  p_class_id uuid default null,
  p_category text default 'tuition',
  p_title text default 'Fee Invoice',
  p_amount numeric default 0,
  p_due_date date default null,
  p_billing_month text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_actor_role text;
  v_category text := coalesce(nullif(trim(p_category), ''), 'tuition');
  v_title text := coalesce(nullif(trim(p_title), ''), 'Fee Invoice');
  v_month text := coalesce(nullif(trim(p_billing_month), ''), to_char(timezone('utc', now()), 'YYYY-MM'));
  v_invoice public.fee_records%rowtype;
  v_created integer := 0;
begin
  v_actor_role := private.require_institution_permission(p_institution_id, 'manage_payments');

  if p_amount is null or p_amount <= 0 then
    raise exception 'Invoice amount must be greater than 0.';
  end if;

  if p_student_id is not null then
    if not exists (
      select 1 from public.students s
      where s.id = p_student_id and s.institution_id = p_institution_id
    ) then
      raise exception 'Student not found in this institution.';
    end if;

    insert into public.fee_records (
      institution_id,
      student_id,
      title,
      category,
      billing_month,
      amount,
      paid_amount,
      status,
      due_date
    )
    values (
      p_institution_id,
      p_student_id,
      v_title,
      v_category,
      v_month,
      p_amount,
      0,
      'unpaid',
      p_due_date
    )
    returning * into v_invoice;

    insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
    values (
      p_institution_id,
      v_caller,
      v_actor_role,
      'create_fee_invoices',
      'fee_records',
      v_invoice.id::text,
      jsonb_build_object('student_id', p_student_id, 'amount', p_amount, 'category', v_category)
    );

    return jsonb_build_object('invoice', to_jsonb(v_invoice), 'createdCount', 1);
  end if;

  if p_class_id is not null and not exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.institution_id = p_institution_id
  ) then
    raise exception 'Class not found in this institution.';
  end if;

  insert into public.fee_records (
    institution_id,
    student_id,
    title,
    category,
    billing_month,
    amount,
    paid_amount,
    status,
    due_date
  )
  select
    p_institution_id,
    s.id,
    v_title,
    v_category,
    v_month,
    p_amount,
    0,
    'unpaid',
    p_due_date
  from public.students s
  where s.institution_id = p_institution_id
    and s.status = 'active'
    and (p_class_id is null or s.class_id = p_class_id)
  on conflict (institution_id, student_id, billing_month) where category = 'tuition' do nothing;

  get diagnostics v_created = row_count;

  if v_created = 0 then
    raise exception 'No new invoices created: no active students, or all were already billed.';
  end if;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    p_institution_id,
    v_caller,
    v_actor_role,
    'create_fee_invoices',
    'fee_records',
    coalesce(p_class_id::text, 'all'),
    jsonb_build_object('class_id', p_class_id, 'amount', p_amount, 'category', v_category, 'createdCount', v_created)
  );

  return jsonb_build_object('createdCount', v_created);
end;
$$;

revoke all on function public.create_fee_invoices(uuid, uuid, uuid, text, text, numeric, date, text) from public, anon;
grant execute on function public.create_fee_invoices(uuid, uuid, uuid, text, text, numeric, date, text) to authenticated;
