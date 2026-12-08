-- ============================================================================
-- Bpori.com (বই পড়ি) — Fix profiles.updated_at trigger failure (0008)
-- Pre-existing Supabase projects may have public.profiles without created_at
-- or updated_at, causing `trg_profiles_updated_at` (`set_updated_at()`) to fail
-- with: record "new" has no field "updated_at" on any UPDATE to public.profiles.
-- ============================================================================

alter table public.profiles
  add column if not exists created_at timestamptz not null default timezone('utc', now()),
  add column if not exists updated_at timestamptz not null default timezone('utc', now());

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();
