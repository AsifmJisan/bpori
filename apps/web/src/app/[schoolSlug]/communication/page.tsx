'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { MessageSquare, Phone, Send, Search, ShieldAlert } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { useTenant } from '@/lib/tenant/context';
import { tenantApiFetch, formatDateShort } from '@/lib/tenant/api';

interface StudentContact {
  id: string;
  studentCode: string;
  name: string;
  roll: string;
  classId: string;
  className: string;
  phone: string;
  guardianPhone: string;
  totalDue: string;
}

interface CommLog {
  id: string;
  studentName: string;
  channel: string;
  recipientPhone: string;
  message: string;
  createdAt: string;
}

const TEMPLATES = [
  {
    label: 'Fee Reminder',
    text: (s: StudentContact, schoolName: string) =>
      `Assalamu Alaikum. Reminder from ${schoolName}: Please clear due tuition fees (${s.totalDue} BDT) for ${s.name} (Class ${s.className}).`,
  },
  {
    label: 'Attendance Alert',
    text: (s: StudentContact, schoolName: string) =>
      `Notice from ${schoolName}: ${s.name} (Class ${s.className}, Roll ${s.roll || 'N/A'}) was absent today. Please contact the school office.`,
  },
  {
    label: 'Exam / Result Update',
    text: (s: StudentContact, schoolName: string) =>
      `Update from ${schoolName}: Academic exam results/schedule for ${s.name} (Class ${s.className}) are now available.`,
  },
];

export default function CommunicationPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const { school, hasPermission } = useTenant();
  const canSend = hasPermission('send_communications');

  const [students, setStudents] = useState<StudentContact[]>([]);
  const [logs, setLogs] = useState<CommLog[]>([]);
  const [search, setSearch] = useState('');
  const [customMsg, setCustomMsg] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    if (!schoolSlug || !canSend) return;
    setLoading(true);
    try {
      const [stuRes, logRes] = await Promise.all([
        tenantApiFetch<{ students: StudentContact[] }>(schoolSlug, '/students?status=active'),
        tenantApiFetch<{ logs: CommLog[] }>(schoolSlug, '/communication/logs'),
      ]);
      setStudents(stuRes.students);
      setLogs(logRes.logs);
    } finally {
      setLoading(false);
    }
  }, [schoolSlug, canSend]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function logOutreach(student: StudentContact, channel: 'whatsapp' | 'call' | 'sms', phone: string, msg: string) {
    await tenantApiFetch(schoolSlug, '/communication/logs', {
      method: 'POST',
      body: JSON.stringify({
        studentId: student.id,
        channel,
        recipientPhone: phone,
        message: msg,
      }),
    }).catch(() => {});
    loadAll();
  }

  function buildMessage(s: StudentContact): string {
    if (customMsg.trim()) return customMsg.trim();
    const tpl = TEMPLATES[selectedTemplate] ?? TEMPLATES[0]!;
    return tpl.text(s, school?.schoolName ?? 'our school');
  }

  if (!canSend) {
    return (
      <AppShell>
        <div className="mx-auto max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-2xs">
          <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-rose-600" />
          <h2 className="text-base font-extrabold text-slate-900">Access Restricted</h2>
          <p className="mt-1 text-xs text-slate-500">
            Your current role does not have permission to send WhatsApp, SMS, or phone communications.
          </p>
        </div>
      </AppShell>
    );
  }

  const filtered = students.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.studentCode.toLowerCase().includes(q) ||
      s.phone.includes(q) ||
      s.guardianPhone.includes(q)
    );
  });

  return (
    <AppShell>
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            Guardian &amp; Student Communication
          </h1>
          <p className="text-xs text-slate-500 sm:text-sm">
            Quick WhatsApp, Phone Call, and SMS outreach using saved student &amp; guardian numbers
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-700">Quick Template:</span>
            {TEMPLATES.map((t, idx) => (
              <button
                key={t.label}
                type="button"
                onClick={() => {
                  setSelectedTemplate(idx);
                  setCustomMsg('');
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  !customMsg && selectedTemplate === idx
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            value={customMsg}
            onChange={(e) => setCustomMsg(e.target.value)}
            placeholder="Or type a custom message to pre-fill WhatsApp / SMS..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-blue-700 focus:bg-white"
          />
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-slate-900">
                Contacts ({filtered.length})
              </h2>
              <div className="relative w-64">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search student or phone..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none"
                />
              </div>
            </div>

            {loading ? (
              <p className="py-8 text-center text-xs text-slate-400">Loading contacts…</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                {filtered.map((s) => {
                  const targetPhone = s.guardianPhone || s.phone;
                  const cleanDigits = targetPhone.replace(/[^0-9]/g, '');
                  const msgText = buildMessage(s);
                  return (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                      <div>
                        <div className="font-bold text-slate-900">{s.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.className} · Roll {s.roll || '—'} ·{' '}
                          <span className="font-mono font-semibold text-slate-700">
                            {targetPhone || 'No number saved'}
                          </span>
                        </div>
                      </div>
                      {targetPhone ? (
                        <div className="flex flex-wrap gap-1.5">
                          <a
                            href={`https://wa.me/${cleanDigits}?text=${encodeURIComponent(msgText)}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => logOutreach(s, 'whatsapp', targetPhone, msgText)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-bold text-white hover:bg-emerald-700"
                          >
                            <MessageSquare className="h-3 w-3" />
                            <span>WhatsApp</span>
                          </a>
                          <a
                            href={`tel:${targetPhone}`}
                            onClick={() => logOutreach(s, 'call', targetPhone, 'Phone call')}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 font-bold text-white hover:bg-blue-700"
                          >
                            <Phone className="h-3 w-3" />
                            <span>Call</span>
                          </a>
                          <a
                            href={`sms:${targetPhone}?body=${encodeURIComponent(msgText)}`}
                            onClick={() => logOutreach(s, 'sms', targetPhone, msgText)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <Send className="h-3 w-3" />
                            <span>SMS</span>
                          </a>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">Add phone in profile</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <h2 className="mb-3 text-sm font-extrabold text-slate-900">
              Recent Outreach Logs ({logs.length})
            </h2>
            {logs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No messages logged yet.</p>
            ) : (
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto text-xs">
                {logs.map((l) => (
                  <div key={l.id} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{l.studentName}</span>
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                        {l.channel}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {l.recipientPhone} · {formatDateShort(l.createdAt)}
                    </div>
                    {l.message && <p className="mt-1 text-[11px] text-slate-600">{l.message}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
