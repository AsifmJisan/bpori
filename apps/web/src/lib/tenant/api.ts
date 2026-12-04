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
  getSupabaseClient().auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' || event === 'USER_UPDATED' || event === 'SIGNED_IN') {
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

async function requireAuthenticatedSession(slug: string): Promise<Session> {
  const session = await getCachedSession();
  if (!session) {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname;
      if (
        !p.startsWith(`/${slug}/login`) &&
        !p.startsWith(`/${slug}/school`) &&
        !p.startsWith(`/${slug}/verify`)
      ) {
        window.location.replace(`/${slug}/login`);
      }
    }
    throw new TenantAuthError('UNAUTHENTICATED', 'Authentication required');
  }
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
  options?: { force?: boolean; redirectOnUnauth?: boolean }
): Promise<TenantAuthContext> {
  const normalized = schoolSlug.toLowerCase().trim();
  const session = await getCachedSession();
  if (!session) {
    if (options?.redirectOnUnauth && typeof window !== 'undefined') {
      const p = window.location.pathname;
      if (
        !p.startsWith(`/${normalized}/login`) &&
        !p.startsWith(`/${normalized}/school`) &&
        !p.startsWith(`/${normalized}/verify`)
      ) {
        window.location.replace(`/${normalized}/login`);
      }
    }
    throw new TenantAuthError('UNAUTHENTICATED', 'Please sign in to access this school portal.');
  }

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
          .select('full_name, email, approval_status, is_active')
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
    const updates: Record<string, unknown> = {};
    if (b.schoolName !== undefined) updates.name = String(b.schoolName);
    if (b.shortName !== undefined) updates.short_name = String(b.shortName);
    if (b.tagline !== undefined) updates.tagline = String(b.tagline);
    if (b.address !== undefined) updates.address = String(b.address);
    if (b.phone !== undefined) updates.phone = String(b.phone);
    if (b.email !== undefined) updates.email = String(b.email);
    if (b.website !== undefined) updates.website = String(b.website);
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
      notices: (data ?? []).map((n) => ({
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
      })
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
    const todayStr = new Date().toISOString().slice(0, 10);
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
      classStats: (classRows ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        studentCount: classCountMap.get(c.id) ?? 0,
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
      latestNotices: (noticeRows ?? []).map((n) => ({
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

    if (status && status !== 'all') req = req.eq('status', status);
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
        gender: String(b.gender ?? 'Male'),
        phone: String(b.phone ?? ''),
        father_name: String(b.guardianName ?? ''),
        guardian_phone: String(b.guardianPhone ?? b.phone ?? ''),
        address: String(b.address ?? ''),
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
        phone: st.phone,
        guardianName: st.father_name,
        guardianPhone: st.guardian_phone,
        address: st.address,
        photoUrl: await resolveStorageUrl(st.photo_path),
        status: st.status,
        createdAt: st.created_at,
      },
      invoices: (invoices ?? []).map((i) => ({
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
    const updates: Record<string, unknown> = {};
    if (b.name !== undefined) updates.full_name = String(b.name);
    if (b.roll !== undefined) updates.roll_number = String(b.roll);
    if (b.classId !== undefined) updates.class_id = String(b.classId);
    if (b.sectionId !== undefined) updates.section_id = b.sectionId ? String(b.sectionId) : null;
    if (b.phone !== undefined) updates.phone = String(b.phone);
    if (b.guardianName !== undefined) updates.father_name = String(b.guardianName);
    if (b.guardianPhone !== undefined) updates.guardian_phone = String(b.guardianPhone);
    if (b.address !== undefined) updates.address = String(b.address);
    if (b.status !== undefined) updates.status = String(b.status);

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
    const [{ data: clsRows, error }, { data: secRows }, { data: stRows }] = await Promise.all([
      supabase.from('classes').select('*').eq('institution_id', instId).order('sort_order').order('name'),
      supabase.from('sections').select('*').eq('institution_id', instId).order('name'),
      supabase.from('students').select('class_id').eq('institution_id', instId),
    ]);
    if (error) throw new Error(error.message);

    const countMap = new Map<string, number>();
    for (const s of stRows ?? []) countMap.set(s.class_id, (countMap.get(s.class_id) ?? 0) + 1);

    const secMap = new Map<string, { id: string; name: string; roomNumber: string }[]>();
    for (const sec of secRows ?? []) {
      const list = secMap.get(sec.class_id) ?? [];
      list.push({ id: sec.id, name: sec.name, roomNumber: sec.room_number });
      secMap.set(sec.class_id, list);
    }

    return {
      classes: (clsRows ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        category: c.category,
        sortOrder: c.sort_order,
        monthlyFee: String(c.monthly_fee),
        capacity: c.capacity,
        studentCount: countMap.get(c.id) ?? 0,
        sections: secMap.get(c.id) ?? [],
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
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    await supabase.from('sections').insert({
      institution_id: instId,
      class_id: created.id,
      name: String(b.defaultSection ?? 'A'),
      room_number: 'Room 101',
    });
    return { class: created } as T;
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
        name: String(b.name ?? ''),
        room_number: String(b.roomNumber ?? 'Room 101'),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { section: data } as T;
  }

  // ---------------- ADMISSIONS ----------------
  if (pathname === '/academics/admissions' && method === 'GET') {
    const { data, error } = await supabase
      .from('admissions')
      .select('*, classes(name)')
      .eq('institution_id', instId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return {
      admissions: (data ?? []).map((a: Record<string, unknown>) => {
        const cls = (Array.isArray(a.classes) ? a.classes[0] : a.classes) as Record<string, unknown> | null;
        return {
          id: a.id,
          applicantName: a.applicant_name,
          applyingClassId: a.applying_class_id,
          className: cls?.name ?? '',
          preferredSection: a.preferred_section,
          guardianName: a.guardian_name,
          guardianPhone: a.guardian_phone,
          email: a.email,
          previousSchool: a.previous_school,
          dateOfBirth: a.date_of_birth,
          gender: a.gender,
          address: a.address,
          status: a.status,
          notes: a.notes,
          createdAt: a.created_at,
        };
      }),
    } as T;
  }

  if (pathname === '/academics/admissions' && method === 'POST') {
    const b = parseBody(options);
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
        notes: String(b.notes ?? ''),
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
      .update({ status: newStatus })
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    let enrolledStudent = null;
    if (newStatus === 'enrolled' && existing.status !== 'enrolled') {
      const [{ data: sec }, { data: cls }] = await Promise.all([
        supabase.from('sections').select('id').eq('institution_id', instId).eq('class_id', existing.applying_class_id).limit(1).maybeSingle(),
        supabase.from('classes').select('monthly_fee').eq('institution_id', instId).eq('id', existing.applying_class_id).maybeSingle(),
      ]);

      const code = `${inst.shortName || 'STU'}-${new Date().getFullYear()}-${Math.floor(2000 + Math.random() * 7999)}`;
      const { data: createdSt, error: stErr } = await supabase
        .from('students')
        .insert({
          institution_id: instId,
          student_code: code,
          full_name: existing.applicant_name,
          roll_number: '',
          class_id: existing.applying_class_id,
          section_id: sec?.id ?? null,
          gender: existing.gender || 'Male',
          phone: existing.guardian_phone,
          father_name: existing.guardian_name,
          guardian_phone: existing.guardian_phone,
          address: existing.address,
          status: 'active',
        })
        .select('*')
        .single();
      if (stErr) throw new Error(stErr.message);
      enrolledStudent = createdSt;

      if (cls && Number(cls.monthly_fee) > 0) {
        await supabase.from('fee_records').insert({
          institution_id: instId,
          student_id: createdSt.id,
          title: 'Admission & First Month Tuition Fee',
          category: 'admission',
          billing_month: new Date().toISOString().slice(0, 7),
          amount: Number(cls.monthly_fee),
          paid_amount: 0,
          status: 'unpaid',
        });
      }
    }

    return { admission: updated, enrolledStudent } as T;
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
      teachers: (data ?? []).map((t) => ({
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
      })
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
      staff: (data ?? []).map((s) => ({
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
      })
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
    const date = String(b.date ?? new Date().toISOString().slice(0, 10));
    const entries = Array.isArray(b.entries) ? (b.entries as { studentId: string; status: string }[]) : [];

    for (const entry of entries) {
      const { data: existingAtt } = await supabase
        .from('attendance')
        .select('id')
        .eq('institution_id', instId)
        .eq('student_id', entry.studentId)
        .eq('attendance_date', date)
        .maybeSingle();

      if (existingAtt?.id) {
        const { error: upErr } = await supabase
          .from('attendance')
          .update({ status: entry.status, marked_by: session.user.id })
          .eq('id', existingAtt.id)
          .eq('institution_id', instId);
        if (upErr) throw new Error(upErr.message);
      } else {
        const { error: insErr } = await supabase.from('attendance').insert({
          institution_id: instId,
          attendance_date: date,
          target_type: 'student',
          student_id: entry.studentId,
          class_id: classId,
          section_id: sectionId,
          status: entry.status,
          marked_by: session.user.id,
        });
        if (insErr) throw new Error(insErr.message);
      }
    }
    return { ok: true, count: entries.length } as T;
  }

  // ---------------- EXAMS & RESULTS ----------------
  if (pathname === '/academics/exams' && method === 'GET') {
    const [{ data: exRows, error }, { data: schRows }] = await Promise.all([
      supabase.from('examinations').select('*').eq('institution_id', instId).order('start_date', { ascending: false }),
      supabase.from('exam_schedules').select('*, classes(name)').eq('institution_id', instId).order('exam_date'),
    ]);
    if (error) throw new Error(error.message);

    return {
      exams: (exRows ?? []).map((e) => ({
        id: e.id,
        title: e.name,
        term: e.exam_type,
        academicYear: inst.currentSession,
        startDate: e.start_date ?? '',
        endDate: e.end_date ?? '',
        status: e.is_published ? 'completed' : 'upcoming',
      })),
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
        exam_date: String(b.examDate ?? new Date().toISOString().slice(0, 10)),
        start_time: String(b.startTime ?? '10:00 AM'),
        end_time: String(b.endTime ?? '01:00 PM'),
        room: String(b.room ?? 'Main Hall'),
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { schedule: data } as T;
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

  if (pathname.match(/^\/academics\/exams\/[^/]+\/marks$/) && method === 'POST') {
    const examId = pathname.split('/')[3];
    const b = parseBody(options);
    const studentId = String(b.studentId ?? '').trim();
    const subjectName = String(b.subject ?? '').trim();
    const fullMarks = Number(b.fullMarks ?? 100);
    const marksObtained = Number(b.marksObtained ?? 0);

    if (!studentId || !subjectName) {
      throw new Error('Student and subject are required.');
    }
    if (!Number.isFinite(fullMarks) || fullMarks <= 0) {
      throw new Error('Full marks must be greater than 0.');
    }
    if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > fullMarks) {
      throw new Error(`Obtained marks must be between 0 and ${fullMarks}.`);
    }

    const { data: studentRow, error: stuErr } = await supabase
      .from('students')
      .select('id, class_id')
      .eq('id', studentId)
      .eq('institution_id', instId)
      .maybeSingle();
    if (stuErr) throw new Error(stuErr.message);
    if (!studentRow) throw new Error('Student not found in this institution.');

    let { data: subj } = await supabase
      .from('subjects')
      .select('id')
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
        .select('id')
        .single();
      if (subjErr) throw new Error(subjErr.message);
      subj = createdSubj;
    }

    let { data: examSubj } = await supabase
      .from('exam_subjects')
      .select('id, full_marks')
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
          full_marks: Math.round(fullMarks),
          pass_marks: Math.round(fullMarks * 0.33),
        })
        .select('id, full_marks')
        .single();
      if (esErr) throw new Error(esErr.message);
      examSubj = createdEs;
    }

    const pct = (marksObtained / Number(examSubj.full_marks || fullMarks)) * 100;
    const [grade, gpa] =
      pct >= 80
        ? ['A+', 5.0]
        : pct >= 70
        ? ['A', 4.0]
        : pct >= 60
        ? ['A-', 3.5]
        : pct >= 50
        ? ['B', 3.0]
        : pct >= 40
        ? ['C', 2.0]
        : pct >= 33
        ? ['D', 1.0]
        : ['F', 0.0];

    const { data: savedMark, error: markErr } = await supabase
      .from('marks')
      .upsert(
        {
          institution_id: instId,
          examination_id: examId,
          exam_subject_id: examSubj.id,
          student_id: studentId,
          marks_obtained: marksObtained,
          practical_marks: 0,
          grade,
          gpa,
          status: 'published',
          entered_by: session.user.id,
          edited_by: session.user.id,
        },
        { onConflict: 'exam_subject_id,student_id' }
      )
      .select('*')
      .single();
    if (markErr) throw new Error(markErr.message);
    return { mark: savedMark } as T;
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/results$/) && method === 'GET') {
    const examId = pathname.split('/')[3];
    const { data, error } = await supabase
      .from('marks')
      .select('id, student_id, marks_obtained, total_marks, grade, students(student_code, full_name, roll_number, classes(name)), exam_subjects(full_marks, subjects(name))')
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
          studentCode: st?.student_code ?? '',
          studentName: st?.full_name ?? '',
          roll: st?.roll_number ?? '',
          className: cls?.name ?? '',
          subject: sub?.name ?? '',
          marksObtained: Number(m.total_marks ?? m.marks_obtained),
          fullMarks: Number(es?.full_marks ?? 100),
          grade: m.grade,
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
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { invoice: data } as T;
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
        method: methodName,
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
        category: String(b.category ?? 'other'),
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

  if (pathname.startsWith('/finance/expenses/') && method === 'DELETE') {
    const id = pathname.replace('/finance/expenses/', '');
    const { error } = await supabase.from('expenses').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }

  throw new Error(`Unsupported route: ${method} ${pathname}`);
}
