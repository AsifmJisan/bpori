import type { Session } from '@supabase/supabase-js';
import { getSession, getSupabaseClient } from '@/lib/supabase/client';
import type { Database, Json } from '@/lib/supabase/database.types';

type Tables = Database['public']['Tables'];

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

export function tenantHref(schoolSlug: string, path = ''): string {
  const base = `/${schoolSlug}`;
  if (!path || path === '/') return base;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function formatBDT(amount: number | string): string {
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(num)) return '0.00 ৳';
  return `${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ৳`;
}

export function formatDateShort(dateStr: string | Date): string {
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface GradingRule {
  min: number;
  max: number;
  grade: string;
  gpa: number;
}

export const DEFAULT_GRADING_RULES: GradingRule[] = [
  { min: 80, max: 100, grade: 'A+', gpa: 5.0 },
  { min: 70, max: 79, grade: 'A', gpa: 4.0 },
  { min: 60, max: 69, grade: 'A-', gpa: 3.5 },
  { min: 50, max: 59, grade: 'B', gpa: 3.0 },
  { min: 40, max: 49, grade: 'C', gpa: 2.0 },
  { min: 33, max: 39, grade: 'D', gpa: 1.0 },
  { min: 0, max: 32, grade: 'F', gpa: 0.0 },
];

export function computeGradeFromRules(
  totalObtained: number,
  fullMarks: number,
  passMarks: number,
  rules: GradingRule[] = DEFAULT_GRADING_RULES
): { grade: string; gpa: number } {
  if (fullMarks <= 0 || totalObtained < passMarks) {
    const failRule = rules.find((r) => r.gpa === 0 || r.grade === 'F');
    return { grade: failRule?.grade ?? 'F', gpa: failRule?.gpa ?? 0.0 };
  }
  const pct = (totalObtained / fullMarks) * 100;
  const sorted = [...rules].sort((a, b) => b.min - a.min);
  for (const r of sorted) {
    if (pct >= r.min) {
      return { grade: r.grade, gpa: Number(r.gpa) };
    }
  }
  return { grade: 'F', gpa: 0.0 };
}

interface AdmissionMeta {
  notes?: string;
  photoPath?: string;
  motherName?: string;
  studentPhone?: string;
  academicGroup?: string;
  bloodGroup?: string;
  religion?: string;
  birthRegNo?: string;
  guardianRelation?: string;
}

const ADM_META_PREFIX = '__BPORI_ADM__:';

function encodeAdmissionMeta(meta: AdmissionMeta): string {
  const clean: AdmissionMeta = {};
  if (meta.notes) clean.notes = meta.notes;
  if (meta.photoPath) clean.photoPath = meta.photoPath;
  if (meta.motherName) clean.motherName = meta.motherName;
  if (meta.studentPhone) clean.studentPhone = meta.studentPhone;
  if (meta.academicGroup) clean.academicGroup = meta.academicGroup;
  if (meta.bloodGroup) clean.bloodGroup = meta.bloodGroup;
  if (meta.religion) clean.religion = meta.religion;
  if (meta.birthRegNo) clean.birthRegNo = meta.birthRegNo;
  if (meta.guardianRelation) clean.guardianRelation = meta.guardianRelation;
  if (Object.keys(clean).length === 0) return '';
  if (Object.keys(clean).length === 1 && clean.notes) return clean.notes;
  return `${ADM_META_PREFIX}${JSON.stringify(clean)}`;
}

function decodeAdmissionMeta(raw: unknown): AdmissionMeta {
  const str = String(raw ?? '');
  if (!str.startsWith(ADM_META_PREFIX)) {
    return { notes: str };
  }
  try {
    return JSON.parse(str.slice(ADM_META_PREFIX.length)) as AdmissionMeta;
  } catch {
    return { notes: str };
  }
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

function mapInstitution(row: Record<string, unknown>): TenantInstitution {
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

async function resolveStorageUrl(pathOrUrl: string | null | undefined): Promise<string> {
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

async function requireAuthenticatedSession(_slug: string): Promise<Session> {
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

function parseBody(options?: RequestInit): Record<string, unknown> {
  if (!options?.body || typeof options.body !== 'string') return {};
  try {
    return JSON.parse(options.body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function tenantApiFetch<T = unknown>(
  schoolSlug: string,
  rawPath: string,
  options: RequestInit = {}
): Promise<T> {
  const supabase = getSupabaseClient();
  const method = (options.method ?? 'GET').toUpperCase();
  const [pathname, queryStr = ''] = rawPath.split('?');
  const query = new URLSearchParams(queryStr);

  // ---------------- PUBLIC ROUTES (no login required) ----------------
  if (pathname === '/public/landing' && method === 'GET') {
    const { data, error } = await supabase.rpc('get_public_school_landing', {
      p_slug: schoolSlug,
    });
    if (error) throw new Error(error.message);
    if (!data) throw new Error('School portal not found or inactive');
    const payload = data as {
      institution: Record<string, unknown>;
      notices: { id: string; title: string; content: string; category: string; published_at: string }[];
      classes: { id: string; name: string; category: string }[];
      stats: { students: number; teachers: number; classes: number; founded: string };
    };
    const inst = mapInstitution(payload.institution);
    return {
      settings: {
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
      },
      notices: payload.notices.map((n) => ({
        id: n.id,
        title: n.title,
        content: n.content,
        category: n.category,
        publishedAt: n.published_at,
      })),
      classes: payload.classes,
      stats: payload.stats,
    } as T;
  }

  if (pathname === '/public/admissions' && method === 'POST') {
    const b = parseBody(options);
    const { data, error } = await supabase.rpc('submit_public_admission', {
      p_slug: schoolSlug,
      p_applicant_name: String(b.applicantName ?? ''),
      p_applying_class_id: String(b.applyingClassId ?? ''),
      p_guardian_name: String(b.guardianName ?? ''),
      p_guardian_phone: String(b.guardianPhone ?? ''),
      p_preferred_section: String(b.preferredSection ?? 'A'),
      p_email: String(b.email ?? ''),
      p_previous_school: String(b.previousSchool ?? ''),
      p_address: String(b.address ?? ''),
    });
    if (error) throw new Error(error.message);
    return { admissionId: data } as T;
  }

  if (pathname === '/public/verify/admit-card' && method === 'GET') {
    const studentCode = query.get('studentCode') ?? '';
    const examId = query.get('examId') || null;
    const { data, error } = await supabase.rpc('verify_admit_card', {
      p_slug: schoolSlug,
      p_student_code: studentCode,
      p_exam_id: examId,
    });
    if (error) throw new Error(error.message);
    if (!data) throw new Error('Admit card record not found');
    return data as T;
  }

  if (pathname.startsWith('/public/verify/receipt/') && method === 'GET') {
    const receiptNo = decodeURIComponent(pathname.replace('/public/verify/receipt/', ''));
    const { data, error } = await supabase.rpc('verify_fee_receipt', {
      p_slug: schoolSlug,
      p_receipt_no: receiptNo,
    });
    if (error) throw new Error(error.message);
    if (!data) throw new Error('Receipt record not found');
    return data as T;
  }

  // ---------------- AUTH ROUTES ----------------
  if (pathname === '/auth/logout' && method === 'POST') {
    clearTenantCache();
    await supabase.auth.signOut();
    return { ok: true } as T;
  }

  if (pathname === '/auth/me' && method === 'GET') {
    const ctx = await getTenantAuthContext(schoolSlug);
    return { user: ctx.user, school: ctx.school } as T;
  }

  const session = await requireAuthenticatedSession(schoolSlug);
  const ctx = await getTenantAuthContext(schoolSlug);
  const inst = ctx.institution;
  const instId = inst.id;

  // ---------------- SETTINGS & NOTICES ----------------
  if (pathname === '/public/settings' && method === 'PATCH') {
    const b = parseBody(options);
    const updates: Tables['institutions']['Update'] = {};
    if (b.schoolName !== undefined) updates.name = String(b.schoolName);
    if (b.shortName !== undefined) updates.short_name = String(b.shortName);
    if (b.tagline !== undefined) updates.tagline = String(b.tagline);
    if (b.address !== undefined) updates.address = String(b.address);
    if (b.phone !== undefined) updates.phone = String(b.phone);
    if (b.email !== undefined) updates.email = String(b.email);
    if (b.website !== undefined) updates.website = String(b.website);
    if (b.establishedYear !== undefined) updates.established_year = String(b.establishedYear);
    if (b.currentSession !== undefined) updates.current_session = String(b.currentSession);
    if (b.heroTitle !== undefined) updates.hero_title = String(b.heroTitle);
    if (b.heroSubtitle !== undefined) updates.hero_subtitle = String(b.heroSubtitle);
    if (b.principalName !== undefined) updates.principal_name = String(b.principalName);
    if (b.principalMessage !== undefined) updates.principal_message = String(b.principalMessage);
    if (b.admissionOpen !== undefined) updates.admission_open = Boolean(b.admissionOpen);

    const { data, error } = await supabase
      .from('institutions')
      .update(updates)
      .eq('id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    clearTenantCache(schoolSlug);
    return { settings: mapInstitution(data as Record<string, unknown>) } as T;
  }

  if (pathname === '/public/notices' && method === 'GET') {
    const { data, error } = await supabase
      .from('notices')
      .select('id, title, content, category, published_at, is_published')
      .eq('institution_id', instId)
      .order('published_at', { ascending: false });
    if (error) throw new Error(error.message);
    return {
      notices: ((data ?? []) as unknown as Record<string, unknown>[]).map((n) => ({
        id: n.id,
        title: n.title,
        content: n.content,
        category: n.category,
        publishedAt: n.published_at,
        isPublished: n.is_published,
      })),
    } as T;
  }

  if (pathname === '/public/notices' && method === 'POST') {
    const b = parseBody(options);
    const cat = String(b.category ?? 'general');
    const mappedCat = cat === 'academic' ? 'general' : cat === 'exam' ? 'examination' : cat;
    const { data, error } = await supabase
      .from('notices')
      .insert({
        institution_id: instId,
        title: String(b.title ?? ''),
        content: String(b.content ?? ''),
        category: mappedCat,
        is_published: true,
        published_by: session.user.id,
      } as unknown as Tables['notices']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { notice: data } as T;
  }

  if (pathname.startsWith('/public/notices/') && method === 'DELETE') {
    const id = pathname.replace('/public/notices/', '');
    const { error } = await supabase.from('notices').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  // ---------------- DASHBOARD SUMMARY ----------------
  if (pathname === '/dashboard/summary' && method === 'GET') {
    const todayStr = getLocalTodayIso();
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

    const [
      { data: classRows, error: clsErr },
      { data: studentClassRows, error: stErr },
      { count: teachersCount },
      { count: pendingAdmissions },
      { data: feeRows },
      { data: payRows },
      { data: recentPayRows },
      { data: examRows },
      { data: noticeRows },
      { data: attRows },
    ] = await Promise.all([
      supabase.from('classes').select('id, name, category, sort_order, monthly_fee').eq('institution_id', instId).order('sort_order'),
      supabase.from('students').select('class_id').eq('institution_id', instId).eq('status', 'active'),
      supabase.from('teachers').select('*', { count: 'exact', head: true }).eq('institution_id', instId),
      supabase.from('admissions').select('*', { count: 'exact', head: true }).eq('institution_id', instId).eq('status', 'pending'),
      supabase.from('fee_records').select('amount, paid_amount').eq('institution_id', instId),
      supabase.from('student_fee_payments').select('amount').eq('institution_id', instId).gte('paid_at', monthStart),
      supabase.from('student_fee_payments').select('id, receipt_no, amount, method, paid_at, student_id, students(id, student_code, full_name, classes(name))').eq('institution_id', instId).order('paid_at', { ascending: false }).limit(6),
      supabase.from('examinations').select('id, name, exam_type, start_date, is_published').eq('institution_id', instId).order('start_date', { ascending: true }).limit(4),
      supabase.from('notices').select('id, title, content, category, published_at').eq('institution_id', instId).eq('is_published', true).order('published_at', { ascending: false }).limit(4),
      supabase.from('attendance').select('status').eq('institution_id', instId).eq('attendance_date', todayStr).eq('target_type', 'student'),
    ]);
    if (clsErr) throw new Error(clsErr.message);
    if (stErr) throw new Error(stErr.message);

    const studentsCount = (studentClassRows ?? []).length;
    const classCountMap = new Map<string, number>();
    for (const s of studentClassRows ?? []) {
      classCountMap.set(s.class_id, (classCountMap.get(s.class_id) ?? 0) + 1);
    }

    const totalDue = (feeRows ?? []).reduce(
      (sum, r) => sum + Math.max(0, Number(r.amount) - Number(r.paid_amount)),
      0
    );
    const thisMonthPaid = (payRows ?? []).reduce((sum, r) => sum + Number(r.amount), 0);

    const attCountMap = new Map<string, number>();
    for (const a of attRows ?? []) {
      attCountMap.set(a.status, (attCountMap.get(a.status) ?? 0) + 1);
    }

    return {
      school: {
        schoolName: inst.name,
        currentSession: inst.currentSession,
        address: inst.address,
      },
      kpis: {
        totalStudents: studentsCount ?? 0,
        totalClasses: (classRows ?? []).length,
        totalTeachers: teachersCount ?? 0,
        pendingAdmissions: pendingAdmissions ?? 0,
        totalDue,
        thisMonthPaid,
      },
      classStats: ((classRows ?? []) as unknown as Record<string, unknown>[]).map((c) => ({
        id: String(c.id),
        name: c.name,
        category: c.category,
        studentCount: classCountMap.get(String(c.id)) ?? 0,
        monthlyFee: String(c.monthly_fee),
      })),
      recentPayments: (recentPayRows ?? []).map((p: Record<string, unknown>) => {
        const st = (Array.isArray(p.students) ? p.students[0] : p.students) as Record<string, unknown> | null;
        const cls = st ? (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null : null;
        return {
          id: p.id,
          receiptNo: p.receipt_no,
          amount: String(p.amount),
          method: p.method,
          paidAt: p.paid_at,
          studentId: p.student_id,
          studentCode: st?.student_code ?? '',
          studentName: st?.full_name ?? '',
          className: cls?.name ?? '',
        };
      }),
      upcomingExams: (examRows ?? []).map((e) => ({
        id: e.id,
        title: e.name,
        term: e.exam_type,
        startDate: e.start_date ?? '',
        status: e.is_published ? 'completed' : 'upcoming',
      })),
      latestNotices: ((noticeRows ?? []) as unknown as Record<string, unknown>[]).map((n) => ({
        id: n.id,
        title: n.title,
        content: n.content,
        category: n.category,
        publishedAt: n.published_at,
      })),
      todayAttendance: Array.from(attCountMap.entries()).map(([status, total]) => ({ status, total })),
    } as T;
  }

  // ---------------- STUDENTS ----------------
  if (pathname === '/students' && method === 'GET') {
    const search = query.get('search')?.trim().toLowerCase() ?? '';
    const classId = query.get('classId');
    const sectionId = query.get('sectionId');
    const status = query.get('status') ?? 'active';

    let req = supabase
      .from('students')
      .select('id, student_code, full_name, roll_number, class_id, section_id, academic_group, gender, phone, guardian_phone, address, photo_path, status, classes(name, sort_order), sections(name), academic_years(name)')
      .eq('institution_id', instId);

    if (status && status !== 'all') req = req.eq('status', status as Tables['students']['Row']['status']);
    if (classId && classId !== 'all') req = req.eq('class_id', classId);
    if (sectionId && sectionId !== 'all') req = req.eq('section_id', sectionId);

    const [{ data: rows, error }, { data: duesRows }] = await Promise.all([
      req.order('roll_number', { ascending: true }).order('full_name', { ascending: true }),
      supabase.from('fee_records').select('student_id, amount, paid_amount').eq('institution_id', instId),
    ]);
    if (error) throw new Error(error.message);

    const dueMap = new Map<string, number>();
    for (const d of duesRows ?? []) {
      dueMap.set(d.student_id, (dueMap.get(d.student_id) ?? 0) + Math.max(0, Number(d.amount) - Number(d.paid_amount)));
    }

    const filtered = (rows ?? []).filter((r) => {
      if (!search) return true;
      return (
        r.full_name.toLowerCase().includes(search) ||
        r.student_code.toLowerCase().includes(search) ||
        r.roll_number.toLowerCase().includes(search) ||
        r.phone.toLowerCase().includes(search) ||
        r.guardian_phone.toLowerCase().includes(search)
      );
    });

    const students = await Promise.all(
      filtered.map(async (r: Record<string, unknown>) => {
        const cls = (Array.isArray(r.classes) ? r.classes[0] : r.classes) as Record<string, unknown> | null;
        const sec = (Array.isArray(r.sections) ? r.sections[0] : r.sections) as Record<string, unknown> | null;
        const ay = (Array.isArray(r.academic_years) ? r.academic_years[0] : r.academic_years) as Record<string, unknown> | null;
        return {
          id: r.id,
          studentCode: r.student_code,
          name: r.full_name,
          roll: r.roll_number,
          classId: r.class_id,
          className: cls?.name ?? '',
          sectionId: r.section_id,
          sectionName: sec?.name ?? null,
          session: ay?.name ?? inst.currentSession,
          department: r.academic_group,
          gender: r.gender,
          phone: r.phone,
          guardianPhone: r.guardian_phone,
          address: r.address,
          photoUrl: await resolveStorageUrl(r.photo_path as string),
          status: r.status,
          totalDue: (dueMap.get(String(r.id)) ?? 0).toFixed(2),
        };
      })
    );

    return { students } as T;
  }

  if (pathname === '/students/next-roll' && method === 'GET') {
    const classId = query.get('classId') ?? '';
    const sectionId = query.get('sectionId');
    if (!classId) return { nextRoll: '1' } as T;
    let req = supabase
      .from('students')
      .select('roll_number')
      .eq('institution_id', instId)
      .eq('class_id', classId)
      .eq('status', 'active');
    if (sectionId && sectionId !== 'all') req = req.eq('section_id', sectionId);
    const { data, error } = await req;
    if (error) throw new Error(error.message);
    let maxRoll = 0;
    for (const r of data ?? []) {
      const n = parseInt(String(r.roll_number ?? ''), 10);
      if (Number.isFinite(n) && n > maxRoll) maxRoll = n;
    }
    return { nextRoll: String(maxRoll + 1) } as T;
  }

  if (pathname === '/students/assign-rolls' && method === 'POST') {
    const b = parseBody(options);
    const entries = Array.isArray(b.entries)
      ? (b.entries as { studentId: string; roll: string }[])
      : [];
    if (entries.length === 0) return { ok: true, count: 0 } as T;
    await Promise.all(
      entries.map(async (item) => {
        const { error } = await supabase
          .from('students')
          .update({ roll_number: String(item.roll ?? '').trim() })
          .eq('id', item.studentId)
          .eq('institution_id', instId);
        if (error) throw new Error(error.message);
      })
    );
    return { ok: true, count: entries.length } as T;
  }

  if (pathname === '/students/lookup' && method === 'GET') {
    const q = query.get('q')?.trim().toLowerCase() ?? '';
    if (!q) throw new Error('Provide a student roll, ID, or name');

    const { data: rows, error } = await supabase
      .from('students')
      .select('id, student_code, full_name, roll_number')
      .eq('institution_id', instId);
    if (error) throw new Error(error.message);

    const match = (rows ?? []).find(
      (r) =>
        r.student_code.toLowerCase() === q ||
        r.roll_number.toLowerCase() === q ||
        r.full_name.toLowerCase().includes(q)
    );
    if (!match) throw new Error('No matching student found');
    return { student: { id: match.id } } as T;
  }

  if (pathname === '/students' && method === 'POST') {
    const b = parseBody(options);
    const code =
      (typeof b.studentCode === 'string' && b.studentCode.trim()) ||
      `${inst.shortName || 'STU'}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const { data, error } = await supabase
      .from('students')
      .insert({
        institution_id: instId,
        student_code: code,
        full_name: String(b.name ?? ''),
        roll_number: String(b.roll ?? ''),
        class_id: String(b.classId ?? ''),
        section_id: b.sectionId ? String(b.sectionId) : null,
        academic_group: String(b.department ?? 'General'),
        gender: String(b.gender ?? 'Male') as Tables['students']['Row']['gender'],
        date_of_birth: b.dateOfBirth ? String(b.dateOfBirth) : null,
        phone: String(b.phone ?? ''),
        father_name: String(b.guardianName ?? ''),
        mother_name: String(b.motherName ?? ''),
        guardian_phone: String(b.guardianPhone ?? b.phone ?? ''),
        address: String(b.address ?? ''),
        photo_path: b.photoPath ? String(b.photoPath) : '',
        extra_fields:
          b.extraFields && typeof b.extraFields === 'object' ? (b.extraFields as Json) : {},
        status: 'active',
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { student: data } as T;
  }

  if (pathname.match(/^\/students\/[^/]+\/photo$/) && method === 'POST') {
    const id = pathname.split('/')[2];
    const formData = options.body instanceof FormData ? options.body : null;
    const file = formData?.get('file');
    if (!(file instanceof File)) throw new Error('Please attach an image file under field "file"');

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const key = `${instId}/students/${id}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from('institution-assets')
      .upload(key, file, { contentType: file.type, upsert: true });
    if (upErr) throw new Error(upErr.message);

    const { error: dbErr } = await supabase
      .from('students')
      .update({ photo_path: key })
      .eq('id', id)
      .eq('institution_id', instId);
    if (dbErr) throw new Error(dbErr.message);

    return { key, photoUrl: await resolveStorageUrl(key) } as T;
  }

  if (pathname.match(/^\/students\/[^/]+$/) && method === 'GET') {
    const id = pathname.split('/')[2];
    const { data: st, error } = await supabase
      .from('students')
      .select('*, classes(name), sections(name), academic_years(name)')
      .eq('id', id)
      .eq('institution_id', instId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!st) throw new Error('Student not found');

    const [{ data: invoices }, { data: payRows }, { data: attRows }, { data: markRows }] = await Promise.all([
      supabase.from('fee_records').select('*').eq('institution_id', instId).eq('student_id', id).order('created_at', { ascending: false }),
      supabase.from('student_fee_payments').select('*').eq('institution_id', instId).eq('student_id', id).order('paid_at', { ascending: false }),
      supabase.from('attendance').select('*').eq('institution_id', instId).eq('student_id', id).order('attendance_date', { ascending: false }).limit(30),
      supabase.from('marks').select('id, marks_obtained, total_marks, grade, examinations(name), exam_subjects(full_marks, subjects(name))').eq('institution_id', instId).eq('student_id', id),
    ]);

    const cls = (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null;
    const sec = (Array.isArray(st.sections) ? st.sections[0] : st.sections) as Record<string, unknown> | null;
    const ay = (Array.isArray(st.academic_years) ? st.academic_years[0] : st.academic_years) as Record<string, unknown> | null;

    return {
      student: {
        id: st.id,
        studentCode: st.student_code,
        name: st.full_name,
        roll: st.roll_number,
        classId: st.class_id,
        className: cls?.name ?? '',
        sectionId: st.section_id,
        sectionName: sec?.name ?? null,
        session: ay?.name ?? inst.currentSession,
        academicYear: ay?.name ?? inst.currentSession,
        department: st.academic_group,
        gender: st.gender,
        dateOfBirth: st.date_of_birth ?? '',
        phone: st.phone,
        guardianName: st.father_name,
        motherName: st.mother_name ?? '',
        guardianPhone: st.guardian_phone,
        address: st.address,
        extraFields: (st.extra_fields as Record<string, unknown>) ?? {},
        photoUrl: await resolveStorageUrl(st.photo_path),
        status: st.status,
        createdAt: st.created_at,
      },
      invoices: ((invoices ?? []) as unknown as Record<string, unknown>[]).map((i) => ({
        id: i.id,
        title: i.title,
        category: i.category,
        amount: String(i.amount),
        paidAmount: String(i.paid_amount),
        status: i.status,
        dueDate: i.due_date ?? '',
      })),
      payments: (payRows ?? []).map((p) => ({
        id: p.id,
        receiptNo: p.receipt_no,
        amount: String(p.amount),
        method: p.method,
        paidAt: p.paid_at,
        collectedBy: p.collected_by_name,
      })),
      attendance: (attRows ?? []).map((a) => ({
        id: a.id,
        date: a.attendance_date,
        status: a.status,
      })),
      results: (markRows ?? []).map((m: Record<string, unknown>) => {
        const ex = (Array.isArray(m.examinations) ? m.examinations[0] : m.examinations) as Record<string, unknown> | null;
        const es = (Array.isArray(m.exam_subjects) ? m.exam_subjects[0] : m.exam_subjects) as Record<string, unknown> | null;
        const sub = es ? (Array.isArray(es.subjects) ? es.subjects[0] : es.subjects) as Record<string, unknown> | null : null;
        return {
          id: m.id,
          examTitle: ex?.name ?? '',
          subject: sub?.name ?? '',
          marksObtained: Number(m.total_marks ?? m.marks_obtained),
          fullMarks: Number(es?.full_marks ?? 100),
          grade: m.grade,
        };
      }),
    } as T;
  }

  if (pathname.match(/^\/students\/[^/]+$/) && method === 'PATCH') {
    const id = pathname.split('/')[2];
    const b = parseBody(options);
    const updates: Tables['students']['Update'] = {};
    if (b.name !== undefined) updates.full_name = String(b.name);
    if (b.roll !== undefined) updates.roll_number = String(b.roll);
    if (b.classId !== undefined) updates.class_id = String(b.classId);
    if (b.sectionId !== undefined) updates.section_id = b.sectionId ? String(b.sectionId) : null;
    if (b.department !== undefined) updates.academic_group = String(b.department);
    if (b.gender !== undefined) updates.gender = String(b.gender) as Tables['students']['Row']['gender'];
    if (b.dateOfBirth !== undefined) updates.date_of_birth = b.dateOfBirth ? String(b.dateOfBirth) : null;
    if (b.phone !== undefined) updates.phone = String(b.phone);
    if (b.guardianName !== undefined) updates.father_name = String(b.guardianName);
    if (b.motherName !== undefined) updates.mother_name = String(b.motherName);
    if (b.guardianPhone !== undefined) updates.guardian_phone = String(b.guardianPhone);
    if (b.address !== undefined) updates.address = String(b.address);
    if (b.extraFields !== undefined && typeof b.extraFields === 'object') updates.extra_fields = b.extraFields as Json;
    if (b.status !== undefined) updates.status = String(b.status) as Tables['students']['Row']['status'];

    const { data, error } = await supabase
      .from('students')
      .update(updates)
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { student: data } as T;
  }

  if (pathname.match(/^\/students\/[^/]+$/) && method === 'DELETE') {
    const id = pathname.split('/')[2];
    const { error } = await supabase.from('students').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  // ---------------- ACADEMICS: CLASSES & SECTIONS ----------------
  if (pathname === '/academics/classes' && method === 'GET') {
    const [{ data: clsRows, error }, { data: secRows }, { data: stRows }, { data: subRows }] = await Promise.all([
      supabase.from('classes').select('*').eq('institution_id', instId).order('sort_order').order('name'),
      supabase.from('sections').select('*').eq('institution_id', instId).order('name'),
      supabase.from('students').select('class_id').eq('institution_id', instId),
      supabase.from('subjects').select('class_id').eq('institution_id', instId),
    ]);
    if (error) throw new Error(error.message);

    const countMap = new Map<string, number>();
    for (const s of stRows ?? []) countMap.set(s.class_id, (countMap.get(s.class_id) ?? 0) + 1);

    const subCountMap = new Map<string, number>();
    for (const sub of subRows ?? []) subCountMap.set(sub.class_id, (subCountMap.get(sub.class_id) ?? 0) + 1);

    const secMap = new Map<string, { id: string; name: string; roomNumber: string }[]>();
    for (const sec of (secRows ?? []) as unknown as Record<string, unknown>[]) {
      const cid = String(sec.class_id);
      const list = secMap.get(cid) ?? [];
      list.push({ id: String(sec.id), name: String(sec.name), roomNumber: String(sec.room_number ?? '') });
      secMap.set(cid, list);
    }

    return {
      classes: ((clsRows ?? []) as unknown as Record<string, unknown>[]).map((c) => ({
        id: String(c.id),
        name: c.name,
        category: c.category,
        sortOrder: c.sort_order,
        monthlyFee: String(c.monthly_fee),
        capacity: c.capacity,
        studentCount: countMap.get(String(c.id)) ?? 0,
        subjectCount: subCountMap.get(String(c.id)) ?? 0,
        sections: secMap.get(String(c.id)) ?? [],
      })),
    } as T;
  }

  if (pathname === '/academics/classes' && method === 'POST') {
    const b = parseBody(options);
    const { data: created, error } = await supabase
      .from('classes')
      .insert({
        institution_id: instId,
        name: String(b.name ?? ''),
        category: String(b.category ?? 'standard'),
        monthly_fee: Number(b.monthlyFee ?? 1500),
        capacity: Number(b.capacity ?? 60),
        sort_order: 99,
      } as unknown as Tables['classes']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    await supabase.from('sections').insert({
      institution_id: instId,
      class_id: created.id,
      name: String(b.defaultSection ?? 'A'),
      room_number: 'Room 101',
    } as unknown as Tables['sections']['Insert']);
    return { class: created } as T;
  }

  if (pathname.startsWith('/academics/classes/') && method === 'PATCH') {
    const id = pathname.replace('/academics/classes/', '');
    const b = parseBody(options);
    const updates: Record<string, unknown> = {};
    if (b.name !== undefined) updates.name = String(b.name).trim();
    if (b.category !== undefined) updates.category = String(b.category);
    if (b.monthlyFee !== undefined) updates.monthly_fee = Math.max(0, Number(b.monthlyFee) || 0);
    if (b.capacity !== undefined) updates.capacity = Math.max(1, Number(b.capacity) || 60);
    const { data, error } = await supabase
      .from('classes')
      .update(updates as unknown as Tables['classes']['Update'])
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { class: data } as T;
  }

  if (pathname.startsWith('/academics/classes/') && method === 'DELETE') {
    const id = pathname.replace('/academics/classes/', '');
    const { error } = await supabase.from('classes').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  if (pathname === '/academics/sections' && method === 'POST') {
    const b = parseBody(options);
    const { data, error } = await supabase
      .from('sections')
      .insert({
        institution_id: instId,
        class_id: String(b.classId ?? ''),
        name: String(b.name ?? '').trim(),
        room_number: String(b.roomNumber ?? 'Room 101'),
      } as unknown as Tables['sections']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { section: data } as T;
  }

  if (pathname.startsWith('/academics/sections/') && method === 'DELETE') {
    const id = pathname.replace('/academics/sections/', '');
    const { error } = await supabase.from('sections').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  // ---------------- ACADEMICS: SUBJECTS ----------------
  if (pathname === '/academics/subjects' && method === 'GET') {
    const classId = query.get('classId');
    let req = supabase
      .from('subjects')
      .select('*, classes(name)')
      .eq('institution_id', instId)
      .order('name');
    if (classId && classId !== 'all') req = req.eq('class_id', classId);
    const { data, error } = await req;
    if (error) throw new Error(error.message);
    return {
      subjects: (data ?? []).map((s: Record<string, unknown>) => {
        const cls = (Array.isArray(s.classes) ? s.classes[0] : s.classes) as Record<string, unknown> | null;
        return {
          id: String(s.id),
          classId: String(s.class_id),
          className: String(cls?.name ?? ''),
          code: String(s.code ?? ''),
          name: String(s.name),
          isCompulsory: Boolean(s.is_compulsory ?? true),
          maxMarks: Number(s.max_marks ?? 100),
          passMarks: Number(s.pass_marks ?? 33),
          practicalMarks: Number(s.practical_marks ?? 0),
          weightage: Number(s.weightage ?? 1),
        };
      }),
    } as T;
  }

  if (pathname === '/academics/subjects' && method === 'POST') {
    const b = parseBody(options);
    const classId = String(b.classId ?? '');
    const name = String(b.name ?? '').trim();
    if (!classId || !name) throw new Error('Class and subject name are required.');
    const maxMarks = Math.max(1, Math.round(Number(b.maxMarks ?? 100)));
    const passMarks = Math.max(0, Math.round(Number(b.passMarks ?? Math.round(maxMarks * 0.33))));
    const practicalMarks = Math.max(0, Math.round(Number(b.practicalMarks ?? 0)));

    const { data, error } = await supabase
      .from('subjects')
      .insert({
        institution_id: instId,
        class_id: classId,
        code: String(b.code ?? '').trim(),
        name,
        is_compulsory: b.isCompulsory !== undefined ? Boolean(b.isCompulsory) : true,
        max_marks: maxMarks,
        pass_marks: passMarks,
        practical_marks: practicalMarks,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { subject: data } as T;
  }

  if (pathname === '/academics/subjects/seed' && method === 'POST') {
    const b = parseBody(options);
    const targetClassId = String(b.targetClassId ?? '');
    const sourceClassId = b.sourceClassId ? String(b.sourceClassId) : '';
    if (!targetClassId) throw new Error('Target class is required.');

    const { data: existing } = await supabase
      .from('subjects')
      .select('name')
      .eq('institution_id', instId)
      .eq('class_id', targetClassId);
    const existingNames = new Set((existing ?? []).map((e) => e.name.trim().toLowerCase()));

    let templates: { code: string; name: string; is_compulsory: boolean; max_marks: number; pass_marks: number; practical_marks: number }[] = [];
    if (sourceClassId) {
      const { data: srcRows, error: srcErr } = await supabase
        .from('subjects')
        .select('code, name, is_compulsory, max_marks, pass_marks, practical_marks')
        .eq('institution_id', instId)
        .eq('class_id', sourceClassId);
      if (srcErr) throw new Error(srcErr.message);
      templates = (srcRows ?? []).map((r) => ({
        code: r.code,
        name: r.name,
        is_compulsory: r.is_compulsory,
        max_marks: r.max_marks,
        pass_marks: r.pass_marks,
        practical_marks: r.practical_marks,
      }));
    } else {
      templates = [
        { code: 'BAN', name: 'Bangla', is_compulsory: true, max_marks: 100, pass_marks: 33, practical_marks: 0 },
        { code: 'ENG', name: 'English', is_compulsory: true, max_marks: 100, pass_marks: 33, practical_marks: 0 },
        { code: 'MAT', name: 'Mathematics', is_compulsory: true, max_marks: 100, pass_marks: 33, practical_marks: 0 },
        { code: 'SCI', name: 'General Science', is_compulsory: true, max_marks: 100, pass_marks: 33, practical_marks: 0 },
        { code: 'BGS', name: 'Bangladesh & Global Studies', is_compulsory: true, max_marks: 100, pass_marks: 33, practical_marks: 0 },
        { code: 'ICT', name: 'Information & Communication Technology', is_compulsory: true, max_marks: 50, pass_marks: 17, practical_marks: 25 },
        { code: 'REL', name: 'Religion & Moral Education', is_compulsory: true, max_marks: 100, pass_marks: 33, practical_marks: 0 },
      ];
    }

    const toInsert = templates
      .filter((t) => !existingNames.has(t.name.trim().toLowerCase()))
      .map((t) => ({
        institution_id: instId,
        class_id: targetClassId,
        ...t,
      }));

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase.from('subjects').insert(toInsert);
      if (insErr) throw new Error(insErr.message);
    }
    return { createdCount: toInsert.length, skippedCount: templates.length - toInsert.length } as T;
  }

  if (pathname.startsWith('/academics/subjects/') && method === 'PATCH') {
    const id = pathname.replace('/academics/subjects/', '');
    const b = parseBody(options);
    const updates: Tables['subjects']['Update'] = {};
    if (b.code !== undefined) updates.code = String(b.code).trim();
    if (b.name !== undefined) updates.name = String(b.name).trim();
    if (b.isCompulsory !== undefined) updates.is_compulsory = Boolean(b.isCompulsory);
    if (b.maxMarks !== undefined) updates.max_marks = Math.max(1, Math.round(Number(b.maxMarks)));
    if (b.passMarks !== undefined) updates.pass_marks = Math.max(0, Math.round(Number(b.passMarks)));
    if (b.practicalMarks !== undefined) updates.practical_marks = Math.max(0, Math.round(Number(b.practicalMarks)));
    const { data, error } = await supabase
      .from('subjects')
      .update(updates)
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { subject: data } as T;
  }

  if (pathname.startsWith('/academics/subjects/') && method === 'DELETE') {
    const id = pathname.replace('/academics/subjects/', '');
    const { error } = await supabase.from('subjects').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  // ---------------- ACADEMICS: SESSIONS & GRADING ----------------
  if (pathname === '/academics/years' && method === 'GET') {
    const { data, error } = await supabase
      .from('academic_years')
      .select('*')
      .eq('institution_id', instId)
      .order('start_date', { ascending: false });
    if (error) throw new Error(error.message);
    return {
      years: ((data ?? []) as unknown as Record<string, unknown>[]).map((y) => ({
        id: y.id,
        name: y.name,
        startDate: y.start_date,
        endDate: y.end_date,
        isCurrent: Boolean(y.is_current),
        isArchived: Boolean(y.is_archived),
      })),
    } as T;
  }

  if (pathname === '/academics/years' && method === 'POST') {
    const b = parseBody(options);
    const name = String(b.name ?? '').trim();
    if (!name) throw new Error('Session name is required.');
    const isCurrent = Boolean(b.isCurrent);
    if (isCurrent) {
      await supabase.from('academic_years').update({ is_current: false }).eq('institution_id', instId);
      await supabase.from('institutions').update({ current_session: name }).eq('id', instId);
      clearTenantCache(schoolSlug);
    }
    const { data, error } = await supabase
      .from('academic_years')
      .insert({
        institution_id: instId,
        name,
        start_date: String(b.startDate ?? `${new Date().getFullYear()}-01-01`),
        end_date: String(b.endDate ?? `${new Date().getFullYear()}-12-31`),
        is_current: isCurrent,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { year: data } as T;
  }

  if (pathname.startsWith('/academics/years/') && method === 'PATCH') {
    const id = pathname.replace('/academics/years/', '');
    const b = parseBody(options);
    if (b.isCurrent === true) {
      await supabase.from('academic_years').update({ is_current: false }).eq('institution_id', instId);
    }
    const updates: Record<string, unknown> = {};
    if (b.name !== undefined) updates.name = String(b.name).trim();
    if (b.startDate !== undefined) updates.start_date = String(b.startDate);
    if (b.endDate !== undefined) updates.end_date = String(b.endDate);
    if (b.isCurrent !== undefined) updates.is_current = Boolean(b.isCurrent);
    if (b.isArchived !== undefined) updates.is_archived = Boolean(b.isArchived);

    const { data, error } = await supabase
      .from('academic_years')
      .update(updates as unknown as Tables['academic_years']['Update'])
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    if (b.isCurrent === true && data?.name) {
      await supabase.from('institutions').update({ current_session: data.name }).eq('id', instId);
      clearTenantCache(schoolSlug);
    }
    return { year: data } as T;
  }

  if (pathname.startsWith('/academics/years/') && method === 'DELETE') {
    const id = pathname.replace('/academics/years/', '');
    const { error } = await supabase.from('academic_years').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  if (pathname === '/academics/grading' && method === 'GET') {
    const [{ data: scale }, { data: settingsRow }] = await Promise.all([
      supabase
        .from('grading_scales')
        .select('*')
        .eq('institution_id', instId)
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('institution_settings')
        .select('marksheet_config')
        .eq('institution_id', instId)
        .maybeSingle(),
    ]);
    return {
      scale: {
        id: scale?.id ?? null,
        name: scale?.name ?? 'Standard GPA Scale',
        rules: (Array.isArray(scale?.rules) ? scale.rules : DEFAULT_GRADING_RULES) as GradingRule[],
      },
      marksheetConfig: ((settingsRow as unknown as Record<string, unknown> | null)?.marksheet_config as Record<string, unknown>) ?? {
        showPhoto: true,
        showPosition: true,
        headTeacherTitle: 'Principal / Head Teacher',
      },
    } as T;
  }

  if (pathname === '/academics/grading' && method === 'PATCH') {
    const b = parseBody(options);
    if (Array.isArray(b.rules)) {
      const { data: existingScale } = await supabase
        .from('grading_scales')
        .select('id')
        .eq('institution_id', instId)
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingScale?.id) {
        const { error } = await supabase
          .from('grading_scales')
          .update({
            name: b.name ? String(b.name) : undefined,
            rules: b.rules,
          })
          .eq('id', existingScale.id)
          .eq('institution_id', instId);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.from('grading_scales').insert({
          institution_id: instId,
          name: String(b.name ?? 'Standard GPA Scale'),
          is_default: true,
          rules: b.rules,
        });
        if (error) throw new Error(error.message);
      }
    }

    if (b.marksheetConfig && typeof b.marksheetConfig === 'object') {
      const { error } = await supabase
        .from('institution_settings')
        .upsert(
          {
            institution_id: instId,
            marksheet_config: b.marksheetConfig,
          } as unknown as Tables['institution_settings']['Insert'],
          { onConflict: 'institution_id' }
        );
      if (error) throw new Error(error.message);
    }
    return { ok: true } as T;
  }

  // ---------------- ADMISSIONS ----------------
  if (pathname === '/academics/admissions/photo' && method === 'POST') {
    const formData = options.body instanceof FormData ? options.body : null;
    const file = formData?.get('file');
    if (!(file instanceof File)) throw new Error('Please attach an image file under field "file"');

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const key = `${instId}/admissions/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from('institution-assets')
      .upload(key, file, { contentType: file.type, upsert: true });
    if (upErr) throw new Error(upErr.message);
    return { key, photoUrl: await resolveStorageUrl(key) } as T;
  }

  if (pathname === '/academics/admissions' && method === 'GET') {
    const { data, error } = await supabase
      .from('admissions')
      .select('*, classes(name)')
      .eq('institution_id', instId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    const admissions = await Promise.all(
      (data ?? []).map(async (a: Record<string, unknown>) => {
        const cls = (Array.isArray(a.classes) ? a.classes[0] : a.classes) as Record<string, unknown> | null;
        const meta = decodeAdmissionMeta(a.notes);
        return {
          id: a.id,
          applicantName: a.applicant_name,
          applyingClassId: a.applying_class_id,
          className: cls?.name ?? '',
          preferredSection: a.preferred_section,
          guardianName: a.guardian_name,
          motherName: meta.motherName ?? '',
          guardianRelation: meta.guardianRelation ?? 'Father',
          guardianPhone: a.guardian_phone,
          studentPhone: meta.studentPhone ?? '',
          email: a.email,
          previousSchool: a.previous_school,
          dateOfBirth: a.date_of_birth,
          gender: a.gender,
          academicGroup: meta.academicGroup ?? 'General',
          bloodGroup: meta.bloodGroup ?? '',
          religion: meta.religion ?? '',
          birthRegNo: meta.birthRegNo ?? '',
          address: a.address,
          photoPath: meta.photoPath ?? '',
          photoUrl: await resolveStorageUrl(meta.photoPath),
          status: a.status,
          notes: meta.notes ?? '',
          createdAt: a.created_at,
        };
      })
    );
    return { admissions } as T;
  }

  if (pathname === '/academics/admissions' && method === 'POST') {
    const b = parseBody(options);
    const encodedNotes = encodeAdmissionMeta({
      notes: String(b.notes ?? '').trim(),
      photoPath: String(b.photoPath ?? '').trim(),
      motherName: String(b.motherName ?? '').trim(),
      studentPhone: String(b.studentPhone ?? '').trim(),
      academicGroup: String(b.academicGroup ?? '').trim(),
      bloodGroup: String(b.bloodGroup ?? '').trim(),
      religion: String(b.religion ?? '').trim(),
      birthRegNo: String(b.birthRegNo ?? '').trim(),
      guardianRelation: String(b.guardianRelation ?? '').trim(),
    });
    const { data, error } = await supabase
      .from('admissions')
      .insert({
        institution_id: instId,
        applicant_name: String(b.applicantName ?? ''),
        applying_class_id: String(b.applyingClassId ?? ''),
        preferred_section: String(b.preferredSection ?? 'A'),
        guardian_name: String(b.guardianName ?? ''),
        guardian_phone: String(b.guardianPhone ?? ''),
        email: String(b.email ?? ''),
        previous_school: String(b.previousSchool ?? ''),
        date_of_birth: String(b.dateOfBirth ?? ''),
        gender: String(b.gender ?? 'Male'),
        address: String(b.address ?? ''),
        notes: encodedNotes,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { admission: data } as T;
  }

  if (pathname.match(/^\/academics\/admissions\/[^/]+\/status$/) && method === 'PATCH') {
    const id = pathname.split('/')[3];
    const b = parseBody(options);
    const newStatus = String(b.status ?? 'pending');

    const { data: existing, error: exErr } = await supabase
      .from('admissions')
      .select('*')
      .eq('id', id)
      .eq('institution_id', instId)
      .single();
    if (exErr || !existing) throw new Error('Application not found');

    const { data: updated, error } = await supabase
      .from('admissions')
      .update({ status: newStatus as Tables['admissions']['Row']['status'] })
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    let enrolledStudent = null;
    if (newStatus === 'enrolled' && existing.status !== 'enrolled') {
      const meta = decodeAdmissionMeta(existing.notes);
      const targetClassId = String(b.classId || existing.applying_class_id);
      const [{ data: secs }, { data: cls }] = await Promise.all([
        supabase.from('sections').select('id, name').eq('institution_id', instId).eq('class_id', targetClassId),
        supabase.from('classes').select('monthly_fee').eq('institution_id', instId).eq('id', targetClassId).maybeSingle(),
      ]);
      const preferred = String(existing.preferred_section ?? '').trim().toLowerCase();
      const matchedSec = b.sectionId
        ? (secs ?? []).find((s) => String(s.id) === String(b.sectionId)) ?? null
        : (secs ?? []).find((s) => s.name.trim().toLowerCase() === preferred) ?? secs?.[0] ?? null;

      let rollNumber = b.roll !== undefined ? String(b.roll).trim() : '';
      if (!rollNumber && b.autoRoll !== false) {
        let rollReq = supabase
          .from('students')
          .select('roll_number')
          .eq('institution_id', instId)
          .eq('class_id', targetClassId)
          .eq('status', 'active');
        if (matchedSec?.id) rollReq = rollReq.eq('section_id', matchedSec.id);
        const { data: rollRows } = await rollReq;
        let maxRoll = 0;
        for (const r of rollRows ?? []) {
          const n = parseInt(String(r.roll_number ?? ''), 10);
          if (Number.isFinite(n) && n > maxRoll) maxRoll = n;
        }
        rollNumber = String(maxRoll + 1);
      }

      const code =
        (typeof b.studentCode === 'string' && b.studentCode.trim()) ||
        `${inst.shortName || 'STU'}-${new Date().getFullYear()}-${Math.floor(2000 + Math.random() * 7999)}`;

      const dobValid = /^\d{4}-\d{2}-\d{2}$/.test(String(existing.date_of_birth ?? ''))
        ? String(existing.date_of_birth)
        : null;

      const extraFields: Record<string, string> = {};
      if (meta.bloodGroup) extraFields.bloodGroup = meta.bloodGroup;
      if (meta.religion) extraFields.religion = meta.religion;
      if (meta.birthRegNo) extraFields.birthRegNo = meta.birthRegNo;
      if (meta.guardianRelation) extraFields.guardianRelation = meta.guardianRelation;

      const { data: createdSt, error: stErr } = await supabase
        .from('students')
        .insert({
          institution_id: instId,
          student_code: code,
          full_name: existing.applicant_name,
          roll_number: rollNumber,
          class_id: targetClassId,
          section_id: matchedSec?.id ?? null,
          academic_group: String(b.department || meta.academicGroup || 'General'),
          gender: (existing.gender || 'Male') as Tables['students']['Row']['gender'],
          date_of_birth: dobValid,
          phone: meta.studentPhone || existing.guardian_phone,
          father_name: existing.guardian_name,
          mother_name: meta.motherName ?? '',
          guardian_phone: existing.guardian_phone,
          address: existing.address,
          photo_path: meta.photoPath ?? '',
          extra_fields: extraFields,
          status: 'active',
        })
        .select('*')
        .single();
      if (stErr) throw new Error(stErr.message);
      enrolledStudent = createdSt;

      const feeAmt =
        b.admissionFee !== undefined ? Number(b.admissionFee) : Number(cls?.monthly_fee ?? 0);
      if (Number.isFinite(feeAmt) && feeAmt > 0) {
        await supabase.from('fee_records').insert({
          institution_id: instId,
          student_id: createdSt.id,
          title: 'Admission & First Month Tuition Fee',
          category: 'admission',
          billing_month: getLocalTodayIso().slice(0, 7),
          amount: feeAmt,
          paid_amount: 0,
          status: 'unpaid',
        } as unknown as Tables['fee_records']['Insert']);
      }
    }

    return { admission: updated, enrolledStudent } as T;
  }

  if (pathname.startsWith('/academics/admissions/') && method === 'DELETE') {
    const id = pathname.replace('/academics/admissions/', '');
    const { error } = await supabase.from('admissions').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  // ---------------- ADMIT CARDS ----------------
  if (pathname === '/academics/admit-cards/search' && method === 'GET') {
    const methodParam = query.get('method') ?? 'class';
    const classId = query.get('classId');
    const sectionId = query.get('sectionId');
    const examId = query.get('examId');
    const q = query.get('q')?.trim().toLowerCase() ?? '';

    let stReq = supabase
      .from('students')
      .select('id, student_code, full_name, roll_number, class_id, section_id, phone, photo_path, classes(name), sections(name), academic_years(name)')
      .eq('institution_id', instId)
      .eq('status', 'active');

    if (methodParam === 'class') {
      if (classId && classId !== 'all') stReq = stReq.eq('class_id', classId);
      if (sectionId && sectionId !== 'all') stReq = stReq.eq('section_id', sectionId);
    }

    const { data: rows, error } = await stReq.order('roll_number').order('full_name');
    if (error) throw new Error(error.message);

    const filtered = (rows ?? []).filter((r) => {
      if (methodParam !== 'info' || !q) return true;
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.student_code.toLowerCase().includes(q) ||
        r.roll_number.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q)
      );
    });

    let exam = null;
    let schedules: Record<string, unknown>[] = [];
    if (examId) {
      const { data: ex } = await supabase.from('examinations').select('*').eq('institution_id', instId).eq('id', examId).maybeSingle();
      if (ex) {
        exam = { id: ex.id, title: ex.name, term: ex.exam_type, startDate: ex.start_date, endDate: ex.end_date };
        const { data: sch } = await supabase.from('exam_schedules').select('*').eq('institution_id', instId).eq('examination_id', ex.id).order('exam_date');
        schedules = (sch ?? []).map((s) => ({
          id: s.id,
          classId: s.class_id,
          subject: s.subject_name,
          examDate: s.exam_date,
          startTime: s.start_time,
          endTime: s.end_time,
          room: s.room,
        }));
      }
    }

    const students = await Promise.all(
      filtered.map(async (r: Record<string, unknown>) => {
        const cls = (Array.isArray(r.classes) ? r.classes[0] : r.classes) as Record<string, unknown> | null;
        const sec = (Array.isArray(r.sections) ? r.sections[0] : r.sections) as Record<string, unknown> | null;
        const ay = (Array.isArray(r.academic_years) ? r.academic_years[0] : r.academic_years) as Record<string, unknown> | null;
        return {
          id: r.id,
          studentCode: r.student_code,
          name: r.full_name,
          roll: r.roll_number,
          classId: r.class_id,
          className: cls?.name ?? '',
          sectionId: r.section_id,
          sectionName: sec?.name ?? null,
          session: ay?.name ?? inst.currentSession,
          phone: r.phone,
          photoUrl: await resolveStorageUrl(r.photo_path as string),
        };
      })
    );

    return {
      students,
      exam,
      schedules,
      school: {
        schoolName: inst.name,
        address: inst.address,
        phone: inst.phone,
        website: inst.website || `https://bpori.com/${inst.slug}`,
        establishedYear: inst.establishedYear,
      },
    } as T;
  }

  if (pathname === '/academics/admit-cards/bulk' && method === 'POST') {
    const b = parseBody(options);
    const studentIds = Array.isArray(b.studentIds) ? b.studentIds.map(String) : [];
    const examId = String(b.examId ?? '');

    const [{ data: ex }, { data: rows }] = await Promise.all([
      supabase.from('examinations').select('*').eq('institution_id', instId).eq('id', examId).maybeSingle(),
      supabase.from('students').select('id, student_code, full_name, roll_number, father_name, photo_path, classes(name), sections(name), academic_years(name)').eq('institution_id', instId).in('id', studentIds).order('roll_number'),
    ]);

    const cards = await Promise.all(
      (rows ?? []).map(async (r: Record<string, unknown>) => {
        const cls = (Array.isArray(r.classes) ? r.classes[0] : r.classes) as Record<string, unknown> | null;
        const sec = (Array.isArray(r.sections) ? r.sections[0] : r.sections) as Record<string, unknown> | null;
        const ay = (Array.isArray(r.academic_years) ? r.academic_years[0] : r.academic_years) as Record<string, unknown> | null;
        return {
          id: r.id,
          studentCode: r.student_code,
          name: r.full_name,
          roll: r.roll_number,
          className: cls?.name ?? '',
          sectionName: sec?.name ?? null,
          session: ay?.name ?? inst.currentSession,
          guardianName: r.father_name,
          photoUrl: await resolveStorageUrl(r.photo_path as string),
        };
      })
    );

    return {
      exam: ex ? { id: ex.id, title: ex.name, term: ex.exam_type, startDate: ex.start_date, endDate: ex.end_date } : null,
      school: {
        schoolName: inst.name,
        address: inst.address,
        phone: inst.phone,
        website: inst.website || `https://bpori.com/${inst.slug}`,
        establishedYear: inst.establishedYear,
      },
      cards,
    } as T;
  }

  // ---------------- TEACHERS & STAFF ----------------
  if (pathname === '/academics/teachers' && method === 'GET') {
    const { data, error } = await supabase.from('teachers').select('*').eq('institution_id', instId).order('employee_code');
    if (error) throw new Error(error.message);
    return {
      teachers: ((data ?? []) as unknown as Record<string, unknown>[]).map((t) => ({
        id: t.id,
        employeeCode: t.employee_code,
        name: t.full_name,
        designation: t.designation,
        subject: t.primary_subject,
        phone: t.phone,
        email: t.email,
        qualification: t.qualification,
        salary: String(t.salary),
        status: t.status,
        joinedAt: t.joined_at,
      })),
    } as T;
  }

  if (pathname === '/academics/teachers' && method === 'POST') {
    const b = parseBody(options);
    const code = `TCH-${Math.floor(100 + Math.random() * 899)}`;
    const { data, error } = await supabase
      .from('teachers')
      .insert({
        institution_id: instId,
        employee_code: code,
        full_name: String(b.name ?? ''),
        designation: String(b.designation ?? ''),
        primary_subject: String(b.subject ?? ''),
        phone: String(b.phone ?? ''),
        email: String(b.email ?? ''),
        qualification: String(b.qualification ?? 'M.A. / M.Sc.'),
        salary: Number(b.salary ?? 22000),
      } as unknown as Tables['teachers']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { teacher: data } as T;
  }

  if (pathname.startsWith('/academics/teachers/') && method === 'PATCH') {
    const id = pathname.replace('/academics/teachers/', '');
    const b = parseBody(options);
    const updates: Record<string, unknown> = {};
    if (b.name !== undefined) updates.full_name = String(b.name);
    if (b.designation !== undefined) updates.designation = String(b.designation);
    if (b.subject !== undefined) updates.primary_subject = String(b.subject);
    if (b.phone !== undefined) updates.phone = String(b.phone);
    if (b.email !== undefined) updates.email = String(b.email);
    if (b.qualification !== undefined) updates.qualification = String(b.qualification);
    if (b.salary !== undefined) updates.salary = Math.max(0, Number(b.salary) || 0);
    if (b.status !== undefined) updates.status = String(b.status);
    const { data, error } = await supabase
      .from('teachers')
      .update(updates as unknown as Tables['teachers']['Update'])
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { teacher: data } as T;
  }

  if (pathname.startsWith('/academics/teachers/') && method === 'DELETE') {
    const id = pathname.replace('/academics/teachers/', '');
    const { error } = await supabase.from('teachers').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  if (pathname === '/academics/staff' && method === 'GET') {
    const { data, error } = await supabase.from('staff').select('*').eq('institution_id', instId).order('employee_code');
    if (error) throw new Error(error.message);
    return {
      staff: ((data ?? []) as unknown as Record<string, unknown>[]).map((s) => ({
        id: s.id,
        employeeCode: s.employee_code,
        name: s.full_name,
        role: s.job_title,
        department: s.department,
        phone: s.phone,
        salary: String(s.salary),
        shift: s.shift,
        status: s.status,
      })),
    } as T;
  }

  if (pathname === '/academics/staff' && method === 'POST') {
    const b = parseBody(options);
    const code = `STF-${Math.floor(100 + Math.random() * 899)}`;
    const { data, error } = await supabase
      .from('staff')
      .insert({
        institution_id: instId,
        employee_code: code,
        full_name: String(b.name ?? ''),
        job_title: String(b.role ?? ''),
        department: String(b.department ?? 'Administration'),
        phone: String(b.phone ?? ''),
        salary: Number(b.salary ?? 14000),
        shift: String(b.shift ?? 'Morning (8AM - 4PM)'),
      } as unknown as Tables['staff']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { staff: data } as T;
  }

  if (pathname.startsWith('/academics/staff/') && method === 'PATCH') {
    const id = pathname.replace('/academics/staff/', '');
    const b = parseBody(options);
    const updates: Record<string, unknown> = {};
    if (b.name !== undefined) updates.full_name = String(b.name);
    if (b.role !== undefined) updates.job_title = String(b.role);
    if (b.department !== undefined) updates.department = String(b.department);
    if (b.phone !== undefined) updates.phone = String(b.phone);
    if (b.salary !== undefined) updates.salary = Math.max(0, Number(b.salary) || 0);
    if (b.shift !== undefined) updates.shift = String(b.shift);
    if (b.status !== undefined) updates.status = String(b.status);
    const { data, error } = await supabase
      .from('staff')
      .update(updates as unknown as Tables['staff']['Update'])
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { staff: data } as T;
  }

  if (pathname.startsWith('/academics/staff/') && method === 'DELETE') {
    const id = pathname.replace('/academics/staff/', '');
    const { error } = await supabase.from('staff').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  // ---------------- ASSIGNMENTS ----------------
  if (pathname === '/academics/assignments' && method === 'GET') {
    const { data, error } = await supabase
      .from('assignments')
      .select('*, classes(name)')
      .eq('institution_id', instId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return {
      assignments: (data ?? []).map((a: Record<string, unknown>) => {
        const cls = (Array.isArray(a.classes) ? a.classes[0] : a.classes) as Record<string, unknown> | null;
        return {
          id: a.id,
          title: a.title,
          classId: a.class_id,
          className: cls?.name ?? '',
          subject: a.subject_name,
          teacherName: a.teacher_name,
          dueDate: a.due_date,
          description: a.description,
          status: a.status,
        };
      }),
    } as T;
  }

  if (pathname === '/academics/assignments' && method === 'POST') {
    const b = parseBody(options);
    const { data, error } = await supabase
      .from('assignments')
      .insert({
        institution_id: instId,
        title: String(b.title ?? ''),
        class_id: String(b.classId ?? ''),
        subject_name: String(b.subject ?? ''),
        teacher_name: String(b.teacherName ?? ''),
        due_date: String(b.dueDate ?? new Date().toISOString().slice(0, 10)),
        description: String(b.description ?? ''),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { assignment: data } as T;
  }

  if (pathname.startsWith('/academics/assignments/') && method === 'PATCH') {
    const id = pathname.replace('/academics/assignments/', '');
    const b = parseBody(options);
    const updates: Tables['assignments']['Update'] = {};
    if (b.title !== undefined) updates.title = String(b.title);
    if (b.classId !== undefined) updates.class_id = String(b.classId);
    if (b.subject !== undefined) updates.subject_name = String(b.subject);
    if (b.teacherName !== undefined) updates.teacher_name = String(b.teacherName);
    if (b.dueDate !== undefined) updates.due_date = String(b.dueDate);
    if (b.description !== undefined) updates.description = String(b.description);
    if (b.status !== undefined) updates.status = String(b.status) as Tables['assignments']['Row']['status'];
    const { data, error } = await supabase
      .from('assignments')
      .update(updates)
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { assignment: data } as T;
  }

  if (pathname.startsWith('/academics/assignments/') && method === 'DELETE') {
    const id = pathname.replace('/academics/assignments/', '');
    const { error } = await supabase.from('assignments').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  // ---------------- ATTENDANCE ----------------
  if (pathname === '/academics/attendance' && method === 'GET') {
    const classId = query.get('classId') ?? '';
    const sectionId = query.get('sectionId');
    const date = query.get('date') ?? new Date().toISOString().slice(0, 10);

    let stReq = supabase
      .from('students')
      .select('id, student_code, full_name, roll_number, section_id, sections(name)')
      .eq('institution_id', instId)
      .eq('class_id', classId)
      .eq('status', 'active');
    if (sectionId && sectionId !== 'all') stReq = stReq.eq('section_id', sectionId);

    const [{ data: classStudents, error }, { data: existing }] = await Promise.all([
      stReq.order('roll_number').order('full_name'),
      supabase.from('attendance').select('student_id, status').eq('institution_id', instId).eq('class_id', classId).eq('attendance_date', date).eq('target_type', 'student'),
    ]);
    if (error) throw new Error(error.message);

    const statusMap = new Map((existing ?? []).map((r) => [r.student_id, r.status]));
    return {
      date,
      records: (classStudents ?? []).map((st: Record<string, unknown>) => {
        const sec = (Array.isArray(st.sections) ? st.sections[0] : st.sections) as Record<string, unknown> | null;
        return {
          id: st.id,
          studentCode: st.student_code,
          name: st.full_name,
          roll: st.roll_number,
          sectionId: st.section_id,
          sectionName: sec?.name ?? null,
          attendanceStatus: statusMap.get(String(st.id)) ?? 'unmarked',
        };
      }),
    } as T;
  }

  if (pathname === '/academics/attendance/bulk' && method === 'POST') {
    const b = parseBody(options);
    const classId = String(b.classId ?? '');
    const sectionId = b.sectionId ? String(b.sectionId) : null;
    const date = String(b.date ?? getLocalTodayIso());
    const entries = Array.isArray(b.entries) ? (b.entries as { studentId: string; status: string }[]) : [];
    if (entries.length === 0) return { ok: true, count: 0 } as T;

    const studentIds = entries.map((e) => e.studentId);
    const { data: existingRows, error: exErr } = await supabase
      .from('attendance')
      .select('id, student_id')
      .eq('institution_id', instId)
      .eq('attendance_date', date)
      .in('student_id', studentIds);
    if (exErr) throw new Error(exErr.message);

    const existingMap = new Map((existingRows ?? []).map((r) => [String(r.student_id), String(r.id)]));
    const toInsert: Tables['attendance']['Insert'][] = [];
    const toUpdate: { id: string; status: Tables['attendance']['Row']['status'] }[] = [];

    for (const entry of entries) {
      const existingId = existingMap.get(entry.studentId);
      const entryStatus = entry.status as Tables['attendance']['Row']['status'];
      if (existingId) {
        toUpdate.push({ id: existingId, status: entryStatus });
      } else {
        toInsert.push({
          institution_id: instId,
          attendance_date: date,
          target_type: 'student',
          student_id: entry.studentId,
          class_id: classId || null,
          section_id: sectionId,
          status: entryStatus,
          marked_by: session.user.id,
        });
      }
    }

    if (toInsert.length > 0) {
      const { error: insErr } = await supabase.from('attendance').insert(toInsert);
      if (insErr) throw new Error(insErr.message);
    }
    if (toUpdate.length > 0) {
      await Promise.all(
        toUpdate.map(async (item) => {
          const { error: upErr } = await supabase
            .from('attendance')
            .update({ status: item.status, marked_by: session.user.id })
            .eq('id', item.id)
            .eq('institution_id', instId);
          if (upErr) throw new Error(upErr.message);
        })
      );
    }
    return { ok: true, count: entries.length } as T;
  }

  // ---------------- EXAMS & RESULTS ----------------
  if (pathname === '/academics/exams' && method === 'GET') {
    const [{ data: exRows, error }, { data: schRows }] = await Promise.all([
      supabase.from('examinations').select('*, classes(name)').eq('institution_id', instId).order('start_date', { ascending: false }),
      supabase.from('exam_schedules').select('*, classes(name)').eq('institution_id', instId).order('exam_date'),
    ]);
    if (error) throw new Error(error.message);

    return {
      exams: (exRows ?? []).map((e: Record<string, unknown>) => {
        const cls = (Array.isArray(e.classes) ? e.classes[0] : e.classes) as Record<string, unknown> | null;
        return {
          id: e.id,
          title: e.name,
          term: e.exam_type,
          classId: e.class_id,
          className: cls?.name ?? '',
          academicYear: inst.currentSession,
          startDate: e.start_date ?? '',
          endDate: e.end_date ?? '',
          isPublished: Boolean(e.is_published),
          status: e.is_published ? 'completed' : 'upcoming',
        };
      }),
      schedules: (schRows ?? []).map((s: Record<string, unknown>) => {
        const cls = (Array.isArray(s.classes) ? s.classes[0] : s.classes) as Record<string, unknown> | null;
        return {
          id: s.id,
          examId: s.examination_id,
          classId: s.class_id,
          className: cls?.name ?? '',
          subject: s.subject_name,
          examDate: s.exam_date,
          startTime: s.start_time,
          endTime: s.end_time,
          room: s.room,
        };
      }),
    } as T;
  }

  if (pathname === '/academics/exams' && method === 'POST') {
    const b = parseBody(options);
    let classId = b.classId ? String(b.classId) : '';
    if (!classId) {
      const { data: firstCls } = await supabase.from('classes').select('id').eq('institution_id', instId).limit(1).maybeSingle();
      if (!firstCls) throw new Error('Create at least one class in Settings before creating an exam.');
      classId = firstCls.id;
    }

    const rawTerm = String(b.term ?? '').toLowerCase();
    const mappedType = rawTerm.includes('first')
      ? 'first_term'
      : rawTerm.includes('second')
      ? 'second_term'
      : rawTerm.includes('half')
      ? 'half_yearly'
      : rawTerm.includes('annual') || rawTerm.includes('final')
      ? 'annual'
      : rawTerm.includes('model')
      ? 'model_test'
      : rawTerm.includes('week')
      ? 'weekly'
      : rawTerm.includes('test')
      ? 'test'
      : 'term';

    const { data, error } = await supabase
      .from('examinations')
      .insert({
        institution_id: instId,
        class_id: classId,
        name: String(b.title ?? ''),
        exam_type: mappedType,
        start_date: String(b.startDate ?? new Date().toISOString().slice(0, 10)),
        end_date: String(b.endDate ?? new Date().toISOString().slice(0, 10)),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { exam: data } as T;
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+$/) && method === 'PATCH') {
    const examId = pathname.split('/')[3];
    const b = parseBody(options);
    const updates: Tables['examinations']['Update'] = {};
    if (b.title !== undefined) updates.name = String(b.title);
    if (b.startDate !== undefined) updates.start_date = String(b.startDate);
    if (b.endDate !== undefined) updates.end_date = String(b.endDate);
    if (b.isPublished !== undefined) {
      const pub = Boolean(b.isPublished);
      updates.is_published = pub;
      updates.published_at = pub ? new Date().toISOString() : null;
    }
    const { data, error } = await supabase
      .from('examinations')
      .update(updates)
      .eq('id', examId)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { exam: data } as T;
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+$/) && method === 'DELETE') {
    const examId = pathname.split('/')[3];
    const { error } = await supabase
      .from('examinations')
      .delete()
      .eq('id', examId)
      .eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/schedules$/) && method === 'POST') {
    const examId = pathname.split('/')[3];
    const b = parseBody(options);
    const { data, error } = await supabase
      .from('exam_schedules')
      .insert({
        institution_id: instId,
        examination_id: examId,
        class_id: String(b.classId ?? ''),
        subject_name: String(b.subject ?? ''),
        exam_date: String(b.examDate ?? getLocalTodayIso()),
        start_time: String(b.startTime ?? '10:00 AM'),
        end_time: String(b.endTime ?? '01:00 PM'),
        room: String(b.room ?? 'Main Hall'),
        full_marks: Math.max(1, Math.round(Number(b.fullMarks ?? 100))),
        pass_marks: Math.max(0, Math.round(Number(b.passMarks ?? 33))),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { schedule: data } as T;
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/schedules\/bulk$/) && method === 'POST') {
    const examId = pathname.split('/')[3];
    const b = parseBody(options);
    const classId = String(b.classId ?? '');
    const startDate = String(b.startDate ?? getLocalTodayIso());
    const startTime = String(b.startTime ?? '10:00 AM');
    const endTime = String(b.endTime ?? '01:00 PM');
    const room = String(b.room ?? 'Main Hall');
    if (!classId) throw new Error('Class is required.');

    const [{ data: subjects, error: subErr }, { data: existingSch }] = await Promise.all([
      supabase.from('subjects').select('*').eq('institution_id', instId).eq('class_id', classId).order('name'),
      supabase.from('exam_schedules').select('subject_name').eq('institution_id', instId).eq('examination_id', examId).eq('class_id', classId),
    ]);
    if (subErr) throw new Error(subErr.message);
    if (!subjects || subjects.length === 0) {
      throw new Error('No subjects configured for this class in Academic Settings.');
    }

    const existingSet = new Set((existingSch ?? []).map((s) => s.subject_name.trim().toLowerCase()));
    const unscheduled = subjects.filter((s) => !existingSet.has(s.name.trim().toLowerCase()));
    if (unscheduled.length === 0) {
      return { createdCount: 0, skippedCount: subjects.length } as T;
    }

    const baseDate = new Date(`${startDate}T00:00:00`);
    const rows = unscheduled.map((sub, idx) => {
      const d = new Date(baseDate);
      d.setDate(baseDate.getDate() + idx);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        institution_id: instId,
        examination_id: examId,
        class_id: classId,
        subject_name: sub.name,
        exam_date: iso,
        start_time: startTime,
        end_time: endTime,
        room,
        full_marks: sub.max_marks,
        pass_marks: sub.pass_marks,
      };
    });

    const { error: insErr } = await supabase.from('exam_schedules').insert(rows);
    if (insErr) throw new Error(insErr.message);
    return { createdCount: rows.length, skippedCount: subjects.length - rows.length } as T;
  }

  if (pathname.startsWith('/academics/exams/schedules/') && method === 'DELETE') {
    const scheduleId = pathname.replace('/academics/exams/schedules/', '');
    const { error } = await supabase
      .from('exam_schedules')
      .delete()
      .eq('id', scheduleId)
      .eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/marks-sheet$/) && method === 'GET') {
    const examId = pathname.split('/')[3];
    const classId = query.get('classId') ?? '';
    const subjectId = query.get('subjectId') ?? '';
    const sectionId = query.get('sectionId');
    if (!classId || !subjectId) throw new Error('Class and subject are required.');

    let stReq = supabase
      .from('students')
      .select('id, student_code, full_name, roll_number, section_id, sections(name)')
      .eq('institution_id', instId)
      .eq('class_id', classId)
      .eq('status', 'active');
    if (sectionId && sectionId !== 'all') stReq = stReq.eq('section_id', sectionId);

    const [{ data: stRows, error: stErr }, { data: subj, error: subErr }, { data: examSubj }, { data: scaleRow }] =
      await Promise.all([
        stReq.order('roll_number').order('full_name'),
        supabase.from('subjects').select('*').eq('institution_id', instId).eq('id', subjectId).maybeSingle(),
        supabase
          .from('exam_subjects')
          .select('id, full_marks, pass_marks, practical_full_marks')
          .eq('institution_id', instId)
          .eq('examination_id', examId)
          .eq('subject_id', subjectId)
          .maybeSingle(),
        supabase
          .from('grading_scales')
          .select('rules')
          .eq('institution_id', instId)
          .order('is_default', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
    if (stErr) throw new Error(stErr.message);
    if (subErr) throw new Error(subErr.message);
    if (!subj) throw new Error('Subject not found.');

    let existingMarksMap = new Map<string, { marksObtained: number; practicalMarks: number; grade: string; gpa: number; status: string }>();
    if (examSubj?.id) {
      const { data: markRows, error: mErr } = await supabase
        .from('marks')
        .select('student_id, marks_obtained, practical_marks, grade, gpa, status')
        .eq('institution_id', instId)
        .eq('exam_subject_id', examSubj.id);
      if (mErr) throw new Error(mErr.message);
      existingMarksMap = new Map(
        (markRows ?? []).map((m) => [
          String(m.student_id),
          {
            marksObtained: Number(m.marks_obtained),
            practicalMarks: Number(m.practical_marks ?? 0),
            grade: String(m.grade ?? ''),
            gpa: Number(m.gpa ?? 0),
            status: String(m.status ?? 'draft'),
          },
        ])
      );
    }

    const rules = (Array.isArray(scaleRow?.rules) ? scaleRow.rules : DEFAULT_GRADING_RULES) as GradingRule[];

    return {
      subject: {
        id: subj.id,
        name: subj.name,
        code: subj.code,
        maxMarks: Number(examSubj?.full_marks ?? subj.max_marks ?? 100),
        passMarks: Number(examSubj?.pass_marks ?? subj.pass_marks ?? 33),
        practicalMarks: Number(examSubj?.practical_full_marks ?? subj.practical_marks ?? 0),
      },
      gradingRules: rules,
      rows: (stRows ?? []).map((st: Record<string, unknown>) => {
        const sec = (Array.isArray(st.sections) ? st.sections[0] : st.sections) as Record<string, unknown> | null;
        const existing = existingMarksMap.get(String(st.id));
        return {
          studentId: String(st.id),
          studentCode: String(st.student_code),
          name: String(st.full_name),
          roll: String(st.roll_number ?? ''),
          sectionName: sec?.name ? String(sec.name) : null,
          marksObtained: existing ? String(existing.marksObtained) : '',
          practicalMarks: existing ? String(existing.practicalMarks) : '',
          grade: existing?.grade ?? '',
          gpa: existing?.gpa ?? null,
          status: existing?.status ?? 'new',
        };
      }),
    } as T;
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/marks\/bulk$/) && method === 'POST') {
    const examId = pathname.split('/')[3];
    const b = parseBody(options);
    const subjectId = String(b.subjectId ?? '').trim();
    const entries = Array.isArray(b.entries)
      ? (b.entries as { studentId: string; marksObtained: number; practicalMarks?: number }[])
      : [];
    if (!subjectId) throw new Error('Subject is required.');
    if (entries.length === 0) throw new Error('Enter marks for at least one student.');

    const [{ data: subj, error: subErr }, { data: scaleRow }] = await Promise.all([
      supabase.from('subjects').select('*').eq('institution_id', instId).eq('id', subjectId).maybeSingle(),
      supabase
        .from('grading_scales')
        .select('rules')
        .eq('institution_id', instId)
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (subErr) throw new Error(subErr.message);
    if (!subj) throw new Error('Subject not found.');

    const rules = (Array.isArray(scaleRow?.rules) ? scaleRow.rules : DEFAULT_GRADING_RULES) as GradingRule[];
    const fullMarks = Number(subj.max_marks ?? 100);
    const passMarks = Number(subj.pass_marks ?? 33);
    const maxPractical = Number(subj.practical_marks ?? 0);
    const maxWritten = Math.max(0, fullMarks - maxPractical);

    let { data: examSubj } = await supabase
      .from('exam_subjects')
      .select('id, full_marks, pass_marks, practical_full_marks')
      .eq('institution_id', instId)
      .eq('examination_id', examId)
      .eq('subject_id', subjectId)
      .maybeSingle();

    if (!examSubj) {
      const { data: createdEs, error: esErr } = await supabase
        .from('exam_subjects')
        .insert({
          institution_id: instId,
          examination_id: examId,
          subject_id: subjectId,
          full_marks: Math.round(fullMarks),
          pass_marks: Math.round(passMarks),
          practical_full_marks: Math.round(maxPractical),
        })
        .select('id, full_marks, pass_marks, practical_full_marks')
        .single();
      if (esErr) throw new Error(esErr.message);
      examSubj = createdEs;
    }

    const markStatus = ctx.user.role === 'teacher' ? 'submitted' : 'published';
    const upserts = entries.map((entry) => {
      const written = Number(entry.marksObtained ?? 0);
      const practical = maxPractical > 0 ? Number(entry.practicalMarks ?? 0) : 0;
      const total = written + practical;
      if (!Number.isFinite(written) || written < 0 || written > (maxPractical > 0 ? maxWritten : fullMarks)) {
        throw new Error(`Written marks must be between 0 and ${maxPractical > 0 ? maxWritten : fullMarks}.`);
      }
      if (!Number.isFinite(practical) || practical < 0 || practical > maxPractical) {
        throw new Error(`Practical marks must be between 0 and ${maxPractical}.`);
      }
      const { grade, gpa } = computeGradeFromRules(total, Number(examSubj.full_marks || fullMarks), Number(examSubj.pass_marks ?? passMarks), rules);
      return {
        institution_id: instId,
        examination_id: examId,
        exam_subject_id: examSubj.id,
        student_id: entry.studentId,
        marks_obtained: written,
        practical_marks: practical,
        grade,
        gpa,
        status: markStatus,
        entered_by: session.user.id,
        edited_by: session.user.id,
      };
    });

    const { error: markErr } = await supabase
      .from('marks')
      .upsert(upserts, { onConflict: 'institution_id,exam_subject_id,student_id' });
    if (markErr) throw new Error(markErr.message);
    return { ok: true, count: upserts.length } as T;
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/marks$/) && method === 'POST') {
    const examId = pathname.split('/')[3];
    const b = parseBody(options);
    const studentId = String(b.studentId ?? '').trim();
    const subjectName = String(b.subject ?? '').trim();
    const fullMarks = Number(b.fullMarks ?? 100);
    const marksObtained = Number(b.marksObtained ?? 0);
    const practicalMarks = Number(b.practicalMarks ?? 0);

    if (!studentId || !subjectName) {
      throw new Error('Student and subject are required.');
    }
    if (!Number.isFinite(fullMarks) || fullMarks <= 0) {
      throw new Error('Full marks must be greater than 0.');
    }
    if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained + practicalMarks > fullMarks) {
      throw new Error(`Total marks must be between 0 and ${fullMarks}.`);
    }

    const [{ data: studentRow, error: stuErr }, { data: scaleRow }] = await Promise.all([
      supabase
        .from('students')
        .select('id, class_id')
        .eq('id', studentId)
        .eq('institution_id', instId)
        .maybeSingle(),
      supabase
        .from('grading_scales')
        .select('rules')
        .eq('institution_id', instId)
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (stuErr) throw new Error(stuErr.message);
    if (!studentRow) throw new Error('Student not found in this institution.');

    let { data: subj } = await supabase
      .from('subjects')
      .select('id, max_marks, pass_marks')
      .eq('institution_id', instId)
      .eq('class_id', studentRow.class_id)
      .ilike('name', subjectName)
      .maybeSingle();

    if (!subj) {
      const { data: createdSubj, error: subjErr } = await supabase
        .from('subjects')
        .insert({
          institution_id: instId,
          class_id: studentRow.class_id,
          name: subjectName,
          max_marks: Math.round(fullMarks),
          pass_marks: Math.round(fullMarks * 0.33),
        })
        .select('id, max_marks, pass_marks')
        .single();
      if (subjErr) throw new Error(subjErr.message);
      subj = createdSubj;
    }

    let { data: examSubj } = await supabase
      .from('exam_subjects')
      .select('id, full_marks, pass_marks')
      .eq('institution_id', instId)
      .eq('examination_id', examId)
      .eq('subject_id', subj.id)
      .maybeSingle();

    if (!examSubj) {
      const { data: createdEs, error: esErr } = await supabase
        .from('exam_subjects')
        .insert({
          institution_id: instId,
          examination_id: examId,
          subject_id: subj.id,
          full_marks: Math.round(subj.max_marks ?? fullMarks),
          pass_marks: Math.round(subj.pass_marks ?? fullMarks * 0.33),
        })
        .select('id, full_marks, pass_marks')
        .single();
      if (esErr) throw new Error(esErr.message);
      examSubj = createdEs;
    }

    const rules = (Array.isArray(scaleRow?.rules) ? scaleRow.rules : DEFAULT_GRADING_RULES) as GradingRule[];
    const { grade, gpa } = computeGradeFromRules(
      marksObtained + practicalMarks,
      Number(examSubj.full_marks || fullMarks),
      Number(examSubj.pass_marks ?? Math.round(fullMarks * 0.33)),
      rules
    );
    const markStatus = ctx.user.role === 'teacher' ? 'submitted' : 'published';

    const { data: savedMark, error: markErr } = await supabase
      .from('marks')
      .upsert(
        {
          institution_id: instId,
          examination_id: examId,
          exam_subject_id: examSubj.id,
          student_id: studentId,
          marks_obtained: marksObtained,
          practical_marks: practicalMarks,
          grade,
          gpa,
          status: markStatus,
          entered_by: session.user.id,
          edited_by: session.user.id,
        },
        { onConflict: 'institution_id,exam_subject_id,student_id' }
      )
      .select('*')
      .single();
    if (markErr) throw new Error(markErr.message);
    return { mark: savedMark } as T;
  }

  if (pathname.startsWith('/academics/exams/marks/') && method === 'DELETE') {
    const markId = pathname.replace('/academics/exams/marks/', '');
    const { error } = await supabase
      .from('marks')
      .delete()
      .eq('id', markId)
      .eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/results$/) && method === 'GET') {
    const examId = pathname.split('/')[3];
    const { data, error } = await supabase
      .from('marks')
      .select('id, student_id, marks_obtained, practical_marks, total_marks, grade, gpa, status, students(student_code, full_name, roll_number, class_id, classes(name)), exam_subjects(full_marks, pass_marks, subject_id, subjects(id, name))')
      .eq('institution_id', instId)
      .eq('examination_id', examId);
    if (error) throw new Error(error.message);

    return {
      results: (data ?? []).map((m: Record<string, unknown>) => {
        const st = (Array.isArray(m.students) ? m.students[0] : m.students) as Record<string, unknown> | null;
        const cls = st ? (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null : null;
        const es = (Array.isArray(m.exam_subjects) ? m.exam_subjects[0] : m.exam_subjects) as Record<string, unknown> | null;
        const sub = es ? (Array.isArray(es.subjects) ? es.subjects[0] : es.subjects) as Record<string, unknown> | null : null;
        return {
          id: m.id,
          studentId: String(m.student_id),
          studentCode: st?.student_code ?? '',
          studentName: st?.full_name ?? '',
          roll: st?.roll_number ?? '',
          classId: String(st?.class_id ?? ''),
          className: cls?.name ?? '',
          subjectId: String(es?.subject_id ?? sub?.id ?? ''),
          subject: sub?.name ?? '',
          writtenMarks: Number(m.marks_obtained ?? 0),
          practicalMarks: Number(m.practical_marks ?? 0),
          marksObtained: Number(m.total_marks ?? m.marks_obtained),
          fullMarks: Number(es?.full_marks ?? 100),
          passMarks: Number(es?.pass_marks ?? 33),
          grade: m.grade,
          gpa: Number(m.gpa ?? 0),
          status: String(m.status ?? 'published'),
        };
      }),
    } as T;
  }

  // ---------------- FINANCE & ACCOUNTING ----------------
  if (pathname === '/finance/summary' && method === 'GET') {
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const [{ data: feeRows }, { data: payRows }, { data: monthRows }, { data: expRows }] = await Promise.all([
      supabase.from('fee_records').select('amount, paid_amount').eq('institution_id', instId),
      supabase.from('student_fee_payments').select('amount').eq('institution_id', instId),
      supabase.from('student_fee_payments').select('amount').eq('institution_id', instId).gte('paid_at', monthStart),
      supabase.from('expenses').select('amount').eq('institution_id', instId),
    ]);

    const totalBilled = (feeRows ?? []).reduce((s, r) => s + Number(r.amount), 0);
    const totalDue = (feeRows ?? []).reduce((s, r) => s + Math.max(0, Number(r.amount) - Number(r.paid_amount)), 0);
    const totalCollected = (payRows ?? []).reduce((s, r) => s + Number(r.amount), 0);
    const thisMonthPaid = (monthRows ?? []).reduce((s, r) => s + Number(r.amount), 0);
    const totalExpense = (expRows ?? []).reduce((s, r) => s + Number(r.amount), 0);

    return { totalDue, totalBilled, totalCollected, thisMonthPaid, totalExpense } as T;
  }

  if (pathname === '/finance/dues' && method === 'GET') {
    const search = query.get('search')?.trim().toLowerCase() ?? '';
    const [{ data: feeRows, error }, { data: stRows }] = await Promise.all([
      supabase.from('fee_records').select('student_id, amount, paid_amount').eq('institution_id', instId),
      supabase.from('students').select('id, student_code, full_name, roll_number, phone, classes(name), sections(name)').eq('institution_id', instId),
    ]);
    if (error) throw new Error(error.message);

    const dueMap = new Map<string, number>();
    for (const r of feeRows ?? []) {
      dueMap.set(r.student_id, (dueMap.get(r.student_id) ?? 0) + Math.max(0, Number(r.amount) - Number(r.paid_amount)));
    }

    const dues = (stRows ?? [])
      .map((st: Record<string, unknown>) => {
        const cls = (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null;
        const sec = (Array.isArray(st.sections) ? st.sections[0] : st.sections) as Record<string, unknown> | null;
        return {
          studentId: String(st.id),
          studentCode: String(st.student_code),
          studentName: String(st.full_name),
          roll: String(st.roll_number),
          className: String(cls?.name ?? ''),
          sectionName: sec?.name ? String(sec.name) : null,
          phone: String(st.phone ?? ''),
          dueAmount: (dueMap.get(String(st.id)) ?? 0).toFixed(2),
        };
      })
      .filter((d) => Number(d.dueAmount) > 0)
      .filter((d) => {
        if (!search) return true;
        return (
          d.studentName.toLowerCase().includes(search) ||
          d.studentCode.toLowerCase().includes(search) ||
          d.roll.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => Number(b.dueAmount) - Number(a.dueAmount));

    return { dues } as T;
  }

  if (pathname === '/finance/dues/previous' && method === 'POST') {
    const b = parseBody(options);
    const dueAmount = Number(b.amount ?? 0);
    if (!Number.isFinite(dueAmount) || dueAmount <= 0) {
      throw new Error('Due amount must be greater than 0.');
    }
    const { data, error } = await supabase
      .from('fee_records')
      .insert({
        institution_id: instId,
        student_id: String(b.studentId ?? ''),
        title: String(b.title ?? 'Previous Arrears / Due'),
        category: 'previous_due',
        billing_month: new Date().toISOString().slice(0, 7),
        amount: dueAmount,
        paid_amount: 0,
        status: 'unpaid',
      } as unknown as Tables['fee_records']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { invoice: data } as T;
  }

  if (pathname === '/finance/invoices' && method === 'GET') {
    const statusFilter = query.get('status') ?? 'all';
    const search = query.get('search')?.trim().toLowerCase() ?? '';
    let req = supabase
      .from('fee_records')
      .select('id, student_id, title, category, billing_month, amount, paid_amount, status, due_date, created_at, students(student_code, full_name, roll_number, classes(name))')
      .eq('institution_id', instId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (statusFilter !== 'all') req = req.eq('status', statusFilter as Tables['fee_records']['Row']['status']);
    const { data, error } = await req;
    if (error) throw new Error(error.message);

    const invoices = ((data ?? []) as unknown as Record<string, unknown>[])
      .map((r: Record<string, unknown>) => {
        const st = (Array.isArray(r.students) ? r.students[0] : r.students) as Record<string, unknown> | null;
        const cls = st ? ((Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null) : null;
        return {
          id: String(r.id),
          studentId: String(r.student_id),
          studentCode: String(st?.student_code ?? ''),
          studentName: String(st?.full_name ?? ''),
          roll: String(st?.roll_number ?? ''),
          className: String(cls?.name ?? ''),
          title: String(r.title),
          category: String(r.category),
          billingMonth: String(r.billing_month ?? ''),
          amount: String(r.amount),
          paidAmount: String(r.paid_amount),
          status: String(r.status),
          dueDate: String(r.due_date ?? ''),
        };
      })
      .filter((inv) => {
        if (!search) return true;
        return (
          inv.studentName.toLowerCase().includes(search) ||
          inv.studentCode.toLowerCase().includes(search) ||
          inv.title.toLowerCase().includes(search)
        );
      });

    return { invoices } as T;
  }

  if (pathname === '/finance/invoices' && method === 'POST') {
    const b = parseBody(options);
    const amount = Number(b.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Invoice amount must be greater than 0.');
    }
    const category = String(b.category ?? 'tuition');
    const title = String(b.title ?? 'Fee Invoice').trim();
    const billingMonth = String(b.billingMonth ?? getLocalTodayIso().slice(0, 7));
    const dueDate = b.dueDate ? String(b.dueDate) : null;

    if (b.classId && !b.studentId) {
      let stReq = supabase
        .from('students')
        .select('id')
        .eq('institution_id', instId)
        .eq('status', 'active');
      if (String(b.classId) !== 'all') stReq = stReq.eq('class_id', String(b.classId));
      const { data: stRows, error: stErr } = await stReq;
      if (stErr) throw new Error(stErr.message);
      if (!stRows || stRows.length === 0) {
        throw new Error('No active students found in the selected class.');
      }
      const rows = stRows.map((s) => ({
        institution_id: instId,
        student_id: s.id,
        title,
        category,
        billing_month: billingMonth,
        amount,
        paid_amount: 0,
        status: 'unpaid',
        due_date: dueDate,
      }));
      const { error: insErr } = await supabase
        .from('fee_records')
        .insert(rows as unknown as Tables['fee_records']['Insert'][]);
      if (insErr) throw new Error(insErr.message);
      return { createdCount: rows.length } as T;
    }

    const studentId = String(b.studentId ?? '');
    if (!studentId) throw new Error('Select a student or class.');
    const { data, error } = await supabase
      .from('fee_records')
      .insert({
        institution_id: instId,
        student_id: studentId,
        title,
        category,
        billing_month: billingMonth,
        amount,
        paid_amount: 0,
        status: 'unpaid',
        due_date: dueDate,
      } as unknown as Tables['fee_records']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { invoice: data, createdCount: 1 } as T;
  }

  if (pathname === '/finance/invoices/generate-monthly' && method === 'POST') {
    const b = parseBody(options);
    const billingMonth = String(b.billingMonth ?? getLocalTodayIso().slice(0, 7));
    const classId = String(b.classId ?? 'all');
    const dueDate = b.dueDate ? String(b.dueDate) : null;

    let stReq = supabase
      .from('students')
      .select('id, class_id, classes(name, monthly_fee)')
      .eq('institution_id', instId)
      .eq('status', 'active');
    if (classId !== 'all') stReq = stReq.eq('class_id', classId);

    const [{ data: stRows, error: stErr }, { data: existingRows, error: exErr }] = await Promise.all([
      stReq,
      supabase
        .from('fee_records')
        .select('student_id')
        .eq('institution_id', instId)
        .eq('category' as 'fee_type', 'tuition')
        .eq('billing_month', billingMonth),
    ]);
    if (stErr) throw new Error(stErr.message);
    if (exErr) throw new Error(exErr.message);

    const alreadyBilled = new Set((existingRows ?? []).map((r) => String(r.student_id)));
    const inserts: Record<string, unknown>[] = [];
    let skippedCount = 0;

    for (const st of (stRows ?? []) as Record<string, unknown>[]) {
      const sid = String(st.id);
      if (alreadyBilled.has(sid)) {
        skippedCount++;
        continue;
      }
      const cls = (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null;
      const monthlyFee = Number(cls?.monthly_fee ?? 0);
      if (monthlyFee <= 0) {
        skippedCount++;
        continue;
      }
      inserts.push({
        institution_id: instId,
        student_id: sid,
        title: `Tuition Fee (${billingMonth})`,
        category: 'tuition',
        billing_month: billingMonth,
        amount: monthlyFee,
        paid_amount: 0,
        status: 'unpaid',
        due_date: dueDate,
      });
    }

    if (inserts.length > 0) {
      const { error: insErr } = await supabase
        .from('fee_records')
        .insert(inserts as unknown as Tables['fee_records']['Insert'][]);
      if (insErr) throw new Error(insErr.message);
    }

    return { createdCount: inserts.length, skippedCount } as T;
  }

  if (pathname.startsWith('/finance/invoices/') && method === 'DELETE') {
    const id = pathname.replace('/finance/invoices/', '');
    const { error } = await supabase.from('fee_records').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  if (pathname === '/finance/payments' && method === 'GET') {
    const { data, error } = await supabase
      .from('student_fee_payments')
      .select('*, students(id, student_code, full_name, classes(name))')
      .eq('institution_id', instId)
      .order('paid_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);

    return {
      payments: (data ?? []).map((p: Record<string, unknown>) => {
        const st = (Array.isArray(p.students) ? p.students[0] : p.students) as Record<string, unknown> | null;
        const cls = st ? (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null : null;
        return {
          id: p.id,
          receiptNo: p.receipt_no,
          amount: String(p.amount),
          method: p.method,
          collectedBy: p.collected_by_name,
          notes: p.notes,
          paidAt: p.paid_at,
          studentId: p.student_id,
          studentCode: st?.student_code ?? '',
          studentName: st?.full_name ?? '',
          className: cls?.name ?? '',
        };
      }),
    } as T;
  }

  if (pathname === '/finance/payments' && method === 'POST') {
    const b = parseBody(options);
    const studentId = String(b.studentId ?? '');
    const payAmount = Number(b.amount ?? 0);
    const methodName = String(b.method ?? 'cash');
    const notes = String(b.notes ?? '');

    if (!studentId || !Number.isFinite(payAmount) || payAmount <= 0) {
      throw new Error('Please enter a valid payment amount greater than 0.');
    }

    const { data: openInvoices, error: invReadErr } = await supabase
      .from('fee_records')
      .select('*')
      .eq('institution_id', instId)
      .eq('student_id', studentId)
      .neq('status', 'paid')
      .order('created_at', { ascending: true });
    if (invReadErr) throw new Error(invReadErr.message);

    let remaining = payAmount;
    let primaryInvoiceId: string | null = null;
    for (const inv of openInvoices ?? []) {
      if (remaining <= 0) break;
      const total = Number(inv.amount);
      const paid = Number(inv.paid_amount);
      const due = Math.max(0, total - paid);
      if (due <= 0) continue;
      if (!primaryInvoiceId) primaryInvoiceId = inv.id;

      const apply = Math.min(remaining, due);
      const newPaid = paid + apply;
      const { error: updErr } = await supabase
        .from('fee_records')
        .update({
          paid_amount: newPaid,
          status: newPaid >= total ? 'paid' : 'partial',
        })
        .eq('id', inv.id)
        .eq('institution_id', instId);
      if (updErr) throw new Error(updErr.message);
      remaining -= apply;
    }

    const receiptNo = `${inst.shortName || 'BP'}-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
    const collectorName =
      (session.user.user_metadata?.full_name as string | undefined) ||
      session.user.email?.split('@')[0] ||
      'Administrator';

    const { data: payment, error } = await supabase
      .from('student_fee_payments')
      .insert({
        institution_id: instId,
        receipt_no: receiptNo,
        student_id: studentId,
        fee_record_id: primaryInvoiceId,
        amount: payAmount,
        method: methodName as Tables['student_fee_payments']['Row']['method'],
        collected_by_name: collectorName,
        collected_by: session.user.id,
        notes,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return {
      payment: {
        receiptNo: payment.receipt_no,
        amount: String(payment.amount),
        method: payment.method,
        paidAt: payment.paid_at,
        collectedBy: payment.collected_by_name,
        notes: payment.notes,
      },
      school: {
        schoolName: inst.name,
        address: inst.address,
        phone: inst.phone,
        website: inst.website || `https://bpori.com/${inst.slug}`,
        establishedYear: inst.establishedYear,
      },
    } as T;
  }

  if (pathname === '/finance/expenses' && method === 'GET') {
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .eq('institution_id', instId)
      .order('expense_date', { ascending: false });
    if (error) throw new Error(error.message);
    return {
      expenses: (data ?? []).map((e) => ({
        id: e.id,
        title: e.title,
        category: e.category,
        amount: String(e.amount),
        paidTo: e.paid_to,
        method: e.method,
        expenseDate: e.expense_date,
        notes: e.notes,
      })),
    } as T;
  }

  if (pathname === '/finance/expenses' && method === 'POST') {
    const b = parseBody(options);
    const { data, error } = await supabase
      .from('expenses')
      .insert({
        institution_id: instId,
        title: String(b.title ?? ''),
        category: String(b.category ?? 'other') as Tables['expenses']['Row']['category'],
        amount: Number(b.amount ?? 0),
        paid_to: String(b.paidTo ?? ''),
        method: String(b.method ?? 'cash'),
        expense_date: String(b.expenseDate ?? new Date().toISOString().slice(0, 10)),
        notes: String(b.notes ?? ''),
        recorded_by: session.user.id,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { expense: data } as T;
  }

  if (pathname.startsWith('/finance/expenses/') && method === 'PATCH') {
    const id = pathname.replace('/finance/expenses/', '');
    const b = parseBody(options);
    const updates: Tables['expenses']['Update'] = {};
    if (b.title !== undefined) updates.title = String(b.title);
    if (b.category !== undefined) updates.category = String(b.category) as Tables['expenses']['Row']['category'];
    if (b.amount !== undefined) updates.amount = Math.max(0.01, Number(b.amount) || 0);
    if (b.paidTo !== undefined) updates.paid_to = String(b.paidTo);
    if (b.method !== undefined) updates.method = String(b.method);
    if (b.expenseDate !== undefined) updates.expense_date = String(b.expenseDate);
    if (b.notes !== undefined) updates.notes = String(b.notes);
    const { data, error } = await supabase
      .from('expenses')
      .update(updates)
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { expense: data } as T;
  }

  if (pathname.startsWith('/finance/expenses/') && method === 'DELETE') {
    const id = pathname.replace('/finance/expenses/', '');
    const { error } = await supabase.from('expenses').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  // ---------------- ACADEMIC GROUPS ----------------
  if (pathname === '/academics/groups' && method === 'GET') {
    const { data: settingsRow } = await supabase
      .from('institution_settings')
      .select('academic_groups')
      .eq('institution_id', instId)
      .maybeSingle();
    const rawGroups = Array.isArray(settingsRow?.academic_groups)
      ? (settingsRow.academic_groups as string[])
      : ['General', 'Science', 'Commerce', 'Humanities'];
    return { groups: rawGroups } as T;
  }

  if (pathname === '/academics/groups' && method === 'PATCH') {
    const b = parseBody(options);
    const groups = Array.isArray(b.groups)
      ? Array.from(new Set(b.groups.map((g) => String(g).trim()).filter(Boolean)))
      : ['General', 'Science', 'Commerce', 'Humanities'];
    const { error } = await supabase
      .from('institution_settings')
      .upsert(
        {
          institution_id: instId,
          academic_groups: groups,
        },
        { onConflict: 'institution_id' }
      );
    if (error) throw new Error(error.message);
    return { groups } as T;
  }

  // ---------------- BULK STUDENT DATA ENTRY ----------------
  if (pathname === '/students/bulk' && method === 'POST') {
    const normalizeGender = (input: string): 'Male' | 'Female' | 'Other' => {
      const v = input.trim().toLowerCase();
      if (v === 'male' || v === 'm' || v === 'ছেলে') return 'Male';
      if (v === 'female' || v === 'f' || v === 'মেয়ে' || v === 'মেয়ে') return 'Female';
      return 'Other';
    };
    const b = parseBody(options);
    const rows = Array.isArray(b.students) ? (b.students as Record<string, unknown>[]) : [];
    if (rows.length === 0) throw new Error('No student rows provided.');

    const { data: ay } = await supabase
      .from('academic_years')
      .select('id')
      .eq('institution_id', instId)
      .order('is_current', { ascending: false })
      .limit(1)
      .maybeSingle();

    const created: Record<string, unknown>[] = [];
    let skipped = 0;
    for (const row of rows) {
      const fullName = String(row.fullName ?? '').trim();
      const classId = String(row.classId ?? '').trim();
      if (!fullName || !classId) {
        skipped += 1;
        continue;
      }

      const code = `STU-${new Date().getFullYear().toString().slice(-2)}-${Math.floor(10000 + Math.random() * 89999)}`;
      const { data: stu, error: stuErr } = await supabase
        .from('students')
        .insert({
          institution_id: instId,
          student_code: code,
          full_name: fullName,
          class_id: classId,
          section_id: row.sectionId ? String(row.sectionId) : null,
          academic_year_id: ay?.id ?? null,
          roll_number: row.rollNumber ? String(row.rollNumber).trim() : '',
          academic_group: String(row.academicGroup ?? row.department ?? 'General').trim() || 'General',
          gender: normalizeGender(String(row.gender ?? 'Male')),
          phone: String(row.phone ?? '').trim(),
          guardian_phone: String(row.guardianPhone ?? '').trim(),
          address: String(row.address ?? '').trim(),
          status: String(row.status ?? 'active') as Tables['students']['Row']['status'],
        })
        .select('id, student_code, full_name, roll_number')
        .single();
      if (stuErr) throw new Error(`Failed on "${fullName}": ${stuErr.message}`);

      if (stu?.id && (row.guardianName || row.guardianPhone)) {
        const { data: g } = await supabase
          .from('guardians')
          .insert({
            institution_id: instId,
            full_name: String(row.guardianName ?? `${fullName}'s Guardian`).trim() || `${fullName}'s Guardian`,
            phone: String(row.guardianPhone ?? '').trim(),
          })
          .select('id')
          .single();
        if (g?.id) {
          await supabase
            .from('students')
            .update({ guardian_id: g.id })
            .eq('id', stu.id)
            .eq('institution_id', instId);
        }
      }
      if (stu) created.push(stu);
    }
    return { count: created.length, skipped, students: created } as T;
  }

  // ---------------- MERIT LIST & EXAM RESULTS ----------------
  if (pathname.startsWith('/academics/exams/') && pathname.endsWith('/merit-list') && method === 'GET') {
    const examId = pathname.replace('/academics/exams/', '').replace('/merit-list', '');
    const filterClassId = query.get('classId') ?? '';
    const filterSectionId = query.get('sectionId') ?? '';
    const filterGroup = query.get('group') ?? '';

    const [{ data: exam }, { data: examSubjects }, { data: scale }] = await Promise.all([
      supabase.from('examinations').select('*, classes(name)').eq('id', examId).eq('institution_id', instId).single(),
      supabase
        .from('exam_subjects')
        .select('id, subject_id, full_marks, pass_marks, practical_full_marks, subjects(name, code)')
        .eq('examination_id', examId)
        .eq('institution_id', instId),
      supabase
        .from('grading_scales')
        .select('rules')
        .eq('institution_id', instId)
        .order('is_default', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (!exam) throw new Error('Examination not found');
    const rules = (Array.isArray(scale?.rules) ? scale.rules : DEFAULT_GRADING_RULES) as GradingRule[];
    const targetClassId = filterClassId || String(exam.class_id ?? '');

    let stuQuery = supabase
      .from('students')
      .select('id, student_code, full_name, roll_number, academic_group, section_id, sections(name), classes(name)')
      .eq('institution_id', instId)
      .eq('status', 'active');
    if (targetClassId) stuQuery = stuQuery.eq('class_id', targetClassId);
    if (filterSectionId) stuQuery = stuQuery.eq('section_id', filterSectionId);
    if (filterGroup && filterGroup !== 'all') stuQuery = stuQuery.eq('academic_group', filterGroup);

    const esIds = (examSubjects ?? []).map((es: Record<string, unknown>) => String(es.id));
    const [{ data: students }, { data: marksRows }] = await Promise.all([
      stuQuery,
      esIds.length > 0
        ? supabase
            .from('marks')
            .select('student_id, exam_subject_id, marks_obtained, practical_marks, total_marks, grade, gpa, status')
            .eq('institution_id', instId)
            .in('exam_subject_id', esIds)
        : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    ]);

    const subjectMap = new Map<string, { max: number; pass: number }>();
    for (const es of examSubjects ?? []) {
      subjectMap.set(String(es.id), {
        max: Number(es.full_marks ?? 100),
        pass: Number(es.pass_marks ?? 33),
      });
    }

    const marksByStudent = new Map<string, Record<string, unknown>[]>();
    for (const m of marksRows ?? []) {
      const sid = String(m.student_id);
      if (!marksByStudent.has(sid)) marksByStudent.set(sid, []);
      marksByStudent.get(sid)!.push(m);
    }

    const entries = (students ?? []).map((st: Record<string, unknown>) => {
      const sid = String(st.id);
      const stMarks = marksByStudent.get(sid) ?? [];
      let totalObtained = 0;
      let totalMax = 0;
      let gpaSum = 0;
      let passed = stMarks.length > 0;

      for (const m of stMarks) {
        const subMeta = subjectMap.get(String(m.exam_subject_id)) ?? { max: 100, pass: 33 };
        const obtained = Number(m.total_marks ?? Number(m.marks_obtained ?? 0) + Number(m.practical_marks ?? 0));
        totalObtained += obtained;
        totalMax += subMeta.max;
        const g = computeGradeFromRules(obtained, subMeta.max, subMeta.pass, rules);
        gpaSum += g.gpa;
        if (obtained < subMeta.pass || g.gpa === 0) {
          passed = false;
        }
      }

      const gpa = stMarks.length > 0 ? Number((gpaSum / stMarks.length).toFixed(2)) : 0;
      const percentage = totalMax > 0 ? Number(((totalObtained / totalMax) * 100).toFixed(2)) : 0;
      const overall = computeGradeFromRules(totalObtained, totalMax || 100, 0, rules);
      const clsObj = (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null;
      const secObj = (Array.isArray(st.sections) ? st.sections[0] : st.sections) as Record<string, unknown> | null;

      return {
        studentId: sid,
        studentCode: String(st.student_code ?? ''),
        fullName: String(st.full_name ?? ''),
        rollNumber: String(st.roll_number ?? ''),
        className: String(clsObj?.name ?? ''),
        sectionName: String(secObj?.name ?? ''),
        academicGroup: String(st.academic_group ?? 'General'),
        subjectsEntered: stMarks.length,
        totalObtained,
        totalMax,
        percentage,
        gpa: passed ? gpa : 0,
        letterGrade: stMarks.length === 0 ? 'N/A' : passed ? overall.grade : 'F',
        passed,
      };
    });

    entries.sort((a, b) => {
      if (a.subjectsEntered === 0 && b.subjectsEntered > 0) return 1;
      if (b.subjectsEntered === 0 && a.subjectsEntered > 0) return -1;
      if (a.passed !== b.passed) return a.passed ? -1 : 1;
      if (b.gpa !== a.gpa) return b.gpa - a.gpa;
      if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
      return (Number(a.rollNumber) || 999999) - (Number(b.rollNumber) || 999999);
    });

    let rank = 0;
    const ranked = entries.map((e) => {
      if (e.subjectsEntered > 0 && e.passed) {
        rank += 1;
        return { ...e, meritPosition: rank };
      }
      return { ...e, meritPosition: null as number | null };
    });

    return {
      exam: {
        id: exam.id,
        name: exam.name,
        term: exam.exam_type,
        classId: exam.class_id,
      },
      meritList: ranked,
    } as T;
  }

  // ---------------- CERTIFICATES ----------------
  if (pathname === '/certificates' && method === 'GET') {
    const { data, error } = await supabase
      .from('certificates')
      .select('*, students(id, student_code, full_name, roll_number, academic_group, gender, phone, guardian_phone, classes(name), sections(name))')
      .eq('institution_id', instId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);

    const certificates = (data ?? []).map((c: Record<string, unknown>) => {
      const stu = (Array.isArray(c.students) ? c.students[0] : c.students) as Record<string, unknown> | null;
      const cls = stu ? ((Array.isArray(stu.classes) ? stu.classes[0] : stu.classes) as Record<string, unknown> | null) : null;
      const sec = stu ? ((Array.isArray(stu.sections) ? stu.sections[0] : stu.sections) as Record<string, unknown> | null) : null;
      const payload = (c.payload && typeof c.payload === 'object' ? c.payload : {}) as Record<string, unknown>;
      return {
        id: c.id,
        studentId: c.student_id,
        certificateType: c.certificate_type,
        certificateNo: c.serial_no,
        issuedOn: c.issued_date,
        remarks: String(payload.remarks ?? ''),
        createdAt: c.created_at,
        student: stu
          ? {
              id: stu.id,
              studentCode: stu.student_code,
              fullName: stu.full_name,
              rollNumber: stu.roll_number,
              academicGroup: stu.academic_group,
              className: cls?.name ?? '',
              sectionName: sec?.name ?? '',
            }
          : null,
      };
    });
    return { certificates } as T;
  }

  if (pathname === '/certificates' && method === 'POST') {
    const b = parseBody(options);
    const studentId = String(b.studentId ?? '').trim();
    const certificateType = String(b.certificateType ?? 'testimonial').trim();
    if (!studentId) throw new Error('Please select a student');
    const certNo =
      String(b.certificateNo ?? '').trim() ||
      `CERT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;

    const { data, error } = await supabase
      .from('certificates')
      .insert({
        institution_id: instId,
        student_id: studentId,
        certificate_type: certificateType as Tables['certificates']['Row']['certificate_type'],
        serial_no: certNo,
        issued_date: String(b.issuedOn ?? getLocalTodayIso()),
        payload: { remarks: String(b.remarks ?? '').trim() },
        issued_by: session.user.id,
      } as unknown as Tables['certificates']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { certificate: data } as T;
  }

  if (pathname.startsWith('/certificates/') && method === 'DELETE') {
    const id = pathname.replace('/certificates/', '');
    const { error } = await supabase.from('certificates').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  // ---------------- COMMUNICATION LOGS ----------------
  if (pathname === '/communication/logs' && method === 'GET') {
    const { data, error } = await supabase
      .from('communication_logs')
      .select('*')
      .eq('institution_id', instId)
      .order('sent_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);

    const recipientIds = Array.from(
      new Set(
        (data ?? [])
          .map((l: Record<string, unknown>) => l.recipient_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );
    const studentMap = new Map<string, { full_name: string; student_code: string }>();
    if (recipientIds.length > 0) {
      const { data: stuRows } = await supabase
        .from('students')
        .select('id, full_name, student_code')
        .eq('institution_id', instId)
        .in('id', recipientIds);
      for (const s of stuRows ?? []) {
        studentMap.set(String(s.id), {
          full_name: String(s.full_name ?? ''),
          student_code: String(s.student_code ?? ''),
        });
      }
    }

    const logs = (data ?? []).map((l: Record<string, unknown>) => {
      const stu = l.recipient_id ? studentMap.get(String(l.recipient_id)) : undefined;
      return {
        id: l.id,
        studentId: l.recipient_id ?? null,
        studentName: stu?.full_name || 'Student / Guardian',
        studentCode: stu?.student_code ?? '',
        channel: l.channel,
        recipientPhone: l.recipient_phone,
        message: l.message,
        createdAt: l.sent_at,
      };
    });
    return { logs } as T;
  }

  if (pathname === '/communication/logs' && method === 'POST') {
    const b = parseBody(options);
    const { data, error } = await supabase
      .from('communication_logs')
      .insert({
        institution_id: instId,
        recipient_type: 'student',
        recipient_id: b.studentId ? String(b.studentId) : null,
        channel: String(b.channel ?? 'whatsapp') as Tables['communication_logs']['Row']['channel'],
        recipient_phone: String(b.recipientPhone ?? ''),
        message: String(b.message ?? ''),
        status: 'initiated',
        sent_by: session.user.id,
      } as unknown as Tables['communication_logs']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { log: data } as T;
  }

  // ---------------- MEMBER PERMISSIONS ----------------
  if (pathname.startsWith('/members/') && pathname.endsWith('/permissions') && method === 'PATCH') {
    const memberId = pathname.replace('/members/', '').replace('/permissions', '');
    const b = parseBody(options);
    const updates: Tables['institution_members']['Update'] = {};
    if (b.permissions && typeof b.permissions === 'object') updates.permissions = b.permissions as Record<string, boolean>;
    if (b.role) updates.role = String(b.role) as Tables['institution_members']['Row']['role'];
    const { data, error } = await supabase
      .from('institution_members')
      .update(updates)
      .eq('id', memberId)
      .eq('institution_id', instId)
      .select('id, role, permissions')
      .single();
    if (error) throw new Error(error.message);
    return { member: data } as T;
  }

  throw new Error(`Unsupported route: ${method} ${pathname}`);
}
