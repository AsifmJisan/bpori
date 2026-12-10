import { getLocalTodayIso } from '../format';
import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, session, instId } = ctx;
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
    const classId = String(b.classId ?? '');
    const sectionId = b.sectionId ? String(b.sectionId) : null;
    const date = String(b.date ?? getLocalTodayIso());
    const entries = Array.isArray(b.entries) ? (b.entries as { studentId: string; status: string }[]) : [];
    if (entries.length === 0) return { ok: true, count: 0 };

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
    return { ok: true, count: entries.length };
  }

  return undefined;
}
