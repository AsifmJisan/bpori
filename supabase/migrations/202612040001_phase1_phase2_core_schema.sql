-- ============================================================================
-- Bpori.com (বই পড়ি) — Phase 1 & Phase 2 Core Multi-Tenant Database Schema
-- Target: Supabase PostgreSQL 15+
-- Principle: One platform, multiple institutions, strict institution_id isolation.
-- ============================================================================

create extension if not exists pgcrypto;

-- Non-exposed schema for internal RLS security helpers
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Shared updated_at trigger helper
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. PROFILES (1:1 with auth.users; never holds authorization roles)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  phone text not null default '',
  avatar_url text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists profiles_email_idx on public.profiles (lower(email));

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Automatically provision a profile row on auth.users signup (no role assigned)
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 2. PLATFORM ADMINS (Central Super Admin authorization — DB/service_role only)
-- ----------------------------------------------------------------------------
create table if not exists public.platform_admins (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  is_active boolean not null default true,
  mfa_enforced boolean not null default false,
  notes text not null default '',
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_platform_admins_updated_at on public.platform_admins;
create trigger trg_platform_admins_updated_at
  before update on public.platform_admins
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. SUBSCRIPTION PLANS (Managed by Super Admin)
-- ----------------------------------------------------------------------------
create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null default '',
  price_bdt numeric(12, 2) not null default 0 check (price_bdt >= 0),
  duration_days integer not null default 30 check (duration_days > 0),
  student_limit integer not null default 200 check (student_limit > 0),
  staff_limit integer not null default 25 check (staff_limit > 0),
  storage_limit_mb integer not null default 1024 check (storage_limit_mb > 0),
  enabled_modules jsonb not null default '["students","admissions","classes","teachers","staff","subjects","exams","marks","results","marksheets","certificates","attendance","fees","notices","reports"]'::jsonb,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_subscription_plans_updated_at on public.subscription_plans;
create trigger trg_subscription_plans_updated_at
  before update on public.subscription_plans
  for each row execute function public.set_updated_at();

insert into public.subscription_plans (code, name, description, price_bdt, duration_days, student_limit, staff_limit, storage_limit_mb, sort_order)
values
  ('basic', 'Basic', 'Small schools and coaching centres', 1500.00, 30, 200, 20, 1024, 1),
  ('standard', 'Standard', 'Growing educational institutions', 3500.00, 30, 800, 60, 5120, 2),
  ('premium', 'Premium', 'Larger schools and colleges', 7000.00, 30, 3000, 200, 20480, 3),
  ('custom', 'Custom', 'Institutions requiring special features', 0.00, 365, 10000, 1000, 102400, 4)
on conflict (code) do nothing;

-- ----------------------------------------------------------------------------
-- 4. INSTITUTIONS (Tenants)
-- ----------------------------------------------------------------------------
create table if not exists public.institutions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  code text not null unique,
  name text not null,
  institution_type text not null default 'school'
    check (institution_type in ('school', 'college', 'school_and_college', 'coaching_centre', 'madrasah', 'other')),
  eiin text not null default '',
  contact_person text not null,
  phone text not null,
  email text not null,
  address text not null,
  website text not null default '',
  logo_path text not null default '',
  desired_plan_code text not null default 'basic',
  status text not null default 'pending'
    check (status in ('pending', 'active', 'suspended', 'deactivated', 'rejected')),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists institutions_status_idx on public.institutions (status);
create index if not exists institutions_created_by_idx on public.institutions (created_by);

drop trigger if exists trg_institutions_updated_at on public.institutions;
create trigger trg_institutions_updated_at
  before update on public.institutions
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. INSTITUTION MEMBERS (Institution-specific roles & granular permissions)
-- ----------------------------------------------------------------------------
create table if not exists public.institution_members (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null
    check (role in ('institution_admin', 'staff', 'teacher', 'student', 'guardian')),
  permissions jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  invited_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, user_id)
);

