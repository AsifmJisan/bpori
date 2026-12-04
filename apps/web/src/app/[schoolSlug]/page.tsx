'use client';

import { useParams } from 'next/navigation';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  BookOpen,
  AlertCircle,
  Banknote,
  CalendarCheck,
  CreditCard,
  UserCheck,
  PlusCircle,
  IdCard,
  Inbox,
  TrendingUp,
  Bell,
  Calendar,
  ArrowUpRight,
  ChevronRight,
  Settings,
} from 'lucide-react';
import { AppShell } from '@/components/tenant/AppShell';
import { tenantApiFetch, formatBDT, formatDateShort, tenantHref } from '@/lib/tenant/api';
import { useLang } from '@/lib/tenant/i18n';

interface DashboardData {
  school: {
    schoolName: string;
    currentSession: string;
    address: string;
  } | null;
  kpis: {
    totalStudents: number;
    totalClasses: number;
    totalTeachers: number;
    pendingAdmissions: number;
    totalDue: number;
    thisMonthPaid: number;
  };
  classStats: {
    id: string;
    name: string;
    category: string;
    studentCount: number;
    monthlyFee: string;
  }[];
  recentPayments: {
    id: string;
    receiptNo: string;
    amount: string;
    method: string;
    paidAt: string;
    studentId: string;
    studentCode: string;
    studentName: string;
    className: string;
  }[];
  upcomingExams: {
    id: string;
    title: string;
    term: string;
    startDate: string;
    status: string;
  }[];
  latestNotices: {
    id: string;
    title: string;
    content: string;
    category: string;
    publishedAt: string;
  }[];
  todayAttendance?: {
    status: string;
    total: number;
  }[];
}

