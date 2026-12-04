'use client';

import { useParams } from 'next/navigation';

import React, { useCallback, useEffect, useState } from 'react';
import { Calculator, Plus, Trash2, X } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { tenantApiFetch, formatBDT, tenantHref } from '@/lib/tenant/api';

interface ExpenseItem {
  id: string;
  title: string;
  category: string;
  amount: string;
  paidTo: string;
  method: string;
  expenseDate: string;
}

interface Summary {
  totalCollected: number;
  totalExpense: number;
  totalDue: number;
}

export default function AccountingPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'salary' | 'utility' | 'maintenance' | 'supplies' | 'other'>('supplies');
  const [amount, setAmount] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    if (!schoolSlug) return;
    setError('');
    try {
      const [expRes, sumRes] = await Promise.all([
        tenantApiFetch<{ expenses: ExpenseItem[] }>(schoolSlug, '/finance/expenses'),
        tenantApiFetch<Summary>(schoolSlug, '/finance/summary'),
      ]);
      setExpenses(expRes.expenses);
      setSummary(sumRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load accounting ledger.');
    }
  }, [schoolSlug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/finance/expenses', {
        method: 'POST',
        body: JSON.stringify({ title, category, amount: Number(amount), paidTo, expenseDate }),
      });
      setModalOpen(false);
      setTitle('');
      setAmount('');
      setPaidTo('');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record expense.');
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Delete this expense voucher?')) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/finance/expenses/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete expense.');
    }
  }

  const netBalance = (summary?.totalCollected ?? 0) - (summary?.totalExpense ?? 0);

  return (
    <AppShell>
      <div className="space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Accounting &amp; Expenses
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Track operational expenses against fee collections
            </p>
          </div>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            <span>Record Expense</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-semibold text-slate-500">Total Fee Income</div>
            <div className="mt-1.5 text-2xl font-extrabold text-emerald-700 font-mono-num">
              {summary ? formatBDT(summary.totalCollected) : '—'}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-semibold text-slate-500">Total Expenses</div>
            <div className="mt-1.5 text-2xl font-extrabold text-rose-700 font-mono-num">
              {summary ? formatBDT(summary.totalExpense) : '—'}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-xs font-semibold text-slate-500">Net Cash Position</div>
            <div className="mt-1.5 text-2xl font-extrabold text-slate-900 font-mono-num">
              {summary ? formatBDT(netBalance) : '—'}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <Calculator className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-bold text-slate-900">Expense Vouchers</h2>
          </div>
          {expenses.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No expense vouchers recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {expenses.map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900">{ex.title}</div>
                    <div className="text-xs text-slate-500">
                      <span className="font-semibold uppercase">{ex.category}</span> • Paid to{' '}
                      {ex.paidTo || 'Vendor'} • {ex.expenseDate}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-sm font-extrabold text-rose-700">
                      -{formatBDT(ex.amount)}
                    </span>
                    <button
                      onClick={() => handleDelete(ex.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Record Expense</h2>
                <button onClick={() => setModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleAdd} className="space-y-3">
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Expense Title *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as typeof category)}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  >
                    <option value="salary">Salary</option>
                    <option value="utility">Utility</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="supplies">Supplies</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    required
                    type="number"
                    min="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Amount (৳) *"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={paidTo}
                    onChange={(e) => setPaidTo(e.target.value)}
                    placeholder="Paid To"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Save Expense
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