create index if not exists institution_members_user_idx on public.institution_members (user_id, is_active);
create index if not exists institution_members_inst_role_idx on public.institution_members (institution_id, role, is_active);

drop trigger if exists trg_institution_members_updated_at on public.institution_members;
create trigger trg_institution_members_updated_at
  before update on public.institution_members
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. SUBSCRIPTIONS & PAYMENTS
-- ----------------------------------------------------------------------------
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  plan_id uuid not null references public.subscription_plans(id) on delete restrict,
  status text not null default 'pending'
    check (status in ('trial', 'pending', 'active', 'expired', 'suspended', 'cancelled')),
  starts_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz not null,
  auto_renew boolean not null default false,
  custom_limits jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists subscriptions_inst_status_idx on public.subscriptions (institution_id, status, expires_at desc);
create index if not exists subscriptions_plan_id_idx on public.subscriptions (plan_id);

drop trigger if exists trg_subscriptions_updated_at on public.subscriptions;
create trigger trg_subscriptions_updated_at
  before update on public.subscriptions
  for each row execute function public.set_updated_at();

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  plan_id uuid not null references public.subscription_plans(id) on delete restrict,
  amount_bdt numeric(12, 2) not null check (amount_bdt >= 0),
  method text not null default 'bkash'
    check (method in ('bkash', 'nagad', 'bank', 'qr', 'gateway', 'cash')),
  transaction_ref text not null default '',
  sender_number text not null default '',
  receipt_path text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'rejected', 'refunded')),
  submitted_by uuid references public.profiles(id) on delete set null,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists payments_inst_status_idx on public.payments (institution_id, status, created_at desc);
create index if not exists payments_subscription_idx on public.payments (subscription_id);
create index if not exists payments_plan_idx on public.payments (plan_id);

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. INSTITUTION SETTINGS
-- ----------------------------------------------------------------------------
create table if not exists public.institution_settings (
  institution_id uuid primary key references public.institutions(id) on delete cascade,
  enabled_modules jsonb not null default '["students","admissions","classes","teachers","staff","subjects","exams","marks","results","marksheets","certificates","attendance","fees","notices","reports"]'::jsonb,
  marksheet_config jsonb not null default '{"showPhoto":true,"showPosition":true,"headTeacherTitle":"Principal / Head Teacher"}'::jsonb,
  certificate_templates jsonb not null default '{}'::jsonb,
  communication_config jsonb not null default '{"enableWhatsApp":true,"enableCall":true,"enableSms":true}'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_institution_settings_updated_at on public.institution_settings;
create trigger trg_institution_settings_updated_at
  before update on public.institution_settings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. ACADEMIC SESSIONS, CLASSES, SECTIONS
-- ----------------------------------------------------------------------------
create table if not exists public.academic_years (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  name text not null,
  start_date date not null,
  end_date date not null,
  is_current boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, name)
);

create index if not exists academic_years_inst_idx on public.academic_years (institution_id, is_current);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  name text not null,
  category text not null default 'standard' check (category in ('standard', 'coaching')),
  sort_order integer not null default 0,
  monthly_fee numeric(12, 2) not null default 0 check (monthly_fee >= 0),
  capacity integer not null default 60 check (capacity > 0),
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, name)
);

create index if not exists classes_inst_idx on public.classes (institution_id, sort_order);
create index if not exists classes_year_idx on public.classes (academic_year_id);

create table if not exists public.sections (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  name text not null,
  room_number text not null default '',
  class_teacher_member_id uuid references public.institution_members(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, class_id, name)
);

create index if not exists sections_inst_class_idx on public.sections (institution_id, class_id);
create index if not exists sections_teacher_member_idx on public.sections (class_teacher_member_id);

