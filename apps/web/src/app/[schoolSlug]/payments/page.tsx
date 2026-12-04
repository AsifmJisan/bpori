'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { CreditCard, CheckCircle2, Printer, Search, ArrowLeft } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import {
  ReceiptSingularSheet,
  type PrintableReceipt,
  type PrintableSchool,
} from '@/components/tenant/PrintableDocuments';
import { tenantApiFetch, formatBDT, formatDateShort } from '@/lib/tenant/api';

interface StudentOption {
  id: string;
  studentCode: string;
  name: string;
  roll: string;
  className: string;
  sectionName: string | null;
  totalDue: string;
}

interface StudentLedgerSummary {
  invoices: {
    id: string;
    title: string;
    amount: string;
    paidAmount: string;
    status: string;
  }[];
  payments: {
    id: string;
    receiptNo: string;
    amount: string;
    method: string;
    paidAt: string;
  }[];
}

function PaymentsContent() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const searchParams = useSearchParams();
  const initialStudentId = searchParams.get('studentId');

  const [students, setStudents] = useState<StudentOption[]>([]);
  const [filter, setFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialStudentId ?? '');
  const [studentLedger, setStudentLedger] = useState<StudentLedgerSummary | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'cash' | 'bkash' | 'nagad' | 'bank'>('cash');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<PrintableReceipt | null>(null);
  const [school, setSchool] = useState<PrintableSchool | null>(null);
  const [fullPreview, setFullPreview] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!schoolSlug) return;
    setError('');
    tenantApiFetch<{ students: StudentOption[] }>(schoolSlug, '/students')
      .then((res) => {
        setStudents(res.students);
        if (initialStudentId) {
          const match = res.students.find((s) => String(s.id) === initialStudentId);
          if (match) {
            setSelectedId(String(match.id));
            setAmount(Number(match.totalDue) > 0 ? String(Number(match.totalDue)) : '');
          }
        } else if (res.students[0]) {
          setSelectedId(String(res.students[0].id));
          setAmount(
            Number(res.students[0].totalDue) > 0 ? String(Number(res.students[0].totalDue)) : ''
          );
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load students.'));
  }, [schoolSlug, initialStudentId]);

  useEffect(() => {
    if (!schoolSlug || !selectedId) {
      setStudentLedger(null);
      return;
    }
    tenantApiFetch<StudentLedgerSummary>(schoolSlug, `/students/${selectedId}`)
      .then((res) => setStudentLedger({ invoices: res.invoices, payments: res.payments }))
      .catch(() => setStudentLedger(null));
  }, [schoolSlug, selectedId]);

  const filteredStudents = students.filter((s) => {
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.studentCode.toLowerCase().includes(q) ||
      s.className.toLowerCase().includes(q)
    );
  });

  const activeStudent = students.find((s) => String(s.id) === selectedId);

  async function handleCollect(e: React.FormEvent) {
    e.preventDefault();
    if (!activeStudent) return;
    if (!(Number(amount) > 0)) {
      setError('Payment amount must be greater than 0.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await tenantApiFetch<{
        payment: {
          receiptNo: string;
          amount: string;
          method: string;
          paidAt: string;
          collectedBy: string;
          notes: string;
        };
        school: PrintableSchool | null;
      }>(schoolSlug, '/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          studentId: activeStudent.id,
          amount: Number(amount),
          method,
          notes,
        }),
      });
      setSchool(res.school);
      setReceipt({
        receiptNo: res.payment.receiptNo,
        amount: res.payment.amount,
        method: res.payment.method,
        paidAt: res.payment.paidAt,
        collectedBy: res.payment.collectedBy,
        notes: res.payment.notes,
        studentName: activeStudent.name,
        studentCode: activeStudent.studentCode,
        roll: activeStudent.roll,
        className: activeStudent.className,
        sectionName: activeStudent.sectionName,
      });
      setFullPreview(true);
      const refreshed = await tenantApiFetch<{ students: StudentOption[] }>(schoolSlug, '/students');
      setStudents(refreshed.students);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSubmitting(false);
    }
  }

  if (fullPreview && receipt) {
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setFullPreview(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Collect Another Payment</span>
            </button>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Receipt Generated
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

        <ReceiptSingularSheet receipt={receipt} school={school} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="no-print rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}
      <div className="no-print">
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Collect Payment</h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Receive tuition or exam fees and generate QR-verified full-A4 receipts
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCollect}
          className="no-print space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7"
        >
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">
              Filter Student
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Type student name or ID..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-blue-700 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">
              Select Student *
            </label>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                const st = students.find((s) => String(s.id) === e.target.value);
                if (st) setAmount(Number(st.totalDue) > 0 ? String(Number(st.totalDue)) : '');
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
            >
              {filteredStudents.length === 0 ? (
                <option value="">No students enrolled</option>
              ) : (
                filteredStudents.slice(0, 100).map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.studentCode} — {s.name} ({s.className}) [Due: {formatBDT(s.totalDue)}]
                  </option>
                ))
              )}
            </select>
          </div>

          {activeStudent && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <div>
                <div className="font-bold text-slate-900">{activeStudent.name}</div>
                <div className="text-slate-600">
                  {activeStudent.className} • Roll: {activeStudent.roll || '—'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-slate-500">Current Due</div>
                <div className="font-mono-num text-sm font-extrabold text-rose-700">
                  {formatBDT(activeStudent.totalDue)}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                Payment Amount (৳) *
              </label>
              <input
                required
                type="number"
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Enter amount"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold font-mono-num outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                Payment Method
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['cash', 'bkash', 'nagad', 'bank'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`rounded-xl py-2.5 text-xs font-bold uppercase transition ${
                      method === m
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'border border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">
              Notes (Optional)
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Payment notes..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !activeStudent}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-3 text-sm font-bold text-white shadow-2xs transition hover:bg-emerald-800 disabled:opacity-50"
          >
            <CreditCard className="h-4 w-4" />
            <span>{submitting ? 'Processing Payment...' : 'Confirm & Generate Receipt'}</span>
          </button>
        </form>

        <div className="lg:col-span-5">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">Student Fee Breakdown</div>
              <CreditCard className="h-4 w-4 text-emerald-700" />
            </div>

            {!activeStudent ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Select a student on the left to inspect pending invoices and recent receipts.
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Open Invoices
                  </div>
                  {(studentLedger?.invoices ?? []).filter((i) => i.status !== 'paid').length === 0 ? (
                    <div className="rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-500">
                      No unpaid invoices. Payments recorded will be logged as advance/general receipts.
                    </div>
                  ) : (
                    (studentLedger?.invoices ?? [])
                      .filter((i) => i.status !== 'paid')
                      .map((inv) => {
                        const due = Math.max(0, Number(inv.amount) - Number(inv.paidAmount));
                        return (
                          <div
                            key={inv.id}
                            className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                          >
                            <span className="font-semibold text-slate-800">{inv.title}</span>
                            <span className="font-mono-num font-bold text-rose-700">
                              {formatBDT(due)}
                            </span>
                          </div>
                        );
                      })
                  )}
                </div>

                {(studentLedger?.payments ?? []).length > 0 && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Recent Receipts
                    </div>
                    {studentLedger!.payments.slice(0, 4).map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-mono-num font-bold text-slate-800">{p.receiptNo}</div>
                          <div className="text-[10px] text-slate-500">
                            {formatDateShort(p.paidAt)} • {p.method.toUpperCase()}
                          </div>
                        </div>
                        <span className="font-mono-num font-bold text-emerald-700">
                          {formatBDT(p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <p className="border-t border-slate-100 pt-3 text-[11px] text-slate-400">
                  Submitting the form generates an official full-A4 QR-verified receipt ready to print.
                </p>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Loading...</div>}>
        <PaymentsContent />
      </Suspense>
    </AppShell>
  );
}
