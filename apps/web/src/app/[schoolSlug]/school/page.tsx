'use client';

import { useParams } from 'next/navigation';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  MapPin,
  Phone,
  Mail,
  Bell,
  Users,
  BookOpen,
  Award,
  CheckCircle2,
  ArrowRight,
  Building2,
} from 'lucide-react';
import { SchoolCrest } from '@/components/tenant/SchoolCrest';
import { tenantApiFetch, tenantHref } from '@/lib/tenant/api';

interface LandingData {
  settings: {
    schoolName: string;
    shortName?: string;
    tagline: string;
    address: string;
    phone: string;
    email: string;
    website: string;
    establishedYear: string;
    heroTitle: string;
    heroSubtitle: string;
    principalName: string;
    principalMessage: string;
    admissionOpen: boolean;
  } | null;
  notices: {
    id: string;
    title: string;
    content: string;
    category: string;
  }[];
  classes: { id: string; name: string; category: string }[];
  stats: {
    students: number;
    teachers: number;
    classes: number;
    founded: string;
  };
}

export default function PublicSchoolPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const [data, setData] = useState<LandingData | null>(null);
  const [applicantName, setApplicantName] = useState('');
  const [applyingClassId, setApplyingClassId] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!schoolSlug) return;
    setError('');
    tenantApiFetch<LandingData>(schoolSlug, '/public/landing')
      .then((res) => {
        setData(res);
        if (res.classes[0]) setApplyingClassId(String(res.classes[0].id));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load school website.'));
  }, [schoolSlug]);

  async function handleApply(e: React.FormEvent) {
    e.preventDefault();
    if (!applyingClassId) return;
    setError('');
    try {
      await tenantApiFetch(schoolSlug, '/public/admissions', {
        method: 'POST',
        body: JSON.stringify({
          applicantName,
          applyingClassId: applyingClassId,
          guardianName,
          guardianPhone,
        }),
      });
      setSubmitted(true);
      setApplicantName('');
      setGuardianName('');
      setGuardianPhone('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit application.');
    }
  }

  const s = data?.settings;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Public Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-3 min-w-0">
            <SchoolCrest
              className="h-9 w-9 shrink-0"
              shortCode={s?.shortName}
              year={s?.establishedYear}
            />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-extrabold text-slate-900 sm:text-base">
                {s?.schoolName || 'Educational Institution'}
              </div>
              {(s?.address || s?.establishedYear) && (
                <div className="truncate text-[11px] text-slate-500">
                  {[s?.address, s?.establishedYear ? `Est. ${s.establishedYear}` : '']
                    .filter(Boolean)
                    .join(' | ')}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href="#admission"
              className="hidden rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 sm:inline-block"
            >
              Apply Online
            </a>
            <Link
              href={tenantHref(schoolSlug, '/login')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800"
            >
              <span>Portal Sign In</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="border-b border-slate-800 bg-gradient-to-br from-[#0b1120] via-slate-900 to-[#172554] py-16 text-white sm:py-22">
        <div className="animate-fade-up mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-md border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-semibold text-amber-300">
              <Building2 className="h-3.5 w-3.5" />
              <span>
                {s?.admissionOpen
                  ? 'Admissions Open'
                  : s?.tagline || 'Official Academic Portal'}
              </span>
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
              {s?.heroTitle || s?.schoolName || 'Academic Portal'}
            </h1>
            {s?.heroSubtitle && (
              <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                {s.heroSubtitle}
              </p>
            )}
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href="#admission"
                className="rounded-xl bg-amber-500 px-5 py-3 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 sm:text-sm"
              >
                Admission Inquiry
              </a>
              <Link
                href={tenantHref(schoolSlug, '/')}
                className="rounded-xl border border-slate-700 bg-slate-800/70 px-5 py-3 text-xs font-bold text-white transition hover:bg-slate-800 sm:text-sm"
              >
                Staff &amp; Admin Portal
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3.5 lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
              <Users className="mb-2 h-5 w-5 text-sky-400" />
              <div className="text-2xl font-extrabold font-mono-num">
                {data?.stats.students ?? 0}
              </div>
              <div className="text-xs text-slate-400">Enrolled Students</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
              <BookOpen className="mb-2 h-5 w-5 text-emerald-400" />
              <div className="text-2xl font-extrabold font-mono-num">
                {data?.stats.classes ?? 0}
              </div>
              <div className="text-xs text-slate-400">Academic Classes</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
              <GraduationCap className="mb-2 h-5 w-5 text-amber-400" />
              <div className="text-2xl font-extrabold font-mono-num">
                {data?.stats.teachers ?? 0}
              </div>
              <div className="text-xs text-slate-400">Faculty Members</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
              <Award className="mb-2 h-5 w-5 text-slate-300" />
              <div className="text-2xl font-extrabold font-mono-num">
                {data?.stats.founded || '—'}
              </div>
              <div className="text-xs text-slate-400">Established</div>
            </div>
          </div>
        </div>
      </section>

      {error && !data && (
        <div className="mx-auto mt-6 max-w-6xl px-4">
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        </div>
      )}

      {/* Notices + Principal + Online Admission */}
      <section className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-14 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div>
            <div className="mb-4 flex items-center gap-2">
              <Bell className="h-5 w-5 text-slate-800" />
              <h2 className="text-xl font-extrabold text-slate-900">Campus Notice Board</h2>
            </div>
            {(data?.notices ?? []).length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                No notices have been published yet.
              </div>
            ) : (
              <div className="space-y-3">
                {data!.notices.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
                      <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                        {n.category}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{n.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {s?.principalMessage && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
                Principal&apos;s Message
              </h3>
              <p className="mt-2 text-sm italic leading-relaxed text-slate-700">
                &ldquo;{s.principalMessage}&rdquo;
              </p>
              {s.principalName && (
                <div className="mt-3 text-xs font-bold text-slate-900">
                  — {s.principalName}, Principal
                </div>
              )}
            </div>
          )}
        </div>

        {/* Admission Inquiry Form */}
        <div id="admission" className="lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-extrabold text-slate-900">Online Admission Inquiry</h2>
            <p className="mt-1 text-xs text-slate-500">
              Submit student details for review by the admissions office.
            </p>

            {submitted ? (
              <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
                <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-700" />
                <div className="text-sm font-bold text-emerald-900">Application Received</div>
                <p className="mt-1 text-xs text-emerald-700">
                  Your admission inquiry has been recorded.
                </p>
                <button
                  onClick={() => setSubmitted(false)}
                  className="mt-3 text-xs font-bold text-blue-700 underline"
                >
                  Submit another inquiry
                </button>
              </div>
            ) : s && !s.admissionOpen ? (
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-xs font-medium text-amber-900">
                Online admissions are currently closed for this session. Please check back later or contact the school office directly.
              </div>
            ) : (data?.classes ?? []).length === 0 ? (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-5 text-center text-xs text-slate-500">
                Online admission forms will open once academic classes are configured in Academic Settings.
              </div>
            ) : (
              <form onSubmit={handleApply} className="mt-5 space-y-3.5">
                <input
                  required
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="Student Full Name *"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
                />
                <select
                  value={applyingClassId}
                  onChange={(e) => setApplyingClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
                >
                  {(data?.classes ?? []).map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  placeholder="Parent / Guardian Name *"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
                />
                <input
                  required
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                  placeholder="Contact Phone *"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-blue-700 focus:bg-white"
                />
                {error && (
                  <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full rounded-xl bg-slate-900 py-3 text-sm font-bold text-white shadow-2xs transition hover:bg-slate-800"
                >
                  Submit Admission Inquiry
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row">
          <div className="flex flex-wrap items-center gap-4">
            {s?.address && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-slate-700" />
                {s.address}
              </span>
            )}
            {s?.phone && (
              <span className="inline-flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-slate-700" />
                {s.phone}
              </span>
            )}
            {s?.email && (
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-slate-700" />
                {s.email}
              </span>
            )}
          </div>
          <div>
            © {new Date().getFullYear()} {s?.schoolName || 'School Management Portal'}
          </div>
        </div>
      </footer>
    </div>
  );
}
