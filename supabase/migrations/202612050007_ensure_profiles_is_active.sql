-- ============================================================================
-- Bpori SaaS — Ensure profiles.is_active & approval_status exist on upgraded DBs
-- (Pre-existing Supabase projects may already have public.profiles without is_active)
-- ============================================================================

alter table public.profiles
  add column if not exists phone text not null default '',
  add column if not exists avatar_url text not null default '',
  add column if not exists is_active boolean not null default true,
  add column if not exists approval_status text not null default 'approved',
  add column if not exists approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists approved_at timestamptz;