export default function DashboardPage() {
  const { schoolSlug = '' } = useParams<{ schoolSlug: string }>();
  const { t, lang } = useLang();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [classTab, setClassTab] = useState<'active' | 'all' | 'coaching'>('all');

  useEffect(() => {
    if (!schoolSlug) return;
    setLoading(true);
    setError('');
    tenantApiFetch<DashboardData>(schoolSlug, '/dashboard/summary')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard summary.'))
      .finally(() => setLoading(false));
  }, [schoolSlug]);

  const allClasses = data?.classStats ?? [];
  const activeCount = allClasses.filter((c) => c.studentCount > 0).length;
  const coachingCount = allClasses.filter((c) => c.category === 'coaching').length;

  const filteredClasses = allClasses.filter((c) => {
    if (classTab === 'active') return c.studentCount > 0;
    if (classTab === 'coaching') return c.category === 'coaching';
    return true;
  });

  const maxClassStudents = Math.max(1, ...allClasses.map((c) => c.studentCount));
  const attMap = new Map((data?.todayAttendance ?? []).map((a) => [a.status, a.total]));
  const todayPresent = attMap.get('present') ?? 0;
  const todayLate = attMap.get('late') ?? 0;
  const todayAbsent = attMap.get('absent') ?? 0;
  const todayTotalMarked = todayPresent + todayLate + todayAbsent + (attMap.get('leave') ?? 0);

  return (
    <AppShell>
      <div className="space-y-6">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}
        {/* Executive Header Banner */}
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-800/80 bg-gradient-to-br from-slate-900 via-slate-900 to-[#172554] p-5 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <div className="mb-1.5 inline-flex items-center gap-2 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
              <span>
                {data?.school?.currentSession
                  ? `Session ${data.school.currentSession}`
                  : 'Administrative Console'}
              </span>
              {data?.school?.address ? (
                <>
                  <span className="text-slate-600">|</span>
                  <span>{data.school.address}</span>
                </>
              ) : null}
            </div>
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
              {t('dashboard')}
            </h1>
            <p className="mt-0.5 text-xs text-slate-300 sm:text-sm">
              {data?.school?.schoolName ?? 'School Management Portal'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href={tenantHref(schoolSlug, '/admit-cards')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100 active:scale-[0.98]"
            >
              <IdCard className="h-4 w-4 text-blue-700" />
              <span>{t('admitCard')}</span>
            </Link>
            <Link
              href={tenantHref(schoolSlug, '/payments')}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-700 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-blue-600 active:scale-[0.98]"
            >
              <CreditCard className="h-4 w-4" />
              <span>{lang === 'bn' ? 'পেমেন্ট গ্রহণ' : 'Collect Payment'}</span>
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <Link
            href={tenantHref(schoolSlug, '/students')}
            className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
          >
            <div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono-num sm:text-3xl">
                {loading ? '—' : data?.kpis.totalStudents ?? 0}
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-500">
                {t('totalStudents')}
              </div>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700 transition-colors group-hover:bg-blue-700 group-hover:text-white">
              <Users className="h-5 w-5" />
            </div>
          </Link>

          <Link
            href={tenantHref(schoolSlug, '/settings')}
            className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
          >
            <div>
              <div className="text-2xl font-extrabold text-slate-900 font-mono-num sm:text-3xl">
                {loading ? '—' : data?.kpis.totalClasses ?? 0}
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-500">
                {t('totalClasses')}
              </div>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition-colors group-hover:bg-slate-900 group-hover:text-white">
              <BookOpen className="h-5 w-5" />
            </div>
          </Link>

          <Link
            href={tenantHref(schoolSlug, '/finance?tab=dues')}
            className="group flex items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
          >
            <div className="min-w-0">
              <div className="whitespace-nowrap text-lg font-extrabold text-rose-700 font-mono-num sm:text-xl xl:text-[21px]">
                {loading ? '—' : formatBDT(data?.kpis.totalDue ?? 0)}
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-500">
                {t('totalDue')}
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-700 transition-colors group-hover:bg-rose-700 group-hover:text-white">
              <AlertCircle className="h-5 w-5" />
            </div>
          </Link>

          <Link
            href={tenantHref(schoolSlug, '/transactions')}
            className="group flex items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
          >
            <div className="min-w-0">
              <div className="whitespace-nowrap text-lg font-extrabold text-emerald-700 font-mono-num sm:text-xl xl:text-[21px]">
                {loading ? '—' : formatBDT(data?.kpis.thisMonthPaid ?? 0)}
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-500">
                {t('thisMonthPaid')}
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-700 group-hover:text-white">
              <Banknote className="h-5 w-5" />
            </div>
          </Link>
        </div>

        {/* Quick Actions */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">{t('quickActions')}</h2>
            <span className="text-[11px] font-medium text-slate-400">
              Direct Shortcuts
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <Link
              href={tenantHref(schoolSlug, '/attendance')}
              className="group flex items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 transition-all duration-150 hover:border-blue-300 hover:bg-white hover:shadow-xs active:scale-[0.99]"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 transition-colors group-hover:bg-blue-700 group-hover:text-white">
                <CalendarCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-800 sm:text-sm">
                  {t('attendance')}
                </div>
                <div className="truncate text-[11px] text-slate-500">Mark daily register</div>
              </div>
            </Link>

            <Link
              href={tenantHref(schoolSlug, '/payments')}
              className="group flex items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 transition-all duration-150 hover:border-emerald-300 hover:bg-white hover:shadow-xs active:scale-[0.99]"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-700 group-hover:text-white">
                <CreditCard className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-800 sm:text-sm">
                  {lang === 'bn' ? 'পেমেন্ট' : 'Collect Fee'}
                </div>
                <div className="truncate text-[11px] text-slate-500">Issue receipt</div>
              </div>
            </Link>

            <Link
              href={tenantHref(schoolSlug, '/finance?tab=dues')}
              className="group flex items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 transition-all duration-150 hover:border-rose-300 hover:bg-white hover:shadow-xs active:scale-[0.99]"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-700 transition-colors group-hover:bg-rose-700 group-hover:text-white">
                <UserCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-800 sm:text-sm">
                  {lang === 'bn' ? 'বকেয়া তালিকা' : 'Due List'}
                </div>
                <div className="truncate text-[11px] text-slate-500">Pending balances</div>
              </div>
            </Link>

            <Link
              href={tenantHref(schoolSlug, '/finance?action=previous-due')}
              className="group flex items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 transition-all duration-150 hover:border-slate-400 hover:bg-white hover:shadow-xs active:scale-[0.99]"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-200/70 text-slate-800 transition-colors group-hover:bg-slate-900 group-hover:text-white">
                <PlusCircle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-800 sm:text-sm">
                  {lang === 'bn' ? 'পূর্বের বকেয়া যুক্ত করা' : 'Previous Due'}
                </div>
                <div className="truncate text-[11px] text-slate-500">Add arrears</div>
              </div>
            </Link>
          </div>
        </section>

        {/* Today's Operations Strip */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <Link
            href={tenantHref(schoolSlug, '/attendance')}
            className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-2xs transition hover:border-slate-300"
          >
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Today&apos;s Attendance</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 font-mono-num">
                {loading
                  ? '—'
                  : todayTotalMarked > 0
                  ? `${todayPresent} Present • ${todayLate} Late • ${todayAbsent} Absent`
                  : 'Not marked yet'}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </Link>

          <Link
            href={tenantHref(schoolSlug, '/teachers')}
            className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-2xs transition hover:border-slate-300"
          >
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Faculty Members</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 font-mono-num">
                {loading ? '—' : `${data?.kpis.totalTeachers ?? 0} Registered Teacher(s)`}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </Link>

          <Link
            href={tenantHref(schoolSlug, '/admissions')}
            className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-2xs transition hover:border-slate-300"
          >
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Pending Admissions</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 font-mono-num">
                {loading ? '—' : `${data?.kpis.pendingAdmissions ?? 0} Application(s)`}
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-slate-400" />
          </Link>
        </div>

        {/* Main 2-column grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Class Statistics */}
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
              <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
                    <TrendingUp className="h-4 w-4" />
                  </div>
                  <h2 className="text-sm font-bold text-slate-900 sm:text-base">
                    {t('classStatistics')}
                  </h2>
                </div>
                <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      { id: 'all', label: `All (${allClasses.length})` },
                      { id: 'active', label: `Active (${activeCount})` },
                      { id: 'coaching', label: `Coaching (${coachingCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setClassTab(tab.id)}
                      className={`rounded-md px-2.5 py-1 transition ${
                        classTab === tab.id
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-slate-100 p-3 sm:p-4">
                {loading ? (
                  <div className="space-y-3 py-4">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-10 animate-pulse rounded-xl bg-slate-100" />
                    ))}
                  </div>
                ) : filteredClasses.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                      <BookOpen className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-semibold text-slate-700">
                      No classes configured yet
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-slate-500">
                      Create your academic classes and sections in Academic Settings to begin enrolling students.
                    </p>
                    <Link
                      href={tenantHref(schoolSlug, '/settings')}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      <span>Configure Classes</span>
                    </Link>
                  </div>
                ) : (
                  filteredClasses.map((cls) => {
                    const pct = Math.round((cls.studentCount / maxClassStudents) * 100);
                    return (
                      <Link
                        key={cls.id}
                        href={tenantHref(schoolSlug, `/students?classId=${cls.id}`)}
                        className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-slate-50"
                      >
                        <div className="w-36 shrink-0 sm:w-44">
                          <div className="truncate text-sm font-semibold text-slate-800 group-hover:text-blue-700">
                            {cls.name}
                          </div>
                          <div className="text-[11px] capitalize text-slate-400">
                            {cls.category} — {formatBDT(cls.monthlyFee)}/mo
                          </div>
                        </div>
                        <div className="flex-1">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-blue-700 transition-all duration-500 ease-out"
                              style={{ width: `${Math.max(pct, cls.studentCount > 0 ? 6 : 0)}%` }}
                            />
                          </div>
                        </div>
                        <span
                          className={`inline-flex min-w-9 items-center justify-center rounded-lg px-2.5 py-1 text-xs font-bold font-mono-num ${
                            cls.studentCount > 0
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {cls.studentCount}
                        </span>
                      </Link>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-6 lg:col-span-5">
            {/* Recent Payments */}
            <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-emerald-700" />
                  <h2 className="text-sm font-bold text-slate-900">{t('recentPayments')}</h2>
                </div>
                <Link
                  href={tenantHref(schoolSlug, '/transactions')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                >
                  <span>View all</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="p-4">
                {!data || data.recentPayments.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                      <Inbox className="h-5 w-5" />
                    </div>
                    <p className="text-xs font-medium text-slate-500">
                      {t('noRecentPayments')}
                    </p>
                    <Link
                      href={tenantHref(schoolSlug, '/payments')}
                      className="mt-3 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                    >
                      <span>Record Payment</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {data.recentPayments.map((p) => (
                      <Link
                        key={p.id}
                        href={tenantHref(schoolSlug, `/students/${p.studentId}`)}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 transition hover:border-slate-200 hover:bg-slate-100/70"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-slate-800">
                            {p.studentName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {p.className} — {p.receiptNo} ({p.method.toUpperCase()})
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-sm font-bold text-emerald-700 font-mono-num">
                            {formatBDT(p.amount)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {formatDateShort(p.paidAt)}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Upcoming Exams */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-slate-700" />
                  <h2 className="text-sm font-bold text-slate-900">Examinations</h2>
                </div>
                <Link
                  href={tenantHref(schoolSlug, '/exams')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Manage
                </Link>
              </div>
              {(data?.upcomingExams ?? []).length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No examinations scheduled yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data!.upcomingExams.map((ex) => (
                    <div
                      key={ex.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-800">{ex.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {ex.term} — {formatDateShort(ex.startDate)}
                        </div>
                      </div>
                      <span className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                        {ex.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Latest Notices */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-slate-700" />
                  <h2 className="text-sm font-bold text-slate-900">Notice Board</h2>
                </div>
                <Link
                  href={tenantHref(schoolSlug, '/settings?section=notices')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Publish
                </Link>
              </div>
              {(data?.latestNotices ?? []).length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No notices published yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data!.latestNotices.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-xl border border-slate-100 bg-slate-50/60 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-800">{n.title}</span>
                        <span className="rounded bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                          {n.category}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-500">{n.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
