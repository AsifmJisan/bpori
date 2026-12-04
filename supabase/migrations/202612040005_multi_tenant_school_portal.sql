-- ============================================================================
-- Bpori.com (বই পড়ি) — Multi-Tenant SaaS School Portal Extension (0005)
-- Enables any institution created in the Super Admin dashboard to run its own
-- public website & full school management portal at bpori.com/<slug>.
-- ============================================================================

-- 1. Extend institutions with customizable public website & school portal fields
alter table public.institutions
  add column if not exists short_name text not null default '',
  add column if not exists tagline text not null default '',
  add column if not exists established_year text not null default '',
  add column if not exists current_session text not null default '2026',
  add column if not exists hero_title text not null default '',
  add column if not exists hero_subtitle text not null default '',
  add column if not exists principal_name text not null default '',
  add column if not exists principal_message text not null default '',
  add column if not exists admission_open boolean not null default true,
  add column if not exists theme_color text not null default '#0f172a';

-- Prevent slugs from colliding with platform routes
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'institutions_slug_format_chk'
  ) then
    alter table public.institutions
      add constraint institutions_slug_format_chk
      check (
        slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
        and slug not in (
          'api', 'auth', 'auth-callback', 'dashboard', 'login',
          'register', 'reset-password', 'super-admin', 'admin', '_next'
        )
      );
  end if;
end $$;

-- Update seeded FISC institution with full public landing defaults
update public.institutions
set
  short_name = case when short_name = '' then 'FISC' else short_name end,
  tagline = case when tagline = '' then 'Empowering Future Leaders Through Quality Education' else tagline end,
  established_year = case when established_year = '' then '2016' else established_year end,
  current_session = case when current_session = '' then '2026' else current_session end,
  hero_title = case when hero_title = '' then 'Future International School & College' else hero_title end,
  hero_subtitle = case when hero_subtitle = '' then 'Modern, disciplined, and technology-enabled education in Keraniganj, Dhaka.' else hero_subtitle end,
  principal_name = case when principal_name = '' then 'Principal, FISC' else principal_name end,
  principal_message = case when principal_message = '' then 'Welcome to Future International School & College. We nurture academic excellence, character, and curiosity.' else principal_message end
where slug = 'fisc';

-- 2. Admissions table (public inquiries & admin enrollment)
create table if not exists public.admissions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  applicant_name text not null,
  applying_class_id uuid not null references public.classes(id) on delete restrict,
  preferred_section text not null default 'A',
  guardian_name text not null,
  guardian_phone text not null,
  email text not null default '',
  previous_school text not null default '',
  date_of_birth text not null default '',
  gender text not null default 'Male',
  address text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'enrolled', 'rejected')),
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists admissions_inst_status_idx on public.admissions (institution_id, status, created_at desc);
create index if not exists admissions_class_idx on public.admissions (applying_class_id);

-- 3. Assignments table
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  title text not null,
  class_id uuid not null references public.classes(id) on delete cascade,
  section_id uuid references public.sections(id) on delete set null,
  subject_name text not null,
  teacher_name text not null default '',
  due_date date not null,
  description text not null default '',
  status text not null default 'active' check (status in ('active', 'closed')),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists assignments_inst_class_idx on public.assignments (institution_id, class_id);

