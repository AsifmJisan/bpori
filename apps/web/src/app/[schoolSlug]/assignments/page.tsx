'use client';

import { useParams } from 'next/navigation';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ClipboardList, Plus, Trash2, Calendar, X } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { tenantApiFetch, tenantHref } from '@/lib/tenant/api';

interface AssignmentItem {
  id: string;
  title: string;
  className: string;
  subject: string;
  teacherName: string;
  dueDate: string;
  description: string;
}

interface ClassItem {
  id: string;
  name: string;
}

export default function AssignmentsPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const [list, setList] = useState<AssignmentItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState('');
  const [subject, setSubject] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    if (!schoolSlug) return;
    setError('');
    try {
      const res = await tenantApiFetch<{ assignments: AssignmentItem[] }>(
        schoolSlug,
        '/academics/assignments'
      );
      setList(res.assignments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assignments.');
    }
  }, [schoolSlug]);

  useEffect(() => {
    if (!schoolSlug) return;
    loadAll();
    tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes')
      .then((res) => {
        setClasses(res.classes);
        if (res.classes[0]) setClassId((prev) => prev || String(res.classes[0].id));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load classes.'));
  }, [schoolSlug, loadAll]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!classId) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/academics/assignments', {
        method: 'POST',
        body: JSON.stringify({
          title,
          classId: classId,
          subject,
          teacherName,
          dueDate,
          description,
        }),
      });
      setModalOpen(false);
      setTitle('');
      setSubject('');
      setTeacherName('');
      setDescription('');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish assignment.');
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Delete this assignment?')) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/assignments/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete assignment.');
    }
  }

  return (
    <AppShell>
      <div className="space-y-5">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Assignments</h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Class homework, worksheets, and submission deadlines
            </p>
          </div>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            <span>New Assignment</span>
          </button>
        </div>

        {list.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <ClipboardList className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No assignments published yet</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {list.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                      {item.className}
                    </span>
                    <button
                      onClick={() => handleDelete(item.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-0.5 text-xs font-semibold text-blue-700">
                    {item.subject} • {item.teacherName}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">{item.description}</p>
                </div>
                <div className="mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-600">
                  <Calendar className="h-3.5 w-3.5" />
                  <span>Due: {item.dueDate}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5 text-slate-800" />
                  <h2 className="text-base font-bold text-slate-900">Publish Assignment</h2>
                </div>
                <button onClick={() => setModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {classes.length === 0 ? (
                <div className="space-y-3 py-4 text-center">
                  <p className="text-xs text-slate-600">
                    Configure classes in Academic Settings before publishing assignments.
                  </p>
                  <Link
                    href={tenantHref(schoolSlug, '/settings')}
                    className="inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
                  >
                    Go to Academic Settings
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleCreate} className="space-y-3">
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Assignment Title *"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={classId}
                      onChange={(e) => setClassId(e.target.value)}
                      className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Subject *"
                      className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      value={teacherName}
                      onChange={(e) => setTeacherName(e.target.value)}
                      placeholder="Teacher Name *"
                      className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                    />
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Instructions..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    Create Assignment
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
