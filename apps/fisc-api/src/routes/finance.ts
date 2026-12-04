import { Hono } from 'hono';
import { and, asc, desc, eq, ilike, or, sql as dsql } from 'drizzle-orm';
import { z } from 'zod';
import {
  db,
  feeInvoices,
  payments,
  expenses,
  students,
  classes,
  sections,
  schoolSettings,
} from '../db/index.js';
import { requireAuth, type AuthPayload } from '../lib/auth.js';

const finance = new Hono<{ Variables: { user: AuthPayload } }>();
finance.use('*', requireAuth);

finance.get('/summary', async (c) => {
  const [dueRow] = await db
    .select({
      totalDue: dsql<string>`coalesce(sum(${feeInvoices.amount} - ${feeInvoices.paidAmount}), 0)::numeric(12,2)::text`,
      totalBilled: dsql<string>`coalesce(sum(${feeInvoices.amount}), 0)::numeric(12,2)::text`,
    })
    .from(feeInvoices);

  const [paidRow] = await db
    .select({
      totalCollected: dsql<string>`coalesce(sum(${payments.amount}), 0)::numeric(12,2)::text`,
    })
    .from(payments);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [monthPaidRow] = await db
    .select({
      monthPaid: dsql<string>`coalesce(sum(${payments.amount}), 0)::numeric(12,2)::text`,
    })
    .from(payments)
    .where(dsql`${payments.paidAt} >= ${monthStart.toISOString()}`);

  const [expenseRow] = await db
    .select({
      totalExpense: dsql<string>`coalesce(sum(${expenses.amount}), 0)::numeric(12,2)::text`,
    })
    .from(expenses);

  return c.json({
    totalDue: Number(dueRow?.totalDue ?? 0),
    totalBilled: Number(dueRow?.totalBilled ?? 0),
    totalCollected: Number(paidRow?.totalCollected ?? 0),
    thisMonthPaid: Number(monthPaidRow?.monthPaid ?? 0),
    totalExpense: Number(expenseRow?.totalExpense ?? 0),
  });
});

finance.get('/dues', async (c) => {
  const search = c.req.query('search')?.trim() ?? '';
  const classId = c.req.query('classId');

  const filters = [];
  if (classId && classId !== 'all') {
    filters.push(eq(students.classId, Number(classId)));
  }
  if (search) {
    const q = `%${search}%`;
    filters.push(
      or(ilike(students.name, q), ilike(students.studentCode, q), ilike(students.roll, q))!
    );
  }

  const rows = await db
    .select({
      studentId: students.id,
      studentCode: students.studentCode,
      studentName: students.name,
      roll: students.roll,
      className: classes.name,
      sectionName: sections.name,
      phone: students.phone,
      totalBilled: dsql<string>`coalesce(sum(${feeInvoices.amount}), 0)::numeric(12,2)::text`,
      totalPaid: dsql<string>`coalesce(sum(${feeInvoices.paidAmount}), 0)::numeric(12,2)::text`,
      dueAmount: dsql<string>`coalesce(sum(${feeInvoices.amount} - ${feeInvoices.paidAmount}), 0)::numeric(12,2)::text`,
    })
    .from(students)
    .innerJoin(classes, eq(students.classId, classes.id))
    .leftJoin(sections, eq(students.sectionId, sections.id))
    .leftJoin(feeInvoices, eq(feeInvoices.studentId, students.id))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .groupBy(students.id, classes.name, classes.sortOrder, sections.name)
    .having(dsql`coalesce(sum(${feeInvoices.amount} - ${feeInvoices.paidAmount}), 0) > 0`)
    .orderBy(desc(dsql`coalesce(sum(${feeInvoices.amount} - ${feeInvoices.paidAmount}), 0)`), asc(classes.sortOrder));

  return c.json({ dues: rows });
});

finance.post('/dues/previous', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    studentId: z.coerce.number().int().positive(),
    amount: z.coerce.number().positive(),
    title: z.string().optional().default('Previous Arrears / Due'),
    billingMonth: z.string().optional().default(new Date().toISOString().slice(0, 7)),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid previous due payload' }, 400);

  const [created] = await db
    .insert(feeInvoices)
    .values({
      studentId: parsed.data.studentId,
      title: parsed.data.title,
      category: 'previous_due',
      billingMonth: parsed.data.billingMonth,
      amount: parsed.data.amount.toFixed(2),
      paidAmount: '0.00',
      status: 'unpaid',
    })
    .returning();

  return c.json({ invoice: created }, 201);
});

