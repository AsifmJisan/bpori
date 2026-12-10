import { generateCode } from '@/lib/utils/ids';
import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, instId } = ctx;
  const { pathname, method, body: b } = req;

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
    };
  }

  if (pathname === '/academics/teachers' && method === 'POST') {
    const code = generateCode('TCH', { includeYear: false, sliceLength: 5 });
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
    return { teacher: data };
  }

  if (pathname.startsWith('/academics/teachers/') && method === 'PATCH') {
    const id = pathname.replace('/academics/teachers/', '');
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
    return { teacher: data };
  }

  if (pathname.startsWith('/academics/teachers/') && method === 'DELETE') {
    const id = pathname.replace('/academics/teachers/', '');
    const { error } = await supabase.from('teachers').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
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
    };
  }

  if (pathname === '/academics/staff' && method === 'POST') {
    const code = generateCode('STF', { includeYear: false, sliceLength: 5 });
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
    return { staff: data };
  }

  if (pathname.startsWith('/academics/staff/') && method === 'PATCH') {
    const id = pathname.replace('/academics/staff/', '');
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
    return { staff: data };
  }

  if (pathname.startsWith('/academics/staff/') && method === 'DELETE') {
    const id = pathname.replace('/academics/staff/', '');
    const { error } = await supabase.from('staff').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  return undefined;
}