-- ----------------------------------------------------------------------------
-- 9. GUARDIANS & STUDENTS
-- ----------------------------------------------------------------------------
create table if not exists public.guardians (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  full_name text not null,
  relation text not null default 'Parent',
  phone text not null,
  email text not null default '',
  address text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists guardians_inst_idx on public.guardians (institution_id);
create index if not exists guardians_user_idx on public.guardians (user_id);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  student_code text not null,
  admission_number text not null default '',
  user_id uuid references public.profiles(id) on delete set null,
  guardian_id uuid references public.guardians(id) on delete set null,
  full_name text not null,
  father_name text not null default '',
  mother_name text not null default '',
  date_of_birth date,
  gender text not null default 'Male' check (gender in ('Male', 'Female', 'Other')),
  class_id uuid not null references public.classes(id) on delete restrict,
  section_id uuid references public.sections(id) on delete set null,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  roll_number text not null default '',
  academic_group text not null default 'General',
  phone text not null default '',
  guardian_phone text not null default '',
  address text not null default '',
  photo_path text not null default '',
  admission_date date not null default current_date,
  status text not null default 'active' check (status in ('active', 'inactive', 'transferred', 'graduated')),
  extra_fields jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, student_code)
);

create index if not exists students_inst_status_idx on public.students (institution_id, status);
create index if not exists students_inst_class_sec_idx on public.students (institution_id, class_id, section_id);
create index if not exists students_inst_roll_idx on public.students (institution_id, roll_number);
create index if not exists students_user_idx on public.students (user_id);
create index if not exists students_guardian_idx on public.students (guardian_id);

drop trigger if exists trg_students_updated_at on public.students;
create trigger trg_students_updated_at
  before update on public.students
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. TEACHERS, STAFF, SUBJECTS & TEACHER ASSIGNMENTS
-- ----------------------------------------------------------------------------
create table if not exists public.teachers (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  member_id uuid references public.institution_members(id) on delete set null,
  employee_code text not null,
  full_name text not null,
  designation text not null default 'Assistant Teacher',
  primary_subject text not null default '',
  phone text not null,
  email text not null default '',
  qualification text not null default '',
  salary numeric(12, 2) not null default 0 check (salary >= 0),
  status text not null default 'active' check (status in ('active', 'on_leave', 'inactive')),
  joined_at date not null default current_date,
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, employee_code)
);

create index if not exists teachers_inst_idx on public.teachers (institution_id, status);
create index if not exists teachers_member_idx on public.teachers (member_id);

create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  member_id uuid references public.institution_members(id) on delete set null,
  employee_code text not null,
  full_name text not null,
  job_title text not null,
  department text not null default 'Administration',
  phone text not null,
  email text not null default '',
  salary numeric(12, 2) not null default 0 check (salary >= 0),
  shift text not null default 'Morning',
  status text not null default 'active' check (status in ('active', 'on_leave', 'inactive')),
  joined_at date not null default current_date,
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, employee_code)
);

create index if not exists staff_inst_idx on public.staff (institution_id, status);
create index if not exists staff_member_idx on public.staff (member_id);

create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  code text not null default '',
  name text not null,
  is_compulsory boolean not null default true,
  max_marks integer not null default 100 check (max_marks > 0),
  pass_marks integer not null default 33 check (pass_marks >= 0),
  practical_marks integer not null default 0 check (practical_marks >= 0),
  weightage numeric(5, 2) not null default 1.00 check (weightage > 0),
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, class_id, name)
);

create index if not exists subjects_inst_class_idx on public.subjects (institution_id, class_id);

create table if not exists public.teacher_assignments (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  section_id uuid references public.sections(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, teacher_id, class_id, section_id, subject_id)
);

create index if not exists teacher_assignments_inst_teacher_idx on public.teacher_assignments (institution_id, teacher_id);
create index if not exists teacher_assignments_class_subj_idx on public.teacher_assignments (class_id, subject_id);

