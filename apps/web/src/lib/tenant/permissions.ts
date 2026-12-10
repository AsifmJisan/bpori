export type InstitutionRole =
  | 'super_admin'
  | 'institution_admin'
  | 'data_entry'
  | 'teacher'
  | 'staff'
  | 'student'
  | 'guardian';

export const PERMISSION_KEYS = [
  'view_students',
  'add_students',
  'edit_students',
  'bulk_import',
  'manage_admissions',
  'manage_classes',
  'manage_attendance',
  'manage_assignments',
  'manage_exams',
  'enter_marks',
  'view_results',
  'generate_marksheets',
  'manage_certificates',
  'send_communications',
  'manage_payments',
  'view_reports',
  'manage_staff',
  'manage_notices',
  'manage_settings',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  view_students: 'View Students',
  add_students: 'Add Students',
  edit_students: 'Edit Students',
  bulk_import: 'Bulk Data Entry / Import',
  manage_admissions: 'Manage Admissions',
  manage_classes: 'Manage Classes, Sections & Groups',
  manage_attendance: 'Manage Attendance',
  manage_assignments: 'Manage Assignments',
  manage_exams: 'Manage Exams & Routines',
  enter_marks: 'Enter & Edit Marks',
  view_results: 'View Results & Merit Lists',
  generate_marksheets: 'Generate Marksheets & Admit Cards',
  manage_certificates: 'Issue & Print Certificates',
  send_communications: 'WhatsApp / Call / SMS Outreach',
  manage_payments: 'Manage Fees & Payments',
  view_reports: 'View Finance & Accounting Reports',
  manage_staff: 'Manage Teachers & Staff',
  manage_notices: 'Manage Notices & Website',
  manage_settings: 'Manage Academic Settings',
};

// Keep in sync with private.has_institution_permission in supabase/migrations/202612100010_security_hardening.sql.
export const ROLE_DEFAULT_PERMISSIONS: Record<string, Record<string, boolean>> = {
  data_entry: {
    view_students: true,
    add_students: true,
    edit_students: true,
    bulk_import: true,
    manage_admissions: true,
    manage_classes: true,
    enter_marks: true,
    view_results: true,
  },
  teacher: {
    view_students: true,
    manage_attendance: true,
    manage_assignments: true,
    manage_exams: true,
    enter_marks: true,
    view_results: true,
    generate_marksheets: true,
    send_communications: true,
  },
  staff: {
    view_students: true,
    add_students: true,
    edit_students: true,
    manage_admissions: true,
    generate_marksheets: true,
    manage_certificates: true,
    send_communications: true,
    manage_payments: true,
    view_reports: true,
    manage_notices: true,
  },
  student: {
    view_results: true,
  },
  guardian: {
    view_results: true,
  },
};

export function resolveRolePermission(
  role: string,
  isSuperAdmin: boolean,
  overrides: Record<string, boolean> | undefined,
  permission: string
): boolean {
  if (isSuperAdmin || role === 'institution_admin') return true;
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, permission)) {
    return Boolean(overrides[permission]);
  }
  return Boolean(ROLE_DEFAULT_PERMISSIONS[role]?.[permission]);
}
