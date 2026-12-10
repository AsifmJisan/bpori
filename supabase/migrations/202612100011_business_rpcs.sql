-- ============================================================================
-- Bpori.com (বই পড়ি) — Phase 2: Transactional Business RPCs (0011)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Atomic Code Counters & Auth/Subscription Guard Helper
-- ----------------------------------------------------------------------------
create table if not exists public.institution_counters (
  institution_id uuid not null references public.institutions(id) on delete cascade,
  kind text not null,
  year integer not null,
  last_value integer not null default 0,
  primary key (institution_id, kind, year)
);

alter table public.institution_counters enable row level security;
alter table public.institution_counters force row level security;
revoke all on public.institution_counters from public, anon, authenticated;

create or replace function private.next_code(
  p_institution uuid,
  p_kind text,
  p_prefix text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year integer := extract(year from timezone('utc', now()))::integer;
  v_seq integer;
  v_clean_prefix text := upper(coalesce(nullif(regexp_replace(trim(p_prefix), '[^A-Za-z0-9]+', '', 'g'), ''), 'BP'));
begin
  insert into public.institution_counters (institution_id, kind, year, last_value)
  values (p_institution, p_kind, v_year, 1)
  on conflict (institution_id, kind, year) do update
    set last_value = public.institution_counters.last_value + 1
  returning last_value into v_seq;

  return v_clean_prefix || '-' || v_year::text || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

revoke all on function private.next_code(uuid, text, text) from public, anon, authenticated;

create or replace function private.require_institution_permission(
  p_institution_id uuid,
  p_permission text
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_is_super boolean;
  v_role text;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  if p_institution_id is null then
    raise exception 'Institution ID is required';
  end if;

  v_is_super := (select private.is_super_admin());
  if v_is_super then
    return 'super_admin';
  end if;

  if not (select private.has_institution_permission(p_institution_id, p_permission)) then
    raise exception 'Permission denied: %', p_permission;
  end if;

  if not (select private.has_valid_subscription(p_institution_id)) then
    raise exception 'Institution subscription is suspended or expired';
  end if;

  select im.role into v_role
  from public.institution_members im
  where im.institution_id = p_institution_id
    and im.user_id = v_caller
    and im.is_active = true
  limit 1;

  return coalesce(v_role, 'staff');
end;
$$;

revoke all on function private.require_institution_permission(uuid, text) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. collect_payment
-- ----------------------------------------------------------------------------
create or replace function public.collect_payment(
  p_institution_id uuid,
  p_student_id uuid,
  p_amount numeric,
  p_method text default 'cash',
  p_notes text default '',
  p_allow_advance boolean default false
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
  v_collector_name text;
  v_method text := lower(coalesce(nullif(trim(p_method), ''), 'cash'));
  v_notes text := coalesce(trim(p_notes), '');
  v_rec record;
  v_total_due numeric := 0;
  v_remaining numeric;
  v_apply numeric;
  v_new_paid numeric;
  v_primary_invoice_id uuid;
  v_receipt_no text;
  v_payment public.student_fee_payments%rowtype;
begin
  v_actor_role := private.require_institution_permission(p_institution_id, 'manage_payments');

  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than 0.';
  end if;

  if v_method not in ('cash', 'bkash', 'nagad', 'bank', 'card') then
    raise exception 'Invalid payment method: %', p_method;
  end if;

  select * into v_inst
  from public.institutions
  where id = p_institution_id;

  if v_inst.id is null then
    raise exception 'Institution not found';
  end if;

  if not exists (
    select 1 from public.students s
    where s.id = p_student_id and s.institution_id = p_institution_id
  ) then
    raise exception 'Student not found in this institution.';
  end if;

  -- Lock open fee_records in deterministic order
  for v_rec in
    select id, amount, paid_amount
    from public.fee_records
    where institution_id = p_institution_id
      and student_id = p_student_id
      and status not in ('paid', 'waived')
    order by created_at asc, id asc
    for update
  loop
    v_total_due := v_total_due + greatest(0, v_rec.amount - v_rec.paid_amount);
  end loop;

  if p_amount > v_total_due and not coalesce(p_allow_advance, false) then
    raise exception 'Payment amount (%) exceeds total due (%).', p_amount, v_total_due;
  end if;

  v_receipt_no := private.next_code(
    p_institution_id,
    'receipt_no',
    coalesce(nullif(v_inst.short_name, ''), 'BP')
  );

  v_remaining := p_amount;
  for v_rec in
    select id, amount, paid_amount
    from public.fee_records
    where institution_id = p_institution_id
      and student_id = p_student_id
      and status not in ('paid', 'waived')
    order by created_at asc, id asc
  loop
    exit when v_remaining <= 0;
    v_apply := least(v_remaining, greatest(0, v_rec.amount - v_rec.paid_amount));
    if v_apply <= 0 then
      continue;
    end if;
    if v_primary_invoice_id is null then
      v_primary_invoice_id := v_rec.id;
    end if;
    v_new_paid := v_rec.paid_amount + v_apply;
    update public.fee_records
    set paid_amount = v_new_paid,
        status = case when v_new_paid >= v_rec.amount then 'paid' else 'partial' end,
        receipt_no = coalesce(nullif(receipt_no, ''), v_receipt_no),
        paid_at = case when v_new_paid >= v_rec.amount then timezone('utc', now()) else paid_at end
    where id = v_rec.id
      and institution_id = p_institution_id;
    v_remaining := v_remaining - v_apply;
  end loop;

  if v_remaining > 0 then
    v_notes := trim(both ' ' from (v_notes || case when v_notes <> '' then ' ' else '' end || '[Advance: ' || v_remaining::text || ']'));
  end if;

  select coalesce(nullif(trim(p.full_name), ''), nullif(split_part(p.email, '@', 1), ''), 'Administrator')
  into v_collector_name
  from public.profiles p
  where p.id = v_caller;

  insert into public.student_fee_payments (
    institution_id,
    receipt_no,
    student_id,
    fee_record_id,
    amount,
    method,
    collected_by_name,
    collected_by,
    notes
  )
  values (
    p_institution_id,
    v_receipt_no,
    p_student_id,
    v_primary_invoice_id,
    p_amount,
    v_method,
    coalesce(v_collector_name, 'Administrator'),
    v_caller,
    v_notes
  )
  returning * into v_payment;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    p_institution_id,
    v_caller,
    v_actor_role,
    'collect_payment',
    'student_fee_payments',
    v_payment.id::text,
    jsonb_build_object('student_id', p_student_id, 'amount', p_amount, 'receipt_no', v_receipt_no, 'method', v_method)
  );

  return jsonb_build_object(
    'payment', jsonb_build_object(
      'receiptNo', v_payment.receipt_no,
      'amount', v_payment.amount::text,
      'method', v_payment.method,
      'paidAt', v_payment.paid_at,
      'collectedBy', v_payment.collected_by_name,
      'notes', v_payment.notes
    ),
    'school', jsonb_build_object(
      'schoolName', v_inst.name,
      'address', v_inst.address,
      'phone', v_inst.phone,
      'website', coalesce(nullif(v_inst.website, ''), 'https://bpori.com/' || v_inst.slug),
      'establishedYear', coalesce(nullif(v_inst.established_year, ''), '2026')
    )
  );
end;
$$;

revoke all on function public.collect_payment(uuid, uuid, numeric, text, text, boolean) from public, anon;
grant execute on function public.collect_payment(uuid, uuid, numeric, text, text, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. enroll_admission
-- ----------------------------------------------------------------------------
create or replace function public.enroll_admission(
  p_institution_id uuid,
  p_admission_id uuid,
  p_class_id uuid default null,
  p_section_id uuid default null,
  p_roll text default null,
  p_department text default null,
  p_student_code text default null,
  p_admission_fee numeric default null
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
  v_adm public.admissions%rowtype;
  v_class public.classes%rowtype;
  v_section_id uuid;
  v_meta jsonb := '{}'::jsonb;
  v_roll text := coalesce(trim(p_roll), '');
  v_max_roll integer := 0;
  v_student_code text := coalesce(trim(p_student_code), '');
  v_dob date;
  v_gender text;
  v_extra jsonb := '{}'::jsonb;
  v_student public.students%rowtype;
  v_updated_adm public.admissions%rowtype;
  v_fee_amt numeric;
begin
  v_actor_role := private.require_institution_permission(p_institution_id, 'manage_admissions');

  select * into v_inst
  from public.institutions
  where id = p_institution_id;

  if v_inst.id is null then
    raise exception 'Institution not found';
  end if;

  select * into v_adm
  from public.admissions
  where id = p_admission_id
    and institution_id = p_institution_id
  for update;

  if v_adm.id is null then
    raise exception 'Application not found';
  end if;

  if v_adm.status = 'enrolled' then
    raise exception 'Application is already enrolled';
  end if;

  -- Lock target class row to serialize auto-roll assignment
  select * into v_class
  from public.classes
  where id = coalesce(p_class_id, v_adm.applying_class_id)
    and institution_id = p_institution_id
  for update;

  if v_class.id is null then
    raise exception 'Class not found in this institution';
  end if;

  if p_section_id is not null then
    select s.id into v_section_id
    from public.sections s
    where s.id = p_section_id
      and s.institution_id = p_institution_id
      and s.class_id = v_class.id;
    if v_section_id is null then
      raise exception 'Section does not belong to the selected class and institution';
    end if;
  else
    select s.id into v_section_id
    from public.sections s
    where s.institution_id = p_institution_id
      and s.class_id = v_class.id
    order by (lower(trim(s.name)) = lower(trim(coalesce(v_adm.preferred_section, '')))) desc, s.name asc
    limit 1;
  end if;

  if v_roll = '' then
    select coalesce(max(case when st.roll_number ~ '^[0-9]+$' then st.roll_number::integer else 0 end), 0)
    into v_max_roll
    from public.students st
    where st.institution_id = p_institution_id
      and st.class_id = v_class.id
      and st.status = 'active'
      and (v_section_id is null or st.section_id = v_section_id);
    v_roll := (v_max_roll + 1)::text;
  end if;

  if v_student_code = '' then
    v_student_code := private.next_code(
      p_institution_id,
      'student_code',
      coalesce(nullif(v_inst.short_name, ''), 'STU')
    );
  end if;

  if v_adm.notes like '__BPORI_ADM__:%' then
    begin
      v_meta := substring(v_adm.notes from length('__BPORI_ADM__:') + 1)::jsonb;
    exception when others then
      v_meta := '{}'::jsonb;
    end;
  end if;

  if coalesce(v_adm.date_of_birth, '') ~ '^\d{4}-\d{2}-\d{2}$' then
    v_dob := v_adm.date_of_birth::date;
  end if;

  v_gender := case lower(trim(coalesce(v_adm.gender, 'Male')))
    when 'female' then 'Female'
    when 'f' then 'Female'
    when 'other' then 'Other'
    else 'Male'
  end;

  if nullif(trim(coalesce(v_meta ->> 'bloodGroup', '')), '') is not null then
    v_extra := v_extra || jsonb_build_object('bloodGroup', v_meta ->> 'bloodGroup');
  end if;
  if nullif(trim(coalesce(v_meta ->> 'religion', '')), '') is not null then
    v_extra := v_extra || jsonb_build_object('religion', v_meta ->> 'religion');
  end if;
  if nullif(trim(coalesce(v_meta ->> 'birthRegNo', '')), '') is not null then
    v_extra := v_extra || jsonb_build_object('birthRegNo', v_meta ->> 'birthRegNo');
  end if;
  if nullif(trim(coalesce(v_meta ->> 'guardianRelation', '')), '') is not null then
    v_extra := v_extra || jsonb_build_object('guardianRelation', v_meta ->> 'guardianRelation');
  end if;

  insert into public.students (
    institution_id,
    student_code,
    full_name,
    roll_number,
    class_id,
    section_id,
    academic_group,
    gender,
    date_of_birth,
    phone,
    father_name,
    mother_name,
    guardian_phone,
    address,
    photo_path,
    extra_fields,
    status
  )
  values (
    p_institution_id,
    v_student_code,
    v_adm.applicant_name,
    v_roll,
    v_class.id,
    v_section_id,
    coalesce(nullif(trim(p_department), ''), nullif(trim(v_meta ->> 'academicGroup'), ''), 'General'),
    v_gender,
    v_dob,
    coalesce(nullif(trim(v_meta ->> 'studentPhone'), ''), v_adm.guardian_phone),
    v_adm.guardian_name,
    coalesce(v_meta ->> 'motherName', ''),
    v_adm.guardian_phone,
    v_adm.address,
    coalesce(v_meta ->> 'photoPath', ''),
    v_extra,
    'active'
  )
  returning * into v_student;

  v_fee_amt := coalesce(p_admission_fee, v_class.monthly_fee, 0);
  if v_fee_amt > 0 then
    insert into public.fee_records (
      institution_id,
      student_id,
      title,
      category,
      billing_month,
      amount,
      paid_amount,
      status
    )
    values (
      p_institution_id,
      v_student.id,
      'Admission & First Month Tuition Fee',
      'admission',
      to_char(timezone('utc', now()), 'YYYY-MM'),
      v_fee_amt,
      0,
      'unpaid'
    );
  end if;

  update public.admissions
  set status = 'enrolled'
  where id = v_adm.id
    and institution_id = p_institution_id
  returning * into v_updated_adm;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    p_institution_id,
    v_caller,
    v_actor_role,
    'enroll_admission',
    'students',
    v_student.id::text,
    jsonb_build_object('admission_id', v_adm.id, 'student_code', v_student_code, 'class_id', v_class.id, 'roll', v_roll)
  );

  return jsonb_build_object(
    'studentId', v_student.id,
    'admission', to_jsonb(v_updated_adm),
    'enrolledStudent', to_jsonb(v_student)
  );
end;
$$;

revoke all on function public.enroll_admission(uuid, uuid, uuid, uuid, text, text, text, numeric) from public, anon;
grant execute on function public.enroll_admission(uuid, uuid, uuid, uuid, text, text, text, numeric) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. private.grade_for & public.save_marks_bulk
-- ----------------------------------------------------------------------------
create or replace function private.grade_for(
  p_total numeric,
  p_full numeric,
  p_pass numeric,
  p_rules jsonb default null
)
returns table (grade text, gpa numeric)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_rules jsonb := case
    when p_rules is not null and jsonb_typeof(p_rules) = 'array' and jsonb_array_length(p_rules) > 0
      then p_rules
    else '[
      {"min":80,"max":100,"grade":"A+","gpa":5.0},
      {"min":70,"max":79,"grade":"A","gpa":4.0},
      {"min":60,"max":69,"grade":"A-","gpa":3.5},
      {"min":50,"max":59,"grade":"B","gpa":3.0},
      {"min":40,"max":49,"grade":"C","gpa":2.0},
      {"min":33,"max":39,"grade":"D","gpa":1.0},
      {"min":0,"max":32,"grade":"F","gpa":0.0}
    ]'::jsonb
  end;
  v_pct numeric;
  v_rule jsonb;
begin
  if p_full <= 0 or p_total < p_pass then
    select r ->> 'grade', (r ->> 'gpa')::numeric
    into grade, gpa
    from jsonb_array_elements(v_rules) r
    where coalesce((r ->> 'gpa')::numeric, 0) = 0 or (r ->> 'grade') = 'F'
    limit 1;

    grade := coalesce(grade, 'F');
    gpa := coalesce(gpa, 0.0);
    return next;
    return;
  end if;

  v_pct := (p_total / p_full) * 100.0;

  for v_rule in
    select r
    from jsonb_array_elements(v_rules) r
    order by (r ->> 'min')::numeric desc
  loop
    if v_pct >= (v_rule ->> 'min')::numeric then
      grade := v_rule ->> 'grade';
      gpa := (v_rule ->> 'gpa')::numeric;
      return next;
      return;
    end if;
  end loop;

  grade := 'F';
  gpa := 0.0;
  return next;
end;
$$;

revoke all on function private.grade_for(numeric, numeric, numeric, jsonb) from public, anon, authenticated;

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
    v_student_id := (v_entry ->> 'studentId')::uuid;
    if not exists (
      select 1 from public.students s
      where s.id = v_student_id and s.institution_id = p_institution_id
    ) then
      raise exception 'Student % does not belong to this institution.', v_student_id;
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
-- 4. generate_monthly_fees, create_fee_invoices & double-billing guard index
-- ----------------------------------------------------------------------------
create unique index if not exists fee_records_tuition_month_uidx
  on public.fee_records (institution_id, student_id, billing_month)
  where category = 'tuition';

create or replace function public.generate_monthly_fees(
  p_institution_id uuid,
  p_billing_month text,
  p_class_id uuid default null,
  p_due_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_actor_role text;
  v_month text := coalesce(nullif(trim(p_billing_month), ''), to_char(timezone('utc', now()), 'YYYY-MM'));
  v_total integer := 0;
  v_created integer := 0;
  v_skipped integer := 0;
begin
  v_actor_role := private.require_institution_permission(p_institution_id, 'manage_payments');

  if p_class_id is not null and not exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.institution_id = p_institution_id
  ) then
    raise exception 'Class not found in this institution.';
  end if;

  select count(*) into v_total
  from public.students s
  where s.institution_id = p_institution_id
    and s.status = 'active'
    and (p_class_id is null or s.class_id = p_class_id);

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
    'Tuition Fee (' || v_month || ')',
    'tuition',
    v_month,
    c.monthly_fee,
    0,
    'unpaid',
    p_due_date
  from public.students s
  join public.classes c on c.id = s.class_id and c.institution_id = s.institution_id
  where s.institution_id = p_institution_id
    and s.status = 'active'
    and (p_class_id is null or s.class_id = p_class_id)
    and c.monthly_fee > 0
  on conflict (institution_id, student_id, billing_month) where category = 'tuition' do nothing;

  get diagnostics v_created = row_count;
  v_skipped := greatest(0, v_total - v_created);

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    p_institution_id,
    v_caller,
    v_actor_role,
    'generate_monthly_fees',
    'fee_records',
    v_month,
    jsonb_build_object('billing_month', v_month, 'class_id', p_class_id, 'created', v_created, 'skipped', v_skipped)
  );

  return jsonb_build_object('createdCount', v_created, 'skippedCount', v_skipped);
end;
$$;

revoke all on function public.generate_monthly_fees(uuid, text, uuid, date) from public, anon;
grant execute on function public.generate_monthly_fees(uuid, text, uuid, date) to authenticated;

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
    raise exception 'No active students found in the selected class.';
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

-- ----------------------------------------------------------------------------
-- 5. bulk_import_students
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
  v_actor_role := private.require_institution_permission(p_institution_id, 'bulk_import');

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
-- 6. save_attendance_bulk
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

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) = 0 then
    return jsonb_build_object('ok', true, 'count', 0);
  end if;

  if p_class_id is not null and not exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.institution_id = p_institution_id
  ) then
    raise exception 'Class not found in this institution.';
  end if;

  if p_section_id is not null and not exists (
    select 1 from public.sections s
    where s.id = p_section_id and s.institution_id = p_institution_id
      and (p_class_id is null or s.class_id = p_class_id)
  ) then
    raise exception 'Section does not belong to this class and institution.';
  end if;

  select count(*) into v_bad_count
  from jsonb_array_elements(p_entries) e
  left join public.students s
    on s.id = (e ->> 'studentId')::uuid
   and s.institution_id = p_institution_id
   and (p_class_id is null or s.class_id = p_class_id)
  where s.id is null;

  if v_bad_count > 0 then
    raise exception 'One or more students do not belong to the selected class and institution.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_entries) e
    where lower(coalesce(e ->> 'status', '')) not in ('present', 'absent', 'late', 'excused', 'leave')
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
    lower(e ->> 'status'),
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
-- 7. Teacher linking: assign_institution_member_by_email + link_teacher_to_member
-- ----------------------------------------------------------------------------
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

  if not v_is_super and not (select private.has_valid_subscription(p_institution_id)) then
    raise exception 'Institution subscription is suspended or expired';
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
    if exists (select 1 from public.teachers where institution_id = p_institution_id and member_id = v_member_id) then
      update public.teachers
      set status = 'active',
          designation = coalesce(nullif(trim(p_designation), ''), designation),
          primary_subject = coalesce(nullif(trim(p_subject), ''), primary_subject)
      where institution_id = p_institution_id and member_id = v_member_id;
    elsif exists (
      select 1 from public.teachers
      where institution_id = p_institution_id and member_id is null and lower(email) = lower(trim(v_target.email))
    ) then
      update public.teachers
      set member_id = v_member_id,
          status = 'active',
          designation = coalesce(nullif(trim(p_designation), ''), designation),
          primary_subject = coalesce(nullif(trim(p_subject), ''), primary_subject)
      where id = (
        select id from public.teachers
        where institution_id = p_institution_id and member_id is null and lower(email) = lower(trim(v_target.email))
        limit 1
      );
    else
      v_emp_code := private.next_code(p_institution_id, 'teacher_code', 'TCH');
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

