'use client';

import { useParams } from 'next/navigation';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  CreditCard,
  Printer,
  CheckSquare,
  Square,
  ArrowLeft,
  Search,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import {
  ReceiptCompact,
  ReceiptSingularSheet,
  type PrintableReceipt,
  type PrintableSchool,
} from '@/components/tenant/PrintableDocuments';
import { useTenant } from '@/lib/tenant/context';
import { tenantApiFetch, formatBDT, formatDateShort, tenantHref } from '@/lib/tenant/api';

interface PaymentRow extends PrintableReceipt {
  id: string;
  studentId: string;
}

export default function TransactionsPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const { school: tenantSchool } = useTenant();
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | 'cash' | 'bkash' | 'nagad' | 'bank'>('all');
  const [previewMode, setPreviewMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const school: PrintableSchool | null = tenantSchool
    ? {
        schoolName: tenantSchool.schoolName,
        address: tenantSchool.address,
        phone: tenantSchool.phone,
        website: tenantSchool.website,
        establishedYear: tenantSchool.establishedYear,
      }
    : null;

  useEffect(() => {
    if (!schoolSlug) return;
    setLoading(true);
    setError('');
    tenantApiFetch<{ payments: PaymentRow[] }>(schoolSlug, '/finance/payments')
      .then((payRes) => {
        setPayments(payRes.payments);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to load payment transactions.')
      )
      .finally(() => setLoading(false));
  }, [schoolSlug]);

  const filteredPayments = payments.filter((p) => {
    if (methodFilter !== 'all' && p.method.toLowerCase() !== methodFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.receiptNo.toLowerCase().includes(q) ||
      p.studentName.toLowerCase().includes(q) ||
      p.studentCode.toLowerCase().includes(q) ||
      p.className.toLowerCase().includes(q)
    );
  });

  const filteredTotal = filteredPayments.reduce((sum, p) => sum + Number(p.amount), 0);

  function toggleOne(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAll() {
    const visibleIds = filteredPayments.map((p) => p.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  const selectedReceipts = payments.filter((p) => selectedIds.includes(p.id));

  if (previewMode && selectedReceipts.length > 0) {
    const isSingular = selectedReceipts.length === 1;

    return (
      <AppShell>
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => setPreviewMode(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
              <span className="text-xs font-medium text-slate-600">
                {selectedReceipts.length} Receipt{selectedReceipts.length > 1 ? 's' : ''}
              </span>
            </div>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-slate-800"
            >
              <Printer className="h-4 w-4" />
              <span>Print</span>
            </button>
          </div>

          {isSingular ? (
            <ReceiptSingularSheet receipt={selectedReceipts[0]!} school={school} />
          ) : (
            <div className="a4-bulk-grid mx-auto w-full max-w-[210mm] rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:max-w-none">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 print:grid-cols-2 print:gap-2">
                {selectedReceipts.map((r) => (
                  <ReceiptCompact key={r.id} receipt={r} school={school} />
                ))}
              </div>
            </div>
          )}
        </div>
      </AppShell>
    );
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
              Transactions Ledger
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Complete history of fee receipts and collections
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {filteredPayments.length > 0 && (
              <button
                onClick={toggleAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <CheckSquare className="h-4 w-4" />
                <span>
                  {filteredPayments.every((p) => selectedIds.includes(p.id))
                    ? 'Unselect All'
                    : 'Select All'}
                </span>
              </button>
            )}
            {selectedIds.length > 0 && (
              <button
                onClick={() => setPreviewMode(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-slate-800"
              >
                <Printer className="h-4 w-4" />
                <span>
                  {selectedIds.length === 1
                    ? 'Print (1)'
                    : `Bulk Print (${selectedIds.length})`}
                </span>
              </button>
            )}
            <Link
              href={tenantHref(schoolSlug, '/payments')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-emerald-800"
            >
              <CreditCard className="h-4 w-4" />
              <span>New Payment</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative sm:w-64">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search receipt, student, ID..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-700 focus:bg-white"
              />
            </div>
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as typeof methodFilter)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
            >
              <option value="all">All Methods</option>
              <option value="cash">Cash</option>
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="bank">Bank</option>
            </select>
          </div>
          <div className="text-xs font-semibold text-slate-600">
            Showing {filteredPayments.length} receipt(s) • Total:{' '}
            <span className="font-mono-num font-extrabold text-emerald-700">
              {formatBDT(filteredTotal)}
            </span>
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl bg-white p-10 text-center text-sm text-slate-400">
            Loading transactions...
          </div>
        ) : filteredPayments.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <ArrowLeftRight className="mx-auto mb-2 h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-600">No transactions match</p>
            <Link
              href={tenantHref(schoolSlug, '/payments')}
              className="mt-3 inline-block rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              Collect Payment
            </Link>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2.5 md:hidden">
              {filteredPayments.map((p) => {
                const checked = selectedIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    onClick={() => toggleOne(p.id)}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-4 ${
                      checked ? 'border-blue-300 bg-blue-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {checked ? (
                        <CheckSquare className="h-4 w-4 shrink-0 text-blue-700" />
                      ) : (
                        <Square className="h-4 w-4 shrink-0 text-slate-300" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-slate-900">
                          {p.studentName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {p.receiptNo} • {p.className} • {p.method.toUpperCase()}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatDateShort(p.paidAt)}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num text-sm font-extrabold text-emerald-700">
                        {formatBDT(p.amount)}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedIds([p.id]);
                          setPreviewMode(true);
                        }}
                        className="mt-1 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700"
                      >
                        Print
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs font-bold uppercase text-slate-500">
                  <tr>
                    <th className="w-10 px-4 py-3">Pick</th>
                    <th className="px-4 py-3">Receipt No</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Print</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPayments.map((p) => {
                    const checked = selectedIds.includes(p.id);
                    return (
                      <tr
                        key={p.id}
                        onClick={() => toggleOne(p.id)}
                        className="cursor-pointer hover:bg-slate-50"
                      >
                        <td className="px-4 py-3">
                          {checked ? (
                            <CheckSquare className="h-4 w-4 text-blue-700" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-300" />
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono-num text-xs font-bold text-blue-700">
                          {p.receiptNo}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {p.studentName}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{p.className}</td>
                        <td className="px-4 py-3 text-xs font-bold uppercase text-slate-600">
                          {p.method}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatDateShort(p.paidAt)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-bold text-emerald-700">
                          {formatBDT(p.amount)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedIds([p.id]);
                              setPreviewMode(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <Printer className="h-3.5 w-3.5" />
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
    </AppShell>
  );
}
