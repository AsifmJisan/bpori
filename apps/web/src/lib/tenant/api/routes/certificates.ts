import type { Json } from '@/lib/supabase/database.types';
import { generateCode } from '@/lib/utils/ids';
import { getLocalTodayIso } from '../format';
import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, session, instId } = ctx;
  const { pathname, method, body: b } = req;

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
    return { certificates };
  }

  if (pathname === '/certificates' && method === 'POST') {
    const studentId = String(b.studentId ?? '').trim();
    const certificateType = String(b.certificateType ?? 'testimonial').trim();
    if (!studentId) throw new Error('Please select a student');
    const certNo =
      String(b.certificateNo ?? '').trim() ||
      generateCode('CERT');

    const { data, error } = await supabase
      .from('certificates')
      .insert({
        institution_id: instId,
        student_id: studentId,
        certificate_type: certificateType as Tables['certificates']['Row']['certificate_type'],
        serial_no: certNo,
        issued_date: String(b.issuedOn ?? getLocalTodayIso()),
        payload: { remarks: String(b.remarks ?? '').trim() } as Json,
        issued_by: session.user.id,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { certificate: data };
  }

  if (pathname.startsWith('/certificates/') && method === 'DELETE') {
    const id = pathname.replace('/certificates/', '');
    const { error } = await supabase.from('certificates').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  return undefined;
}