-- 4. Exam schedules (supports subject name directly or linked subject_id)
create table if not exists public.exam_schedules (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  examination_id uuid not null references public.examinations(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  subject_name text not null,
  exam_date date not null,
  start_time text not null default '10:00 AM',
  end_time text not null default '01:00 PM',
  room text not null default 'Hall A',
  full_marks integer not null default 100 check (full_marks > 0),
  pass_marks integer not null default 33 check (pass_marks >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists exam_schedules_inst_exam_idx on public.exam_schedules (institution_id, examination_id);
create index if not exists exam_schedules_class_idx on public.exam_schedules (class_id);

-- 5. Student fee payment receipts (per institution)
create table if not exists public.student_fee_payments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  receipt_no text not null,
  student_id uuid not null references public.students(id) on delete cascade,
  fee_record_id uuid references public.fee_records(id) on delete set null,
  amount numeric(12, 2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash', 'bkash', 'nagad', 'bank', 'card')),
  collected_by_name text not null default 'Administrator',
  collected_by uuid references public.profiles(id) on delete set null,
  notes text not null default '',
  paid_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, receipt_no)
);

create index if not exists student_fee_payments_inst_paid_idx on public.student_fee_payments (institution_id, paid_at desc);
create index if not exists student_fee_payments_student_idx on public.student_fee_payments (student_id);
create index if not exists student_fee_payments_fee_record_idx on public.student_fee_payments (fee_record_id);

-- 6. Institutional expenses (for accounting ledger)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  title text not null,
  category text not null default 'other' check (category in ('salary', 'utility', 'maintenance', 'supplies', 'other')),
  amount numeric(12, 2) not null check (amount > 0),
  paid_to text not null default '',
  method text not null default 'cash',
  notes text not null default '',
  expense_date date not null default current_date,
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists expenses_inst_date_idx on public.expenses (institution_id, expense_date desc);

-- 7. Enable & Force RLS + Policies + Grants on new tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'admissions',
    'assignments',
    'exam_schedules',
    'student_fee_payments',
    'expenses'
  ]
  loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('alter table public.%I force row level security', tbl);
    execute format('revoke all on public.%I from anon', tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tbl);
  end loop;
end $$;

-- Admissions RLS
create policy admissions_select on public.admissions
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'view_students'))
    or (select private.has_institution_role(institution_id, array['institution_admin']))
  );

create policy admissions_manage on public.admissions
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (
      (
        (select private.has_institution_permission(institution_id, 'add_students'))
        or (select private.has_institution_role(institution_id, array['institution_admin']))
      )
      and (select private.has_valid_subscription(institution_id))
    )
  )
  with check (
    (select private.is_super_admin())
    or (
      (
        (select private.has_institution_permission(institution_id, 'add_students'))
        or (select private.has_institution_role(institution_id, array['institution_admin']))
      )
      and (select private.has_valid_subscription(institution_id))
    )
  );

-- Assignments RLS
create policy assignments_select on public.assignments
  for select to authenticated
  using ((select private.is_super_admin()) or (select private.is_institution_member(institution_id)));

create policy assignments_manage on public.assignments
  for all to authenticated
  using (
    (select private.is_super_admin())
    or (
      (
        (select private.has_institution_role(institution_id, array['institution_admin', 'teacher']))
      )
      and (select private.has_valid_subscription(institution_id))
    )
  )
  with check (
    (select private.is_super_admin())
    or (
      (
        (select private.has_institution_role(institution_id, array['institution_admin', 'teacher']))
      )
      and (select private.has_valid_subscription(institution_id))
    )
  );

-- Exam Schedules RLS
create policy exam_schedules_select on public.exam_schedules
  for select to authenticated
  using ((select private.is_super_admin()) or (select private.is_institution_member(institution_id)));

create policy exam_schedules_manage on public.exam_schedules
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

-- Student Fee Payments RLS
create policy student_fee_payments_select on public.student_fee_payments
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'manage_payments'))
    or (select private.has_institution_permission(institution_id, 'view_reports'))
  );

create policy student_fee_payments_manage on public.student_fee_payments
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

-- Expenses RLS
create policy expenses_select on public.expenses
  for select to authenticated
  using (
    (select private.is_super_admin())
    or (select private.has_institution_permission(institution_id, 'manage_payments'))
    or (select private.has_institution_permission(institution_id, 'view_reports'))
  );

create policy expenses_manage on public.expenses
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

