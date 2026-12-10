import type { Session } from '@supabase/supabase-js';
import { getSession, getSupabaseClient } from '@/lib/supabase/client';

export class TenantAuthError extends Error {
  code: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'INACTIVE' | 'NOT_FOUND';
  constructor(
    code: 'UNAUTHENTICATED' | 'FORBIDDEN' | 'INACTIVE' | 'NOT_FOUND',
    message: string
  ) {
    super(message);
    this.name = 'TenantAuthError';
    this.code = code;
  }
}

export interface TenantAuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  isSuperAdmin: boolean;
  permissions: Record<string, boolean>;
  avatarInitials: string;
}

export interface TenantSchoolSummary {
  id: string;
  slug: string;
  schoolName: string;
  shortName: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  establishedYear: string;
  currentSession: string;
  heroTitle: string;
  heroSubtitle: string;
  principalName: string;
  principalMessage: string;
  admissionOpen: boolean;
  status: string;
}

export interface TenantInstitution {
  id: string;
  slug: string;
  code: string;
  name: string;
  shortName: string;
  tagline: string;
  institutionType: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  establishedYear: string;
  currentSession: string;
  heroTitle: string;
  heroSubtitle: string;
  principalName: string;
  principalMessage: string;
  admissionOpen: boolean;
  logoPath: string;
  themeColor: string;
  status: string;
}

export interface TenantAuthContext {
  user: TenantAuthUser;
  school: TenantSchoolSummary;
  institution: TenantInstitution;
}

const CACHE_TTL_MS = 60_000;
let sessionCache: { session: Session; expiresAt: number } | null = null;
let inFlightSession: Promise<Session | null> | null = null;
const tenantCache = new Map<string, { data: TenantInstitution; expiresAt: number }>();
const inFlightTenant = new Map<string, Promise<TenantInstitution>>();
const authContextCache = new Map<string, { data: TenantAuthContext; expiresAt: number }>();
const inFlightAuthContext = new Map<string, Promise<TenantAuthContext>>();
let authListenerBound = false;
let lastBoundUserId: string | null = null;

export function clearTenantCache(slug?: string): void {
  if (slug) {
    const key = slug.toLowerCase().trim();
    tenantCache.delete(key);
    inFlightTenant.delete(key);
    for (const k of Array.from(authContextCache.keys())) {
      if (k.endsWith(`:${key}`)) authContextCache.delete(k);
    }
    for (const k of Array.from(inFlightAuthContext.keys())) {
      if (k.endsWith(`:${key}`)) inFlightAuthContext.delete(k);
    }
    return;
  }
  sessionCache = null;
  inFlightSession = null;
  tenantCache.clear();
  inFlightTenant.clear();
  authContextCache.clear();
  inFlightAuthContext.clear();
}

function bindAuthCacheInvalidation(): void {
  if (authListenerBound || typeof window === 'undefined') return;
  authListenerBound = true;
  getSupabaseClient().auth.onAuthStateChange((event, session) => {
    const nextUserId = session?.user?.id ?? null;
    if (event === 'SIGNED_OUT' || !nextUserId) {
      lastBoundUserId = null;
      clearTenantCache();
    } else if (event === 'USER_UPDATED' || (event === 'SIGNED_IN' && nextUserId !== lastBoundUserId)) {
      lastBoundUserId = nextUserId;
      clearTenantCache();
    }
  });
}

export function mapInstitution(row: Record<string, unknown>): TenantInstitution {
  const name = String(row.name ?? '');
  return {
    id: String(row.id),
    slug: String(row.slug ?? ''),
    code: String(row.code ?? ''),
    name,
    shortName: String(row.short_name || name.slice(0, 6).toUpperCase()),
    tagline: String(row.tagline ?? ''),
    institutionType: String(row.institution_type ?? 'school'),
    address: String(row.address ?? ''),
    phone: String(row.phone ?? ''),
    email: String(row.email ?? ''),
    website: String(row.website ?? ''),
    establishedYear: String(row.established_year ?? ''),
    currentSession: String(row.current_session ?? '2026'),
    heroTitle: String(row.hero_title || name),
    heroSubtitle: String(row.hero_subtitle ?? ''),
    principalName: String(row.principal_name ?? ''),
    principalMessage: String(row.principal_message ?? ''),
    admissionOpen: Boolean(row.admission_open ?? true),
    logoPath: String(row.logo_path ?? ''),
    themeColor: String(row.theme_color ?? '#0f172a'),
    status: String(row.status ?? 'active'),
  };
}

export async function resolveStorageUrl(pathOrUrl: string | null | undefined): Promise<string> {
  if (!pathOrUrl) return '';
  if (
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://') ||
    pathOrUrl.startsWith('data:')
  ) {
    return pathOrUrl;
  }
  const { data } = await getSupabaseClient()
    .storage.from('institution-assets')
    .createSignedUrl(pathOrUrl, 3600);
  return data?.signedUrl ?? '';
}

async function getCachedSession(): Promise<Session | null> {
  bindAuthCacheInvalidation();
  const now = Date.now();
  if (sessionCache && sessionCache.expiresAt > now) {
    return sessionCache.session;
  }
  if (!inFlightSession) {
    inFlightSession = getSession()
      .then((s) => {
        if (s) {
          sessionCache = { session: s, expiresAt: Date.now() + 30_000 };
        } else {
          sessionCache = null;
        }
        return s;
      })
      .finally(() => {
        inFlightSession = null;
      });
  }
  return inFlightSession;
}

