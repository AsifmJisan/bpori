'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  FileText,
  Calendar,
  Award,
  IdCard,
  Plus,
  X,
  Trash2,
  CheckCircle2,
  ClipboardEdit,
  Sparkles,
  Save,
  BookOpen,
  Printer,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { useTenant } from '@/lib/tenant/context';
import {
  computeGradeFromRules,
  DEFAULT_GRADING_RULES,
  getLocalTodayIso,
  tenantApiFetch,
  tenantHref,
  type GradingRule,
} from '@/lib/tenant/api';
import { escapeHtml } from '@/lib/utils/escapeHtml';

interface ExamItem {
  id: string;
  title: string;
  term: string;
  classId?: string;
  className?: string;
  academicYear: string;
  startDate: string;
  endDate: string;
  isPublished?: boolean;
  status: string;
}

interface ScheduleItem {
  id: string;
  examId: string;
  classId: string;
  className: string;
  subject: string;
  examDate: string;
  startTime: string;
  endTime: string;
  room: string;
}

interface ResultItem {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  roll: string;
  classId: string;
  className: string;
  subjectId: string;
  subject: string;
  writtenMarks: number;
  practicalMarks: number;
  marksObtained: number;
  fullMarks: number;
  passMarks: number;
  grade: string;
  gpa: number;
  status: string;
}

interface ClassOption {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

interface SubjectOption {
  id: string;
  classId: string;
  code: string;
  name: string;
  maxMarks: number;
  passMarks: number;
  practicalMarks: number;
}

interface MarksSheetSubject {
  id: string;
  name: string;
  code: string;
  maxMarks: number;
  passMarks: number;
  practicalMarks: number;
}

interface MarksSheetRow {
  studentId: string;
  studentCode: string;
  name: string;
  roll: string;
  sectionName: string | null;
  marksObtained: string;
  practicalMarks: string;
  grade: string;
  gpa: number | null;
  status: string;
}

export default function ExamsPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const { school } = useTenant();
  const today = getLocalTodayIso();