-- 8. Helper RPC: provision default settings, academic year, grading scale & optional starter classes
create or replace function public.provision_institution_defaults(
  p_institution_id uuid,
  p_seed_sample_classes boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year_id uuid;
  v_cls_id uuid;
  v_cls_name text;
  v_order int := 1;
begin
  if not (select private.is_super_admin())
     and not (select private.has_institution_role(p_institution_id, array['institution_admin'])) then
    raise exception 'Not authorized to provision institution defaults';
  end if;

  insert into public.institution_settings (institution_id)
  values (p_institution_id)
  on conflict (institution_id) do nothing;

  insert into public.academic_years (institution_id, name, start_date, end_date, is_current)
  values (p_institution_id, '2026', '2026-01-01', '2026-12-31', true)
  on conflict (institution_id, name) do update set is_current = true
  returning id into v_year_id;

  insert into public.grading_scales (institution_id, name, is_default)
  values (p_institution_id, 'Standard GPA Scale', true)
  on conflict (institution_id, name) do nothing;

  if p_seed_sample_classes then
    foreach v_cls_name in array array['Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10']
    loop
      insert into public.classes (institution_id, academic_year_id, name, category, sort_order, monthly_fee)
      values (p_institution_id, v_year_id, v_cls_name, 'standard', v_order, 1500 + (v_order * 200))
      on conflict (institution_id, name) do nothing;

      select id into v_cls_id
      from public.classes
      where institution_id = p_institution_id and name = v_cls_name;

      if v_cls_id is not null then
        insert into public.sections (institution_id, class_id, name, room_number)
        values (p_institution_id, v_cls_id, 'A', 'Room ' || (100 + v_order))
        on conflict (institution_id, class_id, name) do nothing;
      end if;

      v_order := v_order + 1;
    end loop;
  end if;
end;
$$;

revoke all on function public.provision_institution_defaults(uuid, boolean) from public, anon;
grant execute on function public.provision_institution_defaults(uuid, boolean) to authenticated;

-- 9. Public tenant RPCs (scoped strictly by active slug; anon never queries tables directly)
create or replace function public.get_public_school_landing(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_inst record;
  v_notices jsonb;
  v_classes jsonb;
  v_students_count int;
  v_teachers_count int;
  v_classes_count int;
begin
  select
    id, slug, code, name, short_name, tagline, institution_type,
    address, phone, email, website, established_year, current_session,
    hero_title, hero_subtitle, principal_name, principal_message,
    admission_open, logo_path, theme_color, status
  into v_inst
  from public.institutions
  where slug = lower(trim(p_slug))
    and status = 'active'
  limit 1;

  if v_inst.id is null then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id,
    'title', n.title,
    'content', n.content,
    'category', n.category,
    'published_at', n.published_at
  ) order by n.published_at desc), '[]'::jsonb)
  into v_notices
  from (
    select id, title, content, category, published_at
    from public.notices
    where institution_id = v_inst.id and is_published = true
    order by published_at desc
    limit 6
  ) n;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'category', c.category
  ) order by c.sort_order, c.name), '[]'::jsonb)
  into v_classes
  from public.classes c
  where c.institution_id = v_inst.id;

  select count(*) into v_students_count from public.students where institution_id = v_inst.id and status = 'active';
  select count(*) into v_teachers_count from public.teachers where institution_id = v_inst.id and status = 'active';
  select count(*) into v_classes_count from public.classes where institution_id = v_inst.id;

  return jsonb_build_object(
    'institution', to_jsonb(v_inst),
    'notices', v_notices,
    'classes', v_classes,
    'stats', jsonb_build_object(
      'students', v_students_count,
      'teachers', v_teachers_count,
      'classes', v_classes_count,
      'founded', v_inst.established_year
    )
  );
end;
$$;

