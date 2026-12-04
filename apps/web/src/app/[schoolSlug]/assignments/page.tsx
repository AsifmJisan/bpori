'use client';

import { useParams } from 'next/navigation';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ClipboardList, Plus, Trash2, Calendar, X, Pencil, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { getLocalTodayIso, tenantApiFetch, tenantHref } from '@/lib/tenant/api';

interface AssignmentItem {
  id: string;
  title: string;
  classId: string;
  className: string;
  subject: string;
  teacherName: string;
  dueDate: string;
  description: string;
  status: 'active' | 'closed';
}

interface ClassItem {
  id: string;
  name: string;
}

interface TeacherOption {
  id: string;
  name: string;
}

export default function AssignmentsPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const [list, setList] = useState<AssignmentItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [filterClassId, setFilterClassId] = useState('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'closed'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [classId, setClassId] = useState('');
  const [subject, setSubject] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [dueDate, setDueDate] = useState(getLocalTodayIso);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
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
    Promise.all([
      tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes'),
      tenantApiFetch<{ teachers: TeacherOption[] }>(schoolSlug, '/academics/teachers').catch(() => ({
        teachers: [],
      })),
    ])
      .then(([clsRes, tchRes]) => {
        setClasses(clsRes.classes);
        setTeachers(tchRes.teachers);
        if (clsRes.classes[0]) setClassId((prev) => prev || String(clsRes.classes[0].id));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load classes.'));
  }, [schoolSlug, loadAll]);

  function openCreateModal() {
    setEditingId(null);
    setTitle('');
    setSubject('');
    setTeacherName('');
    setDueDate(getLocalTodayIso());
    setDescription('');
    if (classes[0]) setClassId(String(classes[0].id));
    setModalOpen(true);
  }

  function openEditModal(item: AssignmentItem) {
    setEditingId(item.id);
    setTitle(item.title);
    setClassId(String(item.classId));
    setSubject(item.subject);
    setTeacherName(item.teacherName);
    setDueDate(item.dueDate);
    setDescription(item.description);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!classId) return;
    setSaving(true);
    setError('');
    try {
      const payload = {
        title,
        classId,
        subject,
        teacherName,
        dueDate,
        description,
      };
      if (editingId) {
        await tenantApiFetch(schoolSlug, `/academics/assignments/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await tenantApiFetch(schoolSlug, '/academics/assignments', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      setEditingId(null);
      setTitle('');
      setSubject('');
      setTeacherName('');
      setDescription('');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save assignment.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(item: AssignmentItem) {
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/assignments/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: item.status === 'active' ? 'closed' : 'active' }),
      });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update assignment status.');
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

  const filteredList = list.filter((item) => {
    if (filterClassId !== 'all' && String(item.classId) !== filterClassId) return false;
    if (filterStatus !== 'all' && item.status !== filterStatus) return false;
    return true;
  });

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
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            <span>New Assignment</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5">
          <select
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="all">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
          <div className="flex gap-1.5">
            {(['all', 'active', 'closed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition ${
                  filterStatus === st
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {filteredList.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <ClipboardList className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No assignments found</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredList.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                        {item.className}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          item.status === 'closed'
                            ? 'bg-slate-200 text-slate-600'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {item.status || 'active'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        title="Edit assignment"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                        title="Delete assignment"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-0.5 text-xs font-semibold text-blue-700">
                    {item.subject} • {item.teacherName}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">{item.description}</p>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Due: {item.dueDate}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleStatus(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    <span>{item.status === 'closed' ? 'Reopen' : 'Mark Closed'}</span>
                  </button>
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
                  <h2 className="text-base font-bold text-slate-900">
                    {editingId ? 'Edit Assignment' : 'Publish Assignment'}
                  </h2>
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
                <form onSubmit={handleSubmit} className="space-y-3">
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
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      list="assignment-teacher-options"
                      value={teacherName}
                      onChange={(e) => setTeacherName(e.target.value)}
                      placeholder="Teacher Name *"
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                    />
                    <datalist id="assignment-teacher-options">
                      {teachers.map((t) => (
                        <option key={t.id} value={t.name} />
                      ))}
                    </datalist>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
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
                    disabled={saving}
                    className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Assignment'}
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
