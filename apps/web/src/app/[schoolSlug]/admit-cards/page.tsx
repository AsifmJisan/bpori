'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Search,
  Printer,
  IdCard,
  Users,
  CheckSquare,
  Square,
  ArrowLeft,
  Inbox,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import {
  AdmitCardCompact,
  AdmitCardSingularSheet,
  type PrintableSchedule,
  type PrintableSchool,
  type PrintableStudent,
} from '@/components/tenant/PrintableDocuments';
import { tenantApiFetch, tenantHref } from '@/lib/tenant/api';

interface ClassItem {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

interface ExamItem {
  id: string;
  title: string;
  term: string;
  academicYear: string;
  startDate: string;
  endDate: string;
}

interface AdmitStudent extends PrintableStudent {
  id: string;
  classId: string;
  sectionId: string | null;
  phone: string;
}

function AdmitCardsContent() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const searchParams = useSearchParams();
  const preselectedStudentId = searchParams.get('studentId');

  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [schedules, setSchedules] = useState<PrintableSchedule[]>([]);
  const [school, setSchool] = useState<PrintableSchool | null>(null);

  const [method, setMethod] = useState<'class' | 'info'>('class');
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('all');
  const [examId, setExamId] = useState('');
  const [infoQuery, setInfoQuery] = useState('');
  const [resultFilter, setResultFilter] = useState('');

