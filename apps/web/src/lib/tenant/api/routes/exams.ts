import { resolveStorageUrl } from '../auth';
import {
  computeGradeFromRules,
  DEFAULT_GRADING_RULES,
  getLocalTodayIso,
  type GradingRule,
} from '../format';
import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, session, auth, instId } = ctx;
  const { pathname, method, query, body: b } = req;
  const inst = auth.institution;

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
    };
  }

  if (pathname === '/academics/admit-cards/bulk' && method === 'POST') {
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
    };
  }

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
    };
  }

  if (pathname === '/academics/exams' && method === 'POST') {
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
    return { exam: data };
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+$/) && method === 'PATCH') {
    const examId = pathname.split('/')[3];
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
    return { exam: data };
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+$/) && method === 'DELETE') {
    const examId = pathname.split('/')[3];
    const { error } = await supabase
      .from('examinations')
      .delete()
      .eq('id', examId)
      .eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/schedules$/) && method === 'POST') {
    const examId = pathname.split('/')[3];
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
    return { schedule: data };
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/schedules\/bulk$/) && method === 'POST') {
    const examId = pathname.split('/')[3];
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
      return { createdCount: 0, skippedCount: subjects.length };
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
    return { createdCount: rows.length, skippedCount: subjects.length - rows.length };
  }

  if (pathname.startsWith('/academics/exams/schedules/') && method === 'DELETE') {
    const scheduleId = pathname.replace('/academics/exams/schedules/', '');
    const { error } = await supabase
      .from('exam_schedules')
      .delete()
      .eq('id', scheduleId)
      .eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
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
    };
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/marks\/bulk$/) && method === 'POST') {
    const examId = pathname.split('/')[3];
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

    const markStatus: Tables['marks']['Row']['status'] =
      auth.user.role === 'teacher' ? 'submitted' : 'published';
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
      const { grade, gpa } = computeGradeFromRules(
        total,
        Number(examSubj.full_marks || fullMarks),
        Number(examSubj.pass_marks ?? passMarks),
        rules
      );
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
    return { ok: true, count: upserts.length };
  }

  if (pathname.match(/^\/academics\/exams\/[^/]+\/marks$/) && method === 'POST') {
    const examId = pathname.split('/')[3];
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
    const markStatus: Tables['marks']['Row']['status'] =
      auth.user.role === 'teacher' ? 'submitted' : 'published';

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
    return { mark: savedMark };
  }

  if (pathname.startsWith('/academics/exams/marks/') && method === 'DELETE') {
    const markId = pathname.replace('/academics/exams/marks/', '');
    const { error } = await supabase
      .from('marks')
      .delete()
      .eq('id', markId)
      .eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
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
    };
  }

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
    };
  }

  return undefined;
}
