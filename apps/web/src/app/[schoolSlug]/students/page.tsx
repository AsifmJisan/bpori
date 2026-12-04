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
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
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
  const searchParams = useSearchParams();
  const initialClassId = searchParams.get('classId') ?? 'all';

  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [search, setSearch] = useState('');
  const [classId, setClassId] = useState(initialClassId);
  const [sectionId, setSectionId] = useState('all');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [formName, setFormName] = useState('');
  const [formClassId, setFormClassId] = useState('');
  const [formSectionId, setFormSectionId] = useState('');
  const [formRoll, setFormRoll] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formGuardian, setFormGuardian] = useState('');
  const [formGender, setFormGender] = useState('Male');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!schoolSlug) return;
    tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes')
      .then((res) => {
        setClasses(res.classes);
        if (res.classes.length > 0) {
          setFormClassId((prev) => prev || String(res.classes[0].id));
          if (res.classes[0].sections[0]) {
            setFormSectionId((prev) => prev || String(res.classes[0].sections[0].id));
          }
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load classes'));
  }, [schoolSlug]);

  const loadStudents = useCallback(() => {
    if (!schoolSlug) return;
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (classId !== 'all') params.set('classId', classId);
    if (sectionId !== 'all') params.set('sectionId', sectionId);

    tenantApiFetch<{ students: StudentRow[] }>(schoolSlug, `/students?${params.toString()}`)
      .then((res) => setStudents(res.students))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load students'))
      .finally(() => setLoading(false));
  }, [schoolSlug, search, classId, sectionId]);

  useEffect(() => {
    const timer = setTimeout(loadStudents, 180);
    return () => clearTimeout(timer);
  }, [loadStudents]);

  const activeClassObj = classes.find((c) => String(c.id) === classId);
  const formClassObj = classes.find((c) => String(c.id) === formClassId);

  async function handleCreateStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!formClassId) {
      setError('Please configure at least one class in Academic Settings first.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/students', {
        method: 'POST',
        body: JSON.stringify({
          name: formName,
          classId: formClassId,
          sectionId: formSectionId ? formSectionId : null,
          roll: formRoll,
          phone: formPhone,
          guardianName: formGuardian,
          guardianPhone: formPhone,
          gender: formGender,
        }),
      });
      setModalOpen(false);
      setFormName('');
      setFormRoll('');
      setFormPhone('');
      setFormGuardian('');
      loadStudents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create student');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            Students Directory
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            {students.length} enrolled student(s)
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800"
        >
          <UserPlus className="h-4 w-4" />
          <span>Add Student</span>
        </button>
      </div>

      {error && !modalOpen && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                      {(st.guardianPhone || st.phone) && (
                        <div className="mt-1 flex flex-wrap gap-1 text-[10px] font-semibold">
                          <a
                            href={`https://wa.me/${(st.guardianPhone || st.phone).replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700 hover:bg-emerald-100"
                          >
                            WhatsApp
                          </a>
                          <a
                            href={`tel:${st.guardianPhone || st.phone}`}
                            className="rounded bg-blue-50 px-1.5 py-0.5 text-blue-700 hover:bg-blue-100"
                          >
                            Call
                          </a>
                          <a
                            href={`sms:${st.guardianPhone || st.phone}`}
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
              <form onSubmit={handleCreateStudent} className="space-y-3.5">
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
                        setFormClassId(e.target.value);
                        const cl = classes.find((c) => String(c.id) === e.target.value);
                        setFormSectionId(cl?.sections[0] ? String(cl.sections[0].id) : '');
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
                      onChange={(e) => setFormSectionId(e.target.value)}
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
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Class Roll
                    </label>
                    <input
                      value={formRoll}
                      onChange={(e) => setFormRoll(e.target.value)}
                      placeholder="Roll number"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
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
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Guardian Name
                    </label>
                    <input
                      value={formGuardian}
                      onChange={(e) => setFormGuardian(e.target.value)}
                      placeholder="Parent / Guardian"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                    />
                  </div>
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
