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
  CalendarPlus,
  FilePlus2,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { getLocalTodayIso, tenantApiFetch, formatBDT, tenantHref } from '@/lib/tenant/api';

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

interface ClassOption {
  id: string;
  name: string;
  monthlyFee: string;
}

interface InvoiceRow {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  roll: string;
  className: string;
  title: string;
  category: string;
  billingMonth: string;
  amount: string;
  paidAmount: string;
  status: string;
  dueDate: string;
}

function FinanceContent() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const searchParams = useSearchParams();
  const initialAction = searchParams.get('action');
  const initialTab = searchParams.get('tab') === 'invoices' ? 'invoices' : 'dues';

  const [tab, setTab] = useState<'dues' | 'invoices'>(initialTab);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [dues, setDues] = useState<DueRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid'>('all');
  const [search, setSearch] = useState('');
  const [prevDueModal, setPrevDueModal] = useState(initialAction === 'previous-due');
  const [monthlyModal, setMonthlyModal] = useState(false);
  const [customModal, setCustomModal] = useState(false);

  const [allStudents, setAllStudents] = useState<StudentOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [prevStudentId, setPrevStudentId] = useState('');
  const [prevAmount, setPrevAmount] = useState('');
  const [prevTitle, setPrevTitle] = useState('Previous Arrears / Due');

  const [billingMonth, setBillingMonth] = useState(() => getLocalTodayIso().slice(0, 7));
  const [monthlyClassId, setMonthlyClassId] = useState('all');
  const [monthlyDueDate, setMonthlyDueDate] = useState('');

  const [invTargetType, setInvTargetType] = useState<'student' | 'class'>('student');
  const [invStudentId, setInvStudentId] = useState('');
  const [invClassId, setInvClassId] = useState('');
  const [invCategory, setInvCategory] = useState<'tuition' | 'exam' | 'admission' | 'other'>('exam');
  const [invTitle, setInvTitle] = useState('');
  const [invAmount, setInvAmount] = useState('');
  const [invDueDate, setInvDueDate] = useState('');

  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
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

    const invParams = new URLSearchParams();
    if (search.trim()) invParams.set('search', search.trim());
    if (invoiceStatusFilter !== 'all') invParams.set('status', invoiceStatusFilter);
    tenantApiFetch<{ invoices: InvoiceRow[] }>(schoolSlug, `/finance/invoices?${invParams.toString()}`)
      .then((res) => setInvoices(res.invoices))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load invoices.'));
  }, [schoolSlug, search, invoiceStatusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!schoolSlug) return;
    if ((prevDueModal || customModal) && allStudents.length === 0) {
      tenantApiFetch<{ students: StudentOption[] }>(schoolSlug, '/students')
        .then((res) => {
          setAllStudents(res.students);
          if (res.students[0]) {
            setPrevStudentId((p) => p || String(res.students[0].id));
            setInvStudentId((p) => p || String(res.students[0].id));
          }
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load students.'));
    }
    if ((monthlyModal || customModal) && classes.length === 0) {
      tenantApiFetch<{ classes: ClassOption[] }>(schoolSlug, '/academics/classes')
        .then((res) => {
          setClasses(res.classes);
          if (res.classes[0]) setInvClassId((p) => p || String(res.classes[0].id));
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load classes.'));
    }
  }, [schoolSlug, prevDueModal, monthlyModal, customModal, allStudents.length, classes.length]);

  async function handleGenerateMonthly(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setToast('');
    try {
      const res = await tenantApiFetch<{ createdCount: number; skippedCount: number }>(
        schoolSlug,
        '/finance/invoices/generate-monthly',
        {
          method: 'POST',
          body: JSON.stringify({
            billingMonth,
            classId: monthlyClassId,
            dueDate: monthlyDueDate || undefined,
          }),
        }
      );
      setMonthlyModal(false);
      setToast(
        `Generated ${res.createdCount} tuition invoice(s) for ${billingMonth}${
          res.skippedCount > 0 ? ` (${res.skippedCount} skipped — already billed or zero fee)` : ''
        }.`
      );
      setTimeout(() => setToast(''), 5000);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate monthly fees.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateCustomInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!(Number(invAmount) > 0)) {
      setError('Invoice amount must be greater than 0.');
      return;
    }
    setSaving(true);
    setError('');
    setToast('');
    try {
      const res = await tenantApiFetch<{ createdCount: number }>(schoolSlug, '/finance/invoices', {
        method: 'POST',
        body: JSON.stringify({
          studentId: invTargetType === 'student' ? invStudentId : undefined,
          classId: invTargetType === 'class' ? invClassId : undefined,
          category: invCategory,
          title: invTitle.trim(),
          amount: Number(invAmount),
          dueDate: invDueDate || undefined,
        }),
      });
      setCustomModal(false);
      setInvTitle('');
      setInvAmount('');
      setToast(`Created ${res.createdCount ?? 1} fee invoice(s).`);
      setTimeout(() => setToast(''), 4000);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invoice.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteInvoice(id: string) {
    if (!window.confirm('Delete this unpaid fee invoice?')) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/finance/invoices/${id}`, { method: 'DELETE' });
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete invoice.');
    }
  }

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
      {toast && (
        <div className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-2xs">
          {toast}
        </div>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            Finance &amp; Due List
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Real-time fee collection, monthly billing, pending dues, and arrears management
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setMonthlyModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <CalendarPlus className="h-4 w-4" />
            <span>Generate Monthly Fees</span>
          </button>
          <button
            onClick={() => setCustomModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <FilePlus2 className="h-4 w-4 text-blue-700" />
            <span>Create Invoice</span>
          </button>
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
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('dues')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                tab === 'dues'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Pending Dues ({dues.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('invoices')}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                tab === 'invoices'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Fee Invoices ({invoices.length})
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'invoices' && (
              <select
                value={invoiceStatusFilter}
                onChange={(e) => setInvoiceStatusFilter(e.target.value as typeof invoiceStatusFilter)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Statuses</option>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Partial</option>
                <option value="paid">Paid</option>
              </select>
            )}
            <div className="relative sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student name, ID, title..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-700 focus:bg-white"
              />
            </div>
          </div>
        </div>

        {tab === 'dues' ? (
          dues.length === 0 ? (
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
          )
        ) : invoices.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            No fee invoices found. Use &ldquo;Generate Monthly Fees&rdquo; or &ldquo;Create Invoice&rdquo; above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Invoice</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="text-xs font-bold text-slate-900">{inv.studentName}</div>
                      <div className="text-[11px] text-slate-500">
                        {inv.studentCode} • {inv.className}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-slate-800">{inv.title}</div>
                      <div className="text-[11px] uppercase text-slate-400">
                        {inv.category.replace('_', ' ')}
                        {inv.billingMonth ? ` • ${inv.billingMonth}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono-num text-xs font-bold text-slate-900">
                      {formatBDT(inv.amount)}
                    </td>
                    <td className="px-4 py-3 font-mono-num text-xs font-semibold text-emerald-700">
                      {formatBDT(inv.paidAmount)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          inv.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : inv.status === 'partial'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {inv.status !== 'paid' && (
                          <Link
                            href={tenantHref(schoolSlug, `/payments?studentId=${inv.studentId}`)}
                            className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800"
                          >
                            Pay
                          </Link>
                        )}
                        {Number(inv.paidAmount) === 0 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteInvoice(inv.id)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                            title="Delete unpaid invoice"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {monthlyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Generate Monthly Tuition Fees</h2>
              <button onClick={() => setMonthlyModal(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleGenerateMonthly} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Billing Month *
                </label>
                <input
                  required
                  type="month"
                  value={billingMonth}
                  onChange={(e) => setBillingMonth(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Target Class
                </label>
                <select
                  value={monthlyClassId}
                  onChange={(e) => setMonthlyClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                >
                  <option value="all">All Classes (uses each class&apos;s monthly fee)</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({formatBDT(c.monthlyFee)}/mo)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Due Date (Optional)
                </label>
                <input
                  type="date"
                  value={monthlyDueDate}
                  onChange={(e) => setMonthlyDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? 'Generating...' : 'Generate Tuition Invoices'}
              </button>
            </form>
          </div>
        </div>
      )}

      {customModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Create Fee Invoice</h2>
              <button onClick={() => setCustomModal(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCustomInvoice} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(['student', 'class'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setInvTargetType(t)}
                    className={`rounded-xl py-2 text-xs font-bold transition ${
                      invTargetType === t
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {t === 'student' ? 'Single Student' : 'Whole Class'}
                  </button>
                ))}
              </div>
              {invTargetType === 'student' ? (
                <select
                  required
                  value={invStudentId}
                  onChange={(e) => setInvStudentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                >
                  {allStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.studentCode} — {s.name} ({s.className})
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  required
                  value={invClassId}
                  onChange={(e) => setInvClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                >
                  <option value="all">All Active Students</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={invCategory}
                  onChange={(e) => setInvCategory(e.target.value as typeof invCategory)}
                  className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                >
                  <option value="exam">Exam Fee</option>
                  <option value="tuition">Tuition Fee</option>
                  <option value="admission">Admission Fee</option>
                  <option value="other">Other Fee</option>
                </select>
                <input
                  required
                  type="number"
                  min="1"
                  step="0.01"
                  value={invAmount}
                  onChange={(e) => setInvAmount(e.target.value)}
                  placeholder="Amount (৳) *"
                  className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
              </div>
              <input
                required
                value={invTitle}
                onChange={(e) => setInvTitle(e.target.value)}
                placeholder="Fee Title (e.g. Final Term Exam Fee) *"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
              <input
                type="date"
                value={invDueDate}
                onChange={(e) => setInvDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {saving ? 'Creating...' : 'Create Fee Invoice'}
              </button>
            </form>
          </div>
        </div>
      )}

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
