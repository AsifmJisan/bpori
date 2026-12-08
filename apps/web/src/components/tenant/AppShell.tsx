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
  KeyRound,
  ShieldAlert,
  Loader2,
  ChevronDown,
  Award,
  MessageSquare,
} from 'lucide-react';
import { SchoolCrest } from './SchoolCrest';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import { useLang } from '@/lib/tenant/i18n';
import { useTenant } from '@/lib/tenant/context';
import {
  clearTenantCache,
  tenantApiFetch,
  tenantHref,
  type TenantAuthUser,
  type TenantSchoolSummary,
} from '@/lib/tenant/api';
import { signOut } from '@/lib/supabase/client';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

interface SidebarContentProps {
  school: TenantSchoolSummary | null;
  user: TenantAuthUser | null;
  navGroups: NavGroup[];
  schoolSlug: string;
  portalLabel: string;
  signOutLabel: string;
  isActive: (targetHref: string) => boolean;
  onCloseDrawer: () => void;
  onOpenChangePassword: () => void;
  onLogout: () => void;
}

function SidebarContent({
  school,
  user,
  navGroups,
  schoolSlug,
  portalLabel,
  signOutLabel,
  isActive,
  onCloseDrawer,
  onOpenChangePassword,
  onLogout,
}: SidebarContentProps) {
  const homeHref = tenantHref(schoolSlug, '/');
  return (
    <div className="flex h-full flex-col border-r border-slate-800/80 bg-[#0b1120] text-slate-200">
      <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
        <Link href={homeHref} className="flex min-w-0 items-center gap-3">
          <SchoolCrest
            className="h-9 w-9 shrink-0"
            shortCode={school?.shortName}
            year={school?.establishedYear}
          />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-bold tracking-tight text-white">
              {school?.shortName || portalLabel}
            </div>
            <div className="truncate text-[11px] font-medium text-slate-400">
              {school?.schoolName || 'Management System'}
            </div>
          </div>
        </Link>
        <button
          onClick={onCloseDrawer}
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
        <div className="flex items-center justify-between gap-1 rounded-xl bg-slate-900/90 p-2.5 ring-1 ring-slate-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs font-bold text-sky-400 ring-1 ring-slate-700">
              {user?.avatarInitials ?? 'AD'}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-100">
                {user?.name ?? 'Administrator'}
              </div>
              <div className="truncate text-[11px] capitalize text-slate-400">
                {user?.role?.replace('_', ' ') ?? 'Member'}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={onOpenChangePassword}
              title="Change Password"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-sky-400"
            >
              <KeyRound className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onLogout}
              title={signOutLabel}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const params = useParams<{ schoolSlug: string }>();
  const schoolSlug = params?.schoolSlug ?? '';
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const { lang, setLang, t } = useLang();
  const { status, user, school, errorMessage, hasPermission } = useTenant();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lookupOpen, setLookupOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const redirectedRef = React.useRef('');

  useEffect(() => {
    setDrawerOpen(false);
    setProfileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (status === 'unauthenticated' && schoolSlug && redirectedRef.current !== schoolSlug) {
      redirectedRef.current = schoolSlug;
      router.replace(tenantHref(schoolSlug, '/login'));
    } else if (status !== 'unauthenticated') {
      redirectedRef.current = '';
    }
  }, [status, schoolSlug, router]);

  async function handleLogout() {
    clearTenantCache();
    await signOut().catch(() => {});
    router.replace(tenantHref(schoolSlug, '/login'));
  }

  if (status === 'loading' || status === 'unauthenticated') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] px-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <Loader2 className="mx-auto mb-3 h-7 w-7 animate-spin text-blue-700" />
          <h2 className="text-sm font-bold text-slate-900">
            {status === 'unauthenticated' ? 'Redirecting to Sign In…' : 'Verifying Portal Access…'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Checking your authenticated Bpori session and institution permissions.
          </p>
          {status === 'unauthenticated' && schoolSlug && (
            <Link
              href={tenantHref(schoolSlug, '/login')}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Go to Sign In
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (status === 'forbidden' || status === 'inactive' || status === 'not_found') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] px-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-7 text-center shadow-lg">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="text-base font-extrabold text-slate-900">
            {status === 'not_found'
              ? 'Institution Not Found'
              : status === 'inactive'
              ? 'Portal Inactive'
              : 'Access Restricted'}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {errorMessage || 'You do not have permission to access this institution portal.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/dashboard"
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Bpori Dashboard
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign Out &amp; Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const href = (sub: string) => tenantHref(schoolSlug, sub);
  const canStudents = hasPermission('view_students');
  const canAdmissions = hasPermission('manage_admissions') || hasPermission('add_students');
  const canAdmitCards = hasPermission('generate_marksheets');
  const canCertificates = hasPermission('manage_certificates') || hasPermission('generate_marksheets');
  const canAttendance = hasPermission('manage_attendance');
  const canAssignments = hasPermission('manage_assignments');
  const canExams = hasPermission('manage_exams') || hasPermission('enter_marks') || hasPermission('view_results');
  const canComms = hasPermission('send_communications');
  const canStaff = hasPermission('manage_staff');
  const canFinance = hasPermission('manage_payments') || hasPermission('view_reports');
  const canConfig = hasPermission('manage_settings') || hasPermission('manage_notices') || hasPermission('manage_classes');

  const navGroups: NavGroup[] = [
    {
      label: 'Overview',
      items: [
        { href: href('/'), label: t('dashboard'), icon: LayoutDashboard },
        ...(canStudents ? [{ href: href('/students'), label: t('students'), icon: Users }] : []),
        ...(canAdmissions ? [{ href: href('/admissions'), label: t('admission'), icon: UserPlus }] : []),
        ...(canAdmitCards ? [{ href: href('/admit-cards'), label: t('admitCard'), icon: IdCard }] : []),
        ...(canCertificates ? [{ href: href('/certificates'), label: 'Certificates', icon: Award }] : []),
      ],
    },
    ...(canAttendance || canAssignments || canExams || canComms || canStaff
      ? [
          {
            label: 'Academics & Outreach',
            items: [
              ...(canAttendance ? [{ href: href('/attendance'), label: t('attendance'), icon: CalendarCheck }] : []),
              ...(canAssignments ? [{ href: href('/assignments'), label: t('assignments'), icon: ClipboardList }] : []),
              ...(canExams ? [{ href: href('/exams'), label: t('exams'), icon: FileText }] : []),
              ...(canComms ? [{ href: href('/communication'), label: 'Communication', icon: MessageSquare }] : []),
              ...(canStaff ? [{ href: href('/teachers'), label: t('teachers'), icon: GraduationCap }] : []),
              ...(canStaff ? [{ href: href('/staff'), label: t('staffManage'), icon: Briefcase }] : []),
            ],
          },
        ]
      : []),
    ...(canFinance
      ? [
          {
            label: 'Finance & Accounts',
            items: [
              { href: href('/finance'), label: t('finance'), icon: Wallet },
              { href: href('/payments'), label: t('payment'), icon: CreditCard },
              { href: href('/transactions'), label: t('transactions'), icon: ArrowLeftRight },
              { href: href('/accounting'), label: t('accounting'), icon: Calculator },
            ],
          },
        ]
      : []),
    ...(canConfig
      ? [
          {
            label: 'Configuration',
            items: [
              { href: href('/settings'), label: t('academicSettings'), icon: Settings },
              { href: href('/school'), label: t('landingPage'), icon: Globe },
            ],
          },
        ]
      : []),
  ];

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

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">
        <SidebarContent
          school={school}
          user={user}
          navGroups={navGroups}
          schoolSlug={schoolSlug}
          portalLabel={t('schoolPortal')}
          signOutLabel={t('signOut')}
          isActive={isActive}
          onCloseDrawer={() => setDrawerOpen(false)}
          onOpenChangePassword={() => setPwModalOpen(true)}
          onLogout={handleLogout}
        />
      </aside>

      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="animate-slide-in-left relative z-10 w-72 max-w-[82vw] shadow-2xl">
            <SidebarContent
              school={school}
              user={user}
              navGroups={navGroups}
              schoolSlug={schoolSlug}
              portalLabel={t('schoolPortal')}
              signOutLabel={t('signOut')}
              isActive={isActive}
              onCloseDrawer={() => setDrawerOpen(false)}
              onOpenChangePassword={() => {
                setDrawerOpen(false);
                setPwModalOpen(true);
              }}
              onLogout={handleLogout}
            />
          </div>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:pl-64 print:pl-0">
        <header className="no-print sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-15 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                onClick={() => setDrawerOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex min-w-0 items-center gap-2 lg:hidden">
                <SchoolCrest
                  className="h-8 w-8 shrink-0"
                  shortCode={school?.shortName}
                  year={school?.establishedYear}
                />
                <div className="min-w-0 leading-tight">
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

            <div className="relative flex items-center gap-2">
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

              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg border border-slate-200/90 bg-slate-50/80 py-1 pl-1.5 pr-2.5 transition hover:border-slate-300 hover:bg-white"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white">
                  {user?.avatarInitials ?? 'AD'}
                </div>
                <div className="hidden text-left leading-tight md:block">
                  <div className="text-xs font-semibold text-slate-800">
                    {user?.name ?? 'Administrator'}
                  </div>
                  <div className="text-[10px] capitalize text-slate-500">
                    {user?.role?.replace('_', ' ') ?? 'Member'}
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setProfileMenuOpen(false)}
                  />
                  <div className="absolute right-0 top-full z-40 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                    <div className="border-b border-slate-100 px-3 py-2">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {user?.name ?? 'Administrator'}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">{user?.email}</div>
                    </div>
                    <div className="py-1">
                      <Link
                        href={href('/school')}
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                        <span>View Public Website</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setPwModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <KeyRound className="h-3.5 w-3.5 text-slate-400" />
                        <span>Change Password</span>
                      </button>
                      <Link
                        href="/dashboard"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <ArrowLeft className="h-3.5 w-3.5 text-slate-400" />
                        <span>Bpori Platform Home</span>
                      </Link>
                    </div>
                    <div className="border-t border-slate-100 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          handleLogout();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>{t('signOut')}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-8 print:p-0">
          {children}
        </main>
      </div>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden">
        <div className="grid grid-cols-5 items-center py-1.5">
          {[
            { href: href('/'), label: 'Home', icon: LayoutDashboard },
            { href: href('/students'), label: 'Students', icon: Users },
            { href: href('/admit-cards'), label: 'Admit', icon: IdCard },
            ...(canFinance
              ? [{ href: href('/finance'), label: 'Finance', icon: Wallet }]
              : [{ href: href('/attendance'), label: 'Attend', icon: CalendarCheck }]),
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

      <ChangePasswordModal open={pwModalOpen} onClose={() => setPwModalOpen(false)} />
    </div>
  );
}
