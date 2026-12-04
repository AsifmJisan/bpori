'use client';

import { useParams } from 'next/navigation';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, CheckCircle2, Save } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { getLocalTodayIso, tenantApiFetch, tenantHref } from '@/lib/tenant/api';

interface ClassItem {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

interface AttendanceStudent {
  id: string;
  studentCode: string;
  name: string;
  roll: string;
  sectionName: string | null;
  attendanceStatus: 'present' | 'absent' | 'late' | 'leave' | 'unmarked';
}

export default function AttendancePage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('all');
  const [date, setDate] = useState(getLocalTodayIso);
  const [records, setRecords] = useState<AttendanceStudent[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState('');

  const loadAttendance = useCallback(
    (cId = classId, sId = sectionId, d = date) => {
      if (!schoolSlug || !cId) return;
      setError('');
      const params = new URLSearchParams({ classId: cId, date: d });
      if (sId !== 'all') params.set('sectionId', sId);
      tenantApiFetch<{ records: AttendanceStudent[] }>(
        schoolSlug,
        `/academics/attendance?${params.toString()}`
      )
        .then((res) => setRecords(res.records))
        .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load attendance.'));
    },
    [schoolSlug, classId, sectionId, date]
  );

  useEffect(() => {
    if (!schoolSlug) return;
    tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes')
      .then((res) => {
        setClasses(res.classes);
        const def = res.classes[0];
        if (def) {
          const cId = String(def.id);
          setClassId(cId);
          loadAttendance(cId, 'all', date);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load classes.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolSlug]);

  function setStatus(studentId: string, status: 'present' | 'absent' | 'late' | 'leave') {
    setRecords((prev) =>
      prev.map((r) => (r.id === studentId ? { ...r, attendanceStatus: status } : r))
    );
  }

  function markAllPresent() {
    setRecords((prev) => prev.map((r) => ({ ...r, attendanceStatus: 'present' })));
  }

  async function saveAttendance() {
    setSaving(true);
    setSavedToast(false);
    setError('');
    try {
      const normalized = records.map((r) => ({
        studentId: r.id,
        status: (r.attendanceStatus === 'unmarked' ? 'present' : r.attendanceStatus) as
          | 'present'
          | 'absent'
          | 'late'
          | 'leave',
      }));
      await tenantApiFetch(schoolSlug, '/academics/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          classId: classId,
          sectionId: sectionId !== 'all' ? sectionId : null,
          date,
          entries: normalized,
        }),
      });
      setRecords((prev) =>
        prev.map((r) =>
          r.attendanceStatus === 'unmarked' ? { ...r, attendanceStatus: 'present' } : r
        )
      );
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  }

  const activeClass = classes.find((c) => String(c.id) === classId);
  const presentCount = records.filter((r) => r.attendanceStatus === 'present').length;
  const absentCount = records.filter((r) => r.attendanceStatus === 'absent').length;
  const lateCount = records.filter((r) => r.attendanceStatus === 'late').length;
  const leaveCount = records.filter((r) => r.attendanceStatus === 'leave').length;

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
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Daily Attendance
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Tap Present, Late, or Absent to record attendance
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={markAllPresent}
              disabled={records.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Mark All Present</span>
            </button>
            <button
              onClick={saveAttendance}
              disabled={saving || records.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Attendance'}</span>
            </button>
          </div>
        </div>

        {savedToast && (
          <div className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-2xs">
            Attendance saved for {date} ({records.length} students).
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
          <select
            value={classId}
            onChange={(e) => {
              setClassId(e.target.value);
              setSectionId('all');
              loadAttendance(e.target.value, 'all', date);
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
          >
            {classes.length === 0 ? (
              <option value="">No classes configured</option>
            ) : (
              classes.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))
            )}
          </select>

          <select
            value={sectionId}
            onChange={(e) => {
              setSectionId(e.target.value);
              loadAttendance(classId, e.target.value, date);
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
          >
            <option value="all">All Sections</option>
            {(activeClass?.sections ?? []).map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              loadAttendance(classId, sectionId, e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm"
          />

          <div className="flex items-center justify-around rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold">
            <span className="text-emerald-700">P: {presentCount}</span>
            <span className="text-amber-700">L: {lateCount}</span>
            <span className="text-rose-700">A: {absentCount}</span>
            <span className="text-blue-700">Lv: {leaveCount}</span>
          </div>
        </div>

        <div className="space-y-2.5">
          {classes.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              <CalendarCheck className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p className="font-semibold text-slate-700">No classes configured yet</p>
              <Link
                href={tenantHref(schoolSlug, '/settings')}
                className="mt-3 inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
              >
                Go to Academic Settings
              </Link>
            </div>
          ) : records.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
              <CalendarCheck className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              No students enrolled in this class/section yet.
            </div>
          ) : (
            records.map((r) => (
              <div
                key={r.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:flex-row sm:items-center"
              >
                <div>
                  <div className="text-sm font-bold text-slate-900">{r.name}</div>
                  <div className="text-xs text-slate-500">
                    ID: <span className="font-mono-num font-semibold">{r.studentCode}</span> • Roll:{' '}
                    {r.roll || '—'} • {r.sectionName ?? 'Main'}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2 sm:w-80">
                  {(
                    [
                      { id: 'present', label: 'Present', active: 'bg-emerald-700 text-white' },
                      { id: 'late', label: 'Late', active: 'bg-amber-600 text-white' },
                      { id: 'absent', label: 'Absent', active: 'bg-rose-700 text-white' },
                      { id: 'leave', label: 'Leave', active: 'bg-blue-700 text-white' },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setStatus(r.id, btn.id)}
                      className={`rounded-xl py-2 text-xs font-bold transition ${
                        r.attendanceStatus === btn.id
                          ? btn.active
                          : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
