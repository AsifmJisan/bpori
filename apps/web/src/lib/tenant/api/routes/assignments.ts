import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, instId } = ctx;
  const { pathname, method, body: b } = req;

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
    };
  }

  if (pathname === '/academics/assignments' && method === 'POST') {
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
    return { assignment: data };
  }

  if (pathname.startsWith('/academics/assignments/') && method === 'PATCH') {
    const id = pathname.replace('/academics/assignments/', '');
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
    return { assignment: data };
  }

  if (pathname.startsWith('/academics/assignments/') && method === 'DELETE') {
    const id = pathname.replace('/academics/assignments/', '');
    const { error } = await supabase.from('assignments').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  return undefined;
}
