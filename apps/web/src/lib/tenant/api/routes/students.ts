import type { Json } from '@/lib/supabase/database.types';
import { resolveStorageUrl } from '../auth';
import type { RouteContext, RouteRequest, Tables } from '../types';

function normalizeGender(input: string): 'Male' | 'Female' | 'Other' {
  const v = input.trim().toLowerCase();
  if (v === 'male' || v === 'm' || v === 'ছেলে') return 'Male';
  if (v === 'female' || v === 'f' || v === 'মেয়ে' || v === 'মেয়ে') return 'Female';
  return 'Other';
}

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, auth, instId } = ctx;
  const { pathname, method, query, body: b } = req;
  const inst = auth.institution;

  if (pathname === '/students' && method === 'GET') {
    const search = query.get('search')?.trim().toLowerCase() ?? '';
    const classId = query.get('classId');
    const sectionId = query.get('sectionId');
    const status = query.get('status') ?? 'active';

    let reqQuery = supabase
      .from('students')
      .select('id, student_code, full_name, roll_number, class_id, section_id, academic_group, gender, phone, guardian_phone, address, photo_path, status, classes(name, sort_order), sections(name), academic_years(name)')
      .eq('institution_id', instId);

    if (status && status !== 'all') reqQuery = reqQuery.eq('status', status as Tables['students']['Row']['status']);
    if (classId && classId !== 'all') reqQuery = reqQuery.eq('class_id', classId);
    if (sectionId && sectionId !== 'all') reqQuery = reqQuery.eq('section_id', sectionId);

    const [{ data: rows, error }, { data: duesRows }] = await Promise.all([
      reqQuery.order('roll_number', { ascending: true }).order('full_name', { ascending: true }),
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

    return { students };
  }

  if (pathname === '/students/next-roll' && method === 'GET') {
    const classId = query.get('classId') ?? '';
    const sectionId = query.get('sectionId');
    if (!classId) return { nextRoll: '1' };
    let reqQuery = supabase
      .from('students')
      .select('roll_number')
      .eq('institution_id', instId)
      .eq('class_id', classId)
      .eq('status', 'active');
    if (sectionId && sectionId !== 'all') reqQuery = reqQuery.eq('section_id', sectionId);
    const { data, error } = await reqQuery;
    if (error) throw new Error(error.message);
    let maxRoll = 0;
    for (const r of data ?? []) {
      const n = parseInt(String(r.roll_number ?? ''), 10);
      if (Number.isFinite(n) && n > maxRoll) maxRoll = n;
    }
    return { nextRoll: String(maxRoll + 1) };
  }

  if (pathname === '/students/assign-rolls' && method === 'POST') {
    const entries = Array.isArray(b.entries)
      ? (b.entries as { studentId: string; roll: string }[])
      : [];
    if (entries.length === 0) return { ok: true, count: 0 };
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
    return { ok: true, count: entries.length };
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
    return { student: { id: match.id } };
  }

  if (pathname === '/students/bulk' && method === 'POST') {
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
    return { count: created.length, skipped, students: created };
  }

  if (pathname === '/students' && method === 'POST') {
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
    return { student: data };
  }

  if (pathname.match(/^\/students\/[^/]+$/) && method === 'GET') {
    const id = pathname.split('/')[2];
    const [
      { data: st, error },
      { data: invoices },
      { data: payRows },
      { data: attRows },
      { data: markRows },
    ] = await Promise.all([
      supabase.from('students').select('*, classes(name), sections(name), academic_years(name)').eq('id', id).eq('institution_id', instId).single(),
      supabase.from('fee_records').select('*').eq('institution_id', instId).eq('student_id', id).order('created_at', { ascending: false }),
      supabase.from('student_fee_payments').select('*').eq('institution_id', instId).eq('student_id', id).order('paid_at', { ascending: false }),
      supabase.from('attendance').select('id, attendance_date, status').eq('institution_id', instId).eq('student_id', id).order('attendance_date', { ascending: false }).limit(30),
      supabase.from('marks').select('id, marks_obtained, total_marks, grade, examinations(name), exam_subjects(full_marks, subjects(name))').eq('institution_id', instId).eq('student_id', id),
    ]);
    if (error || !st) throw new Error(error?.message ?? 'Student not found');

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
        department: st.academic_group,
        gender: st.gender,
        dateOfBirth: st.date_of_birth ?? '',
        phone: st.phone,
        guardianName: st.father_name,
        motherName: st.mother_name,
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
    };
  }

  if (pathname.match(/^\/students\/[^/]+$/) && method === 'PATCH') {
    const id = pathname.split('/')[2];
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
    return { student: data };
  }

  if (pathname.match(/^\/students\/[^/]+$/) && method === 'DELETE') {
    const id = pathname.split('/')[2];
    const { error } = await supabase.from('students').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  return undefined;
}
