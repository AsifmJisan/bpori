'use client';

import { useParams } from 'next/navigation';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Settings, Plus, Globe, Save, Bell, Trash2, KeyRound } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import { useTenant } from '@/lib/tenant/context';
import { tenantApiFetch, formatBDT, tenantHref } from '@/lib/tenant/api';

interface ClassItem {
  id: string;
  name: string;
  category: string;
  monthlyFee: string;
  studentCount: number;
  sections: { id: string; name: string; roomNumber: string }[];
}

interface NoticeItem {
  id: string;
  title: string;
  content: string;
  category: string;
}

export default function SettingsPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const { school, user, refreshContext } = useTenant();
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [notices, setNotices] = useState<NoticeItem[]>([]);
  const [schoolName, setSchoolName] = useState('');
  const [tagline, setTagline] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [principalName, setPrincipalName] = useState('');
  const [principalMessage, setPrincipalMessage] = useState('');
  const [admissionOpen, setAdmissionOpen] = useState(true);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pwModalOpen, setPwModalOpen] = useState(false);

  const [newClassName, setNewClassName] = useState('');
  const [newClassCategory, setNewClassCategory] = useState<'standard' | 'coaching'>('standard');
  const [newClassFee, setNewClassFee] = useState('1500');
  const [newNoticeTitle, setNewNoticeTitle] = useState('');
  const [newNoticeContent, setNewNoticeContent] = useState('');

  useEffect(() => {
    if (!school) return;
    setSchoolName(school.schoolName);
    setTagline(school.tagline);
    setPhone(school.phone);
    setAddress(school.address);
    setPrincipalName(school.principalName);
    setPrincipalMessage(school.principalMessage);
    setAdmissionOpen(school.admissionOpen);
  }, [school]);

  const loadAll = useCallback(async () => {
    if (!schoolSlug) return;
    setErrorMsg('');
    try {
      const [clsRes, noticeRes] = await Promise.all([
        tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes'),
        tenantApiFetch<{ notices: NoticeItem[] }>(schoolSlug, '/public/notices'),
      ]);
      setClasses(clsRes.classes);
      setNotices(noticeRes.notices);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load settings data.');
    }
  }, [schoolSlug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveSchoolSettings(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, '/public/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          schoolName,
          tagline,
          phone,
          address,
          principalName,
          principalMessage,
          admissionOpen,
        }),
      });
      await refreshContext(true);
      setSavedMsg('Institution settings updated.');
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save institution settings.');
    }
  }

  async function handleAddClass(e: React.FormEvent) {
    e.preventDefault();
    if (!newClassName.trim()) return;
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, '/academics/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: newClassName.trim(),
          category: newClassCategory,
          monthlyFee: Number(newClassFee) || 0,
        }),
      });
      setNewClassName('');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create class.');
    }
  }

  async function deleteClass(id: string, name: string) {
    if (!window.confirm(`Delete class "${name}"? Classes with enrolled students cannot be deleted cleanly.`)) {
      return;
    }
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, `/academics/classes/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete class.');
    }
  }

  async function handleAddNotice(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, '/public/notices', {
        method: 'POST',
        body: JSON.stringify({
          title: newNoticeTitle,
          content: newNoticeContent,
          category: 'academic',
        }),
      });
      setNewNoticeTitle('');
      setNewNoticeContent('');
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish notice.');
    }
  }

  async function deleteNotice(id: string) {
    if (!window.confirm('Delete this notice?')) return;
    setErrorMsg('');
    try {
      await tenantApiFetch(schoolSlug, `/public/notices/${id}`, { method: 'DELETE' });
      loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete notice.');
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Academic Settings &amp; Landing CMS
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Manage classes, sections, fee structures, public website details, and notices
            </p>
          </div>
          <Link
            href={tenantHref(schoolSlug, '/school')}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
          >
            <Globe className="h-4 w-4" />
            <span>Preview Public Website</span>
          </Link>
        </div>

        {savedMsg && (
          <div className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white">
            {savedMsg}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Account Security Card */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-blue-700" />
              <h2 className="text-sm font-bold text-slate-900">Account Security</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Signed in as <span className="font-semibold text-slate-700">{user?.email || user?.name}</span> ({user?.role?.replace('_', ' ')})
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPwModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
          >
            <KeyRound className="h-3.5 w-3.5 text-blue-700" />
            <span>Change Password</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={saveSchoolSettings}
            className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">Institution &amp; Public Site Info</h2>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Institution Name
              </label>
              <input
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Tagline
              </label>
              <input
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Phone</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Address</label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Principal Name
                </label>
                <input
                  value={principalName}
                  onChange={(e) => setPrincipalName(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Principal Message
                </label>
                <input
                  value={principalMessage}
                  onChange={(e) => setPrincipalMessage(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={admissionOpen}
                onChange={(e) => setAdmissionOpen(e.target.checked)}
                className="h-4 w-4 rounded text-blue-700"
              />
              <span>Admissions Currently Open on Public Website</span>
            </label>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Save className="h-4 w-4" />
              <span>Save Settings</span>
            </button>
          </form>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">Publish School Notice</h2>
            </div>
            <form onSubmit={handleAddNotice} className="space-y-2.5">
              <input
                required
                value={newNoticeTitle}
                onChange={(e) => setNewNoticeTitle(e.target.value)}
                placeholder="Notice Headline..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              />
              <textarea
                required
                rows={2}
                value={newNoticeContent}
                onChange={(e) => setNewNoticeContent(e.target.value)}
                placeholder="Notice details..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                Publish Notice
              </button>
            </form>

            <div className="space-y-2 border-t border-slate-100 pt-3">
              {notices.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No notices published yet.
                </p>
              ) : (
                notices.map((n) => (
                  <div
                    key={n.id}
                    className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-800">{n.title}</div>
                      <p className="text-slate-500">{n.content}</p>
                    </div>
                    <button
                      onClick={() => deleteNotice(n.id)}
                      className="rounded p-1 text-slate-400 hover:text-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Classes & Sections Directory */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Configured Classes ({classes.length})
            </h2>
            <form onSubmit={handleAddClass} className="flex flex-wrap gap-2">
              <input
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="Class name..."
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
              />
              <select
                value={newClassCategory}
                onChange={(e) => setNewClassCategory(e.target.value as 'standard' | 'coaching')}
                className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                <option value="standard">Standard</option>
                <option value="coaching">Coaching</option>
              </select>
              <input
                type="number"
                value={newClassFee}
                onChange={(e) => setNewClassFee(e.target.value)}
                placeholder="Monthly fee"
                className="w-24 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Class</span>
              </button>
            </form>
          </div>

          {classes.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No classes added yet. Use the form above to create your first class.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {classes.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{c.name}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-200/80 px-2 py-0.5 font-mono-num font-bold text-slate-800">
                        {c.studentCount} students
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteClass(c.id, c.name)}
                        className="rounded p-1 text-slate-400 hover:text-rose-700"
                        title="Delete class"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1 text-slate-500">
                    Fee: {formatBDT(c.monthlyFee)} • Sections:{' '}
                    {c.sections.map((s) => s.name).join(', ') || 'Default'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ChangePasswordModal open={pwModalOpen} onClose={() => setPwModalOpen(false)} />
    </AppShell>
  );
}