-- ----------------------------------------------------------------------------
-- 11. GRADING SCALES, EXAMINATIONS, EXAM SUBJECTS & MARKS
-- ----------------------------------------------------------------------------
create table if not exists public.grading_scales (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  rules jsonb not null default '[{"min":80,"max":100,"grade":"A+","gpa":5.0},{"min":70,"max":79,"grade":"A","gpa":4.0},{"min":60,"max":69,"grade":"A-","gpa":3.5},{"min":50,"max":59,"grade":"B","gpa":3.0},{"min":40,"max":49,"grade":"C","gpa":2.0},{"min":33,"max":39,"grade":"D","gpa":1.0},{"min":0,"max":32,"grade":"F","gpa":0.0}]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, name)
);

create index if not exists grading_scales_inst_idx on public.grading_scales (institution_id);

create table if not exists public.examinations (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  class_id uuid not null references public.classes(id) on delete cascade,
  grading_scale_id uuid references public.grading_scales(id) on delete set null,
  name text not null,
  exam_type text not null default 'term'
    check (exam_type in ('first_term', 'second_term', 'half_yearly', 'annual', 'test', 'model_test', 'weekly', 'term')),
  start_date date,
  end_date date,
  is_published boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, class_id, name)
);

create index if not exists examinations_inst_idx on public.examinations (institution_id, class_id);
create index if not exists examinations_year_idx on public.examinations (academic_year_id);

create table if not exists public.exam_subjects (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  examination_id uuid not null references public.examinations(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  exam_date date,
  full_marks integer not null default 100 check (full_marks > 0),
  pass_marks integer not null default 33 check (pass_marks >= 0),
  practical_full_marks integer not null default 0 check (practical_full_marks >= 0),
  unique (institution_id, examination_id, subject_id)
);

create index if not exists exam_subjects_inst_exam_idx on public.exam_subjects (institution_id, examination_id);
create index if not exists exam_subjects_subj_idx on public.exam_subjects (subject_id);

create table if not exists public.marks (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  examination_id uuid not null references public.examinations(id) on delete cascade,
  exam_subject_id uuid not null references public.exam_subjects(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  marks_obtained numeric(6, 2) not null default 0 check (marks_obtained >= 0),
  practical_marks numeric(6, 2) not null default 0 check (practical_marks >= 0),
  total_marks numeric(6, 2) generated always as (marks_obtained + practical_marks) stored,
  grade text not null default '',
  gpa numeric(3, 2) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'published')),
  entered_by uuid references public.profiles(id) on delete set null,
  edited_by uuid references public.profiles(id) on delete set null,
  approved_by uuid references public.profiles(id) on delete set null,
  entered_at timestamptz not null default timezone('utc', now()),
  approved_at timestamptz,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, exam_subject_id, student_id)
);

create index if not exists marks_inst_exam_idx on public.marks (institution_id, examination_id);
create index if not exists marks_student_idx on public.marks (student_id);
create index if not exists marks_exam_subject_idx on public.marks (exam_subject_id);

drop trigger if exists trg_marks_updated_at on public.marks;
create trigger trg_marks_updated_at
  before update on public.marks
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 12. ATTENDANCE, FEE RECORDS, NOTICES, COMMUNICATION LOGS, CERTIFICATES
-- ----------------------------------------------------------------------------
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  attendance_date date not null,
  target_type text not null default 'student' check (target_type in ('student', 'teacher', 'staff')),
  student_id uuid references public.students(id) on delete cascade,
  teacher_id uuid references public.teachers(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  section_id uuid references public.sections(id) on delete set null,
  status text not null default 'present' check (status in ('present', 'absent', 'late', 'leave')),
  check_in_at timestamptz,
  check_out_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'biometric')),
  remarks text not null default '',
  marked_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  check (
    (target_type = 'student' and student_id is not null and teacher_id is null and staff_id is null) or
    (target_type = 'teacher' and teacher_id is not null and student_id is null and staff_id is null) or
    (target_type = 'staff' and staff_id is not null and student_id is null and teacher_id is null)
  )
);

