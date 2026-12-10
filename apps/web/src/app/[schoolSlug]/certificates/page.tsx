'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Award, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { useTenant } from '@/lib/tenant/context';
import { getLocalTodayIso, tenantApiFetch, formatDateShort } from '@/lib/tenant/api';
import { escapeHtml } from '@/lib/utils/escapeHtml';

type CertificateType = 'testimonial' | 'transfer' | 'character' | 'study' | 'completion';

interface StudentOption {
  id: string;
  studentCode: string;
  name: string;
  roll: string;
  className: string;
  sectionName: string | null;
}

interface CertificateRow {
  id: string;
  studentId: string;
  certificateType: CertificateType;
  certificateNo: string;
  issuedOn: string;
  remarks: string;
  student: {
    id: string;
    studentCode: string;
    fullName: string;
    rollNumber: string;
    academicGroup: string;
    className: string;
    sectionName: string;
  } | null;
}

const CERT_LABELS: Record<CertificateType, string> = {
  testimonial: 'Testimonial Certificate',
  transfer: 'Transfer Certificate (TC)',
  character: 'Character Certificate',
  study: 'Study / Bonafide Certificate',
  completion: 'Course Completion Certificate',
};

function certificateBodyText(cert: CertificateRow, schoolName: string): string {
  const sName = cert.student?.fullName || 'Student';
  const cls = cert.student?.className || 'Assigned Class';
  const roll = cert.student?.rollNumber || 'N/A';
  const code = cert.student?.studentCode || 'N/A';
  switch (cert.certificateType) {
    case 'transfer':
      return `This is to certify that ${sName} (Student ID: ${code}, Class: ${cls}, Roll: ${roll}) was a regular student of ${schoolName}. All dues have been cleared and they are granted this Transfer Certificate to continue further studies elsewhere.`;
    case 'character':
      return `This is to certify that ${sName} (Student ID: ${code}, Class: ${cls}, Roll: ${roll}) is known to us as a student of good moral character, discipline, and conduct during their academic tenure at ${schoolName}.`;
    case 'study':
      return `This is to certify that ${sName} (Student ID: ${code}, Class: ${cls}, Roll: ${roll}) is a bonafide regular student currently enrolled at ${schoolName}.`;
    case 'completion':
      return `This is to certify that ${sName} (Student ID: ${code}, Class: ${cls}, Roll: ${roll}) has successfully completed all academic requirements of the prescribed course at ${schoolName}.`;
    case 'testimonial':
    default:
      return `This is to certify that ${sName} (Student ID: ${code}, Class: ${cls}, Roll: ${roll}) studied at ${schoolName} with satisfactory academic progress and exemplary conduct. We wish them every success in life.`;
  }
}

