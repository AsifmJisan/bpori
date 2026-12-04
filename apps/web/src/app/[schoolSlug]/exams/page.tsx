'use client';

import { useParams } from 'next/navigation';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText, Calendar, Award, IdCard, Plus, X } from 'lucide-react';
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

export default function ExamsPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const today = new Date().toISOString().slice(0, 10);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [term, setTerm] = useState('Final Term');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  function loadExams() {
    tenantApiFetch<{ exams: ExamItem[]; schedules: ScheduleItem[] }>(schoolSlug, '/academics/exams').then((res) => {
      setExams(res.exams);
      setSchedules(res.schedules);
      if (!selectedExamId && res.exams[0]) {
        setSelectedExamId(res.exams[0].id);
      }
    });
  }

  useEffect(() => {
    loadExams();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedExamId) return;
    tenantApiFetch<{ results: ResultItem[] }>(schoolSlug, `/academics/exams/${selectedExamId}/results`).then((res) =>
      setResults(res.results)
    );
  }, [selectedExamId]);

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    await tenantApiFetch(schoolSlug, '/academics/exams', {
      method: 'POST',
      body: JSON.stringify({ title, term, startDate, endDate }),
    });
    setModalOpen(false);
    setTitle('');
    loadExams();
  }

  const activeSchedules = schedules.filter((s) => s.examId === selectedExamId);

  return (
    <AppShell>
      <div className="space-y-6">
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
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                      {ex.status}
                    </span>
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
                <div className="mb-3 flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-slate-700" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Exam Routine &amp; Hall Schedule
                  </h2>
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
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-900">{sc.subject}</div>
                          <div className="text-slate-500">
                            {sc.className} • {sc.room}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono-num font-bold text-blue-700">
                            {sc.examDate}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {sc.startTime} - {sc.endTime}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Award className="h-4 w-4 text-emerald-700" />
                  <h2 className="text-sm font-bold text-slate-900">Published Results</h2>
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
      </div>
    </AppShell>
  );
}
