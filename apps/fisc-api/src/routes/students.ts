import { Hono } from 'hono';
import { and, asc, desc, eq, ilike, or, sql as dsql } from 'drizzle-orm';
import { z } from 'zod';
import {
  db,
  students,
  classes,
  sections,
  feeInvoices,
  payments,
  attendance,
  examResults,
  exams,
} from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { resolvePhotoUrl, uploadStudentPhoto, deleteStudentPhoto } from '../lib/storage.js';

const studentsRoute = new Hono();
studentsRoute.use('*', requireAuth);

const createStudentSchema = z.object({
  studentCode: z.string().min(2).optional(),
  name: z.string().min(2),
  roll: z.string().optional().default(''),
  classId: z.coerce.number().int().positive(),
  sectionId: z.coerce.number().int().positive().nullable().optional(),
  session: z.string().optional().default(String(new Date().getFullYear())),
  academicYear: z.string().optional().default(String(new Date().getFullYear())),
  department: z.string().optional().default('General'),
  gender: z.string().optional().default('Male'),
  phone: z.string().optional().default(''),
  guardianName: z.string().optional().default(''),
  guardianPhone: z.string().optional().default(''),
  address: z.string().optional().default(''),
  photoUrl: z.string().optional().default(''),
});

studentsRoute.get('/', async (c) => {
  const search = c.req.query('search')?.trim() ?? '';
  const classId = c.req.query('classId');
  const sectionId = c.req.query('sectionId');
  const status = c.req.query('status') ?? 'active';

  const filters = [];
  if (status && status !== 'all') {
    filters.push(eq(students.status, status));
  }
  if (classId && classId !== 'all') {
    filters.push(eq(students.classId, Number(classId)));
  }
  if (sectionId && sectionId !== 'all') {
    filters.push(eq(students.sectionId, Number(sectionId)));
  }
  if (search) {
    const q = `%${search}%`;
    filters.push(
      or(
        ilike(students.name, q),
        ilike(students.studentCode, q),
        ilike(students.roll, q),
        ilike(students.phone, q),
        ilike(students.guardianPhone, q)
      )!
    );
  }

  const rows = await db
    .select({
      id: students.id,
      studentCode: students.studentCode,
      name: students.name,
      roll: students.roll,
      classId: students.classId,
      className: classes.name,
      sectionId: students.sectionId,
      sectionName: sections.name,
      session: students.session,
      academicYear: students.academicYear,
      department: students.department,
      gender: students.gender,
      phone: students.phone,
      guardianName: students.guardianName,
      guardianPhone: students.guardianPhone,
      address: students.address,
      photoUrl: students.photoUrl,
      status: students.status,
      totalDue: dsql<string>`coalesce((select sum(fi.amount - fi.paid_amount) from fee_invoices fi where fi.student_id = ${students.id}), 0)::numeric(12,2)::text`,
    })
    .from(students)
    .innerJoin(classes, eq(students.classId, classes.id))
    .leftJoin(sections, eq(students.sectionId, sections.id))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(asc(classes.sortOrder), asc(students.roll), asc(students.name));

  const hydrated = await Promise.all(
    rows.map(async (r) => ({
      ...r,
      photoUrl: await resolvePhotoUrl(r.photoUrl),
    }))
  );

  return c.json({ students: hydrated });
});

studentsRoute.get('/lookup', async (c) => {
  const q = c.req.query('q')?.trim();
  if (!q) {
    return c.json({ error: 'Provide a student roll, ID, or name' }, 400);
  }

  const [student] = await db
    .select({
      id: students.id,
      studentCode: students.studentCode,
      name: students.name,
      roll: students.roll,
      classId: students.classId,
      className: classes.name,
      sectionId: students.sectionId,
      sectionName: sections.name,
      session: students.session,
      academicYear: students.academicYear,
      department: students.department,
      gender: students.gender,
      phone: students.phone,
      guardianName: students.guardianName,
      guardianPhone: students.guardianPhone,
      address: students.address,
      photoUrl: students.photoUrl,
      status: students.status,
    })
    .from(students)
    .innerJoin(classes, eq(students.classId, classes.id))
    .leftJoin(sections, eq(students.sectionId, sections.id))
    .where(
      or(
        eq(students.studentCode, q),
        eq(students.roll, q),
        ilike(students.name, `%${q}%`)
      )
    )
    .limit(1);

  if (!student) {
    return c.json({ error: 'No matching student found' }, 404);
  }
  return c.json({
    student: {
      ...student,
      photoUrl: await resolvePhotoUrl(student.photoUrl),
    },
  });
});