async function getTenantOrThrow(slug: string): Promise<TenantInstitution> {
  const normalized = slug.toLowerCase().trim();
  const now = Date.now();
  const cached = tenantCache.get(normalized);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }
  const existing = inFlightTenant.get(normalized);
  if (existing) return existing;

  const promise = (async () => {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('institutions')
      .select('*')
      .eq('slug', normalized)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) {
      throw new TenantAuthError('NOT_FOUND', 'Institution not found or access denied');
    }
    const inst = mapInstitution(data as Record<string, unknown>);
    tenantCache.set(normalized, { data: inst, expiresAt: Date.now() + CACHE_TTL_MS });
    return inst;
  })().finally(() => {
    inFlightTenant.delete(normalized);
  });

  inFlightTenant.set(normalized, promise);
  return promise;
}

export async function requireAuthenticatedSession(_slug: string): Promise<Session> {
  const session = await getCachedSession();
  if (!session) {
    throw new TenantAuthError('UNAUTHENTICATED', 'Authentication required');
  }
  lastBoundUserId = session.user.id;
  return session;
}

function toSchoolSummary(inst: TenantInstitution): TenantSchoolSummary {
  return {
    id: inst.id,
    slug: inst.slug,
    schoolName: inst.name,
    shortName: inst.shortName,
    tagline: inst.tagline,
    address: inst.address,
    phone: inst.phone,
    email: inst.email,
    website: inst.website || `https://bpori.com/${inst.slug}`,
    establishedYear: inst.establishedYear || '2026',
    currentSession: inst.currentSession,
    heroTitle: inst.heroTitle,
    heroSubtitle: inst.heroSubtitle,
    principalName: inst.principalName,
    principalMessage: inst.principalMessage,
    admissionOpen: inst.admissionOpen,
    status: inst.status,
  };
}

export async function getTenantAuthContext(
  schoolSlug: string,
  options?: { force?: boolean }
): Promise<TenantAuthContext> {
  const normalized = schoolSlug.toLowerCase().trim();
  const session = await getCachedSession();
  if (!session) {
    throw new TenantAuthError('UNAUTHENTICATED', 'Please sign in to access this school portal.');
  }
  lastBoundUserId = session.user.id;

  const cacheKey = `${session.user.id}:${normalized}`;
  if (!options?.force) {
    const cached = authContextCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const pending = inFlightAuthContext.get(cacheKey);
    if (pending) return pending;
  }

  const promise = (async (): Promise<TenantAuthContext> => {
    const supabase = getSupabaseClient();
    const [inst, { data: profile, error: profErr }, { data: sa, error: saErr }] =
      await Promise.all([
        getTenantOrThrow(normalized),
        supabase
          .from('profiles')
          .select('*')
          .eq('id', session.user.id)
          .maybeSingle(),
        supabase
          .from('platform_admins')
          .select('is_active')
          .eq('user_id', session.user.id)
          .eq('is_active', true)
          .maybeSingle(),
      ]);

    if (profErr) throw new Error(profErr.message);
    if (saErr) throw new Error(saErr.message);

    if (
      profile?.is_active === false ||
      profile?.approval_status === 'suspended' ||
      profile?.approval_status === 'rejected'
    ) {
      throw new TenantAuthError(
        'FORBIDDEN',
        'Your Bpori account has been suspended or deactivated.'
      );
    }

    const isSuperAdmin = Boolean(sa?.is_active);
    const { data: im, error: imErr } = await supabase
      .from('institution_members')
      .select('role, is_active, permissions')
      .eq('institution_id', inst.id)
      .eq('user_id', session.user.id)
      .maybeSingle();

    if (imErr) throw new Error(imErr.message);

    if (!isSuperAdmin) {
      if (profile?.approval_status === 'pending' && !im?.is_active) {
        throw new TenantAuthError(
          'FORBIDDEN',
          'Your account is pending approval by the Bpori Super Admin.'
        );
      }
      if (!im || !im.is_active) {
        throw new TenantAuthError(
          'FORBIDDEN',
          'You do not have an active role in this institution.'
        );
      }
      if (inst.status !== 'active') {
        throw new TenantAuthError(
          'INACTIVE',
          `This institution portal is currently ${inst.status}. Please contact Bpori support.`
        );
      }
      const { data: latestSub } = await supabase
        .from('subscriptions')
        .select('status, expires_at')
        .eq('institution_id', inst.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestSub) {
        const subExpired = latestSub.expires_at
          ? new Date(String(latestSub.expires_at)).getTime() < Date.now()
          : false;
        if (latestSub.status === 'suspended' || latestSub.status === 'expired' || subExpired) {
          throw new TenantAuthError(
            'INACTIVE',
            'This institution subscription is suspended or expired. Please renew your plan or contact Bpori support.'
          );
        }
      }
    }

    const name =
      (profile?.full_name && profile.full_name.trim()) ||
      (session.user.user_metadata?.full_name as string | undefined) ||
      session.user.email?.split('@')[0] ||
      'Administrator';
    const role = isSuperAdmin ? 'super_admin' : im?.role ?? 'staff';
    const rawPerms =
      im?.permissions && typeof im.permissions === 'object'
        ? (im.permissions as Record<string, boolean>)
        : {};
    const initials =
      String(name)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part: string) => part[0]?.toUpperCase() ?? '')
        .join('') || 'AD';

    const ctx: TenantAuthContext = {
      user: {
        id: session.user.id,
        name,
        email: session.user.email ?? '',
        role,
        isSuperAdmin,
        permissions: rawPerms,
        avatarInitials: initials,
      },
      school: toSchoolSummary(inst),
      institution: inst,
    };

    authContextCache.set(cacheKey, { data: ctx, expiresAt: Date.now() + CACHE_TTL_MS });
    return ctx;
  })().finally(() => {
    inFlightAuthContext.delete(cacheKey);
  });

  inFlightAuthContext.set(cacheKey, promise);
  return promise;
}
