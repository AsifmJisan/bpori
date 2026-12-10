export function tenantHref(schoolSlug: string, path = ''): string {
  const base = `/${schoolSlug}`;
  if (!path || path === '/') return base;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function formatBDT(amount: number | string): string {
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(num)) return '0.00 ৳';
  return `${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ৳`;
}

export function formatDateShort(dateStr: string | Date): string {
  const d = typeof dateStr === 'string' ? new Date(dateStr) : dateStr;
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface GradingRule {
  min: number;
  max: number;
  grade: string;
  gpa: number;
}

export const DEFAULT_GRADING_RULES: GradingRule[] = [
  { min: 80, max: 100, grade: 'A+', gpa: 5.0 },
  { min: 70, max: 79, grade: 'A', gpa: 4.0 },
  { min: 60, max: 69, grade: 'A-', gpa: 3.5 },
  { min: 50, max: 59, grade: 'B', gpa: 3.0 },
  { min: 40, max: 49, grade: 'C', gpa: 2.0 },
  { min: 33, max: 39, grade: 'D', gpa: 1.0 },
  { min: 0, max: 32, grade: 'F', gpa: 0.0 },
];

export function computeGradeFromRules(
  totalObtained: number,
  fullMarks: number,
  passMarks: number,
  rules: GradingRule[] = DEFAULT_GRADING_RULES
): { grade: string; gpa: number } {
  if (fullMarks <= 0 || totalObtained < passMarks) {
    const failRule = rules.find((r) => r.gpa === 0 || r.grade === 'F');
    return { grade: failRule?.grade ?? 'F', gpa: failRule?.gpa ?? 0.0 };
  }
  const pct = (totalObtained / fullMarks) * 100;
  const sorted = [...rules].sort((a, b) => b.min - a.min);
  for (const r of sorted) {
    if (pct >= r.min) {
      return { grade: r.grade, gpa: Number(r.gpa) };
    }
  }
  return { grade: 'F', gpa: 0.0 };
}

export interface AdmissionMeta {
  notes?: string;
  photoPath?: string;
  motherName?: string;
  studentPhone?: string;
  academicGroup?: string;
  bloodGroup?: string;
  religion?: string;
  birthRegNo?: string;
  guardianRelation?: string;
}

const ADM_META_PREFIX = '__BPORI_ADM__:';

export function encodeAdmissionMeta(meta: AdmissionMeta): string {
  const clean: AdmissionMeta = {};
  if (meta.notes) clean.notes = meta.notes;
  if (meta.photoPath) clean.photoPath = meta.photoPath;
  if (meta.motherName) clean.motherName = meta.motherName;
  if (meta.studentPhone) clean.studentPhone = meta.studentPhone;
  if (meta.academicGroup) clean.academicGroup = meta.academicGroup;
  if (meta.bloodGroup) clean.bloodGroup = meta.bloodGroup;
  if (meta.religion) clean.religion = meta.religion;
  if (meta.birthRegNo) clean.birthRegNo = meta.birthRegNo;
  if (meta.guardianRelation) clean.guardianRelation = meta.guardianRelation;
  if (Object.keys(clean).length === 0) return '';
  if (Object.keys(clean).length === 1 && clean.notes) return clean.notes;
  return `${ADM_META_PREFIX}${JSON.stringify(clean)}`;
}

export function decodeAdmissionMeta(raw: unknown): AdmissionMeta {
  const str = String(raw ?? '');
  if (!str.startsWith(ADM_META_PREFIX)) {
    return { notes: str };
  }
  try {
    return JSON.parse(str.slice(ADM_META_PREFIX.length)) as AdmissionMeta;
  } catch {
    return { notes: str };
  }
}
