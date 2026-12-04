import { Hono } from 'hono';
import { and, asc, desc, eq, ilike, inArray, or, sql as dsql } from 'drizzle-orm';
import { z } from 'zod';
import {
  db,
  classes,
  sections,
  students,
  admissions,
  teachers,
  staff,
  exams,
  examSchedules,
  examResults,
  assignments,
  attendance,
  feeInvoices,
  schoolSettings,
} from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { resolvePhotoUrl } from '../lib/storage.js';

const academics = new Hono();
academics.use('*', requireAuth);

// --- Classes & Sections ---
academics.get('/classes', async (c) => {
  const clsRows = await db
    .select({
      id: classes.id,
      name: classes.name,
      category: classes.category,
      sortOrder: classes.sortOrder,
      monthlyFee: classes.monthlyFee,
      capacity: classes.capacity,
      studentCount: dsql<number>`count(${students.id})::int`,
    })
    .from(classes)
    .leftJoin(students, eq(students.classId, classes.id))
    .groupBy(classes.id)
    .orderBy(asc(classes.sortOrder));

  const secRows = await db.select().from(sections).orderBy(asc(sections.name));
  const secMap = new Map<number, typeof secRows>();
  for (const s of secRows) {
    const arr = secMap.get(s.classId) ?? [];
    arr.push(s);
    secMap.set(s.classId, arr);
  }

  return c.json({
    classes: clsRows.map((cl) => ({
      ...cl,
      sections: secMap.get(cl.id) ?? [],
    })),
  });
});

academics.post('/classes', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    name: z.string().min(2),
    category: z.enum(['standard', 'coaching']).default('standard'),
    monthlyFee: z.coerce.number().nonnegative().default(1500),
    capacity: z.coerce.number().int().positive().default(60),
    defaultSection: z.string().optional().default('A (Main Campus)'),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid class payload' }, 400);

  const [created] = await db
    .insert(classes)
    .values({
      name: parsed.data.name,
      category: parsed.data.category,
      monthlyFee: parsed.data.monthlyFee.toFixed(2),
      capacity: parsed.data.capacity,
      sortOrder: 99,
    })
    .returning();

  await db.insert(sections).values({
    classId: created.id,
    name: parsed.data.defaultSection,
    roomNumber: 'Room 101',
  });

  return c.json({ class: created }, 201);
});

academics.delete('/classes/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await db.delete(classes).where(eq(classes.id, id));
  return c.json({ ok: true });
});

academics.post('/sections', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    classId: z.coerce.number().int().positive(),
    name: z.string().min(1),
    roomNumber: z.string().optional().default('Room 101'),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid section payload' }, 400);

  const [created] = await db.insert(sections).values(parsed.data).returning();
  return c.json({ section: created }, 201);
});

// --- Admit Cards ---
academics.get('/admit-cards/search', async (c) => {
  const method = c.req.query('method') ?? 'class';
  const classId = c.req.query('classId');
  const sectionId = c.req.query('sectionId');
  const examId = c.req.query('examId');
  const query = c.req.query('q')?.trim() ?? '';

  const filters = [eq(students.status, 'active')];
  if (method === 'class') {
    if (classId && classId !== 'all') filters.push(eq(students.classId, Number(classId)));
    if (sectionId && sectionId !== 'all') filters.push(eq(students.sectionId, Number(sectionId)));
  } else if (query) {
    const q = `%${query}%`;
    filters.push(
      or(
        ilike(students.name, q),
        ilike(students.studentCode, q),
        ilike(students.roll, q),
        ilike(students.phone, q)
      )!
    );
  }

  const matchedStudents = await db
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
      photoUrl: students.photoUrl,
      phone: students.phone,
    })
    .from(students)
    .innerJoin(classes, eq(students.classId, classes.id))
    .leftJoin(sections, eq(students.sectionId, sections.id))
    .where(and(...filters))
    .orderBy(asc(students.roll), asc(students.name));

  let exam = null;
  let schedules: (typeof examSchedules.$inferSelect)[] = [];
  if (examId) {
    const [ex] = await db.select().from(exams).where(eq(exams.id, Number(examId))).limit(1);
    exam = ex ?? null;
    if (exam) {
      schedules = await db
        .select()
        .from(examSchedules)
        .where(eq(examSchedules.examId, exam.id))
        .orderBy(asc(examSchedules.examDate));
    }
  }

  const [settings] = await db.select().from(schoolSettings).limit(1);

  const hydratedStudents = await Promise.all(
    matchedStudents.map(async (st) => ({
      ...st,
      photoUrl: await resolvePhotoUrl(st.photoUrl),
    }))
  );

  return c.json({
    students: hydratedStudents,
    exam,
    schedules,
    school: settings ?? null,
  });
});