create or replace function public.submit_public_admission(
  p_slug text,
  p_applicant_name text,
  p_applying_class_id uuid,
  p_guardian_name text,
  p_guardian_phone text,
  p_preferred_section text default 'A',
  p_email text default '',
  p_previous_school text default '',
  p_address text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inst_id uuid;
  v_admission_open boolean;
  v_admission_id uuid;
begin
  select id, admission_open
  into v_inst_id, v_admission_open
  from public.institutions
  where slug = lower(trim(p_slug))
    and status = 'active'
  limit 1;

  if v_inst_id is null then
    raise exception 'Institution not found or inactive';
  end if;
  if not v_admission_open then
    raise exception 'Admissions are currently closed for this institution';
  end if;

  insert into public.admissions (
    institution_id, applicant_name, applying_class_id, preferred_section,
    guardian_name, guardian_phone, email, previous_school, address, status
  )
  values (
    v_inst_id, trim(p_applicant_name), p_applying_class_id, coalesce(nullif(trim(p_preferred_section), ''), 'A'),
    trim(p_guardian_name), trim(p_guardian_phone), coalesce(trim(p_email), ''),
    coalesce(trim(p_previous_school), ''), coalesce(trim(p_address), ''), 'pending'
  )
  returning id into v_admission_id;

  return v_admission_id;
end;
$$;

create or replace function public.verify_admit_card(
  p_slug text,
  p_student_code text,
  p_exam_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_inst record;
  v_student record;
  v_exam record;
  v_schedules jsonb;
begin
  select id, slug, name, short_name, address, phone, website, established_year
  into v_inst
  from public.institutions
  where slug = lower(trim(p_slug)) and status = 'active'
  limit 1;

  if v_inst.id is null then
    return null;
  end if;

  select
    s.id, s.student_code, s.full_name as name, s.roll_number as roll,
    s.class_id, c.name as class_name, sec.name as section_name,
    ay.name as session, s.academic_group as department,
    s.father_name as guardian_name, s.photo_path as photo_url
  into v_student
  from public.students s
  join public.classes c on c.id = s.class_id
  left join public.sections sec on sec.id = s.section_id
  left join public.academic_years ay on ay.id = s.academic_year_id
  where s.institution_id = v_inst.id
    and lower(s.student_code) = lower(trim(p_student_code))
  limit 1;

  if v_student.id is null then
    return null;
  end if;

  if p_exam_id is not null then
    select id, name as title, exam_type as term, start_date, end_date
    into v_exam
    from public.examinations
    where id = p_exam_id and institution_id = v_inst.id
    limit 1;
  else
    select id, name as title, exam_type as term, start_date, end_date
    into v_exam
    from public.examinations
    where institution_id = v_inst.id and class_id = v_student.class_id
    order by created_at desc
    limit 1;
  end if;

  if v_exam.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', es.id,
      'classId', es.class_id,
      'subject', es.subject_name,
      'examDate', es.exam_date,
      'startTime', es.start_time,
      'endTime', es.end_time,
      'room', es.room
    ) order by es.exam_date), '[]'::jsonb)
    into v_schedules
    from public.exam_schedules es
    where es.institution_id = v_inst.id
      and es.examination_id = v_exam.id
      and es.class_id = v_student.class_id;
  else
    v_schedules := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'verified', true,
    'school', jsonb_build_object(
      'schoolName', v_inst.name,
      'address', v_inst.address,
      'phone', v_inst.phone,
      'website', v_inst.website,
      'establishedYear', v_inst.established_year
    ),
    'student', jsonb_build_object(
      'id', v_student.id,
      'studentCode', v_student.student_code,
      'name', v_student.name,
      'roll', v_student.roll,
      'classId', v_student.class_id,
      'className', v_student.class_name,
      'sectionName', v_student.section_name,
      'session', coalesce(v_student.session, '2026'),
      'department', v_student.department,
      'guardianName', v_student.guardian_name,
      'photoUrl', v_student.photo_url
    ),
    'exam', case when v_exam.id is not null then to_jsonb(v_exam) else null end,
    'schedules', v_schedules
  );
end;
$$;

