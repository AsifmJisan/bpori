'use client';

import { useParams } from 'next/navigation';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Settings, Plus, Globe, Save, Bell, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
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

  const [newClassName, setNewClassName] = useState('');
  const [newClassCategory, setNewClassCategory] = useState<'standard' | 'coaching'>('standard');
  const [newClassFee, setNewClassFee] = useState('1500');
  const [newNoticeTitle, setNewNoticeTitle] = useState('');
  const [newNoticeContent, setNewNoticeContent] = useState('');

  function loadAll() {
    tenantApiFetch<{ classes: ClassItem[] }>(schoolSlug, '/academics/classes').then((res) =>
      setClasses(res.classes)
    );
    tenantApiFetch<{
      settings: {
        schoolName: string;
        tagline: string;
        phone: string;
        address: string;
        principalName: string;
        principalMessage: string;
        admissionOpen: boolean;
      } | null;
      notices: NoticeItem[];
    }>(schoolSlug, '/public/landing').then((res) => {
      if (res.settings) {
        setSchoolName(res.settings.schoolName);
        setTagline(res.settings.tagline);
        setPhone(res.settings.phone);
        setAddress(res.settings.address);
        setPrincipalName(res.settings.principalName);
        setPrincipalMessage(res.settings.principalMessage);
        setAdmissionOpen(res.settings.admissionOpen);
      }
      setNotices(res.notices);
    });
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveSchoolSettings(e: React.FormEvent) {
    e.preventDefault();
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
    setSavedMsg('Institution settings updated.');
    setTimeout(() => setSavedMsg(''), 3000);
  }

  async function handleAddClass(e: React.FormEvent) {
    e.preventDefault();
    if (!newClassName.trim()) return;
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
  }

  async function handleAddNotice(e: React.FormEvent) {
    e.preventDefault();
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
  }

  async function deleteNotice(id: string) {
    await tenantApiFetch(schoolSlug, `/public/notices/${id}`, { method: 'DELETE' });
    loadAll();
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
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">{c.name}</span>
                    <span className="rounded bg-slate-200/80 px-2 py-0.5 font-mono-num font-bold text-slate-800">
                      {c.studentCount} students
                    </span>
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
    </AppShell>
  );
}
