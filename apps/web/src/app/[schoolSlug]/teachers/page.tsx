'use client';

import { useParams } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { GraduationCap, Phone, Mail, Plus, UserPlus, X, Pencil, Trash2, Link2 } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { useTenant } from '@/lib/tenant/context';
import { tenantApiFetch, formatBDT } from '@/lib/tenant/api';
import { getSupabaseClient } from '@/lib/supabase/client';

interface TeacherItem {
  id: string;
  employeeCode: string;
  name: string;
  designation: string;
  subject: string;
  phone: string;
  email: string;
  qualification: string;
  salary: string;
  status?: string;
  memberId?: string | null;
}

interface PortalMember {
  member_id: string;
  user_id: string;
  role: string;
  is_active: boolean;
  email: string;
  full_name: string;
}

export default function TeachersPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const { school, user } = useTenant();
  const institutionId = school?.id ?? '';
  const canManageAccess = Boolean(user?.isSuperAdmin || user?.role === 'institution_admin');
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [members, setMembers] = useState<PortalMember[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [pageError, setPageError] = useState('');

  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('Assistant Teacher');
  const [subject, setSubject] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [qualification, setQualification] = useState('');
  const [salary, setSalary] = useState('');
  const [saving, setSaving] = useState(false);

  // Portal User Assignment (Head Teacher assigns/re-assigns teacher by email)
  const [assignEmail, setAssignEmail] = useState('');
  const [assignDesignation, setAssignDesignation] = useState('Assistant Teacher');
  const [assignSubject, setAssignSubject] = useState('General');
  const [assignMsg, setAssignMsg] = useState('');
  const [linkTarget, setLinkTarget] = useState<TeacherItem | null>(null);
  const [linkMemberId, setLinkMemberId] = useState('');
  const [linking, setLinking] = useState(false);

  const loadAll = useCallback(async () => {
    if (!schoolSlug) return;
    setPageError('');
    const supabase = getSupabaseClient();
    const [teachersOutcome, membersOutcome] = await Promise.allSettled([
      tenantApiFetch<{ teachers: TeacherItem[] }>(schoolSlug, '/academics/teachers'),
      institutionId && canManageAccess
        ? supabase.rpc('list_institution_members', { p_institution_id: institutionId })
        : Promise.resolve({ data: null, error: null }),
    ]);

    const errors: string[] = [];
    if (teachersOutcome.status === 'fulfilled') {
      setTeachers(teachersOutcome.value.teachers);
    } else {
      errors.push(
        teachersOutcome.reason instanceof Error
          ? teachersOutcome.reason.message
          : 'Unable to load teachers.'
      );
    }

    if (membersOutcome.status === 'fulfilled') {
      const memResult = membersOutcome.value;
      if (memResult.error) {
        setMembers([]);
        errors.push(memResult.error.message);
      } else if (Array.isArray(memResult.data)) {
        setMembers(memResult.data as unknown as PortalMember[]);
      } else {
        setMembers([]);
      }
    } else {
      setMembers([]);
      errors.push(
        membersOutcome.reason instanceof Error
          ? membersOutcome.reason.message
          : 'Unable to load institution members.'
      );
    }

    if (errors.length > 0) {
      setPageError(errors.join(' '));
    }
  }, [schoolSlug, institutionId, canManageAccess]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function openAddModal() {
    setEditingTeacherId(null);
    setName('');
    setDesignation('Assistant Teacher');
    setSubject('');
    setPhone('');
    setEmail('');
    setQualification('');
    setSalary('');
    setModalOpen(true);
  }

  function openEditModal(t: TeacherItem) {
    setEditingTeacherId(t.id);
    setName(t.name);
    setDesignation(t.designation);
    setSubject(t.subject);
    setPhone(t.phone);
    setEmail(t.email || '');
    setQualification(t.qualification || '');
    setSalary(t.salary || '');
    setModalOpen(true);
  }

  async function handleSaveTeacher(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setPageError('');
    try {
      const payload = {
        name,
        designation,
        subject,
        phone,
        email,
        qualification,
        salary: Number(salary) || 0,
      };
      if (editingTeacherId) {
        await tenantApiFetch(schoolSlug, `/academics/teachers/${editingTeacherId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await tenantApiFetch(schoolSlug, '/academics/teachers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      setEditingTeacherId(null);
      setName('');
      setSubject('');
      setPhone('');
      setEmail('');
      setQualification('');
      setSalary('');
      loadAll();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Failed to save teacher.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTeacher(id: string, teacherName: string) {
    if (!window.confirm(`Remove teacher "${teacherName}"?`)) return;
    setPageError('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/teachers/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Failed to remove teacher.');
    }
  }

  async function handleAssignByEmail(e: React.FormEvent) {
    e.preventDefault();
    setAssignMsg('');
    if (!institutionId) return;
    const { error } = await getSupabaseClient().rpc('assign_institution_member_by_email', {
      p_institution_id: institutionId,
      p_email: assignEmail.trim(),
      p_role: 'teacher',
      p_designation: assignDesignation.trim() || 'Assistant Teacher',
      p_subject: assignSubject.trim() || 'General',
    });
    if (error) {
      setAssignMsg(error.message);
      return;
    }
    setAssignModalOpen(false);
    setAssignEmail('');
    await loadAll();
  }

  async function handleFireOrReassign(member: PortalMember, activate: boolean) {
    if (!institutionId) return;
    if (!activate && !window.confirm(`Fire ${member.full_name || member.email} from this school?`)) {
      return;
    }
    setPageError('');
    try {
      const supabase = getSupabaseClient();
      if (activate) {
        const { error } = await supabase.rpc('assign_institution_member_by_email', {
          p_institution_id: institutionId,
          p_email: member.email,
          p_role: 'teacher',
        });
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase.rpc('fire_institution_member', {
          p_institution_id: institutionId,
          p_user_id: member.user_id,
          p_hard_delete: false,
        });
        if (error) throw new Error(error.message);
      }
      await loadAll();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Unable to update teacher access.');
    }
  }

  async function handleLinkMember(e: React.FormEvent) {
    e.preventDefault();
    if (!linkTarget || !linkMemberId) return;
    setLinking(true);
    setPageError('');
    try {
      const { error } = await getSupabaseClient().rpc('link_teacher_to_member', {
        p_teacher_id: linkTarget.id,
        p_member_id: linkMemberId,
      });
      if (error) throw new Error(error.message);
      setLinkTarget(null);
      setLinkMemberId('');
      await loadAll();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Unable to link teacher to portal account.');
    } finally {
      setLinking(false);
    }
  }

  const teacherMembers = members.filter((m) => m.role === 'teacher');

  return (
    <AppShell>
      <div className="space-y-6">
        {pageError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {pageError}
          </div>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Teachers &amp; Faculty
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              {teachers.length} registered faculty member(s)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canManageAccess && (
              <button
                onClick={() => {
                  setAssignMsg('');
                  setAssignModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-bold text-blue-800 hover:bg-blue-100"
              >
                <UserPlus className="h-4 w-4" />
                <span>Assign User as Teacher</span>
              </button>
            )}
            <button
              onClick={openAddModal}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Add Teacher</span>
            </button>
          </div>
        </div>

        {/* Portal User Access for Teachers (Head Teacher can Assign / Fire / Re-assign) */}
        {teacherMembers.length > 0 && (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
            <h2 className="mb-3 text-sm font-extrabold text-slate-900">
              Portal Teacher Accounts (Access Control)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Name</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teacherMembers.map((m) => (
                    <tr key={m.member_id}>
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">
                        {m.full_name || m.email}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-600">{m.email}</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            m.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {m.is_active ? 'Active' : 'Fired / Inactive'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        {m.is_active ? (
                          <button
                            onClick={() => handleFireOrReassign(m, false)}
                            className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            Fire Teacher
                          </button>
                        ) : (
                          <button
                            onClick={() => handleFireOrReassign(m, true)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                          >
                            Re-assign Teacher
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {teachers.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <GraduationCap className="mx-auto mb-2 h-7 w-7 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">No teachers added yet</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {teachers.map((t) => (
              <div
                key={t.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white">
                      {t.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{t.name}</h3>
                      <div className="text-xs font-semibold text-blue-700">{t.designation}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-num rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {t.employeeCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditModal(t)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title="Edit teacher"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTeacher(t.id, t.name)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      title="Remove teacher"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="h-3.5 w-3.5 text-slate-400" />
                    <span>
                      {t.subject}
                      {t.qualification ? ` • ${t.qualification}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    <span>{t.phone}</span>
                  </div>
                  {t.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      <span className="truncate">{t.email}</span>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                  <span className="text-slate-400">Monthly Salary</span>
                  <span className="font-mono-num font-bold text-slate-800">
                    {formatBDT(t.salary)}
                  </span>
                </div>
                {canManageAccess && !t.memberId && teacherMembers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setLinkTarget(t);
                      setLinkMemberId(teacherMembers[0]?.member_id ?? '');
                    }}
                    className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-bold text-blue-800 hover:bg-blue-100"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Link to portal account</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {linkTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Link Teacher to Portal Account</h2>
                <button onClick={() => setLinkTarget(null)} className="text-slate-400">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={handleLinkMember} className="space-y-3 text-xs">
                <p className="text-slate-600">
                  Select the portal account for <strong>{linkTarget.name}</strong> ({linkTarget.employeeCode}):
                </p>
                <select
                  required
                  value={linkMemberId}
                  onChange={(e) => setLinkMemberId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-700"
                >
                  {teacherMembers.map((m) => (
                    <option key={m.member_id} value={m.member_id}>
                      {m.full_name || m.email} ({m.email})
                    </option>
                  ))}
                </select>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setLinkTarget(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={linking}
                    className="rounded-xl bg-blue-700 px-5 py-2 font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    {linking ? 'Linking…' : 'Link Account'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {assignModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Assign Registered User as Teacher</h2>
                <button onClick={() => setAssignModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleAssignByEmail} className="space-y-3">
                <input
                  required
                  type="email"
                  value={assignEmail}
                  onChange={(e) => setAssignEmail(e.target.value)}
                  placeholder="User's Bpori account email *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    value={assignDesignation}
                    onChange={(e) => setAssignDesignation(e.target.value)}
                    placeholder="Designation"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    value={assignSubject}
                    onChange={(e) => setAssignSubject(e.target.value)}
                    placeholder="Subject"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                {assignMsg && (
                  <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {assignMsg}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full rounded-xl bg-blue-700 py-2.5 text-xs font-bold text-white hover:bg-blue-800"
                >
                  Assign Teacher Access
                </button>
              </form>
            </div>
          </div>
        )}

        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
            <div className="animate-scale-in w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  {editingTeacherId ? 'Edit Teacher' : 'Add Teacher'}
                </h2>
                <button onClick={() => setModalOpen(false)} className="text-slate-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleSaveTeacher} className="space-y-3">
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full Name *"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    required
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="Designation"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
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
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone *"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="number"
                    value={salary}
                    onChange={(e) => setSalary(e.target.value)}
                    placeholder="Monthly Salary"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email (optional)"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    placeholder="Qualification"
                    className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingTeacherId ? 'Save Changes' : 'Save Teacher'}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
