import { clearTenantCache } from '../auth';
import { DEFAULT_GRADING_RULES, type GradingRule } from '../format';
import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, instId, schoolSlug } = ctx;
  const { pathname, method, query, body: b } = req;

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
    };
  }

  if (pathname === '/academics/classes' && method === 'POST') {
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
    return { class: created };
  }

  if (pathname.startsWith('/academics/classes/') && method === 'PATCH') {
    const id = pathname.replace('/academics/classes/', '');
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
    return { class: data };
  }

  if (pathname.startsWith('/academics/classes/') && method === 'DELETE') {
    const id = pathname.replace('/academics/classes/', '');
    const { error } = await supabase.from('classes').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  if (pathname === '/academics/sections' && method === 'POST') {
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
    return { section: data };
  }

  if (pathname.startsWith('/academics/sections/') && method === 'DELETE') {
    const id = pathname.replace('/academics/sections/', '');
    const { error } = await supabase.from('sections').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  if (pathname === '/academics/subjects' && method === 'GET') {
    const classId = query.get('classId');
    let reqQuery = supabase
      .from('subjects')
      .select('*, classes(name)')
      .eq('institution_id', instId)
      .order('name');
    if (classId && classId !== 'all') reqQuery = reqQuery.eq('class_id', classId);
    const { data, error } = await reqQuery;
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
    };
  }

  if (pathname === '/academics/subjects' && method === 'POST') {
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
    return { subject: data };
  }

  if (pathname === '/academics/subjects/seed' && method === 'POST') {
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
    return { createdCount: toInsert.length, skippedCount: templates.length - toInsert.length };
  }

  if (pathname.startsWith('/academics/subjects/') && method === 'PATCH') {
    const id = pathname.replace('/academics/subjects/', '');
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
    return { subject: data };
  }

  if (pathname.startsWith('/academics/subjects/') && method === 'DELETE') {
    const id = pathname.replace('/academics/subjects/', '');
    const { error } = await supabase.from('subjects').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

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
    };
  }

  if (pathname === '/academics/years' && method === 'POST') {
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
    return { year: data };
  }

  if (pathname.startsWith('/academics/years/') && method === 'PATCH') {
    const id = pathname.replace('/academics/years/', '');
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
    return { year: data };
  }

  if (pathname.startsWith('/academics/years/') && method === 'DELETE') {
    const id = pathname.replace('/academics/years/', '');
    const { error } = await supabase.from('academic_years').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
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
    };
  }

  if (pathname === '/academics/grading' && method === 'PATCH') {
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
    return { ok: true };
  }

  if (pathname === '/academics/groups' && method === 'GET') {
    const { data: settingsRow } = await supabase
      .from('institution_settings')
      .select('academic_groups')
      .eq('institution_id', instId)
      .maybeSingle();
    const rawGroups = Array.isArray(settingsRow?.academic_groups)
      ? (settingsRow.academic_groups as string[])
      : ['General', 'Science', 'Commerce', 'Humanities'];
    return { groups: rawGroups };
  }

  if (pathname === '/academics/groups' && method === 'PATCH') {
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
    return { groups };
  }

  return undefined;
}