  const [students, setStudents] = useState<AdmitStudent[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [error, setError] = useState('');

  const runSearch = useCallback(
    async (opts?: { clsId?: string; secId?: string; exId?: string; m?: 'class' | 'info'; q?: string }) => {
      if (!schoolSlug) return;
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        params.set('method', opts?.m ?? method);
        if ((opts?.m ?? method) === 'class') {
          if (opts?.clsId ?? classId) params.set('classId', opts?.clsId ?? classId);
          if ((opts?.secId ?? sectionId) !== 'all') params.set('sectionId', opts?.secId ?? sectionId);
        } else {
          params.set('q', opts?.q ?? infoQuery);
        }
        if (opts?.exId ?? examId) params.set('examId', opts?.exId ?? examId);

        const res = await tenantApiFetch<{
          students: AdmitStudent[];
          schedules?: PrintableSchedule[];
          school: PrintableSchool | null;
        }>(schoolSlug, `/academics/admit-cards/search?${params.toString()}`);

        setStudents(res.students);
        setSchedules(res.schedules ?? []);
        if (res.school) setSchool(res.school);
        if (preselectedStudentId) {
          const idStr = preselectedStudentId;
          setSelectedIds(res.students.some((s) => s.id === idStr) ? [idStr] : res.students.map((s) => s.id));
        } else {
          setSelectedIds(res.students.map((s) => s.id));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to search admit cards.');
      } finally {
        setLoading(false);
      }
    },
    [schoolSlug, method, classId, sectionId, examId, infoQuery, preselectedStudentId]
  );

  useEffect(() => {
    if (!schoolSlug) return;
    Promise.all([
      tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes'),
      tenantApiFetch<{ exams: ExamItem[] }>(schoolSlug, '/academics/exams'),
      preselectedStudentId
        ? tenantApiFetch<{ student: { id: string; classId: string; sectionId: string | null } }>(
            schoolSlug,
            `/students/${preselectedStudentId}`
          ).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([clsRes, exRes, preRes]) => {
        setClasses(clsRes.classes);
        setExams(exRes.exams);

        const defaultCls = preRes?.student?.classId
          ? clsRes.classes.find((c) => String(c.id) === String(preRes.student.classId)) ?? clsRes.classes[0]
          : clsRes.classes[0];
        const defaultSec = preRes?.student?.sectionId
          ? defaultCls?.sections.find((s) => String(s.id) === String(preRes.student.sectionId))
          : defaultCls?.sections[0];
        const defaultEx = exRes.exams[0];

        const cId = defaultCls ? String(defaultCls.id) : '';
        const sId = defaultSec ? String(defaultSec.id) : 'all';
        const eId = defaultEx ? String(defaultEx.id) : '';

        setClassId(cId);
        setSectionId(sId);
        setExamId(eId);

        if (cId) {
          runSearch({ clsId: cId, secId: sId, exId: eId, m: 'class' });
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load classes/exams.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolSlug]);

  const currentClass = classes.find((c) => String(c.id) === classId);
  const currentExam = exams.find((e) => String(e.id) === examId) ?? null;

  const visibleStudents = students.filter((s) => {
    if (!resultFilter.trim()) return true;
    const q = resultFilter.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.studentCode.toLowerCase().includes(q) ||
      s.roll.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q)
    );
  });

  const selectedStudents = students.filter((s) => selectedIds.includes(s.id));

  function toggleOne(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAllVisible() {
    const visibleIds = visibleStudents.map((s) => s.id);
    const allSelected = visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  if (previewMode) {
    const isSingular = selectedStudents.length === 1;

    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setPreviewMode(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back</span>
            </button>
            <div className="text-xs font-medium text-slate-600">
              {selectedStudents.length} Admit Card{selectedStudents.length > 1 ? 's' : ''}
              {currentExam ? ` • ${currentExam.title}` : ''}
            </div>
          </div>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            <span>Print</span>
          </button>
        </div>

        {isSingular ? (
          <AdmitCardSingularSheet
            student={selectedStudents[0]!}
            exam={currentExam}
            school={school}
            schedules={schedules}
          />
        ) : (
          <div className="a4-bulk-grid mx-auto w-full max-w-[210mm] rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:max-w-none">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 print:grid-cols-2 print:gap-2">
              {selectedStudents.map((st) => (
                <AdmitCardCompact
                  key={st.id}
                  student={st}
                  exam={currentExam}
                  school={school}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
          Admit Card Management
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
          Search students to preview and print Admit Cards
        </p>
      </div>

      {/* Search Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex items-center gap-2.5 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
          <Search className="h-4 w-4 text-slate-700" />
          <h2 className="text-sm font-bold text-slate-900 sm:text-base">
            Search Students for Admit Card
          </h2>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="space-y-4 p-5"
        >
          <div>
            <div className="mb-2 text-xs font-bold text-slate-600">Search Method</div>
            <div className="flex flex-wrap gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="searchMethod"
                  checked={method === 'class'}
                  onChange={() => setMethod('class')}
                  className="h-4 w-4 text-blue-700"
                />
                <span>Search by Class &amp; Section</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                <input
                  type="radio"
                  name="searchMethod"
                  checked={method === 'info'}
                  onChange={() => setMethod('info')}
                  className="h-4 w-4 text-blue-700"
                />
                <span>Search by Student Info</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            {method === 'class' ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Select Class
                  </label>
                  <select
                    value={classId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setClassId(val);
                      const cl = classes.find((c) => String(c.id) === val);
                      setSectionId(cl?.sections[0] ? String(cl.sections[0].id) : 'all');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
                  >
                    {classes.length === 0 ? (
                      <option value="">No classes configured</option>
                    ) : (
                      <>
                        <option value="all">All Classes</option>
                        {classes.map((c) => (
                          <option key={c.id} value={String(c.id)}>
                            {c.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Select Section
                  </label>
                  <select
                    value={sectionId}
                    onChange={(e) => setSectionId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
                  >
                    <option value="all">All Sections</option>
                    {(currentClass?.sections ?? []).map((sec) => (
                      <option key={sec.id} value={String(sec.id)}>
                        {sec.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Student Name, ID, Roll, or Phone
                </label>
                <input
                  value={infoQuery}
                  onChange={(e) => setInfoQuery(e.target.value)}
                  placeholder="Enter student name, ID, roll, or phone..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Select Exam <span className="text-rose-600">*</span>
              </label>
              <select
                value={examId}
                onChange={(e) => setExamId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
              >
                {exams.length === 0 ? (
                  <option value="">No exams created</option>
                ) : (
                  exams.map((ex) => (
                    <option key={ex.id} value={String(ex.id)}>
                      {ex.title}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="submit"
              disabled={loading || (classes.length === 0 && method === 'class')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-50"
            >
              <Search className="h-4 w-4" />
              <span>{loading ? 'Searching...' : 'Search Students'}</span>
            </button>

            <button
              type="button"
              onClick={() => setPreviewMode(true)}
              disabled={selectedIds.length === 0 || !examId}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-emerald-800 disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              <span>
                {selectedIds.length === 1 ? 'Print (1)' : `Bulk Print (${selectedIds.length})`}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* Students Results Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Students List ({visibleStudents.length})
            </h2>
          </div>
          {visibleStudents.length > 0 && (
            <button
              onClick={toggleAllVisible}
              className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:self-auto"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>
                {visibleStudents.every((s) => selectedIds.includes(s.id))
                  ? 'Unselect All'
                  : 'Select All'}
              </span>
            </button>
          )}
        </div>

        <div className="space-y-4 p-4">
          {students.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                <Inbox className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-slate-700">No students loaded</p>
              <p className="mt-1 max-w-sm text-xs text-slate-500">
                Ensure classes, students, and an exam exist, then select filters above and click Search Students.
              </p>
              <div className="mt-4 flex gap-2">
                <Link
                  href={tenantHref(schoolSlug, '/students')}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Manage Students
                </Link>
                <Link
                  href={tenantHref(schoolSlug, '/exams')}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Manage Exams
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Filter Results
                </label>
                <input
                  value={resultFilter}
                  onChange={(e) => setResultFilter(e.target.value)}
                  placeholder="Filter by name, ID, roll, or phone..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white sm:max-w-md"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:hidden">
                {visibleStudents.map((st) => {
                  const checked = selectedIds.includes(st.id);
                  return (
                    <div
                      key={st.id}
                      onClick={() => toggleOne(st.id)}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                        checked
                          ? 'border-blue-300 bg-blue-50/40'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {checked ? (
                          <CheckSquare className="h-5 w-5 shrink-0 text-blue-700" />
                        ) : (
                          <Square className="h-5 w-5 shrink-0 text-slate-300" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-slate-900">
                            {st.name}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            <span className="font-mono-num font-semibold text-slate-700">
                              {st.studentCode}
                            </span>{' '}
                            • Roll: {st.roll || '—'} • {st.className}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedIds([st.id]);
                          setPreviewMode(true);
                        }}
                        disabled={!examId}
                        className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 disabled:opacity-50"
                      >
                        Print
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                    <tr>
                      <th className="w-10 px-4 py-3">Pick</th>
                      <th className="px-4 py-3">Student ID</th>
                      <th className="px-4 py-3">Name</th>
                      <th className="px-4 py-3">Roll</th>
                      <th className="px-4 py-3">Class &amp; Section</th>
                      <th className="px-4 py-3 text-right">Singular Print</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleStudents.map((st) => {
                      const checked = selectedIds.includes(st.id);
                      return (
                        <tr
                          key={st.id}
                          onClick={() => toggleOne(st.id)}
                          className="cursor-pointer transition hover:bg-slate-50"
                        >
                          <td className="px-4 py-3">
                            {checked ? (
                              <CheckSquare className="h-4 w-4 text-blue-700" />
                            ) : (
                              <Square className="h-4 w-4 text-slate-300" />
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono-num text-xs font-bold text-slate-800">
                            {st.studentCode}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">{st.name}</td>
                          <td className="px-4 py-3 font-mono-num text-slate-700">
                            {st.roll || '—'}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {st.className} • {st.sectionName ?? 'Main'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedIds([st.id]);
                                setPreviewMode(true);
                              }}
                              disabled={!examId}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <IdCard className="h-3.5 w-3.5" />
                              <span>Print</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdmitCardsPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Loading...</div>}>
        <AdmitCardsContent />
      </Suspense>
    </AppShell>
  );
}
