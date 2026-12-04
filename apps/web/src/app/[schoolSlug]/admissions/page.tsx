'use client';

import { useParams } from 'next/navigation';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { UserPlus, CheckCircle2, Clock, XCircle, GraduationCap, X } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { tenantApiFetch, formatDateShort, tenantHref } from '@/lib/tenant/api';

interface AdmissionItem {
  id: string;
  applicantName: string;
  applyingClassId: string;
  className: string;
  preferredSection: string;
  guardianName: string;
  guardianPhone: string;
  previousSchool: string;
  gender: string;
  status: 'pending' | 'approved' | 'enrolled' | 'rejected';
  createdAt: string;
}

interface ClassItem {
  id: string;
  name: string;
}

export default function AdmissionsPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const [list, setList] = useState<AdmissionItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  const [applicantName, setApplicantName] = useState('');
  const [applyingClassId, setApplyingClassId] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [previousSchool, setPreviousSchool] = useState('');
  const [gender, setGender] = useState('Male');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    if (!schoolSlug) return;
    setError('');
    try {
      const res = await tenantApiFetch<{ admissions: AdmissionItem[] }>(
        schoolSlug,
        '/academics/admissions'
      );
      setList(res.admissions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admissions.');
    }
  }, [schoolSlug]);

  useEffect(() => {
    if (!schoolSlug) return;
    loadAll();
    tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes')
      .then((res) => {
        setClasses(res.classes);
        if (res.classes[0]) setApplyingClassId((prev) => prev || String(res.classes[0].id));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load classes.'));
  }, [schoolSlug, loadAll]);

  async function updateStatus(id: string, status: string) {
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/admissions/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update admission status.');
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!applyingClassId) return;
    setSaving(true);
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/academics/admissions', {
        method: 'POST',
        body: JSON.stringify({
          applicantName,
          applyingClassId: applyingClassId,
          guardianName,
          guardianPhone,
          previousSchool,
          gender,
        }),
      });
      setModalOpen(false);
      setApplicantName('');
      setGuardianName('');
      setGuardianPhone('');
      setPreviousSchool('');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create admission application.');
    } finally {
      setSaving(false);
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
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Admission Management
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Review applications and enroll approved students
            </p>
          </div>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800"
          >
            <UserPlus className="h-4 w-4" />
            <span>New Application</span>
          </button>
        </div>

        {list.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <UserPlus className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No admission applications yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Applications submitted from the admin desk or public site appear here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {list.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{item.applicantName}</h3>
                    <p className="text-xs font-semibold text-blue-700">
                      Applying for {item.className} • {item.gender}
                    </p>
                    <div className="mt-2 space-y-0.5 text-xs text-slate-500">
                      <div>
                        Guardian: {item.guardianName} ({item.guardianPhone})
                      </div>
                      <div>Previous School: {item.previousSchool || 'N/A'}</div>
                      <div>Applied: {formatDateShort(item.createdAt)}</div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-bold uppercase ${
                      item.status === 'enrolled'
                        ? 'bg-emerald-50 text-emerald-700'
                        : item.status === 'approved'
                        ? 'bg-blue-50 text-blue-700'
                        : item.status === 'rejected'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {item.status === 'enrolled' && <GraduationCap className="h-3 w-3" />}
                    {item.status === 'approved' && <CheckCircle2 className="h-3 w-3" />}
                    {item.status === 'pending' && <Clock className="h-3 w-3" />}
                    {item.status === 'rejected' && <XCircle className="h-3 w-3" />}
                    {item.status}
                  </span>
                </div>

                {item.status !== 'enrolled' && (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    {item.status === 'pending' && (
                      <button
                        onClick={() => updateStatus(item.id, 'approved')}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        Approve
                      </button>
                    )}
                    <button
                      onClick={() => updateStatus(item.id, 'enrolled')}
                      className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      Enroll as Student
                    </button>
                    {item.status !== 'rejected' && (
                      <button
                        onClick={() => updateStatus(item.id, 'rejected')}
                        className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">New Admission Form</h2>
                <button onClick={() => setModalOpen(false)} className="rounded-lg p-1 text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {classes.length === 0 ? (
                <div className="space-y-3 py-4 text-center">
                  <p className="text-xs text-slate-600">
                    Configure classes in Academic Settings before adding admission applications.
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
                    value={applicantName}
                    onChange={(e) => setApplicantName(e.target.value)}
                    placeholder="Applicant Full Name *"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={applyingClassId}
                      onChange={(e) => setApplyingClassId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                    >
                      {classes.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </div>
                  <input
                    required
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Guardian Name *"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                  />
                  <input
                    required
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    placeholder="Guardian Phone *"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                  />
                  <input
                    value={previousSchool}
                    onChange={(e) => setPreviousSchool(e.target.value)}
                    placeholder="Previous School (optional)"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    {saving ? 'Submitting...' : 'Submit Application'}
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