finance.post('/invoices', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    studentId: z.coerce.number().int().positive(),
    title: z.string().min(2),
    category: z.enum(['tuition', 'previous_due', 'exam', 'admission', 'other']).default('tuition'),
    amount: z.coerce.number().positive(),
    dueDate: z.string().optional().default(new Date().toISOString().slice(0, 10)),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid invoice payload' }, 400);

  const [created] = await db
    .insert(feeInvoices)
    .values({
      studentId: parsed.data.studentId,
      title: parsed.data.title,
      category: parsed.data.category,
      amount: parsed.data.amount.toFixed(2),
      paidAmount: '0.00',
      status: 'unpaid',
      dueDate: parsed.data.dueDate,
    })
    .returning();

  return c.json({ invoice: created }, 201);
});

finance.get('/payments', async (c) => {
  const rows = await db
    .select({
      id: payments.id,
      receiptNo: payments.receiptNo,
      amount: payments.amount,
      method: payments.method,
      collectedBy: payments.collectedBy,
      notes: payments.notes,
      paidAt: payments.paidAt,
      studentId: students.id,
      studentCode: students.studentCode,
      studentName: students.name,
      className: classes.name,
    })
    .from(payments)
    .innerJoin(students, eq(payments.studentId, students.id))
    .innerJoin(classes, eq(students.classId, classes.id))
    .orderBy(desc(payments.paidAt))
    .limit(100);

  return c.json({ payments: rows });
});

finance.post('/payments', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    studentId: z.coerce.number().int().positive(),
    amount: z.coerce.number().positive(),
    method: z.enum(['cash', 'bkash', 'nagad', 'bank']).default('cash'),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid payment amount or student' }, 400);

  const { studentId, amount, method, notes } = parsed.data;

  // Apply payment FIFO across unpaid/partial invoices
  const openInvoices = await db
    .select()
    .from(feeInvoices)
    .where(and(eq(feeInvoices.studentId, studentId), dsql`${feeInvoices.amount} > ${feeInvoices.paidAmount}`))
    .orderBy(asc(feeInvoices.createdAt));

  let remaining = amount;
  let primaryInvoiceId: number | null = null;

  for (const inv of openInvoices) {
    if (remaining <= 0) break;
    if (!primaryInvoiceId) primaryInvoiceId = inv.id;

    const invTotal = Number(inv.amount);
    const invPaid = Number(inv.paidAmount);
    const invDue = Math.max(0, invTotal - invPaid);
    const apply = Math.min(remaining, invDue);
    const newPaid = invPaid + apply;
    const newStatus = newPaid >= invTotal ? 'paid' : 'partial';

    await db
      .update(feeInvoices)
      .set({
        paidAmount: newPaid.toFixed(2),
        status: newStatus,
      })
      .where(eq(feeInvoices.id, inv.id));

    remaining -= apply;
  }

  const receiptNo = `FISC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
  const [createdPayment] = await db
    .insert(payments)
    .values({
      receiptNo,
      studentId,
      invoiceId: primaryInvoiceId,
      amount: amount.toFixed(2),
      method,
      collectedBy: user.name,
      notes,
    })
    .returning();

  const [school] = await db.select().from(schoolSettings).limit(1);

  return c.json({ payment: createdPayment, school: school ?? null }, 201);
});

finance.get('/expenses', async (c) => {
  const rows = await db.select().from(expenses).orderBy(desc(expenses.expenseDate), desc(expenses.createdAt));
  return c.json({ expenses: rows });
});

finance.post('/expenses', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    title: z.string().min(2),
    category: z.enum(['salary', 'utility', 'maintenance', 'supplies', 'other']).default('other'),
    amount: z.coerce.number().positive(),
    paidTo: z.string().optional().default(''),
    method: z.string().optional().default('cash'),
    expenseDate: z.string().optional().default(new Date().toISOString().slice(0, 10)),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid expense payload' }, 400);

  const [created] = await db
    .insert(expenses)
    .values({
      ...parsed.data,
      amount: parsed.data.amount.toFixed(2),
    })
    .returning();
  return c.json({ expense: created }, 201);
});

finance.delete('/expenses/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await db.delete(expenses).where(eq(expenses.id, id));
  return c.json({ ok: true });
});

export default finance;
