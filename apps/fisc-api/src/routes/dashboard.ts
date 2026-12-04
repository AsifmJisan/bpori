import { Hono } from 'hono';
import { asc, desc, eq, sql as dsql } from 'drizzle-orm';
import {
  db,
  students,
  classes,
  feeInvoices,
  payments,
  exams,
  notices,
  attendance,
  admissions,
  teachers,
  schoolSettings,
} from '../db/index.js';
import { requireAuth } from '../lib/auth.js';

const dashboard = new Hono();

dashboard.use('*', requireAuth);

dashboard.get('/summary', async (c) => {
  const [studentCountRow] = await db
    .select({ total: dsql<number>`count(*)::int` })
    .from(students)
    .where(eq(students.status, 'active'));

  const [classCountRow] = await db
    .select({ total: dsql<number>`count(*)::int` })
    .from(classes);

  const [teacherCountRow] = await db
    .select({ total: dsql<number>`count(*)::int` })
    .from(teachers);

  const [pendingAdmissionRow] = await db
    .select({ total: dsql<number>`count(*)::int` })
    .from(admissions)
    .where(eq(admissions.status, 'pending'));

  const [dueRow] = await db
    .select({
      totalDue: dsql<string>`coalesce(sum(${feeInvoices.amount} - ${feeInvoices.paidAmount}), 0)::numeric(12,2)::text`,
    })
    .from(feeInvoices);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [monthPaidRow] = await db
    .select({
      monthPaid: dsql<string>`coalesce(sum(${payments.amount}), 0)::numeric(12,2)::text`,
    })
    .from(payments)
    .where(dsql`${payments.paidAt} >= ${monthStart.toISOString()}`);

  const classStats = await db
    .select({
      id: classes.id,
      name: classes.name,
      category: classes.category,
      sortOrder: classes.sortOrder,
      monthlyFee: classes.monthlyFee,
      studentCount: dsql<number>`count(${students.id})::int`,
    })
    .from(classes)
    .leftJoin(students, eq(students.classId, classes.id))
    .groupBy(classes.id)
    .orderBy(asc(classes.sortOrder));

  const recentPayments = await db
    .select({
      id: payments.id,
      receiptNo: payments.receiptNo,
      amount: payments.amount,
      method: payments.method,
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
    .limit(6);

  const upcomingExams = await db
    .select()
    .from(exams)
    .orderBy(asc(exams.startDate))
    .limit(4);

  const latestNotices = await db
    .select()
    .from(notices)
    .where(eq(notices.isPublished, true))
    .orderBy(desc(notices.publishedAt))
    .limit(4);

  const todayStr = new Date().toISOString().slice(0, 10);
  const attendanceStats = await db
    .select({
      status: attendance.status,
      total: dsql<number>`count(*)::int`,
    })
    .from(attendance)
    .where(eq(attendance.date, todayStr))
    .groupBy(attendance.status);

  const [school] = await db.select().from(schoolSettings).limit(1);

  return c.json({
    school: school ?? null,
    kpis: {
      totalStudents: studentCountRow?.total ?? 0,
      totalClasses: classCountRow?.total ?? 0,
      totalTeachers: teacherCountRow?.total ?? 0,
      pendingAdmissions: pendingAdmissionRow?.total ?? 0,
      totalDue: Number(dueRow?.totalDue ?? 0),
      thisMonthPaid: Number(monthPaidRow?.monthPaid ?? 0),
    },
    classStats,
    recentPayments,
    upcomingExams,
    latestNotices,
    todayAttendance: attendanceStats,
  });
});

export default dashboard;