export default function CertificatesPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const { school, hasPermission } = useTenant();
  const canManage = hasPermission('manage_certificates') || hasPermission('generate_marksheets');

  const [certificates, setCertificates] = useState<CertificateRow[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | CertificateType>('all');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [studentId, setStudentId] = useState('');
  const [certificateType, setCertificateType] = useState<CertificateType>('testimonial');
  const [issuedOn, setIssuedOn] = useState(getLocalTodayIso());
  const [remarks, setRemarks] = useState('');

  const loadData = useCallback(async () => {
    if (!schoolSlug) return;
    setLoading(true);
    try {
      const [certRes, stuRes] = await Promise.all([
        tenantApiFetch<{ certificates: CertificateRow[] }>(schoolSlug, '/certificates'),
        tenantApiFetch<{ students: StudentOption[] }>(schoolSlug, '/students?status=active'),
      ]);
      setCertificates(certRes.certificates);
      setStudents(stuRes.students);
      if (stuRes.students.length > 0 && !studentId) {
        setStudentId(stuRes.students[0]!.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load certificates');
    } finally {
      setLoading(false);
    }
  }, [schoolSlug, studentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleIssue(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await tenantApiFetch(schoolSlug, '/certificates', {
        method: 'POST',
        body: JSON.stringify({ studentId, certificateType, issuedOn, remarks }),
      });
      setModalOpen(false);
      setRemarks('');
      setToast('Certificate issued successfully.');
      setTimeout(() => setToast(''), 3000);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue certificate');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Revoke and delete this certificate?')) return;
    try {
      await tenantApiFetch(schoolSlug, `/certificates/${id}`, { method: 'DELETE' });
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete certificate');
    }
  }

  function handlePrintCertificate(cert: CertificateRow) {
    const win = window.open('', '_blank', 'width=920,height=680');
    if (!win) return;
    const schoolName = school?.schoolName ?? 'Bpori Institution';
    const title = CERT_LABELS[cert.certificateType] ?? 'Official Certificate';
    const body = certificateBodyText(cert, schoolName);
    win.document.write(`<!doctype html>
<html>
<head><title>${escapeHtml(title)} — ${escapeHtml(cert.certificateNo)}</title></head>
<body style="font-family:Georgia,serif;background:#f8fafc;padding:32px;color:#0f172a;">
  <div style="max-width:780px;margin:0 auto;background:#fff;border:6px double #1e3a8a;padding:42px;position:relative;">
    <div style="text-align:center;border-bottom:2px solid #cbd5e1;padding-bottom:18px;margin-bottom:24px;">
      <div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#1e40af;font-weight:700;">${escapeHtml(school?.tagline || 'Official Academic Document')}</div>
      <h1 style="margin:6px 0 4px;font-size:28px;color:#0f172a;">${escapeHtml(schoolName)}</h1>
      <div style="font-size:12px;color:#475569;">${escapeHtml(school?.address || '')} ${school?.phone ? '· ' + escapeHtml(school.phone) : ''}</div>
      <div style="display:inline-block;margin-top:14px;padding:6px 18px;background:#0f172a;color:#fff;font-size:14px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">${escapeHtml(title)}</div>
    </div>
    <div style="display:flex;justify-content:space-between;font-family:system-ui,sans-serif;font-size:12px;color:#334155;margin-bottom:24px;">
      <div><strong>Certificate No:</strong> ${escapeHtml(cert.certificateNo)}</div>
      <div><strong>Issue Date:</strong> ${escapeHtml(formatDateShort(cert.issuedOn))}</div>
    </div>
    <p style="font-size:16px;line-height:1.9;text-align:justify;margin:0 0 22px;">${escapeHtml(body)}</p>
    ${cert.remarks ? `<p style="font-family:system-ui,sans-serif;font-size:13px;color:#475569;background:#f8fafc;padding:10px 14px;border-left:3px solid #1e40af;"><strong>Remarks:</strong> ${escapeHtml(cert.remarks)}</p>` : ''}
    <div style="display:flex;justify-content:space-between;margin-top:56px;font-family:system-ui,sans-serif;font-size:12px;color:#334155;">
      <div style="text-align:center;width:200px;border-top:1px solid #64748b;padding-top:6px;">Prepared By</div>
      <div style="text-align:center;width:220px;border-top:1px solid #64748b;padding-top:6px;">Principal / Head Teacher</div>
    </div>
  </div>
  <script>window.onload=function(){window.print();}</script>
</body>
</html>`);
    win.document.close();
  }

  const filtered = certificates.filter((c) => {
    if (typeFilter !== 'all' && c.certificateType !== typeFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.certificateNo.toLowerCase().includes(q) ||
      (c.student?.fullName ?? '').toLowerCase().includes(q) ||
      (c.student?.studentCode ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <AppShell>
      <div className="space-y-5">
        {toast && (
          <div className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-2xs">
            {toast}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
              Certificate Management
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Generate, issue, and print Transfer, Testimonial, Character, Study, and Completion certificates
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Issue Certificate</span>
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by student name, ID, or certificate no..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-blue-700 focus:bg-white"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | CertificateType)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="all">All Types ({certificates.length})</option>
            {(Object.keys(CERT_LABELS) as CertificateType[]).map((t) => (
              <option key={t} value={t}>
                {CERT_LABELS[t]}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-400">Loading certificates…</div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center">
              <Award className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">No certificates issued yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Click &ldquo;Issue Certificate&rdquo; to generate and print a student certificate.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Certificate No</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Issued On</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((cert) => (
                    <tr key={cert.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono font-bold text-slate-800">
                        {cert.certificateNo}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {cert.student?.fullName ?? 'Student'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {cert.student?.className} • Roll {cert.student?.rollNumber || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                          {CERT_LABELS[cert.certificateType] ?? cert.certificateType}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{formatDateShort(cert.issuedOn)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePrintCertificate(cert)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                          >
                            <Printer className="h-3 w-3" />
                            <span>Print</span>
                          </button>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => handleDelete(cert.id)}
                              className="rounded-lg border border-rose-200 p-1 text-rose-700 hover:bg-rose-50"
                              title="Revoke certificate"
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

        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-extrabold text-slate-900">Issue Student Certificate</h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleIssue} className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Student *</label>
                  <select
                    required
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.className} · Roll {s.roll || '—'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Certificate Type *</label>
                  <select
                    value={certificateType}
                    onChange={(e) => setCertificateType(e.target.value as CertificateType)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  >
                    {(Object.keys(CERT_LABELS) as CertificateType[]).map((t) => (
                      <option key={t} value={t}>
                        {CERT_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Issue Date</label>
                  <input
                    type="date"
                    value={issuedOn}
                    onChange={(e) => setIssuedOn(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Remarks (Optional)</label>
                  <textarea
                    rows={3}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="e.g., Passed SSC 2026 with GPA 5.00"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-slate-900 px-5 py-2 font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {saving ? 'Issuing…' : 'Issue & Save'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
