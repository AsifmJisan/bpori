import { createClient, type AuthChangeEvent, type Session, type SupabaseClient } from '@supabase/supabase-js';

// Public values only. The publishable/anon key is safe in browser code; RLS protects all data.
// NEVER put the service_role or secret key here or anywhere in the frontend.
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://dlxefnznmhinzhdpdccg.supabase.co';
export const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'sb_publishable_yQn3djw1riagyM5z7jq_Hg_an5pwHtt';
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.bpori.com';

const PERSIST_FLAG = 'bpori_persist';
const OK_HOSTS = ['bpori.com', 'www.bpori.com', 'localhost', '127.0.0.1'];

function isAllowedHost(hostname: string): boolean {
  return (
    OK_HOSTS.includes(hostname) ||
    hostname.endsWith('.vercel.app') ||
    hostname.endsWith('.workers.dev') ||
    hostname.endsWith('.pages.dev')
  );
}

function isPersistent(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(PERSIST_FLAG) !== '0';
  } catch {
    return true;
  }
}

const authStorage = {
  getItem: (key: string): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      return window.sessionStorage.getItem(key) ?? window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    if (typeof window === 'undefined') return;
    try {
      const [primary, secondary] = isPersistent()
        ? [window.localStorage, window.sessionStorage]
        : [window.sessionStorage, window.localStorage];
      primary.setItem(key, value);
      secondary.removeItem(key);
    } catch {
      // ignore storage errors
    }
  },
  removeItem: (key: string): void => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  },
};

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        storage: authStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    });
  }
  return client;
}

export function setRemember(on: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PERSIST_FLAG, on ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function getRedirectOrigin(): string {
  if (typeof window === 'undefined') return SITE_URL;
  return isAllowedHost(window.location.hostname) ? window.location.origin : SITE_URL;
}

export interface UserProfile {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  approval_status?: 'pending' | 'approved' | 'rejected' | 'suspended';
  is_active?: boolean;
}

export interface InstitutionMembership {
  role: string;
  institution_id: string | null;
  institution_name?: string | null;
  institution_slug?: string | null;
  is_active: boolean;
}

export async function signUp(email: string, password: string, fullName?: string) {
  return getSupabaseClient().auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName ?? '' },
      emailRedirectTo: `${getRedirectOrigin()}/auth-callback`,
    },
  });
}

export const signIn = (email: string, password: string) =>
  getSupabaseClient().auth.signInWithPassword({ email, password });

export const signOut = () => getSupabaseClient().auth.signOut();

export const sendPasswordReset = (email: string) =>
  getSupabaseClient().auth.resetPasswordForEmail(email, {
    redirectTo: `${getRedirectOrigin()}/reset-password`,
  });

export const updatePassword = (newPassword: string) =>
  getSupabaseClient().auth.updateUser({ password: newPassword });

export const signInWithGoogle = () =>
  getSupabaseClient().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${getRedirectOrigin()}/auth-callback` },
  });

export async function getSession(): Promise<Session | null> {
  const { data } = await getSupabaseClient().auth.getSession();
  return data.session;
}

export const onAuthChange = (cb: (event: AuthChangeEvent, session: Session | null) => void) =>
  getSupabaseClient().auth.onAuthStateChange((event, session) => cb(event, session));

export async function getMyProfile(): Promise<UserProfile | null> {
  const session = await getSession();
  if (!session) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, phone, avatar_url, approval_status, is_active')
    .eq('id', session.user.id)
    .single();
  if (!error) return data as UserProfile;

  // Fallback before migration 0006
  const { data: legacyData, error: legacyErr } = await supabase
    .from('profiles')
    .select('id, full_name, email, phone, avatar_url')
    .eq('id', session.user.id)
    .single();
  return legacyErr ? null : (legacyData as UserProfile);
}

/**
 * Loads the current user's active role memberships.
 * Checks platform_admins (Super Admin) and institution_members (Phase 2 schema),
 * falling back to legacy user_memberships if the Phase 2 migration has not been applied yet.
 */
export async function getMyMemberships(): Promise<InstitutionMembership[]> {
  const session = await getSession();
  if (!session) return [];
  const supabase = getSupabaseClient();
  const results: InstitutionMembership[] = [];

  const { data: superAdmin, error: saErr } = await supabase
    .from('platform_admins')
    .select('is_active')
    .eq('user_id', session.user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (!saErr && superAdmin) {
    results.push({
      role: 'super_admin',
      institution_id: null,
      institution_name: 'Global / Platform',
      institution_slug: null,
      is_active: true,
    });
  }

  const { data: instMembers, error: imErr } = await supabase
    .from('institution_members')
    .select('role, institution_id, is_active, institutions(name, slug)')
    .eq('user_id', session.user.id)
    .eq('is_active', true);

  if (!imErr && Array.isArray(instMembers)) {
    for (const row of instMembers) {
      const inst = Array.isArray(row.institutions) ? row.institutions[0] : row.institutions;
      results.push({
        role: row.role,
        institution_id: row.institution_id,
        institution_name: inst?.name ?? null,
        institution_slug: inst?.slug ?? null,
        is_active: row.is_active,
      });
    }
  }

  // Fallback for pre-migration environments or legacy rows still in user_memberships
  if (results.length === 0) {
    const { data: legacy } = await supabase
      .from('user_memberships')
      .select('role, institution_id, is_active')
      .eq('user_id', session.user.id)
      .eq('is_active', true);

    if (Array.isArray(legacy)) {
      for (const row of legacy) {
        results.push({
          role: row.role,
          institution_id: row.institution_id,
          is_active: row.is_active,
        });
      }
    }
  }

  return results;
}
