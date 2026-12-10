import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { clearTenantCache, mapInstitution } from '../auth';
import { getLocalTodayIso } from '../format';
import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handleUnauthenticated(
  supabase: SupabaseClient<Database>,
  schoolSlug: string,
  req: RouteRequest
): Promise<unknown | undefined> {
  const { pathname, method, query, body: b } = req;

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
    };
  }

  if (pathname === '/public/admissions' && method === 'POST') {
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
    return { admissionId: data };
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
    return data;
  }

  if (pathname.startsWith('/public/verify/receipt/') && method === 'GET') {
    const receiptNo = decodeURIComponent(pathname.replace('/public/verify/receipt/', ''));
    const { data, error } = await supabase.rpc('verify_fee_receipt', {
      p_slug: schoolSlug,
      p_receipt_no: receiptNo,
    });
    if (error) throw new Error(error.message);
    if (!data) throw new Error('Receipt record not found');
    return data;
  }

  return undefined;
}

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, session, auth, instId, schoolSlug } = ctx;
  const { pathname, method, body: b } = req;
  const inst = auth.institution;

  if (pathname === '/public/settings' && method === 'PATCH') {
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
    return { settings: mapInstitution(data as Record<string, unknown>) };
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
    };
  }

  if (pathname === '/public/notices' && method === 'POST') {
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
    return { notice: data };
  }

  if (pathname.startsWith('/public/notices/') && method === 'DELETE') {
    const id = pathname.replace('/public/notices/', '');
    const { error } = await supabase.from('notices').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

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
    };
  }

  return undefined;
}
