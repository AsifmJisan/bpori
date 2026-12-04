'use client';

import { useParams } from 'next/navigation';

import React, { useCallback, useEffect, useState } from 'react';
import { Briefcase, Phone, Clock, Plus, X, Trash2, Pencil } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { tenantApiFetch, formatBDT, tenantHref } from '@/lib/tenant/api';

interface StaffItem {
  id: string;
  employeeCode: string;
  name: string;
  role: string;
  department: string;
  phone: string;
  salary: string;
  shift: string;
}

export default function StaffPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const [staff, setStaff] = useState<StaffItem[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [department, setDepartment] = useState('Administration');
  const [phone, setPhone] = useState('');
  const [salary, setSalary] = useState('');
  const [shift, setShift] = useState('Morning (8AM - 4PM)');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadAll = useCallback(async () => {
    if (!schoolSlug) return;
    setError('');
    try {
      const res = await tenantApiFetch<{ staff: StaffItem[] }>(schoolSlug, '/academics/staff');
      setStaff(res.staff);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staff list.');
    }
  }, [schoolSlug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function openAddModal() {
    setEditingId(null);
    setName('');
    setRole('');
    setDepartment('Administration');
    setPhone('');
    setSalary('');
    setShift('Morning (8AM - 4PM)');
    setModalOpen(true);
  }

  function openEditModal(s: StaffItem) {
    setEditingId(s.id);
    setName(s.name);
    setRole(s.role);
    setDepartment(s.department || 'Administration');
    setPhone(s.phone);
    setSalary(s.salary || '');
    setShift(s.shift || 'Morning (8AM - 4PM)');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        name,
        role,
        department,
        phone,
        salary: Number(salary) || 0,
        shift,
      };
      if (editingId) {
        await tenantApiFetch(schoolSlug, `/academics/staff/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await tenantApiFetch(schoolSlug, '/academics/staff', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      setEditingId(null);
      setName('');
      setRole('');
      setPhone('');
      setSalary('');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save staff member.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string, staffName: string) {
    if (!window.confirm(`Remove staff member "${staffName}"?`)) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/staff/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove staff member.');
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
              Staff Management
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Administrative, accounts, and support personnel
            </p>
          </div>
          <button
            onClick={openAddModal}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            <span>Add Staff</span>
          </button>
        </div>

        {staff.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <Briefcase className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No staff members added yet</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {staff.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white">
                      <Briefcase className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{s.name}</h3>
                      <div className="text-xs font-semibold text-blue-700">{s.role}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-num rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {s.employeeCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditModal(s)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title="Edit staff"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(s.id, s.name)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      title="Remove staff"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                  <div>Department: {s.department}</div>
                  <div className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    <span>{s.phone}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    <span>{s.shift}</span>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                  <span className="text-slate-400">Monthly Salary</span>
                  <span className="font-mono-num font-bold text-slate-800">
                    {formatBDT(s.salary)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  {editingId ? 'Edit Staff Member' : 'Add Staff Member'}
                </h2>
                <button onClick={() => setModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleSave} className="space-y-3">
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <input
                  required
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="Role (e.g. Accounts Officer) *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="Department"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone *"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="number"
                    value={salary}
                    onChange={(e) => setSalary(e.target.value)}
                    placeholder="Monthly Salary"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    value={shift}
                    onChange={(e) => setShift(e.target.value)}
                    placeholder="Shift (e.g. Morning)"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Staff'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
