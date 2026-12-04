'use client';

import { useParams } from 'next/navigation';

import React, { useCallback, useEffect, useState } from 'react';
import { Calculator, Plus, Trash2, X, Pencil, Search } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { getLocalTodayIso, tenantApiFetch, formatBDT } from '@/lib/tenant/api';

interface ExpenseItem {
  id: string;
  title: string;
  category: string;
  amount: string;
  paidTo: string;
  method: string;
  expenseDate: string;
  notes?: string;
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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState('all');
  const [search, setSearch] = useState('');

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'salary' | 'utility' | 'maintenance' | 'supplies' | 'other'>('supplies');
  const [amount, setAmount] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [method, setMethod] = useState<'cash' | 'bank' | 'bkash' | 'nagad'>('cash');
  const [expenseDate, setExpenseDate] = useState(getLocalTodayIso);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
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

  function openAddModal() {
    setEditingId(null);
    setTitle('');
    setCategory('supplies');
    setAmount('');
    setPaidTo('');
    setMethod('cash');
    setExpenseDate(getLocalTodayIso());
    setNotes('');
    setModalOpen(true);
  }

  function openEditModal(ex: ExpenseItem) {
    setEditingId(ex.id);
    setTitle(ex.title);
    setCategory((ex.category as typeof category) || 'other');
    setAmount(ex.amount);
    setPaidTo(ex.paidTo || '');
    setMethod((ex.method as typeof method) || 'cash');
    setExpenseDate(ex.expenseDate || getLocalTodayIso());
    setNotes(ex.notes || '');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        title,
        category,
        amount: Number(amount),
        paidTo,
        method,
        expenseDate,
        notes,
      };
      if (editingId) {
        await tenantApiFetch(schoolSlug, `/finance/expenses/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await tenantApiFetch(schoolSlug, '/finance/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      setEditingId(null);
      setTitle('');
      setAmount('');
      setPaidTo('');
      setNotes('');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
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
  const filteredExpenses = expenses.filter((ex) => {
    if (filterCategory !== 'all' && ex.category !== filterCategory) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      ex.title.toLowerCase().includes(q) ||
      (ex.paidTo || '').toLowerCase().includes(q) ||
      ex.category.toLowerCase().includes(q)
    );
  });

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
            onClick={openAddModal}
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
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">
                Expense Vouchers ({filteredExpenses.length})
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative sm:w-56">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title or payee..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-blue-700 focus:bg-white"
                />
              </div>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Categories</option>
                <option value="salary">Salary</option>
                <option value="utility">Utility</option>
                <option value="maintenance">Maintenance</option>
                <option value="supplies">Supplies</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          {filteredExpenses.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No expense vouchers match.
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredExpenses.map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900">{ex.title}</div>
                    <div className="text-xs text-slate-500">
                      <span className="font-semibold uppercase">{ex.category}</span> • Paid to{' '}
                      {ex.paidTo || 'Vendor'} • {ex.method?.toUpperCase() || 'CASH'} • {ex.expenseDate}
                    </div>
                    {ex.notes && <div className="mt-0.5 text-[11px] text-slate-400">{ex.notes}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-sm font-extrabold text-rose-700">
                      -{formatBDT(ex.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditModal(ex)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                      title="Edit expense"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(ex.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      title="Delete expense"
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
                <h2 className="text-base font-bold text-slate-900">
                  {editingId ? 'Edit Expense' : 'Record Expense'}
                </h2>
                <button onClick={() => setModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleSave} className="space-y-3">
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
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="Amount (৳) *"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <input
                    value={paidTo}
                    onChange={(e) => setPaidTo(e.target.value)}
                    placeholder="Paid To"
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  />
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as typeof method)}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  >
                    <option value="cash">Cash</option>
                    <option value="bank">Bank</option>
                    <option value="bkash">bKash</option>
                    <option value="nagad">Nagad</option>
                  </select>
                  <input
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                  />
                </div>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notes / Voucher Ref (optional)"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Expense'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
