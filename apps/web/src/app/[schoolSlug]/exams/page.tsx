'use client';

import { useParams } from 'next/navigation';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText, Calendar, Award, IdCard, Plus, X, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { tenantApiFetch, tenantHref } from '@/lib/tenant/api';

interface ExamItem {
  id: string;
  title: string;
  term: string;
  academicYear: string;
  startDate: string;
  endDate: string;
  status: string;
}

interface ScheduleItem {
  id: string;
  examId: string;
  className: string;
  subject: string;
  examDate: string;
  startTime: string;
  endTime: string;
  room: string;
}

interface ResultItem {
  id: string;
  studentCode: string;
  studentName: string;
  roll: string;
  className: string;
  subject: string;
  marksObtained: number;
  fullMarks: number;
  grade: string;
}

interface ClassOption {
  id: string;
  name: string;
}

interface StudentOption {
  id: string;
  studentCode: string;
  name: string;
  roll: string;
  className: string;
}

export default function ExamsPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const today = new Date().toISOString().slice(0, 10);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [routineModalOpen, setRoutineModalOpen] = useState(false);
  const [marksModalOpen, setMarksModalOpen] = useState(false);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [term, setTerm] = useState('Final Term');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  // Add Routine state
  const [schClassId, setSchClassId] = useState('');
  const [schSubject, setSchSubject] = useState('');
  const [schDate, setSchDate] = useState(today);
  const [schStart, setSchStart] = useState('10:00 AM');
  const [schEnd, setSchEnd] = useState('01:00 PM');
  const [schRoom, setSchRoom] = useState('Main Hall');

  // Enter Marks state
  const [markStudentId, setMarkStudentId] = useState('');
  const [markSubject, setMarkSubject] = useState('');
  const [markObtained, setMarkObtained] = useState('');
  const [markFull, setMarkFull] = useState('100');

  const loadExams = useCallback(async () => {
    if (!schoolSlug) return;
    setError('');
    try {
      const res = await tenantApiFetch<{ exams: ExamItem[]; schedules: ScheduleItem[] }>(
        schoolSlug,
        '/academics/exams'
      );
      setExams(res.exams);
      setSchedules(res.schedules);
      setSelectedExamId((prev) => prev || res.exams[0]?.id || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load examinations.');
    }
  }, [schoolSlug]);

  const loadResults = useCallback(async () => {
    if (!schoolSlug || !selectedExamId) return;
    try {
      const res = await tenantApiFetch<{ results: ResultItem[] }>(
        schoolSlug,
        `/academics/exams/${selectedExamId}/results`
      );
      setResults(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load exam results.');
    }
  }, [schoolSlug, selectedExamId]);

  useEffect(() => {
    if (!schoolSlug) return;
    loadExams();
    Promise.all([
      tenantApiFetch<{ classes: ClassOption[] }>(schoolSlug, '/academics/classes'),
      tenantApiFetch<{ students: StudentOption[] }>(schoolSlug, '/students'),
    ])
      .then(([clsRes, stRes]) => {
        setClasses(clsRes.classes);
        setStudents(stRes.students);
        if (clsRes.classes[0]) setSchClassId((prev) => prev || String(clsRes.classes[0].id));
        if (stRes.students[0]) setMarkStudentId((prev) => prev || String(stRes.students[0].id));
      })
      .catch(() => {});
  }, [schoolSlug, loadExams]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/academics/exams', {
        method: 'POST',
        body: JSON.stringify({ title, term, startDate, endDate, classId: schClassId || undefined }),
      });
      setModalOpen(false);
      setTitle('');
      loadExams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create exam.');
    }
  }

  async function handleDeleteExam(examId: string, examTitle: string) {
    if (!window.confirm(`Delete examination "${examTitle}"? All linked schedules and marks will also be removed.`)) {
      return;
    }
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/${examId}`, { method: 'DELETE' });
      setSelectedExamId(null);
      setResults([]);
      loadExams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete exam.');
    }
  }

  async function handleAddRoutine(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExamId || !schClassId) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/${selectedExamId}/schedules`, {
        method: 'POST',
        body: JSON.stringify({
          classId: schClassId,
          subject: schSubject,
          examDate: schDate,
          startTime: schStart,
          endTime: schEnd,
          room: schRoom,
        }),
      });
      setRoutineModalOpen(false);
      setSchSubject('');
      loadExams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add routine entry.');
    }
  }

  async function handleDeleteRoutine(scheduleId: string) {
    if (!window.confirm('Delete this routine entry?')) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/schedules/${scheduleId}`, {
        method: 'DELETE',
      });
      loadExams();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete routine entry.');
    }
  }

  async function handleEnterMarks(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExamId || !markStudentId) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/${selectedExamId}/marks`, {
        method: 'POST',
        body: JSON.stringify({
          studentId: markStudentId,
          subject: markSubject,
          marksObtained: Number(markObtained),
          fullMarks: Number(markFull) || 100,
        }),
      });
      setMarksModalOpen(false);
      setMarkSubject('');
      setMarkObtained('');
      loadResults();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save marks.');
    }
  }

  const activeSchedules = schedules.filter((s) => s.examId === selectedExamId);

  return (
    <AppShell>
      <div className="space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Exams, Routines &amp; Results
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Manage examination schedules, admit cards, and published marksheets
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href={tenantHref(schoolSlug, '/admit-cards')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <IdCard className="h-4 w-4 text-blue-700" />
              <span>Admit Cards</span>
            </Link>
            <button
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Create Exam</span>
            </button>
          </div>
        </div>

        {exams.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <FileText className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No examinations created yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Create your first examination term to schedule routines and generate admit cards.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {exams.map((ex) => (
                <button
                  key={ex.id}
                  onClick={() => setSelectedExamId(ex.id)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    selectedExamId === ex.id
                      ? 'border-blue-700 bg-blue-50/40 ring-2 ring-blue-700/15'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <FileText className="h-4 w-4 text-slate-700" />
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                        {ex.status}
                      </span>
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteExam(ex.id, ex.title);
                        }}
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        title="Delete exam"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 text-sm font-bold text-slate-900">{ex.title}</div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {ex.term} • {ex.startDate} to {ex.endDate}
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-slate-700" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Exam Routine &amp; Hall Schedule
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRoutineModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Routine</span>
                  </button>
                </div>
                {activeSchedules.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No timetable entries added for this exam yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {activeSchedules.map((sc) => (
                      <div
                        key={sc.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-900">{sc.subject}</div>
                          <div className="text-slate-500">
                            {sc.className} • {sc.room}
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <div className="text-right">
                            <div className="font-mono-num font-bold text-blue-700">
                              {sc.examDate}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {sc.startTime} - {sc.endTime}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteRoutine(sc.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                            title="Delete routine entry"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-emerald-700" />
                    <h2 className="text-sm font-bold text-slate-900">Published Results</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMarksModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Enter Marks</span>
                  </button>
                </div>
                {results.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No exam marks published yet for the selected exam.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {results.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between rounded-xl border border-slate-100 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-900">{r.studentName}</div>
                          <div className="text-slate-500">
                            {r.className} • Roll {r.roll || '—'} • {r.subject}
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono-num font-bold text-slate-800">
                            {r.marksObtained}/{r.fullMarks}
                          </span>
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                            {r.grade}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Create New Exam</h2>
                <button onClick={() => setModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleCreateExam} className="space-y-3">
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Exam Title *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  required
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder="Term (e.g. Mid Term, Final Term)"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  />
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Save Exam
                </button>
              </form>
            </div>
          </div>
        )}

        {routineModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Add Exam Routine Entry</h2>
                <button onClick={() => setRoutineModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleAddRoutine} className="space-y-3">
                <select
                  required
                  value={schClassId}
                  onChange={(e) => setSchClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={schSubject}
                  onChange={(e) => setSchSubject(e.target.value)}
                  placeholder="Subject Name (e.g. Mathematics) *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  type="date"
                  required
                  value={schDate}
                  onChange={(e) => setSchDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={schStart}
                    onChange={(e) => setSchStart(e.target.value)}
                    placeholder="Start (e.g. 10:00 AM)"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    value={schEnd}
                    onChange={(e) => setSchEnd(e.target.value)}
                    placeholder="End (e.g. 01:00 PM)"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <input
                  value={schRoom}
                  onChange={(e) => setSchRoom(e.target.value)}
                  placeholder="Room / Hall"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Save Routine Entry
                </button>
              </form>
            </div>
          </div>
        )}

        {marksModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Enter / Publish Student Marks</h2>
                <button onClick={() => setMarksModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleEnterMarks} className="space-y-3">
                <select
                  required
                  value={markStudentId}
                  onChange={(e) => setMarkStudentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                >
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.studentCode} — {st.name} ({st.className})
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={markSubject}
                  onChange={(e) => setMarkSubject(e.target.value)}
                  placeholder="Subject (e.g. English) *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.5"
                    value={markObtained}
                    onChange={(e) => setMarkObtained(e.target.value)}
                    placeholder="Marks Obtained *"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="number"
                    required
                    min="1"
                    value={markFull}
                    onChange={(e) => setMarkFull(e.target.value)}
                    placeholder="Full Marks (100)"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  Save &amp; Publish Result
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