create or replace function public.verify_fee_receipt(
  p_slug text,
  p_receipt_no text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_inst record;
  v_pay record;
begin
  select id, slug, name, address, phone, website, established_year
  into v_inst
  from public.institutions
  where slug = lower(trim(p_slug)) and status = 'active'
  limit 1;

  if v_inst.id is null then
    return null;
  end if;

  select
    p.id, p.receipt_no, p.amount, p.method, p.paid_at,
    p.collected_by_name, p.notes,
    s.full_name as student_name, s.student_code, s.roll_number as roll,
    c.name as class_name, sec.name as section_name
  into v_pay
  from public.student_fee_payments p
  join public.students s on s.id = p.student_id
  join public.classes c on c.id = s.class_id
  left join public.sections sec on sec.id = s.section_id
  where p.institution_id = v_inst.id
    and lower(p.receipt_no) = lower(trim(p_receipt_no))
  limit 1;

  if v_pay.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'verified', true,
    'school', jsonb_build_object(
      'schoolName', v_inst.name,
      'address', v_inst.address,
      'phone', v_inst.phone,
      'website', v_inst.website,
      'establishedYear', v_inst.established_year
    ),
    'payment', jsonb_build_object(
      'id', v_pay.id,
      'receiptNo', v_pay.receipt_no,
      'amount', v_pay.amount::text,
      'method', v_pay.method,
      'paidAt', v_pay.paid_at,
      'studentName', v_pay.student_name,
      'studentCode', v_pay.student_code,
      'roll', v_pay.roll,
      'className', v_pay.class_name,
      'sectionName', v_pay.section_name,
      'collectedBy', v_pay.collected_by_name,
      'notes', v_pay.notes
    )
  );
end;
$$;

grant execute on function public.get_public_school_landing(text) to anon, authenticated;
grant execute on function public.submit_public_admission(text, text, uuid, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.verify_admit_card(text, text, uuid) to anon, authenticated;
grant execute on function public.verify_fee_receipt(text, text) to anon, authenticated;

-- Seed default settings/classes/notices for FISC if not already populated
do $$
declare
  v_fisc_id uuid;
  v_year_id uuid;
  v_cls_id uuid;
begin
  select id into v_fisc_id from public.institutions where slug = 'fisc' limit 1;
  if v_fisc_id is not null then
    insert into public.institution_settings (institution_id) values (v_fisc_id) on conflict do nothing;

    insert into public.academic_years (institution_id, name, start_date, end_date, is_current)
    values (v_fisc_id, '2026', '2026-01-01', '2026-12-31', true)
    on conflict (institution_id, name) do update set is_current = true
    returning id into v_year_id;

    insert into public.grading_scales (institution_id, name, is_default)
    values (v_fisc_id, 'Standard GPA Scale', true)
    on conflict (institution_id, name) do nothing;

    if not exists (select 1 from public.classes where institution_id = v_fisc_id) then
      insert into public.classes (institution_id, academic_year_id, name, category, sort_order, monthly_fee)
      values
        (v_fisc_id, v_year_id, 'Class 6', 'standard', 1, 1500),
        (v_fisc_id, v_year_id, 'Class 7', 'standard', 2, 1600),
        (v_fisc_id, v_year_id, 'Class 8', 'standard', 3, 1800),
        (v_fisc_id, v_year_id, 'Class 9', 'standard', 4, 2000),
        (v_fisc_id, v_year_id, 'Class 10', 'standard', 5, 2200);

      for v_cls_id in select id from public.classes where institution_id = v_fisc_id loop
        insert into public.sections (institution_id, class_id, name, room_number)
        values (v_fisc_id, v_cls_id, 'A', 'Room 101')
        on conflict (institution_id, class_id, name) do nothing;
      end loop;
    end if;

    if not exists (select 1 from public.notices where institution_id = v_fisc_id) then
      insert into public.notices (institution_id, title, content, category, is_published)
      values (
        v_fisc_id,
        'Admissions Open for Session 2026',
        'Online admission inquiries are now open for Class 6 through Class 10. Submit your application on the public school page.',
        'admission',
        true
      );
    end if;
  end if;
end $$;