studentsRoute.get('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid student ID' }, 400);

  const [student] = await db
    .select({
      id: students.id,
      studentCode: students.studentCode,
      name: students.name,
      roll: students.roll,
      classId: students.classId,
      className: classes.name,
      sectionId: students.sectionId,
      sectionName: sections.name,
      session: students.session,
      academicYear: students.academicYear,
      department: students.department,
      gender: students.gender,
      phone: students.phone,
      guardianName: students.guardianName,
      guardianPhone: students.guardianPhone,
      address: students.address,
      photoUrl: students.photoUrl,
      status: students.status,
      createdAt: students.createdAt,
    })
    .from(students)
    .innerJoin(classes, eq(students.classId, classes.id))
    .leftJoin(sections, eq(students.sectionId, sections.id))
    .where(eq(students.id, id))
    .limit(1);

  if (!student) return c.json({ error: 'Student not found' }, 404);

  const invoices = await db
    .select()
    .from(feeInvoices)
    .where(eq(feeInvoices.studentId, id))
    .orderBy(desc(feeInvoices.createdAt));

  const paymentHistory = await db
    .select()
    .from(payments)
    .where(eq(payments.studentId, id))
    .orderBy(desc(payments.paidAt));

  const attendanceHistory = await db
    .select()
    .from(attendance)
    .where(eq(attendance.studentId, id))
    .orderBy(desc(attendance.date))
    .limit(30);

  const results = await db
    .select({
      id: examResults.id,
      examTitle: exams.title,
      subject: examResults.subject,
      marksObtained: examResults.marksObtained,
      fullMarks: examResults.fullMarks,
      grade: examResults.grade,
      remarks: examResults.remarks,
    })
    .from(examResults)
    .innerJoin(exams, eq(examResults.examId, exams.id))
    .where(eq(examResults.studentId, id));

  return c.json({
    student: {
      ...student,
      photoUrl: await resolvePhotoUrl(student.photoUrl),
    },
    invoices,
    payments: paymentHistory,
    attendance: attendanceHistory,
    results,
  });
});

studentsRoute.post('/', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createStudentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid student payload' }, 400);
  }

  const data = parsed.data;
  const studentCode =
    data.studentCode?.trim() || `12026${Math.floor(1000 + Math.random() * 9000)}`;

  const [created] = await db
    .insert(students)
    .values({
      ...data,
      studentCode,
      sectionId: data.sectionId ?? null,
    })
    .returning();

  return c.json({ student: created }, 201);
});

studentsRoute.patch('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => null);
  const parsed = createStudentSchema.partial().extend({ status: z.string().optional() }).safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid update payload' }, 400);
  }

  const [updated] = await db
    .update(students)
    .set(parsed.data)
    .where(eq(students.id, id))
    .returning();

  if (!updated) return c.json({ error: 'Student not found' }, 404);
  return c.json({ student: updated });
});

studentsRoute.post('/:id/photo', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid student ID' }, 400);

  const [student] = await db
    .select({ id: students.id, studentCode: students.studentCode })
    .from(students)
    .where(eq(students.id, id))
    .limit(1);

  if (!student) return c.json({ error: 'Student not found' }, 404);

  const formData = await c.req.formData().catch(() => null);
  const file = formData?.get('file');
  if (!(file instanceof File)) {
    return c.json({ error: 'Please attach an image file under field "file"' }, 400);
  }

  const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    return c.json({ error: 'Only PNG, JPG, and WebP images are supported' }, 400);
  }
  if (file.size > 5 * 1024 * 1024) {
    return c.json({ error: 'Image size must be 5 MB or less' }, 400);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const { key, url } = await uploadStudentPhoto(student.studentCode, buffer, file.type);

  await db.update(students).set({ photoUrl: key }).where(eq(students.id, id));

  return c.json({ key, photoUrl: url }, 201);
});

studentsRoute.delete('/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const [deleted] = await db.delete(students).where(eq(students.id, id)).returning();
  if (!deleted) return c.json({ error: 'Student not found' }, 404);
  await deleteStudentPhoto(deleted.photoUrl);
  return c.json({ ok: true });
});

export default studentsRoute;
