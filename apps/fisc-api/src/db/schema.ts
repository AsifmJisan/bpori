import {
  pgTable,
  serial,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull().default('admin'), // admin | teacher | accountant
  passwordHash: text('password_hash').notNull(),
  avatarInitials: text('avatar_initials').notNull().default('SA'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const schoolSettings = pgTable('school_settings', {
  id: serial('id').primaryKey(),
  schoolName: text('school_name').notNull(),
  shortName: text('short_name').notNull(),
  tagline: text('tagline').notNull(),
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  website: text('website').notNull(),
  establishedYear: text('established_year').notNull(),
  currentSession: text('current_session').notNull(),
  heroTitle: text('hero_title').notNull(),
  heroSubtitle: text('hero_subtitle').notNull(),
  principalName: text('principal_name').notNull(),
  principalMessage: text('principal_message').notNull(),
  admissionOpen: boolean('admission_open').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const classes = pgTable('classes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  category: text('category').notNull().default('standard'), // standard | coaching
  sortOrder: integer('sort_order').notNull().default(0),
  monthlyFee: numeric('monthly_fee', { precision: 12, scale: 2 }).notNull().default('1500.00'),
  capacity: integer('capacity').notNull().default(60),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sections = pgTable(
  'sections',
  {
    id: serial('id').primaryKey(),
    classId: integer('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    roomNumber: text('room_number').notNull().default('Room 101'),
  },
  (table) => ({
    classSectionUnique: uniqueIndex('sections_class_name_idx').on(table.classId, table.name),
  })
);

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  studentCode: text('student_code').notNull().unique(),
  name: text('name').notNull(),
  roll: text('roll').notNull().default(''),
  classId: integer('class_id')
    .notNull()
    .references(() => classes.id, { onDelete: 'restrict' }),
  sectionId: integer('section_id').references(() => sections.id, { onDelete: 'set null' }),
  session: text('session').notNull().default(''),
  academicYear: text('academic_year').notNull().default(''),
  department: text('department').notNull().default('General'),
  gender: text('gender').notNull().default('Male'),
  phone: text('phone').notNull().default(''),
  guardianName: text('guardian_name').notNull().default(''),
  guardianPhone: text('guardian_phone').notNull().default(''),
  address: text('address').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  status: text('status').notNull().default('active'), // active | inactive | graduated
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const admissions = pgTable('admissions', {
  id: serial('id').primaryKey(),
  applicantName: text('applicant_name').notNull(),
  applyingClassId: integer('applying_class_id')
    .notNull()
    .references(() => classes.id, { onDelete: 'restrict' }),
  preferredSection: text('preferred_section').notNull().default('A'),
  guardianName: text('guardian_name').notNull(),
  guardianPhone: text('guardian_phone').notNull(),
  email: text('email').notNull().default(''),
  previousSchool: text('previous_school').notNull().default(''),
  dateOfBirth: text('date_of_birth').notNull().default(''),
  gender: text('gender').notNull().default('Male'),
  address: text('address').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | approved | enrolled | rejected
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teachers = pgTable('teachers', {
  id: serial('id').primaryKey(),
  employeeCode: text('employee_code').notNull().unique(),
  name: text('name').notNull(),
  designation: text('designation').notNull(),
  subject: text('subject').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull().default(''),
  qualification: text('qualification').notNull().default('M.A. / M.Sc.'),
  salary: numeric('salary', { precision: 12, scale: 2 }).notNull().default('22000.00'),
  status: text('status').notNull().default('active'), // active | on_leave
  joinedAt: text('joined_at').notNull().default('2022-01-15'),
});

export const staff = pgTable('staff', {
  id: serial('id').primaryKey(),
  employeeCode: text('employee_code').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  department: text('department').notNull().default('Administration'),
  phone: text('phone').notNull(),
  salary: numeric('salary', { precision: 12, scale: 2 }).notNull().default('14000.00'),
  shift: text('shift').notNull().default('Morning (8AM - 4PM)'),
  status: text('status').notNull().default('active'),
  joinedAt: text('joined_at').notNull().default('2021-03-01'),
});

export const exams = pgTable('exams', {
  id: serial('id').primaryKey(),
  title: text('title').notNull().unique(),
  term: text('term').notNull(),
  academicYear: text('academic_year').notNull().default('2026'),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  status: text('status').notNull().default('upcoming'), // upcoming | ongoing | completed
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const examSchedules = pgTable('exam_schedules', {
  id: serial('id').primaryKey(),
  examId: integer('exam_id')
    .notNull()
    .references(() => exams.id, { onDelete: 'cascade' }),
  classId: integer('class_id')
    .notNull()
    .references(() => classes.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  examDate: text('exam_date').notNull(),
  startTime: text('start_time').notNull().default('10:00 AM'),
  endTime: text('end_time').notNull().default('01:00 PM'),
  room: text('room').notNull().default('Hall A'),
  fullMarks: integer('full_marks').notNull().default(100),
  passMarks: integer('pass_marks').notNull().default(33),
});

export const examResults = pgTable('exam_results', {
  id: serial('id').primaryKey(),
  examId: integer('exam_id')
    .notNull()
    .references(() => exams.id, { onDelete: 'cascade' }),
  studentId: integer('student_id')
    .notNull()
    .references(() => students.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  marksObtained: integer('marks_obtained').notNull(),
  fullMarks: integer('full_marks').notNull().default(100),
  grade: text('grade').notNull(),
  remarks: text('remarks').notNull().default(''),
});

export const assignments = pgTable('assignments', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  classId: integer('class_id')
    .notNull()
    .references(() => classes.id, { onDelete: 'cascade' }),
  sectionId: integer('section_id').references(() => sections.id, { onDelete: 'set null' }),
  subject: text('subject').notNull(),
  teacherName: text('teacher_name').notNull(),
  dueDate: text('due_date').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').notNull().default('active'), // active | closed
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    classId: integer('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    sectionId: integer('section_id').references(() => sections.id, { onDelete: 'set null' }),
    date: text('date').notNull(),
    status: text('status').notNull().default('present'), // present | absent | late
    remarks: text('remarks').notNull().default(''),
    markedBy: text('marked_by').notNull().default('System Administrator'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    studentDateUnique: uniqueIndex('attendance_student_date_idx').on(table.studentId, table.date),
  })
);

export const feeInvoices = pgTable('fee_invoices', {
  id: serial('id').primaryKey(),
  studentId: integer('student_id')
    .notNull()
    .references(() => students.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  category: text('category').notNull().default('tuition'), // tuition | previous_due | exam | admission | other
  billingMonth: text('billing_month').notNull().default(''),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  status: text('status').notNull().default('unpaid'), // unpaid | partial | paid
  dueDate: text('due_date').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  receiptNo: text('receipt_no').notNull().unique(),
  studentId: integer('student_id')
    .notNull()
    .references(() => students.id, { onDelete: 'cascade' }),
  invoiceId: integer('invoice_id').references(() => feeInvoices.id, { onDelete: 'set null' }),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  method: text('method').notNull().default('cash'), // cash | bkash | nagad | bank
  collectedBy: text('collected_by').notNull().default('System Administrator'),
  notes: text('notes').notNull().default(''),
  paidAt: timestamp('paid_at').defaultNow().notNull(),
});

export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull().default('other'), // salary | utility | maintenance | supplies | other
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  paidTo: text('paid_to').notNull().default(''),
  method: text('method').notNull().default('cash'),
  notes: text('notes').notNull().default(''),
  expenseDate: text('expense_date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notices = pgTable('notices', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  category: text('category').notNull().default('academic'), // academic | exam | holiday | admission
  isPublished: boolean('is_published').notNull().default(true),
  publishedAt: timestamp('published_at').defaultNow().notNull(),
});