academics.post('/admit-cards/bulk', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    studentIds: z.array(z.coerce.number().int().positive()).min(1),
    examId: z.coerce.number().int().positive(),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Select at least one student and exam' }, 400);

  const [exam] = await db
    .select()
    .from(exams)
    .where(eq(exams.id, parsed.data.examId))
    .limit(1);
  if (!exam) return c.json({ error: 'Exam not found' }, 404);

  const selectedStudents = await db
    .select({
      id: students.id,
      studentCode: students.studentCode,
      name: students.name,
      roll: students.roll,
      className: classes.name,
      sectionName: sections.name,
      session: students.session,
      photoUrl: students.photoUrl,
      guardianName: students.guardianName,
    })
    .from(students)
    .innerJoin(classes, eq(students.classId, classes.id))
    .leftJoin(sections, eq(students.sectionId, sections.id))
    .where(inArray(students.id, parsed.data.studentIds))
    .orderBy(asc(students.roll), asc(students.name));

  const [settings] = await db.select().from(schoolSettings).limit(1);

  const hydratedCards = await Promise.all(
    selectedStudents.map(async (st) => ({
      ...st,
      photoUrl: await resolvePhotoUrl(st.photoUrl),
    }))
  );

  return c.json({
    exam,
    school: settings ?? null,
    cards: hydratedCards,
  });
});

// --- Admissions ---
academics.get('/admissions', async (c) => {
  const rows = await db
    .select({
      id: admissions.id,
      applicantName: admissions.applicantName,
      applyingClassId: admissions.applyingClassId,
      className: classes.name,
      preferredSection: admissions.preferredSection,
      guardianName: admissions.guardianName,
      guardianPhone: admissions.guardianPhone,
      email: admissions.email,
      previousSchool: admissions.previousSchool,
      dateOfBirth: admissions.dateOfBirth,
      gender: admissions.gender,
      address: admissions.address,
      status: admissions.status,
      notes: admissions.notes,
      createdAt: admissions.createdAt,
    })
    .from(admissions)
    .innerJoin(classes, eq(admissions.applyingClassId, classes.id))
    .orderBy(desc(admissions.createdAt));

  return c.json({ admissions: rows });
});

academics.post('/admissions', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    applicantName: z.string().min(2),
    applyingClassId: z.coerce.number().int().positive(),
    preferredSection: z.string().optional().default('A (Main Campus)'),
    guardianName: z.string().min(2),
    guardianPhone: z.string().min(6),
    email: z.string().optional().default(''),
    previousSchool: z.string().optional().default(''),
    dateOfBirth: z.string().optional().default(''),
    gender: z.string().optional().default('Male'),
    address: z.string().optional().default(''),
    notes: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Please fill all required admission fields' }, 400);

  const [created] = await db.insert(admissions).values(parsed.data).returning();
  return c.json({ admission: created }, 201);
});

academics.patch('/admissions/:id/status', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    status: z.enum(['pending', 'approved', 'enrolled', 'rejected']),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid status' }, 400);

  const [existing] = await db.select().from(admissions).where(eq(admissions.id, id)).limit(1);
  if (!existing) return c.json({ error: 'Application not found' }, 404);

  const [updated] = await db
    .update(admissions)
    .set({ status: parsed.data.status })
    .where(eq(admissions.id, id))
    .returning();

  let enrolledStudent = null;
  if (parsed.data.status === 'enrolled' && existing.status !== 'enrolled') {
    const [sec] = await db
      .select()
      .from(sections)
      .where(eq(sections.classId, existing.applyingClassId))
      .limit(1);

    const [cls] = await db
      .select()
      .from(classes)
      .where(eq(classes.id, existing.applyingClassId))
      .limit(1);

    const code = `12026${Math.floor(2000 + Math.random() * 7999)}`;
    const [createdStudent] = await db
      .insert(students)
      .values({
        studentCode: code,
        name: existing.applicantName,
        roll: '',
        classId: existing.applyingClassId,
        sectionId: sec?.id ?? null,
        gender: existing.gender,
        phone: existing.guardianPhone,
        guardianName: existing.guardianName,
        guardianPhone: existing.guardianPhone,
        address: existing.address,
        status: 'active',
      })
      .returning();

    enrolledStudent = createdStudent;

    if (cls) {
      await db.insert(feeInvoices).values({
        studentId: createdStudent.id,
        title: 'Admission & First Month Tuition Fee',
        category: 'admission',
        billingMonth: new Date().toISOString().slice(0, 7),
        amount: cls.monthlyFee,
        paidAmount: '0.00',
        status: 'unpaid',
      });
    }
  }

  return c.json({ admission: updated, enrolledStudent });
});