create or replace function public.link_teacher_to_member(
  p_teacher_id uuid,
  p_member_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_actor_role text;
  v_teacher public.teachers%rowtype;
  v_member public.institution_members%rowtype;
begin
  select * into v_teacher
  from public.teachers
  where id = p_teacher_id;

  if v_teacher.id is null then
    raise exception 'Teacher not found';
  end if;

  v_actor_role := private.require_institution_permission(v_teacher.institution_id, 'manage_staff');

  select * into v_member
  from public.institution_members
  where id = p_member_id
    and institution_id = v_teacher.institution_id;

  if v_member.id is null then
    raise exception 'Portal member does not belong to this institution';
  end if;

  update public.teachers
  set member_id = p_member_id
  where id = p_teacher_id
    and institution_id = v_teacher.institution_id
  returning * into v_teacher;

  insert into public.audit_logs (institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata)
  values (
    v_teacher.institution_id,
    v_caller,
    v_actor_role,
    'link_teacher_to_member',
    'teachers',
    v_teacher.id::text,
    jsonb_build_object('teacher_id', p_teacher_id, 'member_id', p_member_id)
  );

  return to_jsonb(v_teacher);
end;
$$;

revoke all on function public.link_teacher_to_member(uuid, uuid) from public, anon;
grant execute on function public.link_teacher_to_member(uuid, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 8. Default sequential code trigger for direct inserts & legacy cleanup
-- ----------------------------------------------------------------------------
create or replace function private.assign_default_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_short text;
begin
  if tg_table_name = 'students' then
    if coalesce(trim(new.student_code), '') = '' then
      select short_name into v_short from public.institutions where id = new.institution_id;
      new.student_code := private.next_code(new.institution_id, 'student_code', coalesce(nullif(v_short, ''), 'STU'));
    end if;
  elsif tg_table_name = 'teachers' then
    if coalesce(trim(new.employee_code), '') = '' then
      new.employee_code := private.next_code(new.institution_id, 'teacher_code', 'TCH');
    end if;
  elsif tg_table_name = 'staff' then
    if coalesce(trim(new.employee_code), '') = '' then
      new.employee_code := private.next_code(new.institution_id, 'staff_code', 'STF');
    end if;
  elsif tg_table_name = 'certificates' then
    if coalesce(trim(new.serial_no), '') = '' then
      new.serial_no := private.next_code(new.institution_id, 'certificate_no', 'CERT');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_students_default_code on public.students;
create trigger trg_students_default_code
  before insert on public.students
  for each row execute function private.assign_default_code();

drop trigger if exists trg_teachers_default_code on public.teachers;
create trigger trg_teachers_default_code
  before insert on public.teachers
  for each row execute function private.assign_default_code();

drop trigger if exists trg_staff_default_code on public.staff;
create trigger trg_staff_default_code
  before insert on public.staff
  for each row execute function private.assign_default_code();

drop trigger if exists trg_certificates_default_code on public.certificates;
create trigger trg_certificates_default_code
  before insert on public.certificates
  for each row execute function private.assign_default_code();

-- Drop legacy pre-Phase-1 membership table
drop table if exists public.user_memberships cascade;
