import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, session, instId } = ctx;
  const { pathname, method, body: b } = req;

  if (pathname === '/communication/logs' && method === 'GET') {
    const { data, error } = await supabase
      .from('communication_logs')
      .select('*')
      .eq('institution_id', instId)
      .order('sent_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);

    const recipientIds = Array.from(
      new Set(
        (data ?? [])
          .map((l: Record<string, unknown>) => l.recipient_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );
    const studentMap = new Map<string, { full_name: string; student_code: string }>();
    if (recipientIds.length > 0) {
      const { data: stuRows } = await supabase
        .from('students')
        .select('id, full_name, student_code')
        .eq('institution_id', instId)
        .in('id', recipientIds);
      for (const s of stuRows ?? []) {
        studentMap.set(String(s.id), {
          full_name: String(s.full_name ?? ''),
          student_code: String(s.student_code ?? ''),
        });
      }
    }

    const logs = (data ?? []).map((l: Record<string, unknown>) => {
      const stu = l.recipient_id ? studentMap.get(String(l.recipient_id)) : undefined;
      return {
        id: l.id,
        studentId: l.recipient_id ?? null,
        studentName: stu?.full_name || 'Student / Guardian',
        studentCode: stu?.student_code ?? '',
        channel: l.channel,
        recipientPhone: l.recipient_phone,
        message: l.message,
        createdAt: l.sent_at,
      };
    });
    return { logs };
  }

  if (pathname === '/communication/logs' && method === 'POST') {
    const { data, error } = await supabase
      .from('communication_logs')
      .insert({
        institution_id: instId,
        recipient_type: 'student',
        recipient_id: b.studentId ? String(b.studentId) : null,
        channel: String(b.channel ?? 'whatsapp') as Tables['communication_logs']['Row']['channel'],
        recipient_phone: String(b.recipientPhone ?? ''),
        message: String(b.message ?? ''),
        status: 'initiated',
        sent_by: session.user.id,
      } as unknown as Tables['communication_logs']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { log: data };
  }

  return undefined;
}
