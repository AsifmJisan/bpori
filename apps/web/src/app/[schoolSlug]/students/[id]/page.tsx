'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Phone,
  MapPin,
  User,
  IdCard,
  CreditCard,
  Award,
  CalendarCheck,
  Camera,
  Pencil,
  Trash2,
  Plus,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { tenantApiFetch, formatBDT, formatDateShort, tenantHref } from '@/lib/tenant/api';

interface StudentDetailResponse {
  student: {
    id: string;
    studentCode: string;
    name: string;
    roll: string;
    classId: string;
    className: string;
    sectionId: string | null;
    sectionName: string | null;
    session: string;
    academicYear: string;
    department: string;
    gender: string;
    dateOfBirth?: string;
    phone: string;
    guardianName: string;
    motherName?: string;
    guardianPhone: string;
    address: string;
    extraFields?: Record<string, string>;
    photoUrl: string;
    status: string;
  };
  invoices: {
    id: string;
    title: string;
    amount: string;
    paidAmount: string;
    status: string;
    dueDate: string;
  }[];
  payments: {
    id: string;
    receiptNo: string;
    amount: string;
    method: string;
    paidAt: string;
  }[];
  attendance: {
    id: string;
    date: string;
    status: string;
  }[];
  results: {
    id: string;
    examTitle: string;
    subject: string;
    marksObtained: number;
    fullMarks: number;
    grade: string;
  }[];
}