// --- Teachers & Staff ---
academics.get('/teachers', async (c) => {
  const rows = await db.select().from(teachers).orderBy(asc(teachers.employeeCode));
  return c.json({ teachers: rows });
});

academics.post('/teachers', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    name: z.string().min(2),
    designation: z.string().min(2),
    subject: z.string().min(2),
    phone: z.string().min(6),
    email: z.string().optional().default(''),
    qualification: z.string().optional().default('M.A. / M.Sc.'),
    salary: z.coerce.number().nonnegative().default(22000),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid teacher details' }, 400);

  const code = `TCH-${Math.floor(100 + Math.random() * 899)}`;
  const [created] = await db
    .insert(teachers)
    .values({
      ...parsed.data,
      employeeCode: code,
      salary: parsed.data.salary.toFixed(2),
    })
    .returning();
  return c.json({ teacher: created }, 201);
});

academics.delete('/teachers/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await db.delete(teachers).where(eq(teachers.id, id));
  return c.json({ ok: true });
});

academics.get('/staff', async (c) => {
  const rows = await db.select().from(staff).orderBy(asc(staff.employeeCode));
  return c.json({ staff: rows });
});

academics.post('/staff', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    name: z.string().min(2),
    role: z.string().min(2),
    department: z.string().optional().default('Administration'),
    phone: z.string().min(6),
    salary: z.coerce.number().nonnegative().default(14000),
    shift: z.string().optional().default('Morning (8AM - 4PM)'),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid staff details' }, 400);

  const code = `STF-${Math.floor(100 + Math.random() * 899)}`;
  const [created] = await db
    .insert(staff)
    .values({
      ...parsed.data,
      employeeCode: code,
      salary: parsed.data.salary.toFixed(2),
    })
    .returning();
  return c.json({ staff: created }, 201);
});

academics.delete('/staff/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await db.delete(staff).where(eq(staff.id, id));
  return c.json({ ok: true });
});

// --- Assignments ---
academics.get('/assignments', async (c) => {
  const rows = await db
    .select({
      id: assignments.id,
      title: assignments.title,
      classId: assignments.classId,
      className: classes.name,
      subject: assignments.subject,
      teacherName: assignments.teacherName,
      dueDate: assignments.dueDate,
      description: assignments.description,
      status: assignments.status,
      createdAt: assignments.createdAt,
    })
    .from(assignments)
    .innerJoin(classes, eq(assignments.classId, classes.id))
    .orderBy(desc(assignments.createdAt));

  return c.json({ assignments: rows });
});

academics.post('/assignments', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    title: z.string().min(2),
    classId: z.coerce.number().int().positive(),
    subject: z.string().min(2),
    teacherName: z.string().min(2),
    dueDate: z.string().min(4),
    description: z.string().optional().default(''),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid assignment data' }, 400);

  const [created] = await db.insert(assignments).values(parsed.data).returning();
  return c.json({ assignment: created }, 201);
});

academics.delete('/assignments/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await db.delete(assignments).where(eq(assignments.id, id));
  return c.json({ ok: true });
});

