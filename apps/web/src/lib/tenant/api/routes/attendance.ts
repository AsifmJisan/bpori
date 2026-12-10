import { getLocalTodayIso } from '../format';
import type { RouteContext, RouteRequest } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, instId } = ctx;
  const { pathname, method, query, body: b } = req;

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
    };
  }

  if (pathname === '/academics/attendance/bulk' && method === 'POST') {
    const classId = b.classId ? String(b.classId) : null;
    const sectionId = b.sectionId ? String(b.sectionId) : null;
    const date = String(b.date ?? getLocalTodayIso());
    const entries = Array.isArray(b.entries) ? (b.entries as { studentId: string; status: string }[]) : [];
    if (entries.length === 0) return { ok: true, count: 0 };

    const { data, error } = await supabase.rpc('save_attendance_bulk', {
      p_institution_id: instId,
      p_class_id: classId,
      p_section_id: sectionId,
      p_date: date,
      p_entries: entries,
    });
    if (error) throw new Error(error.message);
    return data;
  }

  return undefined;
}