interface ClassOption {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

export default function StudentProfilePage() {
  const params = useParams<{ schoolSlug: string; id: string }>();
  const router = useRouter();
  const schoolSlug = params?.schoolSlug ?? '';
  const [data, setData] = useState<StudentDetailResponse | null>(null);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [tab, setTab] = useState<'overview' | 'fees' | 'results' | 'attendance'>('overview');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editRoll, setEditRoll] = useState('');
  const [editClassId, setEditClassId] = useState('');
  const [editSectionId, setEditSectionId] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editGender, setEditGender] = useState('Male');
  const [editDob, setEditDob] = useState('');
  const [editGuardian, setEditGuardian] = useState('');
  const [editMotherName, setEditMotherName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editStatus, setEditStatus] = useState('active');
  const [savingEdit, setSavingEdit] = useState(false);

  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invTitle, setInvTitle] = useState('');
  const [invCategory, setInvCategory] = useState<'tuition' | 'exam' | 'admission' | 'previous_due' | 'other'>('tuition');
  const [invAmount, setInvAmount] = useState('');
  const [savingInv, setSavingInv] = useState(false);

  const loadStudent = useCallback(() => {
    if (!schoolSlug || !params?.id) return;
    setLoading(true);
    setLoadError('');
    tenantApiFetch<StudentDetailResponse>(schoolSlug, `/students/${params.id}`)
      .then(setData)
      .catch((err) =>
        setLoadError(err instanceof Error ? err.message : 'Unable to load student profile.')
      )
      .finally(() => setLoading(false));
  }, [schoolSlug, params?.id]);

  useEffect(() => {
    loadStudent();
    if (schoolSlug) {
      tenantApiFetch<{ classes: ClassOption[] }>(schoolSlug, '/academics/classes')
        .then((res) => setClasses(res.classes))
        .catch(() => {});
    }
  }, [loadStudent, schoolSlug]);

  function openEditModal() {
    if (!data) return;
    const s = data.student;
    setEditName(s.name);
    setEditRoll(s.roll);
    setEditClassId(s.classId || '');
    setEditSectionId(s.sectionId || '');
    setEditDepartment(s.department || 'General');
    setEditGender(s.gender || 'Male');
    setEditDob(s.dateOfBirth || '');
    setEditGuardian(s.guardianName || '');
    setEditMotherName(s.motherName || '');
    setEditPhone(s.guardianPhone || s.phone || '');
    setEditAddress(s.address || '');
    setEditStatus(s.status || 'active');
    setActionError('');
    setEditOpen(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSavingEdit(true);
    setActionError('');
    try {
      await tenantApiFetch(schoolSlug, `/students/${data.student.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          roll: editRoll,
          classId: editClassId,
          sectionId: editSectionId || null,
          department: editDepartment,
          gender: editGender,
          dateOfBirth: editDob || null,
          guardianName: editGuardian,
          motherName: editMotherName,
          phone: editPhone,
          guardianPhone: editPhone,
          address: editAddress,
          status: editStatus,
        }),
      });
      setEditOpen(false);
      loadStudent();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update student.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteStudent() {
    if (!data) return;
    if (!window.confirm(`Delete student "${data.student.name}"? This removes their attendance, marks, and fee records.`)) {
      return;
    }
    setActionError('');
    try {
      await tenantApiFetch(schoolSlug, `/students/${data.student.id}`, { method: 'DELETE' });
      router.replace(tenantHref(schoolSlug, '/students'));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete student.');
    }
  }

  async function handleAddInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!data || !(Number(invAmount) > 0)) return;
    setSavingInv(true);
    setActionError('');
    try {
      await tenantApiFetch(schoolSlug, '/finance/invoices', {
        method: 'POST',
        body: JSON.stringify({
          studentId: data.student.id,
          title: invTitle.trim(),
          category: invCategory,
          amount: Number(invAmount),
        }),
      });
      setInvoiceOpen(false);
      setInvTitle('');
      setInvAmount('');
      loadStudent();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create invoice.');
    } finally {
      setSavingInv(false);
    }
  }

  async function handleDeleteInvoice(invId: string) {
    if (!window.confirm('Delete this fee invoice?')) return;
    setActionError('');
    try {
      await tenantApiFetch(schoolSlug, `/finance/invoices/${invId}`, { method: 'DELETE' });
      loadStudent();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete invoice.');
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !data) return;
    setUploadingPhoto(true);
    setPhotoError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await tenantApiFetch<{ photoUrl: string }>(schoolSlug, `/students/${data.student.id}/photo`, {
        method: 'POST',
        body: formData,
      });
      setData((prev) =>
        prev ? { ...prev, student: { ...prev.student, photoUrl: res.photoUrl } } : prev
      );
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  }

  if (loading) {
    return (
      <AppShell>
        <div className="rounded-2xl bg-white p-10 text-center text-sm text-slate-400">
          Loading student profile...
        </div>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell>
        <div className="rounded-2xl bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">
            {loadError || 'Student not found.'}
          </p>
          <Link href={tenantHref(schoolSlug, '/students')} className="mt-3 inline-block text-xs font-bold text-blue-700">
            Back to Students
          </Link>
        </div>
      </AppShell>
    );
  }

  const { student, invoices, payments, attendance, results } = data;
  const totalDue = invoices.reduce(
    (sum, i) => sum + Math.max(0, Number(i.amount) - Number(i.paidAmount)),
    0
  );

  const editClassObj = classes.find((c) => String(c.id) === String(editClassId));

  return (
    <AppShell>
      <div className="space-y-5">
        {actionError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {actionError}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={tenantHref(schoolSlug, '/students')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Students</span>
          </Link>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openEditModal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={handleDeleteStudent}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
            <Link
              href={tenantHref(schoolSlug, `/admit-cards?studentId=${student.id}`)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <IdCard className="h-4 w-4 text-blue-700" />
              <span>Admit Card</span>
            </Link>
            <Link
              href={tenantHref(schoolSlug, `/payments?studentId=${student.id}`)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <CreditCard className="h-4 w-4" />
              <span>Collect Fee</span>
            </Link>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          <div className="bg-slate-900 px-5 py-3 text-white">
            <h1 className="text-xs font-bold tracking-wider uppercase">Student Profile</h1>
          </div>
          <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="space-y-1.5 text-sm">
              <div className="text-lg font-extrabold text-slate-900">{student.name}</div>
              <div className="grid grid-cols-1 gap-x-8 gap-y-1 text-xs text-slate-600 sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-slate-400">Student ID: </span>
                  <span className="font-mono-num font-bold text-blue-700">
                    {student.studentCode}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-400">Class Roll: </span>
                  <span className="font-mono-num font-bold text-slate-800">
                    {student.roll || 'Unassigned'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-400">Class: </span>
                  <span className="font-semibold text-slate-800">{student.className}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-400">Section: </span>
                  <span className="font-semibold text-slate-800">
                    {student.sectionName ?? 'Main'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-400">Session: </span>
                  <span>{student.session || '—'}</span>
                </div>
                <div>
                  <span className="font-semibold text-slate-400">Department: </span>
                  <span>{student.department}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 pt-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <User className="h-3.5 w-3.5 text-slate-400" />
                  Father/Guardian: {student.guardianName || 'N/A'}
                </span>
                {student.motherName && <span>Mother: {student.motherName}</span>}
                {student.dateOfBirth && <span>DOB: {student.dateOfBirth}</span>}
                {student.extraFields?.bloodGroup && <span>Blood: {student.extraFields.bloodGroup}</span>}
                {student.extraFields?.religion && <span>Religion: {student.extraFields.religion}</span>}
                {student.extraFields?.birthRegNo && (
                  <span>Birth Reg/NID: {student.extraFields.birthRegNo}</span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5 text-slate-400" />
                  {student.phone || student.guardianPhone || 'N/A'}
                </span>
                {student.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {student.address}
                  </span>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-center gap-2">
              {student.photoUrl ? (
                <img
                  src={student.photoUrl}
                  alt={student.name}
                  className="h-32 w-28 rounded-xl border border-slate-200 object-cover shadow-2xs"
                />
              ) : (
                <div className="flex h-32 w-28 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-center text-slate-700">
                  <span className="text-2xl font-extrabold">
                    {student.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="mt-1 text-[10px] font-medium text-slate-400">No Photo</span>
                </div>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50">
                <Camera className="h-3 w-3" />
                <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploadingPhoto}
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
              {photoError && (
                <span className="text-[10px] font-semibold text-rose-600">{photoError}</span>
              )}
              <span
                className={`rounded-md px-3 py-0.5 text-[11px] font-bold ${
                  totalDue > 0
                    ? 'bg-rose-50 text-rose-700 font-mono-num'
                    : 'bg-emerald-50 text-emerald-700'
                }`}
              >
                {totalDue > 0 ? `Due: ${formatBDT(totalDue)}` : 'All Dues Cleared'}
              </span>
            </div>
          </div>

          <div className="flex overflow-x-auto border-t border-slate-100 bg-slate-50/70 px-4">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'fees', label: `Fee Ledger (${invoices.length})` },
                { id: 'results', label: `Exam Results (${results.length})` },
                { id: 'attendance', label: `Attendance (${attendance.length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`shrink-0 border-b-2 px-4 py-3 text-xs font-bold transition ${
                  tab === item.id
                    ? 'border-blue-700 text-blue-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'overview' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
                <CreditCard className="h-4 w-4 text-emerald-700" />
                <span>Recent Fee Payments</span>
              </div>
              {payments.length === 0 ? (
                <p className="text-xs text-slate-400">No payments recorded for this student yet.</p>
              ) : (
                <div className="space-y-2">
                  {payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-800">{p.receiptNo}</div>
                        <div className="text-slate-500">
                          {formatDateShort(p.paidAt)} • {p.method.toUpperCase()}
                        </div>
                      </div>
                      <span className="font-mono-num font-bold text-emerald-700">
                        {formatBDT(p.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800">
                <Award className="h-4 w-4 text-blue-700" />
                <span>Latest Exam Performance</span>
              </div>
              {results.length === 0 ? (
                <p className="text-xs text-slate-400">No exam marks published yet.</p>
              ) : (
                <div className="space-y-2">
                  {results.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-800">{r.subject}</div>
                        <div className="text-slate-500">{r.examTitle}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-num font-bold text-slate-900">
                          {r.marksObtained}/{r.fullMarks}
                        </div>
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          {r.grade}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'fees' && (
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Fee Invoices</h2>
              <button
                type="button"
                onClick={() => setInvoiceOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Invoice</span>
              </button>
            </div>
            {invoices.length === 0 ? (
              <p className="text-xs text-slate-400">No fee invoices created for this student yet.</p>
            ) : (
              invoices.map((inv) => {
                const due = Math.max(0, Number(inv.amount) - Number(inv.paidAmount));
                return (
                  <div
                    key={inv.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-800">{inv.title}</div>
                      <div className="text-xs text-slate-500">Due Date: {inv.dueDate || '—'}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <div>
                        <span className="text-slate-400">Total: </span>
                        <span className="font-mono-num font-bold">{formatBDT(inv.amount)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400">Due: </span>
                        <span className="font-mono-num font-bold text-rose-700">
                          {formatBDT(due)}
                        </span>
                      </div>
                      <span className="rounded-md bg-slate-200 px-2.5 py-0.5 text-[10px] font-bold uppercase">
                        {inv.status}
                      </span>
                      {Number(inv.paidAmount) === 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteInvoice(inv.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          title="Delete unpaid invoice"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'results' && (
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-slate-900">Academic Transcript</h2>
            {results.length === 0 ? (
              <p className="text-xs text-slate-400">No exam results recorded yet.</p>
            ) : (
              results.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 px-4 py-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">{r.subject}</div>
                    <div className="text-slate-500">{r.examTitle}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num font-bold">
                      {r.marksObtained} / {r.fullMarks}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2.5 py-1 font-bold text-slate-800">
                      {r.grade}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'attendance' && (
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <CalendarCheck className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">Recent Attendance Logs</h2>
            </div>
            {attendance.length === 0 ? (
              <p className="text-xs text-slate-400">No attendance marked yet.</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {attendance.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-mono-num font-semibold text-slate-700">{a.date}</span>
                    <span
                      className={`rounded-md px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        a.status === 'present'
                          ? 'bg-emerald-50 text-emerald-700'
                          : a.status === 'late'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {a.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {editOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Edit Student Profile</h2>
                <button onClick={() => setEditOpen(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleSaveEdit} className="space-y-3">
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Full Name *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={editClassId}
                    onChange={(e) => {
                      setEditClassId(e.target.value);
                      const cl = classes.find((c) => String(c.id) === e.target.value);
                      setEditSectionId(cl?.sections[0] ? String(cl.sections[0].id) : '');
                    }}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={editSectionId}
                    onChange={(e) => setEditSectionId(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">Main / None</option>
                    {(editClassObj?.sections ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <input
                    value={editRoll}
                    onChange={(e) => setEditRoll(e.target.value)}
                    placeholder="Roll"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <select
                    value={editGender}
                    onChange={(e) => setEditGender(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="graduated">Graduated</option>
                    <option value="transferred">Transferred</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={editGuardian}
                    onChange={(e) => setEditGuardian(e.target.value)}
                    placeholder="Father / Guardian Name"
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                  <input
                    value={editMotherName}
                    onChange={(e) => setEditMotherName(e.target.value)}
                    placeholder="Mother's Name"
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="Phone"
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                  <input
                    type="date"
                    value={editDob}
                    onChange={(e) => setEditDob(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={editDepartment}
                    onChange={(e) => setEditDepartment(e.target.value)}
                    placeholder="Department"
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                  <input
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    placeholder="Address"
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </form>
            </div>
          </div>
        )}

        {invoiceOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Create Fee Invoice</h2>
                <button onClick={() => setInvoiceOpen(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleAddInvoice} className="space-y-3">
                <input
                  required
                  value={invTitle}
                  onChange={(e) => setInvTitle(e.target.value)}
                  placeholder="Invoice Title (e.g. Exam Fee) *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={invCategory}
                    onChange={(e) => setInvCategory(e.target.value as typeof invCategory)}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  >
                    <option value="tuition">Tuition</option>
                    <option value="exam">Exam</option>
                    <option value="admission">Admission</option>
                    <option value="previous_due">Previous Due</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    required
                    type="number"
                    min="1"
                    step="0.01"
                    value={invAmount}
                    onChange={(e) => setInvAmount(e.target.value)}
                    placeholder="Amount (৳) *"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingInv}
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingInv ? 'Creating...' : 'Create Invoice'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