// --- Attendance ---
academics.get('/attendance', async (c) => {
  const classId = Number(c.req.query('classId'));
  const sectionId = c.req.query('sectionId');
  const date = c.req.query('date') ?? new Date().toISOString().slice(0, 10);

  if (!Number.isFinite(classId) || classId <= 0) {
    return c.json({ error: 'classId is required' }, 400);
  }

  const filters = [eq(students.classId, classId), eq(students.status, 'active')];
  if (sectionId && sectionId !== 'all') {
    filters.push(eq(students.sectionId, Number(sectionId)));
  }

  const classStudents = await db
    .select({
      id: students.id,
      studentCode: students.studentCode,
      name: students.name,
      roll: students.roll,
      sectionId: students.sectionId,
      sectionName: sections.name,
      photoUrl: students.photoUrl,
    })
    .from(students)
    .leftJoin(sections, eq(students.sectionId, sections.id))
    .where(and(...filters))
    .orderBy(asc(students.roll), asc(students.name));

  const existingRecords = await db
    .select()
    .from(attendance)
    .where(and(eq(attendance.classId, classId), eq(attendance.date, date)));

  const statusMap = new Map(existingRecords.map((r) => [r.studentId, r.status]));

  return c.json({
    date,
    records: classStudents.map((st) => ({
      ...st,
      attendanceStatus: statusMap.get(st.id) ?? 'unmarked',
    })),
  });
});

academics.post('/attendance/bulk', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    classId: z.coerce.number().int().positive(),
    sectionId: z.coerce.number().int().positive().nullable().optional(),
    date: z.string().min(8),
    entries: z.array(
      z.object({
        studentId: z.coerce.number().int().positive(),
        status: z.enum(['present', 'absent', 'late']),
      })
    ),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid attendance payload' }, 400);

  const { classId, sectionId, date, entries } = parsed.data;
  for (const entry of entries) {
    await db
      .insert(attendance)
      .values({
        studentId: entry.studentId,
        classId,
        sectionId: sectionId ?? null,
        date,
        status: entry.status,
      })
      .onConflictDoUpdate({
        target: [attendance.studentId, attendance.date],
        set: { status: entry.status },
      });
  }

  return c.json({ ok: true, count: entries.length });
});

// --- Exams, Schedules & Results ---
academics.get('/exams', async (c) => {
  const examList = await db.select().from(exams).orderBy(desc(exams.startDate));
  const scheduleList = await db
    .select({
      id: examSchedules.id,
      examId: examSchedules.examId,
      classId: examSchedules.classId,
      className: classes.name,
      subject: examSchedules.subject,
      examDate: examSchedules.examDate,
      startTime: examSchedules.startTime,
      endTime: examSchedules.endTime,
      room: examSchedules.room,
      fullMarks: examSchedules.fullMarks,
      passMarks: examSchedules.passMarks,
    })
    .from(examSchedules)
    .innerJoin(classes, eq(examSchedules.classId, classes.id))
    .orderBy(asc(examSchedules.examDate));

  return c.json({ exams: examList, schedules: scheduleList });
});

academics.post('/exams', async (c) => {
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    title: z.string().min(2),
    term: z.string().min(2),
    academicYear: z.string().optional().default('2026'),
    startDate: z.string().min(4),
    endDate: z.string().min(4),
    status: z.enum(['upcoming', 'ongoing', 'completed']).default('upcoming'),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid exam payload' }, 400);

  const [created] = await db.insert(exams).values(parsed.data).returning();
  return c.json({ exam: created }, 201);
});

academics.post('/exams/:id/schedules', async (c) => {
  const examId = Number(c.req.param('id'));
  const body = await c.req.json().catch(() => null);
  const schema = z.object({
    classId: z.coerce.number().int().positive(),
    subject: z.string().min(2),
    examDate: z.string().min(4),
    startTime: z.string().default('10:00 AM'),
    endTime: z.string().default('01:00 PM'),
    room: z.string().default('Hall A'),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid schedule payload' }, 400);

  const [created] = await db
    .insert(examSchedules)
    .values({ ...parsed.data, examId })
    .returning();
  return c.json({ schedule: created }, 201);
});

academics.get('/exams/:id/results', async (c) => {
  const examId = Number(c.req.param('id'));
  const rows = await db
    .select({
      id: examResults.id,
      studentId: examResults.studentId,
      studentCode: students.studentCode,
      studentName: students.name,
      roll: students.roll,
      className: classes.name,
      subject: examResults.subject,
      marksObtained: examResults.marksObtained,
      fullMarks: examResults.fullMarks,
      grade: examResults.grade,
      remarks: examResults.remarks,
    })
    .from(examResults)
    .innerJoin(students, eq(examResults.studentId, students.id))
    .innerJoin(classes, eq(students.classId, classes.id))
    .where(eq(examResults.examId, examId))
    .orderBy(asc(students.roll), asc(students.name));

  return c.json({ results: rows });
});

export default academics;
