'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  UserPlus,
  IdCard,
  GraduationCap,
  Briefcase,
  ClipboardList,
  FileText,
  Wallet,
  CreditCard,
  ArrowLeftRight,
  Calculator,
  CalendarCheck,
  Settings,
  Globe,
  Menu,
  X,
  Search,
  LogOut,
  ChevronRight,
  Languages,
  ExternalLink,
  ArrowLeft,
} from 'lucide-react';
import { SchoolCrest } from './SchoolCrest';
import { useLang } from '@/lib/tenant/i18n';
import { tenantApiFetch, tenantHref } from '@/lib/tenant/api';

interface UserInfo {
  id: string;
  name: string;
  email: string;
  role: string;
  avatarInitials: string;
}

interface SchoolSummary {
  schoolName: string;
  shortName: string;
  address: string;
  establishedYear?: string;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const params = useParams<{ schoolSlug: string }>();
  const schoolSlug = params?.schoolSlug ?? '';
  const pathname = usePathname();
  const router = useRouter();
  const { lang, setLang, t } = useLang();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [school, setSchool] = useState<SchoolSummary | null>(null);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);

  useEffect(() => {
    if (!schoolSlug) return;
    tenantApiFetch<{ user: UserInfo }>(schoolSlug, '/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => {});
    tenantApiFetch<{ settings: SchoolSummary | null }>(schoolSlug, '/public/landing')
      .then((res) => {
        if (res.settings) setSchool(res.settings);
      })
      .catch(() => {});
  }, [schoolSlug]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  const href = (sub: string) => tenantHref(schoolSlug, sub);

  const navGroups = [
    {
      label: 'Overview',
      items: [
        { href: href('/'), label: t('dashboard'), icon: LayoutDashboard },
        { href: href('/students'), label: t('students'), icon: Users },
        { href: href('/admissions'), label: t('admission'), icon: UserPlus },
        { href: href('/admit-cards'), label: t('admitCard'), icon: IdCard },
      ],
    },
    {
      label: 'Academics',
      items: [
        { href: href('/attendance'), label: t('attendance'), icon: CalendarCheck },
        { href: href('/assignments'), label: t('assignments'), icon: ClipboardList },
        { href: href('/exams'), label: t('exams'), icon: FileText },
        { href: href('/teachers'), label: t('teachers'), icon: GraduationCap },
        { href: href('/staff'), label: t('staffManage'), icon: Briefcase },
      ],
    },
    {
      label: 'Finance & Accounts',
      items: [
        { href: href('/finance'), label: t('finance'), icon: Wallet },
        { href: href('/payments'), label: t('payment'), icon: CreditCard },
        { href: href('/transactions'), label: t('transactions'), icon: ArrowLeftRight },
        { href: href('/accounting'), label: t('accounting'), icon: Calculator },
      ],
    },
    {
      label: 'Configuration',
      items: [
        { href: href('/settings'), label: t('academicSettings'), icon: Settings },
        { href: href('/school'), label: t('landingPage'), icon: Globe },
      ],
    },
  ];

  async function handleLogout() {
    await tenantApiFetch(schoolSlug, '/auth/logout', { method: 'POST' }).catch(() => {});
    router.push(href('/login'));
  }

  async function handleQuickLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!lookupQuery.trim()) return;
    setLookupLoading(true);
    setLookupError('');
    try {
      const res = await tenantApiFetch<{ student: { id: string } }>(
        schoolSlug,
        `/students/lookup?q=${encodeURIComponent(lookupQuery.trim())}`
      );
      setLookupOpen(false);
      setLookupQuery('');
      router.push(href(`/students/${res.student.id}`));
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Student not found');
    } finally {
      setLookupLoading(false);
    }
  }

  const isActive = (targetHref: string) => {
    if (targetHref === href('/')) return pathname === href('/');
    return pathname.startsWith(targetHref);
  };

  const SidebarContent = () => (
    <div className="flex h-full flex-col border-r border-slate-800/80 bg-[#0b1120] text-slate-200">
      <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
        <Link href={href('/')} className="flex items-center gap-3 min-w-0">
          <SchoolCrest
            className="h-9 w-9 shrink-0"
            shortCode={school?.shortName}
            year={school?.establishedYear}
          />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-bold tracking-tight text-white">
              {school?.shortName || t('schoolPortal')}
            </div>
            <div className="truncate text-[11px] font-medium text-slate-400">
              {school?.schoolName || 'Management System'}
            </div>
          </div>
        </Link>
        <button
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`group flex items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium transition-all duration-150 ${
                      active
                        ? 'bg-slate-800/90 text-white shadow-2xs ring-1 ring-slate-700/80'
                        : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon
                        className={`h-4 w-4 shrink-0 transition-colors ${
                          active ? 'text-sky-400' : 'text-slate-500 group-hover:text-slate-300'
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {active && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-2 border-t border-slate-800/90 p-3">
        <Link
          href="/dashboard"
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 hover:bg-slate-800/60 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Bpori Platform Dashboard</span>
        </Link>
        <div className="flex items-center justify-between rounded-xl bg-slate-900/90 p-2.5 ring-1 ring-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs font-bold text-sky-400 ring-1 ring-slate-700">
              {user?.avatarInitials ?? 'AD'}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-100">
                {user?.name ?? 'Administrator'}
              </div>
              <div className="truncate text-[11px] capitalize text-slate-400">
                {user?.role?.replace('_', ' ') ?? 'Admin'}
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            title={t('signOut')}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <SidebarContent />
      </aside>

      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="animate-slide-in-left relative z-10 w-72 max-w-[82vw] shadow-2xl">
            <SidebarContent />
          </div>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:pl-64 print:pl-0">
        <header className="no-print sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={() => setDrawerOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2 lg:hidden min-w-0">
                <SchoolCrest
                  className="h-8 w-8 shrink-0"
                  shortCode={school?.shortName}
                  year={school?.establishedYear}
                />
                <div className="leading-tight min-w-0">
                  <div className="truncate text-sm font-bold text-slate-900">
                    {school?.shortName || 'Portal'}
                  </div>
                  {school?.address && (
                    <div className="truncate text-[10px] text-slate-500">{school.address}</div>
                  )}
                </div>
              </div>

              <button
                onClick={() => setLookupOpen(true)}
                className="hidden items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500 transition hover:border-slate-300 hover:bg-white sm:inline-flex md:w-72"
              >
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <span className="truncate">Lookup student by ID, roll, or name...</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setLookupOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 sm:hidden"
                aria-label="Quick student lookup"
              >
                <Search className="h-4 w-4" />
              </button>

              <button
                onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                title="Switch Language"
              >
                <Languages className="h-3.5 w-3.5 text-slate-500" />
                <span>{lang === 'en' ? 'বাংলা' : 'EN'}</span>
              </button>

              <Link
                href={href('/school')}
                className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 sm:inline-flex"
              >
                <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                <span>Public Site</span>
              </Link>

              <div className="flex items-center gap-2 rounded-lg border border-slate-200/90 bg-slate-50/70 py-1 pl-1.5 pr-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white">
                  {user?.avatarInitials ?? 'AD'}
                </div>
                <div className="hidden text-left leading-tight md:block">
                  <div className="text-xs font-semibold text-slate-800">
                    {user?.name ?? 'Administrator'}
                  </div>
                  <div className="text-[10px] capitalize text-slate-500">
                    {user?.role?.replace('_', ' ') ?? 'Admin'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="animate-fade-up mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-8 print:p-0">
          {children}
        </main>
      </div>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden">
        <div className="grid grid-cols-5 items-center py-1.5">
          {[
            { href: href('/'), label: 'Home', icon: LayoutDashboard },
            { href: href('/students'), label: 'Students', icon: Users },
            { href: href('/admit-cards'), label: 'Admit', icon: IdCard },
            { href: href('/finance'), label: 'Finance', icon: Wallet },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = isActive(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium transition ${
                  active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <div
                  className={`rounded-lg px-3 py-1 transition ${
                    active ? 'bg-blue-50 text-blue-700' : ''
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span>{tab.label}</span>
              </Link>
            );
          })}
          <button
            onClick={() => setDrawerOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-800"
          >
            <div className="rounded-lg px-3 py-1">
              <Menu className="h-4 w-4" />
            </div>
            <span>More</span>
          </button>
        </div>
      </nav>

      {lookupOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 p-4 pt-20 backdrop-blur-xs">
          <div className="animate-scale-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">Student Lookup</h3>
                <p className="text-xs text-slate-500">
                  Search by Student ID, Class Roll, or Full Name
                </p>
              </div>
              <button
                onClick={() => {
                  setLookupOpen(false);
                  setLookupError('');
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleQuickLookup} className="space-y-3">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  autoFocus
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder="Enter Student ID, Roll, or Name..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
              {lookupError && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {lookupError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLookupOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {lookupLoading ? 'Searching...' : 'Open Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