create index if not exists attendance_inst_date_idx on public.attendance (institution_id, attendance_date desc);
create unique index if not exists attendance_student_day_uidx
  on public.attendance (institution_id, student_id, attendance_date) where student_id is not null;
create unique index if not exists attendance_teacher_day_uidx
  on public.attendance (institution_id, teacher_id, attendance_date) where teacher_id is not null;
create unique index if not exists attendance_staff_day_uidx
  on public.attendance (institution_id, staff_id, attendance_date) where staff_id is not null;

create table if not exists public.fee_records (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  title text not null,
  category text not null default 'tuition' check (category in ('tuition', 'previous_due', 'exam', 'admission', 'other')),
  billing_month text not null default '',
  amount numeric(12, 2) not null check (amount >= 0),
  paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0),
  status text not null default 'unpaid' check (status in ('unpaid', 'partial', 'paid')),
  due_date date,
  receipt_no text not null default '',
  payment_method text not null default 'cash',
  collected_by uuid references public.profiles(id) on delete set null,
  paid_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists fee_records_inst_student_idx on public.fee_records (institution_id, student_id, status);

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  title text not null,
  content text not null,
  category text not null default 'general'
    check (category in ('general', 'examination', 'holiday', 'admission', 'fee_reminder', 'parent_meeting')),
  is_published boolean not null default true,
  published_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists notices_inst_pub_idx on public.notices (institution_id, is_published, published_at desc);

create table if not exists public.communication_logs (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'call', 'sms', 'email')),
  recipient_type text not null default 'student',
  recipient_id uuid,
  recipient_phone text not null default '',
  message text not null default '',
  status text not null default 'initiated' check (status in ('initiated', 'queued', 'sent', 'failed')),
  sent_by uuid references public.profiles(id) on delete set null,
  sent_at timestamptz not null default timezone('utc', now())
);

create index if not exists communication_logs_inst_idx on public.communication_logs (institution_id, sent_at desc);

create table if not exists public.certificates (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  certificate_type text not null
    check (certificate_type in ('testimonial', 'transfer', 'character', 'study', 'completion')),
  serial_no text not null,
  issued_date date not null default current_date,
  payload jsonb not null default '{}'::jsonb,
  issued_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  unique (institution_id, serial_no)
);

create index if not exists certificates_inst_student_idx on public.certificates (institution_id, student_id);

-- ----------------------------------------------------------------------------
-- 13. AUDIT LOGS & SUPPORT TICKETS
-- ----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid references public.institutions(id) on delete set null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  actor_role text not null default '',
  is_super_admin_support_access boolean not null default false,
  action text not null,
  target_table text not null default '',
  target_id text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists audit_logs_inst_created_idx on public.audit_logs (institution_id, created_at desc);
create index if not exists audit_logs_actor_idx on public.audit_logs (actor_user_id, created_at desc);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.institutions(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  subject text not null,
  description text not null,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists support_tickets_inst_status_idx on public.support_tickets (institution_id, status);

drop trigger if exists trg_support_tickets_updated_at on public.support_tickets;
create trigger trg_support_tickets_updated_at
  before update on public.support_tickets
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 14. SEED PILOT TENANT RECORD: FISC (Future International School & College)
-- ----------------------------------------------------------------------------
insert into public.institutions (
  slug,
  code,
  name,
  institution_type,
  contact_person,
  phone,
  email,
  address,
  website,
  desired_plan_code,
  status
)
values (
  'fisc',
  'BPORI-FISC-001',
  'Future International School & College',
  'school_and_college',
  'Principal / Administrator',
  '+8801700000000',
  'info@bpori.com',
  'Keraniganj, Dhaka',
  'https://bpori.com/fisc',
  'standard',
  'active'
)
on conflict (slug) do nothing;
