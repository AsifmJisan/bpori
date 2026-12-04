'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  Wallet,
  AlertCircle,
  Banknote,
  PlusCircle,
  Search,
  CreditCard,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { tenantApiFetch, formatBDT, tenantHref } from '@/lib/tenant/api';

interface FinanceSummary {
  totalDue: number;
  totalBilled: number;
  totalCollected: number;
  thisMonthPaid: number;
  totalExpense: number;
}

interface DueRow {
  studentId: string;
  studentCode: string;
  studentName: string;
  roll: string;
  className: string;
  sectionName: string | null;
  phone: string;
  dueAmount: string;
}

interface StudentOption {
  id: string;
  studentCode: string;
  name: string;
  className: string;
}

function FinanceContent() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const searchParams = useSearchParams();
  const initialAction = searchParams.get('action');

  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [dues, setDues] = useState<DueRow[]>([]);
  const [search, setSearch] = useState('');
  const [prevDueModal, setPrevDueModal] = useState(initialAction === 'previous-due');

  const [allStudents, setAllStudents] = useState<StudentOption[]>([]);
  const [prevStudentId, setPrevStudentId] = useState('');
  const [prevAmount, setPrevAmount] = useState('');
  const [prevTitle, setPrevTitle] = useState('Previous Arrears / Due');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(() => {
    if (!schoolSlug) return;
    setError('');
    tenantApiFetch<FinanceSummary>(schoolSlug, '/finance/summary')
      .then(setSummary)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load finance summary.'));
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    tenantApiFetch<{ dues: DueRow[] }>(schoolSlug, `/finance/dues?${params.toString()}`)
      .then((res) => setDues(res.dues))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dues ledger.'));
  }, [schoolSlug, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (schoolSlug && prevDueModal && allStudents.length === 0) {
      tenantApiFetch<{ students: StudentOption[] }>(schoolSlug, '/students')
        .then((res) => {
          setAllStudents(res.students);
          if (res.students[0]) setPrevStudentId(String(res.students[0].id));
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load students.'));
    }
  }, [schoolSlug, prevDueModal, allStudents.length]);

  async function handleAddPreviousDue(e: React.FormEvent) {
    e.preventDefault();
    if (!prevStudentId) return;
    if (!(Number(prevAmount) > 0)) {
      setError('Previous due amount must be greater than 0.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/finance/dues/previous', {
        method: 'POST',
        body: JSON.stringify({
          studentId: prevStudentId,
          amount: Number(prevAmount),
          title: prevTitle,
        }),
      });
      setPrevDueModal(false);
      setPrevAmount('');
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add previous due.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            Finance &amp; Due List
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Real-time fee collection, pending dues, and arrears management
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setPrevDueModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <PlusCircle className="h-4 w-4 text-slate-700" />
            <span>Add Previous Due</span>
          </button>
          <Link
            href={tenantHref(schoolSlug, '/payments')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-800"
          >
            <CreditCard className="h-4 w-4" />
            <span>Collect Payment</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Outstanding Due</span>
            <AlertCircle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-rose-700 font-mono-num">
            {summary ? formatBDT(summary.totalDue) : '—'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">This Month Collected</span>
            <Banknote className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-700 font-mono-num">
            {summary ? formatBDT(summary.thisMonthPaid) : '—'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Billed</span>
            <Wallet className="h-4 w-4 text-slate-700" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900 font-mono-num">
            {summary ? formatBDT(summary.totalBilled) : '—'}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            Students with Pending Dues ({dues.length})
          </h2>
          <div className="relative sm:w-72">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student name, ID, roll..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-700 focus:bg-white"
            />
          </div>
        </div>

        {dues.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No pending student dues found.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2.5 md:hidden">
              {dues.slice(0, 40).map((d) => (
                <div
                  key={d.studentId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-900">{d.studentName}</div>
                    <div className="text-[11px] text-slate-500">
                      {d.studentCode} • {d.className}
                    </div>
                    <div className="mt-1 font-mono-num text-xs font-extrabold text-rose-700">
                      Due: {formatBDT(d.dueAmount)}
                    </div>
                  </div>
                  <Link
                    href={tenantHref(schoolSlug, `/payments?studentId=${d.studentId}`)}
                    className="shrink-0 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white"
                  >
                    Pay
                  </Link>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student ID</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Class &amp; Section</th>
                    <th className="px-4 py-3">Due Amount</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dues.slice(0, 60).map((d) => (
                    <tr key={d.studentId} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono-num text-xs font-bold text-blue-700">
                        {d.studentCode}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{d.studentName}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {d.className} • {d.sectionName ?? 'Main'}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-xs font-extrabold text-rose-700">
                        {formatBDT(d.dueAmount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={tenantHref(schoolSlug, `/payments?studentId=${d.studentId}`)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                        >
                          Collect Fee
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {prevDueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Add Previous Due</h2>
              <button onClick={() => setPrevDueModal(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            {allStudents.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                Enroll students first before assigning fee invoices.
              </p>
            ) : (
              <form onSubmit={handleAddPreviousDue} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Select Student
                  </label>
                  <select
                    value={prevStudentId}
                    onChange={(e) => setPrevStudentId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  >
                    {allStudents.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.studentCode} — {s.name} ({s.className})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Fee Description
                  </label>
                  <input
                    required
                    value={prevTitle}
                    onChange={(e) => setPrevTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Amount (৳)
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    value={prevAmount}
                    onChange={(e) => setPrevAmount(e.target.value)}
                    placeholder="Enter amount"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  {saving ? 'Adding...' : 'Add Previous Due'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function FinancePage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Loading...</div>}>
        <FinanceContent />
      </Suspense>
    </AppShell>
  );
}
