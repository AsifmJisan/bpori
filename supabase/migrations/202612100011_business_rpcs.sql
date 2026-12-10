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
