import { getLocalTodayIso } from '../format';
import type { RouteContext, RouteRequest, Tables } from '../types';

export async function handle(ctx: RouteContext, req: RouteRequest): Promise<unknown | undefined> {
  const { supabase, session, auth, instId } = ctx;
  const { pathname, method, query, body: b } = req;
  const inst = auth.institution;

  if (pathname === '/finance/summary' && method === 'GET') {
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const [{ data: feeRows }, { data: payRows }, { data: monthRows }, { data: expRows }] = await Promise.all([
      supabase.from('fee_records').select('amount, paid_amount').eq('institution_id', instId),
      supabase.from('student_fee_payments').select('amount').eq('institution_id', instId),
      supabase.from('student_fee_payments').select('amount').eq('institution_id', instId).gte('paid_at', monthStart),
      supabase.from('expenses').select('amount').eq('institution_id', instId),
    ]);

    const totalBilled = (feeRows ?? []).reduce((s, r) => s + Number(r.amount), 0);
    const totalDue = (feeRows ?? []).reduce((s, r) => s + Math.max(0, Number(r.amount) - Number(r.paid_amount)), 0);
    const totalCollected = (payRows ?? []).reduce((s, r) => s + Number(r.amount), 0);
    const thisMonthPaid = (monthRows ?? []).reduce((s, r) => s + Number(r.amount), 0);
    const totalExpense = (expRows ?? []).reduce((s, r) => s + Number(r.amount), 0);

    return { totalDue, totalBilled, totalCollected, thisMonthPaid, totalExpense };
  }

  if (pathname === '/finance/dues' && method === 'GET') {
    const search = query.get('search')?.trim().toLowerCase() ?? '';
    const [{ data: feeRows, error }, { data: stRows }] = await Promise.all([
      supabase.from('fee_records').select('student_id, amount, paid_amount').eq('institution_id', instId),
      supabase.from('students').select('id, student_code, full_name, roll_number, phone, classes(name), sections(name)').eq('institution_id', instId),
    ]);
    if (error) throw new Error(error.message);

    const dueMap = new Map<string, number>();
    for (const r of feeRows ?? []) {
      dueMap.set(r.student_id, (dueMap.get(r.student_id) ?? 0) + Math.max(0, Number(r.amount) - Number(r.paid_amount)));
    }

    const dues = (stRows ?? [])
      .map((st: Record<string, unknown>) => {
        const cls = (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null;
        const sec = (Array.isArray(st.sections) ? st.sections[0] : st.sections) as Record<string, unknown> | null;
        return {
          studentId: String(st.id),
          studentCode: String(st.student_code),
          studentName: String(st.full_name),
          roll: String(st.roll_number),
          className: String(cls?.name ?? ''),
          sectionName: sec?.name ? String(sec.name) : null,
          phone: String(st.phone ?? ''),
          dueAmount: (dueMap.get(String(st.id)) ?? 0).toFixed(2),
        };
      })
      .filter((d) => Number(d.dueAmount) > 0)
      .filter((d) => {
        if (!search) return true;
        return (
          d.studentName.toLowerCase().includes(search) ||
          d.studentCode.toLowerCase().includes(search) ||
          d.roll.toLowerCase().includes(search)
        );
      })
      .sort((a, b) => Number(b.dueAmount) - Number(a.dueAmount));

    return { dues };
  }

  if (pathname === '/finance/dues/previous' && method === 'POST') {
    const dueAmount = Number(b.amount ?? 0);
    if (!Number.isFinite(dueAmount) || dueAmount <= 0) {
      throw new Error('Due amount must be greater than 0.');
    }
    const { data, error } = await supabase
      .from('fee_records')
      .insert({
        institution_id: instId,
        student_id: String(b.studentId ?? ''),
        title: String(b.title ?? 'Previous Arrears / Due'),
        category: 'previous_due',
        billing_month: new Date().toISOString().slice(0, 7),
        amount: dueAmount,
        paid_amount: 0,
        status: 'unpaid',
      } as unknown as Tables['fee_records']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { invoice: data };
  }

  if (pathname === '/finance/invoices' && method === 'GET') {
    const statusFilter = query.get('status') ?? 'all';
    const search = query.get('search')?.trim().toLowerCase() ?? '';
    let reqQuery = supabase
      .from('fee_records')
      .select('id, student_id, title, category, billing_month, amount, paid_amount, status, due_date, created_at, students(student_code, full_name, roll_number, classes(name))')
      .eq('institution_id', instId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (statusFilter !== 'all') reqQuery = reqQuery.eq('status', statusFilter as Tables['fee_records']['Row']['status']);
    const { data, error } = await reqQuery;
    if (error) throw new Error(error.message);

    const invoices = ((data ?? []) as unknown as Record<string, unknown>[])
      .map((r: Record<string, unknown>) => {
        const st = (Array.isArray(r.students) ? r.students[0] : r.students) as Record<string, unknown> | null;
        const cls = st ? ((Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null) : null;
        return {
          id: String(r.id),
          studentId: String(r.student_id),
          studentCode: String(st?.student_code ?? ''),
          studentName: String(st?.full_name ?? ''),
          roll: String(st?.roll_number ?? ''),
          className: String(cls?.name ?? ''),
          title: String(r.title),
          category: String(r.category),
          billingMonth: String(r.billing_month ?? ''),
          amount: String(r.amount),
          paidAmount: String(r.paid_amount),
          status: String(r.status),
          dueDate: String(r.due_date ?? ''),
        };
      })
      .filter((inv) => {
        if (!search) return true;
        return (
          inv.studentName.toLowerCase().includes(search) ||
          inv.studentCode.toLowerCase().includes(search) ||
          inv.title.toLowerCase().includes(search)
        );
      });

    return { invoices };
  }

  if (pathname === '/finance/invoices' && method === 'POST') {
    const amount = Number(b.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Invoice amount must be greater than 0.');
    }
    const category = String(b.category ?? 'tuition');
    const title = String(b.title ?? 'Fee Invoice').trim();
    const billingMonth = String(b.billingMonth ?? getLocalTodayIso().slice(0, 7));
    const dueDate = b.dueDate ? String(b.dueDate) : null;

    if (b.classId && !b.studentId) {
      let stReq = supabase
        .from('students')
        .select('id')
        .eq('institution_id', instId)
        .eq('status', 'active');
      if (String(b.classId) !== 'all') stReq = stReq.eq('class_id', String(b.classId));
      const { data: stRows, error: stErr } = await stReq;
      if (stErr) throw new Error(stErr.message);
      if (!stRows || stRows.length === 0) {
        throw new Error('No active students found in the selected class.');
      }
      const rows = stRows.map((s) => ({
        institution_id: instId,
        student_id: s.id,
        title,
        category,
        billing_month: billingMonth,
        amount,
        paid_amount: 0,
        status: 'unpaid',
        due_date: dueDate,
      }));
      const { error: insErr } = await supabase
        .from('fee_records')
        .insert(rows as unknown as Tables['fee_records']['Insert'][]);
      if (insErr) throw new Error(insErr.message);
      return { createdCount: rows.length };
    }

    const studentId = String(b.studentId ?? '');
    if (!studentId) throw new Error('Select a student or class.');
    const { data, error } = await supabase
      .from('fee_records')
      .insert({
        institution_id: instId,
        student_id: studentId,
        title,
        category,
        billing_month: billingMonth,
        amount,
        paid_amount: 0,
        status: 'unpaid',
        due_date: dueDate,
      } as unknown as Tables['fee_records']['Insert'])
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { invoice: data, createdCount: 1 };
  }

  if (pathname === '/finance/invoices/generate-monthly' && method === 'POST') {
    const billingMonth = String(b.billingMonth ?? getLocalTodayIso().slice(0, 7));
    const classId = String(b.classId ?? 'all');
    const dueDate = b.dueDate ? String(b.dueDate) : null;

    let stReq = supabase
      .from('students')
      .select('id, class_id, classes(name, monthly_fee)')
      .eq('institution_id', instId)
      .eq('status', 'active');
    if (classId !== 'all') stReq = stReq.eq('class_id', classId);

    const [{ data: stRows, error: stErr }, { data: existingRows, error: exErr }] = await Promise.all([
      stReq,
      supabase
        .from('fee_records')
        .select('student_id')
        .eq('institution_id', instId)
        .eq('category' as 'fee_type', 'tuition')
        .eq('billing_month', billingMonth),
    ]);
    if (stErr) throw new Error(stErr.message);
    if (exErr) throw new Error(exErr.message);

    const alreadyBilled = new Set((existingRows ?? []).map((r) => String(r.student_id)));
    const inserts: Record<string, unknown>[] = [];
    let skippedCount = 0;

    for (const st of (stRows ?? []) as Record<string, unknown>[]) {
      const sid = String(st.id);
      if (alreadyBilled.has(sid)) {
        skippedCount++;
        continue;
      }
      const cls = (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null;
      const monthlyFee = Number(cls?.monthly_fee ?? 0);
      if (monthlyFee <= 0) {
        skippedCount++;
        continue;
      }
      inserts.push({
        institution_id: instId,
        student_id: sid,
        title: `Tuition Fee (${billingMonth})`,
        category: 'tuition',
        billing_month: billingMonth,
        amount: monthlyFee,
        paid_amount: 0,
        status: 'unpaid',
        due_date: dueDate,
      });
    }

    if (inserts.length > 0) {
      const { error: insErr } = await supabase
        .from('fee_records')
        .insert(inserts as unknown as Tables['fee_records']['Insert'][]);
      if (insErr) throw new Error(insErr.message);
    }

    return { createdCount: inserts.length, skippedCount };
  }

  if (pathname.startsWith('/finance/invoices/') && method === 'DELETE') {
    const id = pathname.replace('/finance/invoices/', '');
    const { error } = await supabase.from('fee_records').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  if (pathname === '/finance/payments' && method === 'GET') {
    const { data, error } = await supabase
      .from('student_fee_payments')
      .select('*, students(id, student_code, full_name, classes(name))')
      .eq('institution_id', instId)
      .order('paid_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);

    return {
      payments: (data ?? []).map((p: Record<string, unknown>) => {
        const st = (Array.isArray(p.students) ? p.students[0] : p.students) as Record<string, unknown> | null;
        const cls = st ? (Array.isArray(st.classes) ? st.classes[0] : st.classes) as Record<string, unknown> | null : null;
        return {
          id: p.id,
          receiptNo: p.receipt_no,
          amount: String(p.amount),
          method: p.method,
          collectedBy: p.collected_by_name,
          notes: p.notes,
          paidAt: p.paid_at,
          studentId: p.student_id,
          studentCode: st?.student_code ?? '',
          studentName: st?.full_name ?? '',
          className: cls?.name ?? '',
        };
      }),
    };
  }

  if (pathname === '/finance/payments' && method === 'POST') {
    const studentId = String(b.studentId ?? '');
    const payAmount = Number(b.amount ?? 0);
    const methodName = String(b.method ?? 'cash');
    const notes = String(b.notes ?? '');

    if (!studentId || !Number.isFinite(payAmount) || payAmount <= 0) {
      throw new Error('Please enter a valid payment amount greater than 0.');
    }

    const { data: openInvoices, error: invReadErr } = await supabase
      .from('fee_records')
      .select('*')
      .eq('institution_id', instId)
      .eq('student_id', studentId)
      .neq('status', 'paid')
      .order('created_at', { ascending: true });
    if (invReadErr) throw new Error(invReadErr.message);

    let remaining = payAmount;
    let primaryInvoiceId: string | null = null;
    for (const inv of openInvoices ?? []) {
      if (remaining <= 0) break;
      const total = Number(inv.amount);
      const paid = Number(inv.paid_amount);
      const due = Math.max(0, total - paid);
      if (due <= 0) continue;
      if (!primaryInvoiceId) primaryInvoiceId = inv.id;

      const apply = Math.min(remaining, due);
      const newPaid = paid + apply;
      const { error: updErr } = await supabase
        .from('fee_records')
        .update({
          paid_amount: newPaid,
          status: newPaid >= total ? 'paid' : 'partial',
        })
        .eq('id', inv.id)
        .eq('institution_id', instId);
      if (updErr) throw new Error(updErr.message);
      remaining -= apply;
    }

    const receiptNo = `${inst.shortName || 'BP'}-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
    const collectorName =
      (session.user.user_metadata?.full_name as string | undefined) ||
      session.user.email?.split('@')[0] ||
      'Administrator';

    const { data: payment, error } = await supabase
      .from('student_fee_payments')
      .insert({
        institution_id: instId,
        receipt_no: receiptNo,
        student_id: studentId,
        fee_record_id: primaryInvoiceId,
        amount: payAmount,
        method: methodName as Tables['student_fee_payments']['Row']['method'],
        collected_by_name: collectorName,
        collected_by: session.user.id,
        notes,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);

    return {
      payment: {
        receiptNo: payment.receipt_no,
        amount: String(payment.amount),
        method: payment.method,
        paidAt: payment.paid_at,
        collectedBy: payment.collected_by_name,
        notes: payment.notes,
      },
      school: {
        schoolName: inst.name,
        address: inst.address,
        phone: inst.phone,
        website: inst.website || `https://bpori.com/${inst.slug}`,
        establishedYear: inst.establishedYear,
      },
    };
  }

  if (pathname === '/finance/expenses' && method === 'GET') {
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .eq('institution_id', instId)
      .order('expense_date', { ascending: false });
    if (error) throw new Error(error.message);
    return {
      expenses: (data ?? []).map((e) => ({
        id: e.id,
        title: e.title,
        category: e.category,
        amount: String(e.amount),
        paidTo: e.paid_to,
        method: e.method,
        expenseDate: e.expense_date,
        notes: e.notes,
      })),
    };
  }

  if (pathname === '/finance/expenses' && method === 'POST') {
    const { data, error } = await supabase
      .from('expenses')
      .insert({
        institution_id: instId,
        title: String(b.title ?? ''),
        category: String(b.category ?? 'other') as Tables['expenses']['Row']['category'],
        amount: Number(b.amount ?? 0),
        paid_to: String(b.paidTo ?? ''),
        method: String(b.method ?? 'cash'),
        expense_date: String(b.expenseDate ?? new Date().toISOString().slice(0, 10)),
        notes: String(b.notes ?? ''),
        recorded_by: session.user.id,
      })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { expense: data };
  }

  if (pathname.startsWith('/finance/expenses/') && method === 'PATCH') {
    const id = pathname.replace('/finance/expenses/', '');
    const updates: Tables['expenses']['Update'] = {};
    if (b.title !== undefined) updates.title = String(b.title);
    if (b.category !== undefined) updates.category = String(b.category) as Tables['expenses']['Row']['category'];
    if (b.amount !== undefined) updates.amount = Math.max(0.01, Number(b.amount) || 0);
    if (b.paidTo !== undefined) updates.paid_to = String(b.paidTo);
    if (b.method !== undefined) updates.method = String(b.method);
    if (b.expenseDate !== undefined) updates.expense_date = String(b.expenseDate);
    if (b.notes !== undefined) updates.notes = String(b.notes);
    const { data, error } = await supabase
      .from('expenses')
      .update(updates)
      .eq('id', id)
      .eq('institution_id', instId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { expense: data };
  }

  if (pathname.startsWith('/finance/expenses/') && method === 'DELETE') {
    const id = pathname.replace('/finance/expenses/', '');
    const { error } = await supabase.from('expenses').delete().eq('id', id).eq('institution_id', instId);
    if (error) throw new Error(error.message);
    return { ok: true };
  }

  return undefined;
}
