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
