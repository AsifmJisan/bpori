'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  Search,
  UserPlus,
  Users,
  Phone,
  Eye,
  IdCard,
  X,
  Filter,
  ListOrdered,
  Camera,
  Save,
  Upload,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { useTenant } from '@/lib/tenant/context';
import { tenantApiFetch, formatBDT, tenantHref } from '@/lib/tenant/api';

interface StudentRow {
  id: string;
  studentCode: string;
  name: string;
  roll: string;
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  session: string;
  gender: string;
  phone: string;
  guardianPhone: string;
  photoUrl: string;
  totalDue: string;
}

interface ClassItem {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

function StudentsContent() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const { hasPermission } = useTenant();
  const searchParams = useSearchParams();
  const initialClassId = searchParams.get('classId') ?? 'all';
  const canAddStudents = hasPermission('add_students');
  const canEditStudents = hasPermission('edit_students');
  const canBulkImport = hasPermission('bulk_import') || canAddStudents;
  const canCommunicate = hasPermission('send_communications');

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkClassId, setBulkClassId] = useState('');
  const [bulkSectionId, setBulkSectionId] = useState('');
  const [bulkCsv, setBulkCsv] = useState(
    'Rahim Uddin, 1, General, Male, 01700000001, Karim Uddin, 01700000002, Dhaka\nFatema Khatun, 2, Science, Female, 01800000001, Salam Mia, 01800000002, Gazipur'
  );
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkPreviewing, setBulkPreviewing] = useState(false);
  const [bulkPreview, setBulkPreview] = useState<{
    valid: boolean;
    totalRows: number;
    validCount: number;
    errors: { row: number; fullName: string; error: string }[];
  } | null>(null);

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [search, setSearch] = useState('');
  const [classId, setClassId] = useState(initialClassId);
  const [sectionId, setSectionId] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [formName, setFormName] = useState('');
  const [formClassId, setFormClassId] = useState('');
  const [formSectionId, setFormSectionId] = useState('');
  const [formRoll, setFormRoll] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formGuardian, setFormGuardian] = useState('');
  const [formMotherName, setFormMotherName] = useState('');
  const [formDob, setFormDob] = useState('');
  const [formGender, setFormGender] = useState('Male');
  const [formDepartment, setFormDepartment] = useState('General');
  const [formAddress, setFormAddress] = useState('');
  const [formPhotoFile, setFormPhotoFile] = useState<File | null>(null);
  const [formPhotoPreview, setFormPhotoPreview] = useState('');
  const [saving, setSaving] = useState(false);

  // Bulk Roll Assignment Modal state
  const [rollModalOpen, setRollModalOpen] = useState(false);
  const [rollClassId, setRollClassId] = useState('');
  const [rollSectionId, setRollSectionId] = useState('all');
  const [rollEntries, setRollEntries] = useState<
    { studentId: string; studentCode: string; name: string; sectionName: string | null; roll: string }[]
  >([]);
  const [loadingRolls, setLoadingRolls] = useState(false);
  const [savingRolls, setSavingRolls] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  const fetchSuggestedRoll = useCallback(
    async (cId: string, sId: string) => {
      if (!schoolSlug || !cId) return;
      try {
        const params = new URLSearchParams({ classId: cId });
        if (sId) params.set('sectionId', sId);
        const res = await tenantApiFetch<{ nextRoll: string }>(
          schoolSlug,
          `/students/next-roll?${params.toString()}`
        );
        setFormRoll(res.nextRoll);
      } catch {
        // ignore
      }
    },
    [schoolSlug]
  );

  useEffect(() => {
    if (!schoolSlug) return;
    tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes')
      .then((res) => {
        setClasses(res.classes);
        if (res.classes.length > 0) {
          const cId = String(res.classes[0]!.id);
          const sId = res.classes[0]!.sections[0] ? String(res.classes[0]!.sections[0].id) : '';
          setFormClassId((prev) => prev || cId);
          setFormSectionId((prev) => prev || sId);
          setRollClassId((prev) => prev || cId);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load classes'));
  }, [schoolSlug]);

  const loadRollRoster = useCallback(
    async (cId = rollClassId, sId = rollSectionId) => {
      if (!schoolSlug || !cId) return;
      setLoadingRolls(true);
      try {
        const params = new URLSearchParams({ classId: cId, status: 'active' });
        if (sId !== 'all') params.set('sectionId', sId);
        const res = await tenantApiFetch<{ students: StudentRow[] }>(
          schoolSlug,
          `/students?${params.toString()}`
        );
        setRollEntries(
          res.students.map((st) => ({
            studentId: st.id,
            studentCode: st.studentCode,
            name: st.name,
            sectionName: st.sectionName,
            roll: st.roll || '',
          }))
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load students for roll assignment.');
      } finally {
        setLoadingRolls(false);
      }
    },
    [schoolSlug, rollClassId, rollSectionId]
  );

  function openAssignRollsModal() {
    const cId = classId !== 'all' ? classId : rollClassId || (classes[0]?.id ?? '');
    const sId = classId !== 'all' ? sectionId : 'all';
    setRollClassId(cId);
    setRollSectionId(sId);
    setRollModalOpen(true);
    if (cId) loadRollRoster(cId, sId);
  }

  function autoNumberRolls(sortAlphabetically: boolean) {
    setRollEntries((prev) => {
      const next = sortAlphabetically
        ? [...prev].sort((a, b) => a.name.localeCompare(b.name))
        : [...prev];
      return next.map((item, idx) => ({ ...item, roll: String(idx + 1) }));
    });
  }

  async function handleSaveRolls(e: React.FormEvent) {
    e.preventDefault();
    if (rollEntries.length === 0) return;
    setSavingRolls(true);
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/students/assign-rolls', {
        method: 'POST',
        body: JSON.stringify({
          entries: rollEntries.map((r) => ({ studentId: r.studentId, roll: r.roll })),
        }),
      });
      setRollModalOpen(false);
      setToast(`Updated roll numbers for ${rollEntries.length} student(s).`);
      setTimeout(() => setToast(''), 4000);
      loadStudents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save roll numbers.');
    } finally {
      setSavingRolls(false);
    }
  }

  const loadStudents = useCallback(() => {
    if (!schoolSlug) return;
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (classId !== 'all') params.set('classId', classId);
    if (sectionId !== 'all') params.set('sectionId', sectionId);
    params.set('status', statusFilter);

    tenantApiFetch<{ students: StudentRow[] }>(schoolSlug, `/students?${params.toString()}`)
      .then((res) => setStudents(res.students))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load students'))
      .finally(() => setLoading(false));
  }, [schoolSlug, search, classId, sectionId, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(loadStudents, 180);
    return () => clearTimeout(timer);
  }, [loadStudents]);

  const activeClassObj = classes.find((c) => String(c.id) === classId);
  const formClassObj = classes.find((c) => String(c.id) === formClassId);
  const rollClassObj = classes.find((c) => String(c.id) === rollClassId);

  async function handleCreateStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!formClassId) {
      setError('Please configure at least one class in Academic Settings first.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const created = await tenantApiFetch<{ student: { id: string } }>(schoolSlug, '/students', {
        method: 'POST',
        body: JSON.stringify({
          name: formName,
          classId: formClassId,
          sectionId: formSectionId ? formSectionId : null,
          roll: formRoll,
          phone: formPhone,
          guardianName: formGuardian,
          motherName: formMotherName,
          dateOfBirth: formDob || null,
          guardianPhone: formPhone,
          gender: formGender,
          department: formDepartment,
          address: formAddress,
        }),
      });
      if (formPhotoFile && created?.student?.id) {
        const fd = new FormData();
        fd.append('file', formPhotoFile);
        await tenantApiFetch(schoolSlug, `/students/${created.student.id}/photo`, {
          method: 'POST',
          body: fd,
        }).catch(() => {});
      }
      setModalOpen(false);
      setFormName('');
      setFormRoll('');
      setFormPhone('');
      setFormGuardian('');
      setFormMotherName('');
      setFormDob('');
      setFormDepartment('General');
      setFormAddress('');
      setFormPhotoFile(null);
      setFormPhotoPreview('');
      loadStudents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create student');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {toast && (
        <div className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-2xs">
          {toast}
        </div>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            Students Directory
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            {students.length} enrolled student(s)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEditStudents && (
            <button
              type="button"
              onClick={openAssignRollsModal}
              disabled={classes.length === 0}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
            >
              <ListOrdered className="h-4 w-4 text-blue-700" />
              <span>Assign Rolls</span>
            </button>
          )}
          {canBulkImport && (
            <button
              type="button"
              onClick={() => {
                setBulkClassId((prev) => prev || classes[0]?.id || '');
                setBulkOpen(true);
              }}
              disabled={classes.length === 0}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-bold text-blue-800 shadow-2xs transition hover:bg-blue-100 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              <span>Bulk Data Entry</span>
            </button>
          )}
          {canAddStudents && (
            <button
              onClick={() => {
                setModalOpen(true);
                if (formClassId) fetchSuggestedRoll(formClassId, formSectionId);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add Student</span>
            </button>
          )}
        </div>
      </div>

      {error && !modalOpen && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, ID, roll, phone..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-blue-700 focus:bg-white"
            />
          </div>

          <div className="relative">
            <Filter className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setSectionId('all');
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-blue-700 focus:bg-white"
            >
              <option value="all">All Classes ({classes.length})</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <select
            value={sectionId}
            onChange={(e) => setSectionId(e.target.value)}
            disabled={!activeClassObj}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white disabled:opacity-50"
          >
            <option value="all">All Sections</option>
            {(activeClassObj?.sections ?? []).map((sec) => (
              <option key={sec.id} value={String(sec.id)}>
                {sec.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
          >
            <option value="active">Status: Active</option>
            <option value="all">Status: All</option>
            <option value="inactive">Status: Inactive</option>
            <option value="graduated">Status: Graduated</option>
            <option value="transferred">Status: Transferred</option>
          </select>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="grid grid-cols-1 gap-3 md:hidden">
        {loading ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-400">
            Loading students...
          </div>
        ) : students.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <Users className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No students found</p>
            <p className="mt-1 text-xs text-slate-500">
              Add classes in Settings first, then enroll your students here.
            </p>
          </div>
        ) : (
          students.map((st) => (
            <Link
              key={st.id}
              href={tenantHref(schoolSlug, `/students/${st.id}`)}
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                {st.photoUrl ? (
                  <img
                    src={st.photoUrl}
                    alt={st.name}
                    className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white">
                    {st.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-slate-900">{st.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                    <span className="font-mono-num font-semibold text-blue-700">
                      #{st.studentCode}
                    </span>
                    <span>•</span>
                    <span>Roll: {st.roll || '—'}</span>
                    <span>•</span>
                    <span>{st.className}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px]">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">
                      {st.sectionName ?? 'Main'}
                    </span>
                    {Number(st.totalDue) > 0 && (
                      <span className="rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 font-mono-num">
                        Due: {formatBDT(st.totalDue)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <Eye className="h-4 w-4 shrink-0 text-slate-400" />
            </Link>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Student ID</th>
                <th className="px-5 py-3.5">Name</th>
                <th className="px-5 py-3.5">Roll</th>
                <th className="px-5 py-3.5">Class &amp; Section</th>
                <th className="px-5 py-3.5">Contact</th>
                <th className="px-5 py-3.5">Due Balance</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-400">
                    Loading students...
                  </td>
                </tr>
              ) : students.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-slate-400">
                    No students recorded yet.
                  </td>
                </tr>
              ) : (
                students.map((st) => (
                  <tr key={st.id} className="transition hover:bg-slate-50/80">
                    <td className="px-5 py-3.5 font-mono-num text-xs font-bold text-blue-700">
                      {st.studentCode}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        {st.photoUrl ? (
                          <img
                            src={st.photoUrl}
                            alt={st.name}
                            className="h-9 w-9 rounded-lg border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-800">
                            {st.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-slate-900">{st.name}</div>
                          <div className="text-[11px] text-slate-400">{st.gender}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono-num font-semibold text-slate-700">
                      {st.roll || '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-800">{st.className}</div>
                      <div className="text-[11px] text-slate-500">{st.sectionName ?? 'Main'}</div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      <div className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3 text-slate-400" />
                        <span>{st.guardianPhone || st.phone || '—'}</span>
                      </div>
                      {(st.guardianPhone || st.phone) && canCommunicate && (
                        <div className="mt-1 flex flex-wrap gap-1 text-[10px] font-semibold">
                          <a
                            href={`https://wa.me/${(st.guardianPhone || st.phone).replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => {
                              tenantApiFetch(schoolSlug, '/communication/logs', {
                                method: 'POST',
                                body: JSON.stringify({
                                  studentId: st.id,
                                  channel: 'whatsapp',
                                  recipientPhone: st.guardianPhone || st.phone,
                                  message: `Quick WhatsApp opened for ${st.name}`,
                                }),
                              }).catch(() => {});
                            }}
                            className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700 hover:bg-emerald-100"
                          >
                            WhatsApp
                          </a>
                          <a
                            href={`tel:${st.guardianPhone || st.phone}`}
                            onClick={() => {
                              tenantApiFetch(schoolSlug, '/communication/logs', {
                                method: 'POST',
                                body: JSON.stringify({
                                  studentId: st.id,
                                  channel: 'call',
                                  recipientPhone: st.guardianPhone || st.phone,
                                  message: `Quick call initiated for ${st.name}`,
                                }),
                              }).catch(() => {});
                            }}
                            className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700 hover:bg-blue-100"
                          >
                            Call
                          </a>
                          <a
                            href={`sms:${st.guardianPhone || st.phone}`}
                            onClick={() => {
                              tenantApiFetch(schoolSlug, '/communication/logs', {
                                method: 'POST',
                                body: JSON.stringify({
                                  studentId: st.id,
                                  channel: 'sms',
                                  recipientPhone: st.guardianPhone || st.phone,
                                  message: `Quick SMS opened for ${st.name}`,
                                }),
                              }).catch(() => {});
                            }}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 hover:bg-slate-200"
                          >
                            SMS
                          </a>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-mono-num text-xs font-bold">
                      {Number(st.totalDue) > 0 ? (
                        <span className="rounded-md bg-rose-50 px-2.5 py-1 text-rose-700">
                          {formatBDT(st.totalDue)}
                        </span>
                      ) : (
                        <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-emerald-700">
                          Paid
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={tenantHref(schoolSlug, `/students/${st.id}`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Profile</span>
                        </Link>
                        <Link
                          href={tenantHref(schoolSlug, `/admit-cards?studentId=${st.id}`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <IdCard className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Student Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-scale-in w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-slate-800" />
                <h2 className="text-base font-bold text-slate-900">Enroll New Student</h2>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {classes.length === 0 ? (
              <div className="space-y-3 py-4 text-center">
                <p className="text-xs text-slate-600">
                  Please add at least one class in Academic Settings before enrolling students.
                </p>
                <Link
                  href={tenantHref(schoolSlug, '/settings')}
                  className="inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                >
                  Go to Academic Settings
                </Link>
              </div>
            ) : (
              <form onSubmit={handleCreateStudent} className="max-h-[75vh] space-y-3.5 overflow-y-auto pr-1">
                <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  {formPhotoPreview ? (
                    <img
                      src={formPhotoPreview}
                      alt="Preview"
                      className="h-16 w-14 shrink-0 rounded-lg border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white text-slate-400">
                      <Camera className="h-5 w-5" />
                    </div>
                  )}
                  <div className="flex-1">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Student Photo (Optional)
                    </label>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const file = e.target.files?.[0] ?? null;
                        setFormPhotoFile(file);
                        setFormPhotoPreview(file ? URL.createObjectURL(file) : '');
                      }}
                      className="text-xs text-slate-600"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Full Name *
                  </label>
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Student full name"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Class *
                    </label>
                    <select
                      value={formClassId}
                      onChange={(e) => {
                        const cId = e.target.value;
                        setFormClassId(cId);
                        const cl = classes.find((c) => String(c.id) === cId);
                        const sId = cl?.sections[0] ? String(cl.sections[0].id) : '';
                        setFormSectionId(sId);
                        fetchSuggestedRoll(cId, sId);
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-700"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Section
                    </label>
                    <select
                      value={formSectionId}
                      onChange={(e) => {
                        setFormSectionId(e.target.value);
                        fetchSuggestedRoll(formClassId, e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-700"
                    >
                      {(formClassObj?.sections ?? []).map((s) => (
                        <option key={s.id} value={String(s.id)}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Class Roll
                    </label>
                    <input
                      value={formRoll}
                      onChange={(e) => setFormRoll(e.target.value)}
                      placeholder="Auto"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono-num text-sm font-bold outline-none focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Gender
                    </label>
                    <select
                      value={formGender}
                      onChange={(e) => setFormGender(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-700"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      value={formDob}
                      onChange={(e) => setFormDob(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2.5 text-xs outline-none focus:border-blue-700"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Father / Guardian Name
                    </label>
                    <input
                      value={formGuardian}
                      onChange={(e) => setFormGuardian(e.target.value)}
                      placeholder="Father / Guardian"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Mother&apos;s Name
                    </label>
                    <input
                      value={formMotherName}
                      onChange={(e) => setFormMotherName(e.target.value)}
                      placeholder="Mother's name"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Phone Number
                    </label>
                    <input
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="Contact phone"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Department / Group
                    </label>
                    <input
                      value={formDepartment}
                      onChange={(e) => setFormDepartment(e.target.value)}
                      placeholder="General / Science / Commerce"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Address
                  </label>
                  <input
                    value={formAddress}
                    onChange={(e) => setFormAddress(e.target.value)}
                    placeholder="Home address (optional)"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                  />
                </div>
                {error && (
                  <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {error}
                  </p>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-slate-800 disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Create Student'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
      {/* Bulk Roll Assignment Modal */}
      {rollModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-scale-in flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListOrdered className="h-5 w-5 text-blue-700" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">Assign Class Roll Numbers</h2>
                  <p className="text-xs text-slate-500">
                    Assign or auto-number rolls sequentially for a class or section
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRollModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap gap-2">
                <select
                  value={rollClassId}
                  onChange={(e) => {
                    const cId = e.target.value;
                    setRollClassId(cId);
                    setRollSectionId('all');
                    loadRollRoster(cId, 'all');
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={rollSectionId}
                  onChange={(e) => {
                    setRollSectionId(e.target.value);
                    loadRollRoster(rollClassId, e.target.value);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <option value="all">All Sections</option>
                  {(rollClassObj?.sections ?? []).map((sec) => (
                    <option key={sec.id} value={sec.id}>
                      Section {sec.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => autoNumberRolls(false)}
                  disabled={rollEntries.length === 0}
                  className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
                >
                  Auto 1..N (Current Order)
                </button>
                <button
                  type="button"
                  onClick={() => autoNumberRolls(true)}
                  disabled={rollEntries.length === 0}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Auto 1..N (A–Z Name)
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveRolls} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200">
                {loadingRolls ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Loading class roster...
                  </div>
                ) : rollEntries.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No active students in this class/section.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Student ID</th>
                        <th className="px-4 py-2.5">Name</th>
                        <th className="px-4 py-2.5">Section</th>
                        <th className="px-4 py-2.5">Assigned Roll</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rollEntries.map((r) => (
                        <tr key={r.studentId}>
                          <td className="px-4 py-2 font-mono-num font-bold text-blue-700">
                            {r.studentCode}
                          </td>
                          <td className="px-4 py-2 font-semibold text-slate-900">{r.name}</td>
                          <td className="px-4 py-2 text-slate-500">{r.sectionName ?? 'Main'}</td>
                          <td className="px-4 py-2">
                            <input
                              value={r.roll}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRollEntries((prev) =>
                                  prev.map((x) =>
                                    x.studentId === r.studentId ? { ...x, roll: val } : x
                                  )
                                );
                              }}
                              placeholder="Roll"
                              className="w-24 rounded-lg border border-slate-200 px-2.5 py-1 font-mono-num text-sm font-bold outline-none focus:border-blue-700"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRollModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRolls || rollEntries.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingRolls ? 'Saving...' : 'Save All Rolls'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Bulk Student Data Entry (CSV Import)
                </h2>
                <p className="text-xs text-slate-500">
                  For central data-entry team or school staff: paste rows or upload a CSV file.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                const lines = bulkCsv
                  .split(/\r?\n/)
                  .map((l) => l.trim())
                  .filter(Boolean);
                const parsed = lines
                  .filter((l, idx) => !(idx === 0 && l.toLowerCase().startsWith('full name')))
                  .map((line) => {
                    const cols = line.split(',').map((c) => c.trim());
                    return {
                      fullName: cols[0] ?? '',
                      rollNumber: cols[1] ?? '',
                      academicGroup: cols[2] || 'General',
                      gender: cols[3] || 'Male',
                      phone: cols[4] ?? '',
                      guardianName: cols[5] ?? '',
                      guardianPhone: cols[6] ?? '',
                      address: cols[7] ?? '',
                      classId: bulkClassId,
                      sectionId: bulkSectionId || null,
                    };
                  });

                if (!bulkClassId || parsed.length === 0) {
                  setError('Select a target class and enter at least one valid student row.');
                  return;
                }
                setBulkSaving(true);
                try {
                  const res = await tenantApiFetch<{ count: number }>(schoolSlug, '/students/bulk', {
                    method: 'POST',
                    body: JSON.stringify({ classId: bulkClassId, sectionId: bulkSectionId || null, students: parsed }),
                  });
                  setBulkOpen(false);
                  setBulkPreview(null);
                  setToast(`Imported ${res.count} student(s) successfully.`);
                  loadStudents();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Bulk import failed');
                } finally {
                  setBulkSaving(false);
                }
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Target Class *</label>
                  <select
                    required
                    value={bulkClassId}
                    onChange={(e) => {
                      setBulkClassId(e.target.value);
                      setBulkSectionId('');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  >
                    <option value="">Select Class</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Target Section</label>
                  <select
                    value={bulkSectionId}
                    onChange={(e) => setBulkSectionId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  >
                    <option value="">Main / None</option>
                    {(classes.find((c) => c.id === bulkClassId)?.sections ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-bold text-slate-700">
                    CSV Rows (Full Name, Roll, Group, Gender, Phone, Guardian Name, Guardian Phone, Address)
                  </label>
                  <label className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50">
                    Upload .CSV
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={async (ev) => {
                        const f = ev.target.files?.[0];
                        if (f) setBulkCsv(await f.text());
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={8}
                  value={bulkCsv}
                  onChange={(e) => {
                    setBulkCsv(e.target.value);
                    setBulkPreview(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>

              {bulkPreview && (
                <div
                  className={`rounded-xl border p-3 text-xs ${
                    bulkPreview.valid
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  <div className="font-bold">
                    Preview: {bulkPreview.validCount} of {bulkPreview.totalRows} row(s) valid
                  </div>
                  {bulkPreview.errors.length > 0 && (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {bulkPreview.errors.map((err) => (
                        <li key={err.row}>
                          Row {err.row}
                          {err.fullName ? ` (${err.fullName})` : ''}: {err.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={bulkPreviewing || bulkSaving}
                  onClick={async () => {
                    setError('');
                    const lines = bulkCsv
                      .split(/\r?\n/)
                      .map((l) => l.trim())
                      .filter(Boolean);
                    const parsed = lines
                      .filter((l, idx) => !(idx === 0 && l.toLowerCase().startsWith('full name')))
                      .map((line) => {
                        const cols = line.split(',').map((c) => c.trim());
                        return {
                          fullName: cols[0] ?? '',
                          rollNumber: cols[1] ?? '',
                          academicGroup: cols[2] || 'General',
                          gender: cols[3] || 'Male',
                          phone: cols[4] ?? '',
                          guardianName: cols[5] ?? '',
                          guardianPhone: cols[6] ?? '',
                          address: cols[7] ?? '',
                        };
                      });
                    if (!bulkClassId || parsed.length === 0) {
                      setError('Select a target class and enter at least one CSV row to preview.');
                      return;
                    }
                    setBulkPreviewing(true);
                    try {
                      const res = await tenantApiFetch<{
                        valid: boolean;
                        totalRows: number;
                        validCount: number;
                        errors: { row: number; fullName: string; error: string }[];
                      }>(schoolSlug, '/students/bulk', {
                        method: 'POST',
                        body: JSON.stringify({
                          classId: bulkClassId,
                          sectionId: bulkSectionId || null,
                          students: parsed,
                          dryRun: true,
                        }),
                      });
                      setBulkPreview(res);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Preview failed');
                    } finally {
                      setBulkPreviewing(false);
                    }
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {bulkPreviewing ? 'Checking…' : 'Preview'}
                </button>
                <button
                  type="submit"
                  disabled={bulkSaving}
                  className="rounded-xl bg-slate-900 px-5 py-2 font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {bulkSaving ? 'Importing…' : 'Import Students'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function StudentsPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Loading...</div>}>
        <StudentsContent />
      </Suspense>
    </AppShell>
  );
}