  const [exams, setExams] = useState<ExamItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);

  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'routine' | 'marks' | 'results'>('routine');

  const [modalOpen, setModalOpen] = useState(false);
  const [routineModalOpen, setRoutineModalOpen] = useState(false);
  const [autoRoutineModalOpen, setAutoRoutineModalOpen] = useState(false);

  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  // Create exam form
  const [title, setTitle] = useState('');
  const [term, setTerm] = useState('Final Term');
  const [examClassId, setExamClassId] = useState('');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  // Routine filter + Add routine state
  const [routineClassFilter, setRoutineClassFilter] = useState('all');
  const [schClassId, setSchClassId] = useState('');
  const [schSubjectId, setSchSubjectId] = useState('');
  const [schCustomSubject, setSchCustomSubject] = useState('');
  const [schDate, setSchDate] = useState(today);
  const [schStart, setSchStart] = useState('10:00 AM');
  const [schEnd, setSchEnd] = useState('01:00 PM');
  const [schRoom, setSchRoom] = useState('Main Hall');

  // Auto-schedule state
  const [autoClassId, setAutoClassId] = useState('');
  const [autoStartDate, setAutoStartDate] = useState(today);
  const [autoStartTime, setAutoStartTime] = useState('10:00 AM');
  const [autoEndTime, setAutoEndTime] = useState('01:00 PM');
  const [autoRoom, setAutoRoom] = useState('Main Hall');

  // Bulk marks entry sheet state
  const [sheetClassId, setSheetClassId] = useState('');
  const [sheetSectionId, setSheetSectionId] = useState('all');
  const [sheetSubjectId, setSheetSubjectId] = useState('');
  const [sheetSubject, setSheetSubject] = useState<MarksSheetSubject | null>(null);
  const [sheetRows, setSheetRows] = useState<MarksSheetRow[]>([]);
  const [gradingRules, setGradingRules] = useState<GradingRule[]>(DEFAULT_GRADING_RULES);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [savingSheet, setSavingSheet] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Results filters & view
  const [resultClassFilter, setResultClassFilter] = useState('all');
  const [resultSubjectFilter, setResultSubjectFilter] = useState('all');
  const [resultView, setResultView] = useState<'tabulation' | 'entries'>('tabulation');

  const flashToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const loadExamsAndMeta = useCallback(async () => {
    if (!schoolSlug) return;
    setError('');
    try {
      const [exRes, clsRes, subRes] = await Promise.all([
        tenantApiFetch<{ exams: ExamItem[]; schedules: ScheduleItem[] }>(schoolSlug, '/academics/exams'),
        tenantApiFetch<{ classes: ClassOption[] }>(schoolSlug, '/academics/classes'),
        tenantApiFetch<{ subjects: SubjectOption[] }>(schoolSlug, '/academics/subjects'),
      ]);
      setExams(exRes.exams);
      setSchedules(exRes.schedules);
      setClasses(clsRes.classes);
      setSubjects(subRes.subjects);

      setSelectedExamId((prev) =>
        prev && exRes.exams.some((e) => e.id === prev) ? prev : exRes.exams[0]?.id ?? null
      );

      if (clsRes.classes[0]) {
        const firstClsId = String(clsRes.classes[0].id);
        setExamClassId((p) => p || firstClsId);
        setSchClassId((p) => p || firstClsId);
        setAutoClassId((p) => p || firstClsId);
        setSheetClassId((p) => p || firstClsId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load examinations.');
    }
  }, [schoolSlug]);

  const loadResults = useCallback(async () => {
    if (!schoolSlug || !selectedExamId) {
      setResults([]);
      return;
    }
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
    loadExamsAndMeta();
  }, [loadExamsAndMeta]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  // Keep sheetSubjectId valid when sheetClassId or subjects change
  const sheetClassSubjects = useMemo(
    () => subjects.filter((s) => s.classId === sheetClassId),
    [subjects, sheetClassId]
  );
  useEffect(() => {
    if (sheetClassSubjects.length === 0) {
      setSheetSubjectId('');
      setSheetRows([]);
      setSheetSubject(null);
      return;
    }
    if (!sheetClassSubjects.some((s) => s.id === sheetSubjectId)) {
      setSheetSubjectId(sheetClassSubjects[0]!.id);
    }
  }, [sheetSubjectId, sheetClassSubjects]);

  // Keep schSubjectId valid when schClassId changes
  const schClassSubjects = useMemo(
    () => subjects.filter((s) => s.classId === schClassId),
    [subjects, schClassId]
  );
  useEffect(() => {
    if (schClassSubjects.length === 0) {
      setSchSubjectId('custom');
    } else if (!schClassSubjects.some((s) => s.id === schSubjectId) && schSubjectId !== 'custom') {
      setSchSubjectId(schClassSubjects[0]!.id);
    }
  }, [schSubjectId, schClassSubjects]);

  const loadMarksSheet = useCallback(async () => {
    if (!schoolSlug || !selectedExamId || !sheetClassId || !sheetSubjectId) return;
    setSheetLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        classId: sheetClassId,
        subjectId: sheetSubjectId,
      });
      if (sheetSectionId !== 'all') params.set('sectionId', sheetSectionId);

      const res = await tenantApiFetch<{
        subject: MarksSheetSubject;
        gradingRules: GradingRule[];
        rows: MarksSheetRow[];
      }>(schoolSlug, `/academics/exams/${selectedExamId}/marks-sheet?${params.toString()}`);

      setSheetSubject(res.subject);
      if (res.gradingRules?.length) setGradingRules(res.gradingRules);
      setSheetRows(res.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load marks sheet.');
    } finally {
      setSheetLoading(false);
    }
  }, [schoolSlug, selectedExamId, sheetClassId, sheetSectionId, sheetSubjectId]);

  useEffect(() => {
    if (activeTab === 'marks') {
      loadMarksSheet();
    }
  }, [activeTab, loadMarksSheet]);

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/academics/exams', {
        method: 'POST',
        body: JSON.stringify({
          title,
          term,
          startDate,
          endDate,
          classId: examClassId || undefined,
        }),
      });
      setModalOpen(false);
      setTitle('');
      flashToast('Examination created.');
      loadExamsAndMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create exam.');
    }
  }

  async function togglePublishExam(ex: ExamItem) {
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/${ex.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublished: !ex.isPublished }),
      });
      loadExamsAndMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update exam status.');
    }
  }

  async function handleDeleteExam(examId: string, examTitle: string) {
    if (
      !window.confirm(
        `Delete examination "${examTitle}"? All linked schedules and marks will also be removed.`
      )
    ) {
      return;
    }
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/${examId}`, { method: 'DELETE' });
      setSelectedExamId(null);
      setResults([]);
      flashToast('Examination deleted.');
      loadExamsAndMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete exam.');
    }
  }

  async function handleAddRoutine(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExamId || !schClassId) return;
    const chosenSub = schClassSubjects.find((s) => s.id === schSubjectId);
    const subjectName = schSubjectId === 'custom' ? schCustomSubject.trim() : chosenSub?.name ?? '';
    if (!subjectName) {
      setError('Select or enter a subject name.');
      return;
    }
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/${selectedExamId}/schedules`, {
        method: 'POST',
        body: JSON.stringify({
          classId: schClassId,
          subject: subjectName,
          examDate: schDate,
          startTime: schStart,
          endTime: schEnd,
          room: schRoom,
          fullMarks: chosenSub?.maxMarks ?? 100,
          passMarks: chosenSub?.passMarks ?? 33,
        }),
      });
      setRoutineModalOpen(false);
      setSchCustomSubject('');
      flashToast('Routine entry added.');
      loadExamsAndMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add routine entry.');
    }
  }

  async function handleAutoSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExamId || !autoClassId) return;
    setError('');
    try {
      const res = await tenantApiFetch<{ createdCount: number; skippedCount: number }>(
        schoolSlug,
        `/academics/exams/${selectedExamId}/schedules/bulk`,
        {
          method: 'POST',
          body: JSON.stringify({
            classId: autoClassId,
            startDate: autoStartDate,
            startTime: autoStartTime,
            endTime: autoEndTime,
            room: autoRoom,
          }),
        }
      );
      setAutoRoutineModalOpen(false);
      flashToast(
        `Scheduled ${res.createdCount} subject(s)${
          res.skippedCount > 0 ? ` (${res.skippedCount} already scheduled)` : ''
        }.`
      );
      loadExamsAndMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to auto-schedule subjects.');
    }
  }

  async function handleDeleteRoutine(scheduleId: string) {
    if (!window.confirm('Delete this routine entry?')) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/schedules/${scheduleId}`, {
        method: 'DELETE',
      });
      loadExamsAndMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete routine entry.');
    }
  }

  function updateRowMark(studentId: string, field: 'marksObtained' | 'practicalMarks', val: string) {
    setSheetRows((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, [field]: val } : r))
    );
  }

  async function handleSaveSheet(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedExamId || !sheetSubjectId) return;
    const filled = sheetRows.filter((r) => r.marksObtained.trim() !== '');
    if (filled.length === 0) {
      setError('Enter marks for at least one student before saving.');
      return;
    }

    setSavingSheet(true);
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/${selectedExamId}/marks/bulk`, {
        method: 'POST',
        body: JSON.stringify({
          classId: sheetClassId,
          subjectId: sheetSubjectId,
          entries: filled.map((r) => ({
            studentId: r.studentId,
            marksObtained: Number(r.marksObtained),
            practicalMarks: r.practicalMarks.trim() !== '' ? Number(r.practicalMarks) : 0,
          })),
        }),
      });
      flashToast(`Saved marks for ${filled.length} student(s) in ${sheetSubject?.name}.`);
      await Promise.all([loadMarksSheet(), loadResults()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save marks.');
    } finally {
      setSavingSheet(false);
    }
  }

  async function handleDeleteMark(markId: string) {
    if (!window.confirm('Delete this result entry?')) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/exams/marks/${markId}`, { method: 'DELETE' });
      loadResults();
      if (activeTab === 'marks') loadMarksSheet();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete mark entry.');
    }
  }

  const activeExam = exams.find((e) => e.id === selectedExamId) ?? null;
  const activeSchedules = schedules.filter(
    (s) =>
      s.examId === selectedExamId &&
      (routineClassFilter === 'all' || String(s.classId) === routineClassFilter)
  );
  const sheetClassObj = classes.find((c) => c.id === sheetClassId);
  const hasPractical = (sheetSubject?.practicalMarks ?? 0) > 0;
  const maxWritten = sheetSubject
    ? Math.max(0, sheetSubject.maxMarks - sheetSubject.practicalMarks)
    : 100;

  // Results filtering & tabulation
  const filteredResults = results.filter((r) => {
    if (resultClassFilter !== 'all' && r.classId !== resultClassFilter) return false;
    if (resultSubjectFilter !== 'all' && r.subject !== resultSubjectFilter) return false;
    return true;
  });

  const uniqueResultSubjects = Array.from(new Set(results.map((r) => r.subject))).sort();

  const tabulationRows = (() => {
    const map = new Map<
      string,
      {
        studentId: string;
        studentCode: string;
        studentName: string;
        roll: string;
        className: string;
        subjects: ResultItem[];
        totalObtained: number;
        totalFull: number;
        gpaSum: number;
        hasFail: boolean;
      }
    >();
    for (const r of filteredResults) {
      const existing = map.get(r.studentId) ?? {
        studentId: r.studentId,
        studentCode: r.studentCode,
        studentName: r.studentName,
        roll: r.roll,
        className: r.className,
        subjects: [],
        totalObtained: 0,
        totalFull: 0,
        gpaSum: 0,
        hasFail: false,
      };
      existing.subjects.push(r);
      existing.totalObtained += r.marksObtained;
      existing.totalFull += r.fullMarks;
      existing.gpaSum += r.gpa;
      if (r.grade === 'F') existing.hasFail = true;
      map.set(r.studentId, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.totalObtained - a.totalObtained);
  })();

  return (
    <AppShell>
      <div className="space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}
        {toast && (
          <div className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-2xs">
            {toast}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Exams, Routines &amp; Results
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Subject-linked schedules, spreadsheet bulk marks entry, and class tabulation
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={tenantHref(schoolSlug, '/settings?section=subjects')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <BookOpen className="h-4 w-4 text-slate-600" />
              <span>Configure Subjects</span>
            </Link>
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
              Create your first examination term to schedule routines, enter marks, and generate admit cards.
            </p>
          </div>
        ) : (
          <>
            {/* Exam Picker Strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {exams.map((ex) => (
                <div
                  key={ex.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedExamId(ex.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedExamId(ex.id);
                  }}
                  className={`cursor-pointer rounded-2xl border p-4 text-left transition ${
                    selectedExamId === ex.id
                      ? 'border-blue-700 bg-blue-50/40 ring-2 ring-blue-700/15'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <FileText className="h-4 w-4 text-slate-700" />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          togglePublishExam(ex);
                        }}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase transition ${
                          ex.isPublished
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                        title={
                          ex.isPublished
                            ? 'Click to reopen exam'
                            : 'Click to mark published/completed'
                        }
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        <span>{ex.status}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteExam(ex.id, ex.title);
                        }}
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        title="Delete exam"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 text-sm font-bold text-slate-900">{ex.title}</div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {ex.term} • {ex.startDate} to {ex.endDate}
                  </div>
                </div>
              ))}
            </div>

            {activeExam && (
              <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
                {/* Workspace Sub-Navigation */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'routine', label: 'Routine & Schedule', icon: Calendar },
                        { id: 'marks', label: 'Bulk Marks Entry', icon: ClipboardEdit },
                        { id: 'results', label: `Results & Tabulation (${results.length})`, icon: Award },
                      ] as const
                    ).map((tab) => {
                      const Icon = tab.icon;
                      const active = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                            active
                              ? 'bg-slate-900 text-white shadow-2xs'
                              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-xs font-semibold text-slate-500">
                    Active Exam: <span className="font-bold text-slate-900">{activeExam.title}</span>
                  </div>
                </div>

                {/* TAB 1: ROUTINE & SCHEDULE */}
                {activeTab === 'routine' && (
                  <div className="space-y-4 p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <select
                        value={routineClassFilter}
                        onChange={(e) => setRoutineClassFilter(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 sm:w-52"
                      >
                        <option value="all">All Classes</option>
                        {classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setAutoRoutineModalOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Auto-Schedule Class Subjects</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRoutineModalOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add Routine Entry</span>
                        </button>
                      </div>
                    </div>

                    {activeSchedules.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center">
                        <Calendar className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                        <p className="text-sm font-semibold text-slate-700">
                          No timetable entries added for this exam yet
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Use &ldquo;Auto-Schedule Class Subjects&rdquo; to generate dates from your class&apos;s configured subjects in one click.
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-100 bg-slate-50 font-bold uppercase text-slate-500">
                            <tr>
                              <th className="px-4 py-3">Date</th>
                              <th className="px-4 py-3">Class</th>
                              <th className="px-4 py-3">Subject</th>
                              <th className="px-4 py-3">Time</th>
                              <th className="px-4 py-3">Room / Hall</th>
                              <th className="px-4 py-3 text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {activeSchedules.map((sc) => (
                              <tr key={sc.id} className="hover:bg-slate-50">
                                <td className="px-4 py-3 font-mono-num font-bold text-blue-700">
                                  {sc.examDate}
                                </td>
                                <td className="px-4 py-3 font-semibold text-slate-700">
                                  {sc.className}
                                </td>
                                <td className="px-4 py-3 text-sm font-bold text-slate-900">
                                  {sc.subject}
                                </td>
                                <td className="px-4 py-3 text-slate-600">
                                  {sc.startTime} - {sc.endTime}
                                </td>
                                <td className="px-4 py-3 text-slate-600">{sc.room}</td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRoutine(sc.id)}
                                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                    title="Delete routine entry"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: BULK MARKS ENTRY SHEET */}
                {activeTab === 'marks' && (
                  <div className="space-y-4 p-5">
                    <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Class
                        </label>
                        <select
                          value={sheetClassId}
                          onChange={(e) => {
                            setSheetClassId(e.target.value);
                            setSheetSectionId('all');
                          }}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                        >
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Section
                        </label>
                        <select
                          value={sheetSectionId}
                          onChange={(e) => setSheetSectionId(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                        >
                          <option value="all">All Sections</option>
                          {(sheetClassObj?.sections ?? []).map((sec) => (
                            <option key={sec.id} value={sec.id}>
                              {sec.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          Subject (from Class Curriculum)
                        </label>
                        <select
                          value={sheetSubjectId}
                          onChange={(e) => setSheetSubjectId(e.target.value)}
                          disabled={sheetClassSubjects.length === 0}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 disabled:opacity-50"
                        >
                          {sheetClassSubjects.length === 0 ? (
                            <option value="">No subjects configured</option>
                          ) : (
                            sheetClassSubjects.map((sub) => (
                              <option key={sub.id} value={sub.id}>
                                {sub.name} (Full: {sub.maxMarks}, Pass: {sub.passMarks})
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                    </div>

                    {sheetClassSubjects.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center">
                        <BookOpen className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                        <p className="text-sm font-semibold text-slate-700">
                          No subjects configured for {sheetClassObj?.name || 'this class'}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Configure subjects in Academic Settings first so you can enter marks across the entire class in one sheet.
                        </p>
                        <Link
                          href={tenantHref(
                            schoolSlug,
                            `/settings?section=subjects&classId=${sheetClassId}`
                          )}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>Configure Subjects for {sheetClassObj?.name}</span>
                        </Link>
                      </div>
                    ) : sheetLoading ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        Loading class marks sheet...
                      </div>
                    ) : sheetRows.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500">
                        No active students enrolled in {sheetClassObj?.name}
                        {sheetSectionId !== 'all' ? ' (selected section)' : ''}.
                      </div>
                    ) : (
                      <form onSubmit={handleSaveSheet} className="space-y-4">
                        {sheetSubject && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs text-white">
                            <div>
                              <span className="font-bold">{sheetSubject.name}</span>
                              {sheetSubject.code ? ` (${sheetSubject.code})` : ''} • Full Marks:{' '}
                              <span className="font-mono-num font-bold">
                                {sheetSubject.maxMarks}
                              </span>{' '}
                              • Pass:{' '}
                              <span className="font-mono-num font-bold">
                                {sheetSubject.passMarks}
                              </span>
                              {hasPractical && (
                                <>
                                  {' '}
                                  • Written Max:{' '}
                                  <span className="font-mono-num font-bold">{maxWritten}</span> + Practical:{' '}
                                  <span className="font-mono-num font-bold">
                                    {sheetSubject.practicalMarks}
                                  </span>
                                </>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-300">
                              Press Enter to jump to the next student
                            </span>
                          </div>
                        )}

                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-slate-200 bg-slate-50 font-bold uppercase text-slate-500">
                              <tr>
                                <th className="px-4 py-3">Roll</th>
                                <th className="px-4 py-3">Student</th>
                                <th className="px-4 py-3">
                                  {hasPractical ? `Written (/${maxWritten})` : `Marks (/${sheetSubject?.maxMarks ?? 100})`}
                                </th>
                                {hasPractical && (
                                  <th className="px-4 py-3">
                                    Practical (/{sheetSubject?.practicalMarks})
                                  </th>
                                )}
                                <th className="px-4 py-3">Total</th>
                                <th className="px-4 py-3">Grade / GPA</th>
                                <th className="px-4 py-3">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {sheetRows.map((row, idx) => {
                                const hasInput = row.marksObtained.trim() !== '';
                                const written = hasInput ? Number(row.marksObtained) : 0;
                                const prac =
                                  hasPractical && row.practicalMarks.trim() !== ''
                                    ? Number(row.practicalMarks)
                                    : 0;
                                const total = written + prac;
                                const computed =
                                  hasInput && sheetSubject
                                    ? computeGradeFromRules(
                                        total,
                                        sheetSubject.maxMarks,
                                        sheetSubject.passMarks,
                                        gradingRules
                                      )
                                    : null;
                                return (
                                  <tr key={row.studentId} className="hover:bg-slate-50/70">
                                    <td className="px-4 py-2.5 font-mono-num font-bold text-slate-700">
                                      {row.roll || '—'}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <div className="font-bold text-slate-900">{row.name}</div>
                                      <div className="font-mono-num text-[10px] text-slate-400">
                                        {row.studentCode}
                                        {row.sectionName ? ` • Sec ${row.sectionName}` : ''}
                                      </div>
                                    </td>
                                    <td className="px-4 py-2.5">
                                      <input
                                        ref={(el) => {
                                          inputRefs.current[idx] = el;
                                        }}
                                        type="number"
                                        min="0"
                                        max={hasPractical ? maxWritten : sheetSubject?.maxMarks ?? 100}
                                        step="0.5"
                                        value={row.marksObtained}
                                        onChange={(e) =>
                                          updateRowMark(row.studentId, 'marksObtained', e.target.value)
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            inputRefs.current[idx + 1]?.focus();
                                          }
                                        }}
                                        placeholder="—"
                                        className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-sm font-bold text-slate-900 outline-none focus:border-blue-700"
                                      />
                                    </td>
                                    {hasPractical && (
                                      <td className="px-4 py-2.5">
                                        <input
                                          type="number"
                                          min="0"
                                          max={sheetSubject?.practicalMarks ?? 0}
                                          step="0.5"
                                          value={row.practicalMarks}
                                          onChange={(e) =>
                                            updateRowMark(
                                              row.studentId,
                                              'practicalMarks',
                                              e.target.value
                                            )
                                          }
                                          placeholder="0"
                                          className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono-num text-sm font-bold text-slate-900 outline-none focus:border-blue-700"
                                        />
                                      </td>
                                    )}
                                    <td className="px-4 py-2.5 font-mono-num font-bold text-slate-900">
                                      {hasInput ? total : '—'}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      {computed ? (
                                        <span
                                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-bold ${
                                            computed.grade === 'F'
                                              ? 'bg-rose-50 text-rose-700'
                                              : 'bg-emerald-50 text-emerald-700'
                                          }`}
                                        >
                                          <span>{computed.grade}</span>
                                          <span className="font-mono-num text-[10px]">
                                            ({computed.gpa.toFixed(1)})
                                          </span>
                                        </span>
                                      ) : (
                                        <span className="text-slate-400">—</span>
                                      )}
                                    </td>
                                    <td className="px-4 py-2.5 text-[10px] font-bold uppercase text-slate-400">
                                      {row.status === 'new' ? 'Pending' : row.status}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="text-xs text-slate-500">
                            {sheetRows.filter((r) => r.marksObtained.trim() !== '').length} of{' '}
                            {sheetRows.length} student(s) filled
                          </span>
                          <button
                            type="submit"
                            disabled={savingSheet}
                            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-emerald-800 disabled:opacity-60"
                          >
                            <Save className="h-4 w-4" />
                            <span>{savingSheet ? 'Saving Marks...' : 'Save All Marks'}</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* TAB 3: RESULTS & TABULATION */}
                {activeTab === 'results' && (
                  <div className="space-y-4 p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={resultClassFilter}
                          onChange={(e) => setResultClassFilter(e.target.value)}
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
                        >
                          <option value="all">All Classes</option>
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={resultSubjectFilter}
                          onChange={(e) => setResultSubjectFilter(e.target.value)}
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
                        >
                          <option value="all">All Subjects</option>
                          {uniqueResultSubjects.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {resultView === 'tabulation' && tabulationRows.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const win = window.open('', '_blank', 'width=960,height=720');
                              if (!win) return;
                              const rowsHtml = tabulationRows
                                .map((row, idx) => {
                                  const avgGpa = row.hasFail
                                    ? 0
                                    : row.gpaSum / Math.max(1, row.subjects.length);
                                  return `<tr>
                                    <td style="padding:8px;border:1px solid #cbd5e1;font-weight:700;">#${idx + 1}</td>
                                    <td style="padding:8px;border:1px solid #cbd5e1;">${escapeHtml(row.studentName)}</td>
                                    <td style="padding:8px;border:1px solid #cbd5e1;">${escapeHtml(row.className)}</td>
                                    <td style="padding:8px;border:1px solid #cbd5e1;">${escapeHtml(row.roll || '—')}</td>
                                    <td style="padding:8px;border:1px solid #cbd5e1;font-weight:700;">${escapeHtml(row.totalObtained)}/${escapeHtml(row.totalFull)}</td>
                                    <td style="padding:8px;border:1px solid #cbd5e1;font-weight:700;">${escapeHtml(avgGpa.toFixed(2))}</td>
                                    <td style="padding:8px;border:1px solid #cbd5e1;font-weight:700;color:${row.hasFail ? '#be123c' : '#047857'};">${row.hasFail ? 'Failed' : 'Passed'}</td>
                                  </tr>`;
                                })
                                .join('');
                              win.document.write(`<!doctype html><html><head><title>Merit List — ${escapeHtml(activeExam?.title ?? 'Exam')}</title></head>
                                <body style="font-family:system-ui,sans-serif;padding:24px;color:#0f172a;">
                                  <h1 style="margin:0;font-size:20px;">${escapeHtml(school?.schoolName ?? 'Bpori Institution')}</h1>
                                  <p style="margin:4px 0 16px;font-size:13px;color:#475569;">Official Merit List · ${escapeHtml(activeExam?.title ?? '')} (${escapeHtml(activeExam?.term ?? '')})</p>
                                  <table style="width:100%;border-collapse:collapse;font-size:12px;">
                                    <thead>
                                      <tr style="background:#f1f5f9;text-align:left;">
                                        <th style="padding:8px;border:1px solid #cbd5e1;">Merit Rank</th>
                                        <th style="padding:8px;border:1px solid #cbd5e1;">Student Name</th>
                                        <th style="padding:8px;border:1px solid #cbd5e1;">Class</th>
                                        <th style="padding:8px;border:1px solid #cbd5e1;">Roll</th>
                                        <th style="padding:8px;border:1px solid #cbd5e1;">Total Marks</th>
                                        <th style="padding:8px;border:1px solid #cbd5e1;">GPA</th>
                                        <th style="padding:8px;border:1px solid #cbd5e1;">Result</th>
                                      </tr>
                                    </thead>
                                    <tbody>${rowsHtml}</tbody>
                                  </table>
                                  <script>window.onload=function(){window.print();}</script>
                                </body></html>`);
                              win.document.close();
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>Print Merit List</span>
                          </button>
                        )}
                        <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-bold">
                          <button
                            type="button"
                            onClick={() => setResultView('tabulation')}
                            className={`rounded-lg px-3 py-1.5 transition ${
                              resultView === 'tabulation'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600'
                            }`}
                          >
                            Merit List &amp; Tabulation
                          </button>
                          <button
                            type="button"
                            onClick={() => setResultView('entries')}
                            className={`rounded-lg px-3 py-1.5 transition ${
                              resultView === 'entries'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-600'
                            }`}
                          >
                            Subject Entries ({filteredResults.length})
                          </button>
                        </div>
                      </div>
                    </div>

                    {filteredResults.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center">
                        <Award className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                        <p className="text-sm font-semibold text-slate-700">
                          No marks recorded yet for this exam
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('marks')}
                          className="mt-3 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                        >
                          Open Bulk Marks Entry
                        </button>
                      </div>
                    ) : resultView === 'tabulation' ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-slate-100 bg-slate-50 font-bold uppercase text-slate-500">
                            <tr>
                              <th className="px-4 py-3">Rank</th>
                              <th className="px-4 py-3">Student</th>
                              <th className="px-4 py-3">Subjects Breakdown</th>
                              <th className="px-4 py-3">Total</th>
                              <th className="px-4 py-3">Avg GPA</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3 text-right">Marksheet</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {tabulationRows.map((row, idx) => {
                              const avgGpa = row.hasFail
                                ? 0
                                : row.gpaSum / Math.max(1, row.subjects.length);
                              return (
                                <tr key={row.studentId} className="hover:bg-slate-50">
                                  <td className="px-4 py-3 font-mono-num font-extrabold text-slate-700">
                                    #{idx + 1}
                                  </td>
                                  <td className="px-4 py-3">
                                    <Link
                                      href={tenantHref(schoolSlug, `/students/${row.studentId}`)}
                                      className="font-bold text-slate-900 hover:text-blue-700"
                                    >
                                      {row.studentName}
                                    </Link>
                                    <div className="text-[11px] text-slate-500">
                                      {row.className} • Roll {row.roll || '—'}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex flex-wrap gap-1.5">
                                      {row.subjects.map((sub) => (
                                        <span
                                          key={sub.id}
                                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px]"
                                        >
                                          <span className="font-semibold text-slate-700">
                                            {sub.subject}:
                                          </span>{' '}
                                          <span className="font-mono-num font-bold text-slate-900">
                                            {sub.marksObtained}/{sub.fullMarks}
                                          </span>{' '}
                                          <span
                                            className={`font-bold ${
                                              sub.grade === 'F'
                                                ? 'text-rose-700'
                                                : 'text-emerald-700'
                                            }`}
                                          >
                                            ({sub.grade})
                                          </span>
                                        </span>
                                      ))}
                                    </div>
                                  </td>
                                  <td className="px-4 py-3 font-mono-num font-extrabold text-slate-900">
                                    {row.totalObtained}/{row.totalFull}
                                  </td>
                                  <td className="px-4 py-3 font-mono-num font-bold text-blue-700">
                                    {avgGpa.toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                        row.hasFail
                                          ? 'bg-rose-50 text-rose-700'
                                          : 'bg-emerald-50 text-emerald-700'
                                      }`}
                                    >
                                      {row.hasFail ? 'Failed' : 'Passed'}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <Link
                                      href={tenantHref(schoolSlug, `/students/${row.studentId}`)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                                    >
                                      <FileText className="h-3 w-3" />
                                      <span>Report Card</span>
                                    </Link>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredResults.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between rounded-xl border border-slate-100 px-4 py-2.5 text-xs"
                          >
                            <div>
                              <div className="font-bold text-slate-900">{r.studentName}</div>
                              <div className="text-slate-500">
                                {r.className} • Roll {r.roll || '—'} • {r.subject}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono-num font-bold text-slate-800">
                                {r.marksObtained}/{r.fullMarks}
                              </span>
                              <span
                                className={`rounded-md px-2 py-0.5 font-bold ${
                                  r.grade === 'F'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {r.grade}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (r.classId) setSheetClassId(r.classId);
                                  if (r.subjectId) setSheetSubjectId(r.subjectId);
                                  setActiveTab('marks');
                                }}
                                className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Edit in Sheet
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMark(r.id)}
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                title="Delete mark"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Create Exam Modal */}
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
                  placeholder="Exam Title (e.g. Half Yearly Examination 2026) *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  required
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  placeholder="Term (e.g. Half Yearly, Annual)"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                {classes.length > 0 && (
                  <select
                    value={examClassId}
                    onChange={(e) => setExamClassId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Primary Class: {c.name}
                      </option>
                    ))}
                  </select>
                )}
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

        {/* Add Routine Entry Modal (Subject-linked) */}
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
                <select
                  value={schSubjectId}
                  onChange={(e) => setSchSubjectId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                >
                  {schClassSubjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} (Full: {sub.maxMarks}, Pass: {sub.passMarks})
                    </option>
                  ))}
                  <option value="custom">Custom / Other Subject...</option>
                </select>
                {schSubjectId === 'custom' && (
                  <input
                    required
                    value={schCustomSubject}
                    onChange={(e) => setSchCustomSubject(e.target.value)}
                    placeholder="Enter custom subject name *"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                )}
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

        {/* Auto-Schedule Class Subjects Modal */}
        {autoRoutineModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Auto-Schedule Class Subjects
                </h2>
                <button onClick={() => setAutoRoutineModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mb-3 text-xs text-slate-500">
                Automatically generates consecutive daily exam dates for every configured subject in the selected class.
              </p>
              <form onSubmit={handleAutoSchedule} className="space-y-3">
                <select
                  required
                  value={autoClassId}
                  onChange={(e) => setAutoClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({subjects.filter((s) => s.classId === c.id).length} subjects)
                    </option>
                  ))}
                </select>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Starting Exam Date
                  </label>
                  <input
                    type="date"
                    required
                    value={autoStartDate}
                    onChange={(e) => setAutoStartDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={autoStartTime}
                    onChange={(e) => setAutoStartTime(e.target.value)}
                    placeholder="Start Time"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    value={autoEndTime}
                    onChange={(e) => setAutoEndTime(e.target.value)}
                    placeholder="End Time"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <input
                  value={autoRoom}
                  onChange={(e) => setAutoRoom(e.target.value)}
                  placeholder="Room / Hall"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  className="w-full rounded-xl bg-blue-700 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
                >
                  Generate Routine Entries
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
