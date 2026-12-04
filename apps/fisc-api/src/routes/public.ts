import { Hono } from 'hono';
import { and, asc, desc, eq, sql as dsql } from 'drizzle-orm';
import { z } from 'zod';
import {
  db,
  schoolSettings,
  notices,
  classes,
  sections,
  students,
  teachers,
  admissions,
  exams,
  examSchedules,
  payments,
} from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { resolvePhotoUrl } from '../lib/storage.js';

const publicRoutes = new Hono();

publicRoutes.get('/landing', async (c) => {
  const [settings] = await db.select().from(schoolSettings).limit(1);
  const publishedNotices = await db
    .select()
    .from(notices)
    .where(eq(notices.isPublished, true))
    .orderBy(desc(notices.publishedAt))
    .limit(6);

  const [studentCountRow] = await db
    .select({ total: dsql<number>`count(*)::int` })
    .from(students)
    .where(eq(students.status, 'active'));

  const [teacherCountRow] = await db
    .select({ total: dsql<number>`count(*)::int` })
    .from(teachers);

  const classList = await db
    .select({ id: classes.id, name: classes.name, category: classes.category })
    .from(classes)
    .orderBy(asc(classes.sortOrder));

  return c.json({
    settings: settings ?? null,
    notices: publishedNotices,
    classes: classList,
    stats: {
      students: studentCountRow?.total ?? 0,
      teachers: teacherCountRow?.total ?? 0,
      classes: classList.length,
      founded: settings?.establishedYear ?? '2015',
    },
  });
});

publicRoutes.post('/admissions', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    applicantName: z.string().min(2),
    applyingClassId: z.coerce.number().int().positive(),
    guardianName: z.string().min(2),
    guardianPhone: z.string().min(6),
    previousSchool: z.string().optional().default(''),
    address: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Please complete all required fields' }, 400);

  const [created] = await db
    .insert(admissions)
    .values({
      ...parsed.data,
      preferredSection: 'A (Main Campus)',
      status: 'pending',
    })
    .returning();

  return c.json({ admission: created }, 201);
});

publicRoutes.patch('/settings', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    schoolName: z.string().min(2).optional(),
    tagline: z.string().optional(),
    address: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    website: z.string().optional(),
    currentSession: z.string().optional(),
    heroTitle: z.string().optional(),
    heroSubtitle: z.string().optional(),
    principalName: z.string().optional(),
    principalMessage: z.string().optional(),
    admissionOpen: z.boolean().optional(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid settings payload' }, 400);

  const [existing] = await db.select().from(schoolSettings).limit(1);
  if (!existing) return c.json({ error: 'Settings not initialized' }, 404);

  const [updated] = await db
    .update(schoolSettings)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(schoolSettings.id, existing.id))
    .returning();

  return c.json({ settings: updated });
});

publicRoutes.post('/notices', requireAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    title: z.string().min(2),
    content: z.string().min(4),
    category: z.enum(['academic', 'exam', 'holiday', 'admission']).default('academic'),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid notice payload' }, 400);

  const [created] = await db.insert(notices).values(parsed.data).returning();
  return c.json({ notice: created }, 201);
});

publicRoutes.delete('/notices/:id', requireAuth, async (c) => {
  const id = Number(c.req.param('id'));
  await db.delete(notices).where(eq(notices.id, id));
  return c.json({ ok: true });
});

// Public QR verification: Admit Card
publicRoutes.get('/verify/admit-card', async (c) => {
  const studentCode = c.req.query('studentCode')?.trim();
  const examIdParam = c.req.query('examId');
  if (!studentCode) {
    return c.json({ error: 'Student code is required' }, 400);
  }

  const [student] = await db
    .select({
      id: students.id,
      studentCode: students.studentCode,
      name: students.name,
      roll: students.roll,
      classId: students.classId,
      className: classes.name,
      sectionName: sections.name,
      session: students.session,
      department: students.department,
      photoUrl: students.photoUrl,
      guardianName: students.guardianName,
      status: students.status,
    })
    .from(students)
    .innerJoin(classes, eq(students.classId, classes.id))
    .leftJoin(sections, eq(students.sectionId, sections.id))
    .where(eq(students.studentCode, studentCode))
    .limit(1);

  if (!student) {
    return c.json({ error: 'Admit card record not found' }, 404);
  }

  let exam = null;
  if (examIdParam && Number.isFinite(Number(examIdParam))) {
    const [ex] = await db
      .select()
      .from(exams)
      .where(eq(exams.id, Number(examIdParam)))
      .limit(1);
    exam = ex ?? null;
  }
  if (!exam) {
    const [latestEx] = await db.select().from(exams).orderBy(desc(exams.startDate)).limit(1);
    exam = latestEx ?? null;
  }

  const schedules = exam
    ? await db
        .select()
        .from(examSchedules)
        .where(and(eq(examSchedules.examId, exam.id), eq(examSchedules.classId, student.classId)))
        .orderBy(asc(examSchedules.examDate))
    : [];

  const [school] = await db.select().from(schoolSettings).limit(1);

  return c.json({
    verified: true,
    student: {
      ...student,
      photoUrl: await resolvePhotoUrl(student.photoUrl),
    },
    exam,
    schedules,
    school: school ?? null,
  });
});

// Public QR verification: Payment Receipt
publicRoutes.get('/verify/receipt/:receiptNo', async (c) => {
  const receiptNo = c.req.param('receiptNo')?.trim();
  if (!receiptNo) return c.json({ error: 'Receipt number is required' }, 400);

  const [payment] = await db
    .select({
      id: payments.id,
      receiptNo: payments.receiptNo,
      amount: payments.amount,
      method: payments.method,
      collectedBy: payments.collectedBy,
      notes: payments.notes,
      paidAt: payments.paidAt,
      studentCode: students.studentCode,
      studentName: students.name,
      roll: students.roll,
      className: classes.name,
      sectionName: sections.name,
    })
    .from(payments)
    .innerJoin(students, eq(payments.studentId, students.id))
    .innerJoin(classes, eq(students.classId, classes.id))
    .leftJoin(sections, eq(students.sectionId, sections.id))
    .where(eq(payments.receiptNo, receiptNo))
    .limit(1);

  if (!payment) {
    return c.json({ error: 'Receipt record not found' }, 404);
  }

  const [school] = await db.select().from(schoolSettings).limit(1);

  return c.json({
    verified: true,
    payment,
    school: school ?? null,
  });
});

export default publicRoutes;
