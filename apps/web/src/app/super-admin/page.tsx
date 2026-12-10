'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Edit3,
  ExternalLink,
  Globe,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
  AlertTriangle,
} from 'lucide-react';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import type { Database } from '@/lib/supabase/database.types';
import { generateCode } from '@/lib/utils/ids';
import {
  getMyMemberships,
  getMyProfile,
  getSession,
  getSupabaseClient,
  signOut,
} from '@/lib/supabase/client';
import { formatBDT, formatDateShort } from '@/lib/tenant/api';

type AdminSection = 'overview' | 'schools' | 'users' | 'students' | 'billing' | 'audit' | 'security';

interface SuperStudentRow {
  id: string;
  institution_id: string;
  student_code: string;
  full_name: string;
  roll_number: string | null;
  academic_group: string | null;
  phone: string | null;
  guardian_phone: string | null;
  status: string;
  classes?: { name: string } | { name: string }[] | null;
  institutions?: { name: string; slug: string } | { name: string; slug: string }[] | null;
}

interface InstitutionRow {
  id: string;
  slug: string;
  code: string;
  name: string;
  short_name: string;
  tagline: string;
  institution_type: string;
  eiin: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  website: string;
  established_year: string;
  current_session: string;
  hero_title: string;
  hero_subtitle: string;
  principal_name: string;
  principal_message: string;
  admission_open: boolean;
  desired_plan_code: string;
  status: string;
  created_at: string;
  studentCount?: number;
  activeSub?: {
    id: string;
    plan_id: string;
    plan_name: string;
    status: string;
    expires_at: string;
  } | null;
}

interface PlanRow {
  id: string;
  code: string;
  name: string;
  price_bdt: number;
  duration_days: number;
  student_limit: number;
  staff_limit: number;
  is_active?: boolean;
}

interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  approval_status?: string;
  is_active: boolean;
  created_at: string;
}

interface MemberRow {
  member_id: string;
  user_id: string;
  role: string;
  is_active: boolean;
  email: string;
  full_name: string;
  approval_status: string;
}

interface PaymentRow {
  id: string;
  institution_id: string;
  plan_id: string;
  amount_bdt: number;
  method: string;
  transaction_ref: string;
  status: string;
  created_at: string;
  institutions?: { name: string; slug: string } | { name: string; slug: string }[];
  subscription_plans?: { name: string } | { name: string }[];
}

interface AuditLogRow {
  id: string;
  institution_id: string | null;
  actor_user_id: string | null;
  actor_role: string;
  action: string;
  target_table: string;
  target_id: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

const RESERVED_SLUGS = new Set([
  'api',
  'auth',
  'auth-callback',
  'dashboard',
  'login',
  'register',
  'reset-password',
  'super-admin',
  'admin',
  '_next',
]);

const SECTION_META: Record<AdminSection, { title: string; subtitle: string }> = {
  overview: {
    title: 'Platform Overview',
    subtitle: 'Real-time metrics, pending queues, and recent tenant activity across Bpori',
  },
  schools: {
    title: 'Schools & Tenants',
    subtitle: 'Create, configure, suspend, or launch school websites at bpori.com/<slug>',
  },
  users: {
    title: 'Users & Approvals',
    subtitle: 'Approve users to create schools, manage access status, and clean up test accounts',
  },
  students: {
    title: 'All Students',
    subtitle: 'Search, inspect, and manage student records across every institution on Bpori',
  },
  billing: {
    title: 'Plans & Billing',
    subtitle: 'Configure subscription plans, monitor tenant renewals, and verify payments',
  },
  audit: {
    title: 'Audit Trail',
    subtitle: 'Chronological record of platform actions and administrative changes',
  },
  security: {
    title: 'Account & Security',
    subtitle: 'Manage your Bpori Super Admin credentials and workspace settings',
  },
};

export default function SuperAdminPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<AdminSection>('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [adminIdentity, setAdminIdentity] = useState({
    name: 'Super Admin',
    email: '',
    initials: 'SA',
  });

  const [institutions, setInstitutions] = useState<InstitutionRow[]>([]);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [allStudents, setAllStudents] = useState<SuperStudentRow[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentInstFilter, setStudentInstFilter] = useState('all');
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [teamTarget, setTeamTarget] = useState<InstitutionRow | null>(null);
  const [teamMembers, setTeamMembers] = useState<MemberRow[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [stats, setStats] = useState({
    totalInstitutions: 0,
    activeInstitutions: 0,
    pendingInstitutions: 0,
    suspendedInstitutions: 0,
    totalStudents: 0,
    totalTeachers: 0,
    totalStaff: 0,
    pendingPayments: 0,
    pendingUsers: 0,
  });

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'pending' | 'approved' | 'suspended'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');
  const [banner, setBanner] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);

  // Create / Edit Tenant Modal
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<InstitutionRow | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formShortName, setFormShortName] = useState('');
  const [formType, setFormType] = useState('school');
  const [formEiin, setFormEiin] = useState('');
  const [formContact, setFormContact] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formTagline, setFormTagline] = useState('');
  const [formEstablished, setFormEstablished] = useState('2026');
  const [formPlanCode, setFormPlanCode] = useState('standard');
  const [formStatus, setFormStatus] = useState('active');
  const [formAdmissionOpen, setFormAdmissionOpen] = useState(true);
  const [formSeedClasses, setFormSeedClasses] = useState(true);
  const [formAdminEmail, setFormAdminEmail] = useState('');
  const [formAdminPassword, setFormAdminPassword] = useState('');
  const [savingTenant, setSavingTenant] = useState(false);

  // Subscription Modal
  const [subTarget, setSubTarget] = useState<InstitutionRow | null>(null);
  const [subPlanId, setSubPlanId] = useState('');
  const [subDays, setSubDays] = useState('365');
  const [subStatus, setSubStatus] = useState('active');
  const [subSaving, setSubSaving] = useState(false);

  // Plan Create / Edit Modal
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PlanRow | null>(null);
  const [planName, setPlanName] = useState('');
  const [planCode, setPlanCode] = useState('');
  const [planPrice, setPlanPrice] = useState('2500');
  const [planDays, setPlanDays] = useState('30');
  const [planStudentLimit, setPlanStudentLimit] = useState('500');
  const [planStaffLimit, setPlanStaffLimit] = useState('50');
  const [savingPlan, setSavingPlan] = useState(false);

  // Assign Admin Modal
  const [adminTarget, setAdminTarget] = useState<InstitutionRow | null>(null);
  const [assignEmail, setAssignEmail] = useState('');
  const [assignPassword, setAssignPassword] = useState('');
  const [assignName, setAssignName] = useState('');
  const [assignRole, setAssignRole] = useState('institution_admin');
  const [assigning, setAssigning] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    const supabase = getSupabaseClient();

    const [
      { data: instRows, error: instErr },
      { data: planRows },
      { data: subRows },
      { data: payRows },
      { data: profileRows },
      { data: studentRows },
      { count: totalStudentCount },
      { count: teacherCount },
      { count: staffCount },
      { data: logRows },
    ] = await Promise.all([
      supabase.from('institutions').select('*').order('created_at', { ascending: false }),
      supabase.from('subscription_plans').select('*').order('sort_order'),
      supabase
        .from('subscriptions')
        .select('id, institution_id, plan_id, status, expires_at, subscription_plans(name)')
        .order('created_at', { ascending: false }),
      supabase
        .from('payments')
        .select(
          'id, institution_id, plan_id, amount_bdt, method, transaction_ref, status, created_at, institutions(name, slug), subscription_plans(name)'
        )
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('students')
        .select('id, institution_id, student_code, full_name, roll_number, academic_group, phone, guardian_phone, status, classes(name), institutions(name, slug)')
        .order('created_at', { ascending: false })
        .limit(250),
      supabase.from('students').select('*', { count: 'exact', head: true }),
      supabase.from('teachers').select('*', { count: 'exact', head: true }),
      supabase.from('staff').select('*', { count: 'exact', head: true }),
      supabase
        .from('audit_logs')
        .select('id, institution_id, actor_user_id, actor_role, action, target_table, target_id, metadata, created_at')
        .order('created_at', { ascending: false })
        .limit(40),
    ]);

    if (instErr) {
      setBanner({ text: instErr.message, type: 'err' });
      setLoading(false);
      return;
    }

    const stCountMap = new Map<string, number>();
    const instList = (instRows ?? []) as unknown as InstitutionRow[];
    await Promise.all(
      instList.map(async (inst) => {
        const { count } = await supabase
          .from('students')
          .select('*', { count: 'exact', head: true })
          .eq('institution_id', inst.id);
        stCountMap.set(inst.id, count ?? 0);
      })
    );

    const subMap = new Map<string, InstitutionRow['activeSub']>();
    for (const sub of subRows ?? []) {
      if (subMap.has(sub.institution_id)) continue;
      const planObj = Array.isArray(sub.subscription_plans)
        ? sub.subscription_plans[0]
        : sub.subscription_plans;
      subMap.set(sub.institution_id, {
        id: sub.id,
        plan_id: sub.plan_id,
        plan_name: (planObj as { name?: string } | null)?.name ?? 'Plan',
        status: sub.status,
        expires_at: sub.expires_at,
      });
    }

    const hydrated = ((instRows ?? []) as unknown as InstitutionRow[]).map((inst) => ({
      ...inst,
      studentCount: stCountMap.get(inst.id) ?? 0,
      activeSub: subMap.get(inst.id) ?? null,
    }));

    const loadedProfiles = (profileRows ?? []) as ProfileRow[];
    const loadedPayments = (payRows ?? []) as unknown as PaymentRow[];

    setInstitutions(hydrated);
    setPlans((planRows ?? []) as unknown as PlanRow[]);
    setPayments(loadedPayments);
    setProfiles(loadedProfiles);
    setAllStudents((studentRows ?? []) as SuperStudentRow[]);
    setAuditLogs((logRows ?? []) as unknown as AuditLogRow[]);

    setStats({
      totalInstitutions: hydrated.length,
      activeInstitutions: hydrated.filter((i) => i.status === 'active').length,
      pendingInstitutions: hydrated.filter((i) => i.status === 'pending').length,
      suspendedInstitutions: hydrated.filter((i) => i.status === 'suspended').length,
      totalStudents: totalStudentCount ?? 0,
      totalTeachers: teacherCount ?? 0,
      totalStaff: staffCount ?? 0,
      pendingPayments: loadedPayments.filter((p) => p.status === 'pending').length,
      pendingUsers: loadedProfiles.filter((p) => (p.approval_status ?? 'approved') === 'pending').length,
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    (async () => {
      const session = await getSession();
      if (!session) {
        router.replace('/');
        return;
      }
      const [memberships, profile] = await Promise.all([getMyMemberships(), getMyProfile()]);
      const isSuper = memberships.some((m) => m.role === 'super_admin');
      if (!isSuper) {
        router.replace('/dashboard');
        return;
      }
      const name =
        profile?.full_name?.trim() ||
        (session.user.user_metadata?.full_name as string | undefined) ||
        session.user.email?.split('@')[0] ||
        'Super Admin';
      const initials =
        name
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0]?.toUpperCase() ?? '')
          .join('') || 'SA';
      setAdminIdentity({ name, email: session.user.email ?? '', initials });
      setAuthorized(true);
      await loadData();
    })();
  }, [router, loadData]);

  function openCreateModal() {
    setEditingTenant(null);
    setSlugTouched(false);
    setFormName('');
    setFormSlug('');
    setFormCode(generateCode('BPORI', { includeYear: false, sliceLength: 4 }));
    setFormShortName('');
    setFormType('school');
    setFormEiin('');
    setFormContact('');
    setFormPhone('');
    setFormEmail('');
    setFormAddress('');
    setFormTagline('Academic Excellence & Character Formation');
    setFormEstablished(String(new Date().getFullYear()));
    setFormPlanCode(plans[0]?.code ?? 'standard');
    setFormStatus('active');
    setFormAdmissionOpen(true);
    setFormSeedClasses(true);
    setFormAdminEmail('');
    setFormAdminPassword('');
    setTenantModalOpen(true);
  }

  function openEditModal(inst: InstitutionRow) {
    setEditingTenant(inst);
    setSlugTouched(true);
    setFormName(inst.name);
    setFormSlug(inst.slug);
    setFormCode(inst.code);
    setFormShortName(inst.short_name);
    setFormType(inst.institution_type);
    setFormEiin(inst.eiin);
    setFormContact(inst.contact_person);
    setFormPhone(inst.phone);
    setFormEmail(inst.email);
    setFormAddress(inst.address);
    setFormTagline(inst.tagline);
    setFormEstablished(inst.established_year || '2026');
    setFormPlanCode(inst.desired_plan_code || 'standard');
    setFormStatus(inst.status);
    setFormAdmissionOpen(inst.admission_open);
    setFormSeedClasses(false);
    setFormAdminEmail('');
    setFormAdminPassword('');
    setTenantModalOpen(true);
  }

  async function provisionAdminAccount(
    institutionId: string,
    email: string,
    password: string,
    fullName: string,
    role: string
  ) {
    const session = await getSession();
    if (!session) throw new Error('Session expired');

    const res = await fetch('/api/super-admin/provision-admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ institutionId, email, password, fullName, role }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string; note?: string };
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to assign user');
    }
    return data;
  }

  async function handleSaveTenant(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);

    const cleanSlug = slugify(formSlug);
    if (!cleanSlug || cleanSlug.length < 2 || RESERVED_SLUGS.has(cleanSlug)) {
      setBanner({
        text: `Slug "${cleanSlug}" is invalid or reserved. Choose a school slug like "oxford" or "dhaka-public".`,
        type: 'err',
      });
      return;
    }

    setSavingTenant(true);
    try {
      const supabase = getSupabaseClient();
      const session = await getSession();

      const payload = {
        name: formName.trim(),
        slug: cleanSlug,
        code: formCode.trim().toUpperCase(),
        short_name: formShortName.trim() || formName.trim().slice(0, 6).toUpperCase(),
        institution_type: formType,
        eiin: formEiin.trim(),
        contact_person: formContact.trim(),
        phone: formPhone.trim(),
        email: formEmail.trim().toLowerCase(),
        address: formAddress.trim(),
        tagline: formTagline.trim(),
        established_year: formEstablished.trim() || '2026',
        desired_plan_code: formPlanCode,
        status: formStatus,
        admission_open: formAdmissionOpen,
        approved_by: formStatus === 'active' ? session?.user.id ?? null : null,
        approved_at: formStatus === 'active' ? new Date().toISOString() : null,
      };

      if (editingTenant) {
        const { error } = await supabase
          .from('institutions')
          .update(payload as unknown as Database['public']['Tables']['institutions']['Update'])
          .eq('id', editingTenant.id);
        if (error) throw new Error(error.message);

        await supabase.from('audit_logs').insert({
          institution_id: editingTenant.id,
          actor_user_id: session?.user.id ?? null,
          actor_role: 'super_admin',
          action: 'update_institution',
          target_table: 'institutions',
          target_id: editingTenant.id,
          metadata: { slug: cleanSlug, status: formStatus },
        } as unknown as Database['public']['Tables']['audit_logs']['Insert']);
        setBanner({ text: `Updated ${formName.trim()} (/${cleanSlug}).`, type: 'ok' });
      } else {
        const { data: created, error } = await supabase
          .from('institutions')
          .insert({
            ...payload,
            created_by: session?.user.id ?? null,
          } as unknown as Database['public']['Tables']['institutions']['Insert'])
          .select('*')
          .single();
        if (error) throw new Error(error.message);

        const { error: provErr } = await supabase.rpc('provision_institution_defaults', {
          p_institution_id: created.id,
          p_seed_sample_classes: formSeedClasses,
        });
        if (provErr) throw new Error(provErr.message);

        const selectedPlan = plans.find((p) => p.code === formPlanCode) ?? plans[0];
        if (selectedPlan) {
          const expires = new Date();
          expires.setDate(expires.getDate() + (selectedPlan.duration_days || 365));
          await supabase.from('subscriptions').insert({
            institution_id: created.id,
            plan_id: selectedPlan.id,
            status: formStatus === 'active' ? 'active' : 'pending',
            expires_at: expires.toISOString(),
          });
        }

        let adminNote = '';
        if (formAdminEmail.trim()) {
          try {
            await provisionAdminAccount(
              created.id,
              formAdminEmail.trim(),
              formAdminPassword.trim(),
              formContact.trim(),
              'institution_admin'
            );
            adminNote = ` Admin ${formAdminEmail.trim()} assigned.`;
          } catch (admErr) {
            adminNote = ` (School created, but admin provisioning note: ${
              admErr instanceof Error ? admErr.message : String(admErr)
            })`;
          }
        }

        await supabase.from('audit_logs').insert({
          institution_id: created.id,
          actor_user_id: session?.user.id ?? null,
          actor_role: 'super_admin',
          action: 'create_institution',
          target_table: 'institutions',
          target_id: created.id,
          metadata: { slug: cleanSlug, name: formName.trim() },
        } as unknown as Database['public']['Tables']['audit_logs']['Insert']);

        setBanner({
          text: `School website live at /${cleanSlug} and /${cleanSlug}/school!${adminNote}`,
          type: 'ok',
        });
      }

      setTenantModalOpen(false);
      await loadData();
    } catch (err) {
      setBanner({
        text: err instanceof Error ? err.message : 'Failed to save institution',
        type: 'err',
      });
    } finally {
      setSavingTenant(false);
    }
  }

  async function handleStatusChange(inst: InstitutionRow, nextStatus: string) {
    setBanner(null);
    const supabase = getSupabaseClient();
    const session = await getSession();
    const { error } = await supabase
      .from('institutions')
      .update({
        status: nextStatus,
        approved_by: nextStatus === 'active' ? session?.user.id ?? null : inst.status === 'active' ? undefined : null,
        approved_at: nextStatus === 'active' ? new Date().toISOString() : undefined,
      } as unknown as Database['public']['Tables']['institutions']['Update'])
      .eq('id', inst.id);
    if (error) {
      setBanner({ text: error.message, type: 'err' });
      return;
    }

    await supabase.from('audit_logs').insert({
      institution_id: inst.id,
      actor_user_id: session?.user.id ?? null,
      actor_role: 'super_admin',
      action: `status_${nextStatus}`,
      target_table: 'institutions',
      target_id: inst.id,
      metadata: { previous_status: inst.status, next_status: nextStatus },
    } as unknown as Database['public']['Tables']['audit_logs']['Insert']);

    setBanner({ text: `${inst.name} is now ${nextStatus}.`, type: 'ok' });
    await loadData();
  }

  async function handleDeleteTenant(inst: InstitutionRow) {
    if (!window.confirm(`Permanently delete "${inst.name}" (/${inst.slug}) and all its data? This cannot be undone.`)) {
      return;
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('institutions').delete().eq('id', inst.id);
    if (error) {
      setBanner({ text: error.message, type: 'err' });
      return;
    }
    setBanner({ text: `Deleted ${inst.name}.`, type: 'ok' });
    await loadData();
  }

  async function handleSaveSubscription(e: React.FormEvent) {
    e.preventDefault();
    if (!subTarget) return;
    setSubSaving(true);
    try {
      const supabase = getSupabaseClient();
      const expires = new Date();
      expires.setDate(expires.getDate() + Math.max(1, Number(subDays) || 30));
      const { error } = await supabase.from('subscriptions').insert({
        institution_id: subTarget.id,
        plan_id: subPlanId || plans[0]?.id,
        status: subStatus as Database['public']['Tables']['subscriptions']['Row']['status'],
        expires_at: expires.toISOString(),
      });
      if (error) throw new Error(error.message);

      const chosenPlan = plans.find((p) => p.id === subPlanId);
      if (chosenPlan) {
        await supabase
          .from('institutions')
          .update({ desired_plan_code: chosenPlan.code } as unknown as Database['public']['Tables']['institutions']['Update'])
          .eq('id', subTarget.id);
      }

      setBanner({ text: `Subscription updated for ${subTarget.name}.`, type: 'ok' });
      setSubTarget(null);
      await loadData();
    } catch (err) {
      setBanner({
        text: err instanceof Error ? err.message : 'Failed to update subscription',
        type: 'err',
      });
    } finally {
      setSubSaving(false);
    }
  }

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    setSavingPlan(true);
    setBanner(null);
    try {
      const supabase = getSupabaseClient();
      const payload = {
        name: planName.trim(),
        code: slugify(planCode || planName),
        price_bdt: Math.max(0, Number(planPrice) || 0),
        duration_days: Math.max(1, Number(planDays) || 30),
        student_limit: Math.max(1, Number(planStudentLimit) || 500),
        staff_limit: Math.max(1, Number(planStaffLimit) || 50),
      };
      if (editingPlan) {
        const { error } = await supabase
          .from('subscription_plans')
          .update(payload as unknown as Database['public']['Tables']['subscription_plans']['Update'])
          .eq('id', editingPlan.id);
        if (error) throw new Error(error.message);
        setBanner({ text: `Updated plan "${payload.name}".`, type: 'ok' });
      } else {
        const { error } = await supabase
          .from('subscription_plans')
          .insert(payload as unknown as Database['public']['Tables']['subscription_plans']['Insert']);
        if (error) throw new Error(error.message);
        setBanner({ text: `Created plan "${payload.name}".`, type: 'ok' });
      }
      setPlanModalOpen(false);
      await loadData();
    } catch (err) {
      setBanner({ text: err instanceof Error ? err.message : 'Failed to save plan', type: 'err' });
    } finally {
      setSavingPlan(false);
    }
  }

  async function handleVerifyPayment(
    paymentId: string,
    instId: string,
    nextStatus: 'verified' | 'rejected'
  ) {
    const supabase = getSupabaseClient();
    const session = await getSession();
    const { error } = await supabase
      .from('payments')
      .update({
        status: nextStatus,
        verified_by: session?.user.id ?? null,
        verified_at: new Date().toISOString(),
      })
      .eq('id', paymentId);
    if (error) {
      setBanner({ text: error.message, type: 'err' });
      return;
    }
    if (nextStatus === 'verified') {
      await supabase.from('institutions').update({ status: 'active' }).eq('id', instId);
    }
    setBanner({ text: `Payment marked ${nextStatus}.`, type: 'ok' });
    await loadData();
  }

  async function loadTeamMembers(inst: InstitutionRow) {
    setTeamTarget(inst);
    setTeamLoading(true);
    const { data, error } = await getSupabaseClient().rpc('list_institution_members', {
      p_institution_id: inst.id,
    });
    if (error) {
      setBanner({ text: error.message, type: 'err' });
      setTeamMembers([]);
    } else {
      setTeamMembers((data ?? []) as unknown as MemberRow[]);
    }
    setTeamLoading(false);
  }

  async function handleFireMember(instId: string, userId: string, hardDelete = false) {
    if (!hardDelete && !window.confirm('Fire this member from the school portal?')) return;
    if (hardDelete && !window.confirm('Permanently remove this member from the school?')) return;
    const { error } = await getSupabaseClient().rpc('fire_institution_member', {
      p_institution_id: instId,
      p_user_id: userId,
      p_hard_delete: hardDelete,
    });
    if (error) {
      setBanner({ text: error.message, type: 'err' });
      return;
    }
    setBanner({
      text: hardDelete ? 'Member removed from school.' : 'Member fired (deactivated).',
      type: 'ok',
    });
    if (teamTarget) await loadTeamMembers(teamTarget);
    await loadData();
  }

  async function handleReassignMember(instId: string, emailAddr: string, roleName: string) {
    const { error } = await getSupabaseClient().rpc('assign_institution_member_by_email', {
      p_institution_id: instId,
      p_email: emailAddr,
      p_role: roleName,
    });
    if (error) {
      setBanner({ text: error.message, type: 'err' });
      return;
    }
    setBanner({ text: `Assigned ${emailAddr} as ${roleName}.`, type: 'ok' });
    if (teamTarget) await loadTeamMembers(teamTarget);
    await loadData();
  }

  async function handleProfileApproval(
    userId: string,
    nextStatus: 'approved' | 'rejected' | 'suspended'
  ) {
    const supabase = getSupabaseClient();
    const session = await getSession();
    let { error } = await supabase
      .from('profiles')
      .update({
        approval_status: nextStatus,
        is_active: nextStatus === 'approved',
        approved_by: nextStatus === 'approved' ? session?.user.id ?? null : null,
        approved_at: nextStatus === 'approved' ? new Date().toISOString() : null,
      })
      .eq('id', userId);
    if (error && error.message.includes('is_active')) {
      const retry = await supabase
        .from('profiles')
        .update({
          approval_status: nextStatus,
          approved_by: nextStatus === 'approved' ? session?.user.id ?? null : null,
          approved_at: nextStatus === 'approved' ? new Date().toISOString() : null,
        })
        .eq('id', userId);
      error = retry.error;
    }
    if (error) {
      setBanner({ text: error.message, type: 'err' });
      return;
    }
    setBanner({
      text:
        nextStatus === 'approved'
          ? 'User approved to create schools.'
          : `Account status set to ${nextStatus}.`,
      type: 'ok',
    });
    await loadData();
  }

  async function handleDeleteUserAccount(prof: ProfileRow) {
    if (!window.confirm(`Delete user account "${prof.email}"?`)) return;
    const session = await getSession();
    if (!session) return;
    const res = await fetch('/api/super-admin/users', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ userId: prof.id }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      setBanner({ text: data.error ?? 'Failed to delete user', type: 'err' });
      return;
    }
    setBanner({ text: `Deleted account ${prof.email}.`, type: 'ok' });
    await loadData();
  }

  async function handleAssignAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (!adminTarget) return;
    setAssigning(true);
    try {
      await provisionAdminAccount(
        adminTarget.id,
        assignEmail.trim(),
        assignPassword.trim(),
        assignName.trim(),
        assignRole
      );
      setBanner({
        text: `Assigned ${assignEmail.trim()} as ${assignRole} for ${adminTarget.name}.`,
        type: 'ok',
      });
      if (teamTarget && teamTarget.id === adminTarget.id) {
        await loadTeamMembers(teamTarget);
      }
      setAdminTarget(null);
      setAssignEmail('');
      setAssignPassword('');
      setAssignName('');
      await loadData();
    } catch (err) {
      setBanner({ text: err instanceof Error ? err.message : 'Failed to assign user', type: 'err' });
    } finally {
      setAssigning(false);
    }
  }

  const filteredInstitutions = institutions.filter((inst) => {
    if (statusFilter !== 'all' && inst.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      inst.name.toLowerCase().includes(q) ||
      inst.slug.toLowerCase().includes(q) ||
      inst.code.toLowerCase().includes(q) ||
      inst.email.toLowerCase().includes(q) ||
      inst.phone.toLowerCase().includes(q)
    );
  });

  const filteredProfiles = profiles.filter((prof) => {
    const st = prof.approval_status ?? 'approved';
    if (userFilter !== 'all' && st !== userFilter) return false;
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      prof.email.toLowerCase().includes(q) ||
      (prof.full_name || '').toLowerCase().includes(q)
    );
  });

  const filteredPayments = payments.filter((p) => {
    if (paymentFilter !== 'all' && p.status !== paymentFilter) return false;
    return true;
  });

  const instLookup = new Map(institutions.map((i) => [i.id, i]));
  const profileLookup = new Map(profiles.map((p) => [p.id, p]));

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-500">
        Verifying Super Admin access…
      </div>
    );
  }

  const navGroups: {
    label: string;
    items: {
      id: AdminSection;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
    }[];
  }[] = [
    {
      label: 'Platform Control',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        {
          id: 'schools',
          label: 'Schools & Tenants',
          icon: Building2,
          badge: stats.pendingInstitutions || undefined,
        },
        {
          id: 'users',
          label: 'Users & Approvals',
          icon: Users,
          badge: stats.pendingUsers || undefined,
        },
        {
          id: 'students',
          label: 'Students',
          icon: GraduationCap,
        },
      ],
    },
    {
      label: 'Revenue & Governance',
      items: [
        {
          id: 'billing',
          label: 'Plans & Billing',
          icon: CreditCard,
          badge: stats.pendingPayments || undefined,
        },
        { id: 'audit', label: 'Audit Logs', icon: Activity },
      ],
    },
    {
      label: 'Account',
      items: [{ id: 'security', label: 'Account & Security', icon: KeyRound }],
    },
  ];

  const renderSidebar = () => (
    <div className="flex h-full flex-col border-r border-slate-800/80 bg-[#0b1120] text-slate-200">
      <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-xs font-extrabold text-white shadow-sm">
            BP
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-bold tracking-tight text-white">বই পড়ি · Bpori</div>
            <div className="truncate text-[11px] font-medium text-sky-400">Platform Admin</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Close sidebar"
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
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-[13px] font-medium transition ${
                      active
                        ? 'bg-slate-800/95 text-white ring-1 ring-slate-700/80'
                        : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-sky-400' : 'text-slate-500'}`} />
                      <span>{item.label}</span>
                    </span>
                    {item.badge ? (
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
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
          <span>User Workspace</span>
        </Link>
        <div className="flex items-center justify-between gap-1 rounded-xl bg-slate-900/90 p-2.5 ring-1 ring-slate-800">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs font-bold text-sky-400 ring-1 ring-slate-700">
              {adminIdentity.initials}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-100">{adminIdentity.name}</div>
              <div className="truncate text-[10px] text-slate-400">Super Admin</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => setPwModalOpen(true)}
              title="Change Password"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-sky-400"
            >
              <KeyRound className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                router.replace('/');
              }}
              title="Sign Out"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const sectionInfo = SECTION_META[activeSection];

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{renderSidebar()}</aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[82vw] shadow-2xl">{renderSidebar()}</div>
        </div>
      )}

      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Clean Minimal Top Bar */}
        <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">
                  {sectionInfo.title}
                </h1>
                <p className="hidden truncate text-xs text-slate-500 sm:block">
                  {sectionInfo.subtitle}
                </p>
              </div>
            </div>

            <div className="relative flex items-center gap-2">
              <button
                type="button"
                onClick={() => loadData()}
                title="Refresh data"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 py-1 pl-1.5 pr-2.5 hover:border-slate-300 hover:bg-white"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-[11px] font-bold text-white">
                  {adminIdentity.initials}
                </div>
                <div className="hidden text-left leading-tight md:block">
                  <div className="text-xs font-semibold text-slate-800">{adminIdentity.name}</div>
                  <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700">
                    <ShieldCheck className="h-3 w-3" />
                    <span>Super Admin</span>
                  </div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileMenuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setProfileMenuOpen(false)} />
                  <div className="absolute right-0 top-full z-40 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                    <div className="border-b border-slate-100 px-3 py-2">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {adminIdentity.name}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">{adminIdentity.email}</div>
                    </div>
                    <div className="py-1">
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
                        <span>User Workspace</span>
                      </Link>
                    </div>
                    <div className="border-t border-slate-100 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          setProfileMenuOpen(false);
                          await signOut();
                          router.replace('/');
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6">
          {banner && (
            <div
              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium ${
                banner.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              <span>{banner.text}</span>
              <button
                onClick={() => setBanner(null)}
                className="text-xs font-bold opacity-70 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* OVERVIEW SECTION */}
          {activeSection === 'overview' && (
            <div className="space-y-6">
              {/* Executive Banner */}
              <div className="flex flex-col gap-4 rounded-2xl border border-slate-800/80 bg-gradient-to-br from-slate-900 via-slate-900 to-[#172554] p-6 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 px-2.5 py-0.5 text-[11px] font-bold text-sky-300">
                    Bpori Multi-Tenant SaaS
                  </span>
                  <h2 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">
                    Welcome back, {adminIdentity.name}
                  </h2>
                  <p className="mt-1 text-xs text-slate-300 sm:text-sm">
                    Provision schools, approve educators, manage billing, and monitor tenant health from one console.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-500"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create School Website</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUserFilter('pending');
                      setActiveSection('users');
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Users className="h-4 w-4 text-sky-400" />
                    <span>Pending Approvals ({stats.pendingUsers})</span>
                  </button>
                </div>
              </div>

              {/* Platform KPIs */}
              <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
                {[
                  {
                    label: 'Institutions',
                    value: stats.totalInstitutions,
                    sub: `${stats.activeInstitutions} active · ${stats.pendingInstitutions} pending · ${stats.suspendedInstitutions} suspended`,
                    icon: Building2,
                    onClick: () => setActiveSection('schools'),
                  },
                  {
                    label: 'Enrolled Students',
                    value: stats.totalStudents,
                    sub: 'Across all active tenants',
                    icon: Users,
                    onClick: () => setActiveSection('schools'),
                  },
                  {
                    label: 'Teachers & Staff',
                    value: stats.totalTeachers + stats.totalStaff,
                    sub: `${stats.totalTeachers} teachers · ${stats.totalStaff} staff`,
                    icon: GraduationCap,
                    onClick: () => setActiveSection('schools'),
                  },
                  {
                    label: 'Action Queue',
                    value: stats.pendingUsers + stats.pendingInstitutions + stats.pendingPayments,
                    sub: `${stats.pendingUsers} users · ${stats.pendingPayments} payments pending`,
                    icon: Briefcase,
                    onClick: () =>
                      setActiveSection(stats.pendingUsers > 0 ? 'users' : 'billing'),
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.label}
                      type="button"
                      onClick={card.onClick}
                      className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition hover:border-blue-300 hover:shadow-sm"
                    >
                      <div className="flex items-center justify-between text-slate-500">
                        <span className="text-xs font-semibold">{card.label}</span>
                        <Icon className="h-4 w-4 text-blue-600" />
                      </div>
                      <div className="mt-2 text-2xl font-extrabold text-slate-900">{card.value}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{card.sub}</div>
                    </button>
                  );
                })}
              </section>

              {/* Attention Queue */}
              {(stats.pendingUsers > 0 || stats.pendingInstitutions > 0 || stats.pendingPayments > 0) && (
                <div className="grid gap-3 md:grid-cols-3">
                  {stats.pendingUsers > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserFilter('pending');
                        setActiveSection('users');
                      }}
                      className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-left hover:bg-amber-50"
                    >
                      <div className="flex items-center gap-3">
                        <AlertTriangle className="h-5 w-5 text-amber-600" />
                        <div>
                          <div className="text-xs font-extrabold text-amber-900">
                            {stats.pendingUsers} Account Approval(s)
                          </div>
                          <div className="text-[11px] text-amber-700">Approve school creation</div>
                        </div>
                      </div>
                      <ArrowUpRight className="h-4 w-4 text-amber-700" />
                    </button>
                  )}
                  {stats.pendingInstitutions > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('pending');
                        setActiveSection('schools');
                      }}
                      className="flex items-center justify-between rounded-2xl border border-blue-200 bg-blue-50/70 p-4 text-left hover:bg-blue-50"
                    >
                      <div className="flex items-center gap-3">
                        <Building2 className="h-5 w-5 text-blue-600" />
                        <div>
                          <div className="text-xs font-extrabold text-blue-900">
                            {stats.pendingInstitutions} Pending School(s)
                          </div>
                          <div className="text-[11px] text-blue-700">Activate tenant portals</div>
                        </div>
                      </div>
                      <ArrowUpRight className="h-4 w-4 text-blue-700" />
                    </button>
                  )}
                  {stats.pendingPayments > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentFilter('pending');
                        setActiveSection('billing');
                      }}
                      className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-left hover:bg-emerald-50"
                    >
                      <div className="flex items-center gap-3">
                        <CreditCard className="h-5 w-5 text-emerald-600" />
                        <div>
                          <div className="text-xs font-extrabold text-emerald-900">
                            {stats.pendingPayments} Payment Verification(s)
                          </div>
                          <div className="text-[11px] text-emerald-700">Verify manual receipts</div>
                        </div>
                      </div>
                      <ArrowUpRight className="h-4 w-4 text-emerald-700" />
                    </button>
                  )}
                </div>
              )}

              {/* Recent Schools & Recent Audit Activity */}
              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-slate-900">Recent Schools</h3>
                    <button
                      type="button"
                      onClick={() => setActiveSection('schools')}
                      className="text-xs font-bold text-blue-700 hover:underline"
                    >
                      Manage all →
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {institutions.slice(0, 5).map((inst) => (
                      <div
                        key={inst.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-900">{inst.name}</div>
                          <div className="text-[11px] text-slate-500">
                            /{inst.slug} · {inst.studentCount ?? 0} students ·{' '}
                            <span className="capitalize font-semibold">{inst.status}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Link
                            href={`/${inst.slug}`}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-50"
                          >
                            Portal
                          </Link>
                          <Link
                            href={`/${inst.slug}/school`}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                          >
                            Site
                          </Link>
                        </div>
                      </div>
                    ))}
                    {institutions.length === 0 && (
                      <p className="py-6 text-center text-xs text-slate-400">No schools registered yet.</p>
                    )}
                  </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-slate-900">Recent Platform Activity</h3>
                    <button
                      type="button"
                      onClick={() => setActiveSection('audit')}
                      className="text-xs font-bold text-blue-700 hover:underline"
                    >
                      View full log →
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {auditLogs.slice(0, 5).map((log) => {
                      const inst = log.institution_id ? instLookup.get(log.institution_id) : null;
                      return (
                        <div
                          key={log.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-800">
                              {log.action.replace(/_/g, ' ')}
                              {inst ? ` · ${inst.name}` : ''}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {log.actor_role || 'system'} · {log.target_table}
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] text-slate-400">
                            {formatDateShort(log.created_at)}
                          </span>
                        </div>
                      );
                    })}
                    {auditLogs.length === 0 && (
                      <p className="py-6 text-center text-xs text-slate-400">No audit entries recorded yet.</p>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* SCHOOLS & TENANTS SECTION */}
          {activeSection === 'schools' && (
            <section className="rounded-2xl border border-slate-200 bg-white shadow-2xs">
              <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, slug, email..."
                      className="rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs outline-none focus:border-blue-600 focus:bg-white"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="pending">Pending</option>
                    <option value="suspended">Suspended</option>
                    <option value="deactivated">Deactivated</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-800"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create School Website</span>
                </button>
              </div>

              {loading ? (
                <div className="p-10 text-center text-sm text-slate-500">Loading institutions…</div>
              ) : filteredInstitutions.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No matching institutions found. Click <strong>Create School Website</strong> to launch one.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Institution &amp; URL</th>
                        <th className="px-4 py-3">Contact</th>
                        <th className="px-4 py-3">Plan &amp; Expiry</th>
                        <th className="px-4 py-3">Students</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredInstitutions.map((inst) => (
                        <tr key={inst.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900">{inst.name}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span className="font-mono">{inst.code}</span>
                              <span>·</span>
                              <Link
                                href={`/${inst.slug}`}
                                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                              >
                                /{inst.slug}
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                              <Link
                                href={`/${inst.slug}/school`}
                                className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                              >
                                <Globe className="h-3 w-3" />
                                Public Site
                              </Link>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-800">{inst.contact_person}</div>
                            <div className="text-[11px] text-slate-500">
                              {inst.phone} · {inst.email}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold capitalize text-slate-800">
                              {inst.activeSub?.plan_name ?? inst.desired_plan_code}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {inst.activeSub?.expires_at
                                ? `Exp: ${formatDateShort(inst.activeSub.expires_at)}`
                                : 'No expiry set'}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-800">{inst.studentCount ?? 0}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                                inst.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : inst.status === 'pending'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {inst.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <button
                                onClick={() => openEditModal(inst)}
                                title="Edit Institution"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>Edit</span>
                              </button>
                              <button
                                onClick={() => loadTeamMembers(inst)}
                                title="Manage Team & Teachers"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <Users className="h-3.5 w-3.5" />
                                <span>Team</span>
                              </button>
                              <button
                                onClick={() => {
                                  setAdminTarget(inst);
                                  setAssignEmail(inst.email);
                                  setAssignName(inst.contact_person);
                                }}
                                title="Assign Admin / Teacher"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <UserPlus className="h-3.5 w-3.5" />
                                <span>Assign</span>
                              </button>
                              <button
                                onClick={() => {
                                  setSubTarget(inst);
                                  setSubPlanId(inst.activeSub?.plan_id ?? plans[0]?.id ?? '');
                                }}
                                title="Manage Subscription"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                <CreditCard className="h-3.5 w-3.5" />
                                <span>Plan</span>
                              </button>
                              {inst.status !== 'active' ? (
                                <button
                                  onClick={() => handleStatusChange(inst, 'active')}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                                >
                                  <PlayCircle className="h-3.5 w-3.5" />
                                  <span>{inst.status === 'pending' ? 'Approve' : 'Activate'}</span>
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleStatusChange(inst, 'suspended')}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                                >
                                  <PauseCircle className="h-3.5 w-3.5" />
                                  <span>Suspend</span>
                                </button>
                              )}
                              <button
                                onClick={() => handleDeleteTenant(inst)}
                                title="Delete Institution"
                                className="inline-flex items-center rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* USERS & APPROVALS SECTION */}
          {activeSection === 'users' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${profiles.length})` },
                      {
                        id: 'pending',
                        label: `Pending (${stats.pendingUsers})`,
                      },
                      {
                        id: 'approved',
                        label: `Approved (${profiles.filter((p) => (p.approval_status ?? 'approved') === 'approved').length})`,
                      },
                      {
                        id: 'suspended',
                        label: `Suspended (${profiles.filter((p) => p.approval_status === 'suspended').length})`,
                      },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setUserFilter(pill.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        userFilter === pill.id
                          ? 'bg-slate-900 text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Filter by name or email..."
                    className="rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4">User</th>
                      <th className="py-2.5 pr-4">Email</th>
                      <th className="py-2.5 pr-4">School Creation Approval</th>
                      <th className="py-2.5 pr-4">Joined</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProfiles.map((prof) => {
                      const statusVal = prof.approval_status ?? 'approved';
                      return (
                        <tr key={prof.id} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4 font-semibold text-slate-900">
                            {prof.full_name || prof.email.split('@')[0]}
                          </td>
                          <td className="py-3 pr-4 font-mono text-[11px] text-slate-600">
                            {prof.email}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                                statusVal === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : statusVal === 'pending'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {statusVal}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-slate-500">
                            {formatDateShort(prof.created_at)}
                          </td>
                          <td className="py-3 text-right">
                            <div className="inline-flex flex-wrap gap-1.5">
                              {statusVal !== 'approved' && (
                                <button
                                  onClick={() => handleProfileApproval(prof.id, 'approved')}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Approve
                                </button>
                              )}
                              {statusVal === 'approved' && (
                                <button
                                  onClick={() => handleProfileApproval(prof.id, 'suspended')}
                                  className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                                >
                                  Suspend
                                </button>
                              )}
                              <button
                                onClick={() => handleDeleteUserAccount(prof)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredProfiles.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-xs text-slate-400">
                          No user accounts match the current filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* ALL STUDENTS SECTION */}
          {activeSection === 'students' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search student by name, code, roll, or phone..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs outline-none focus:border-blue-600 focus:bg-white"
                  />
                </div>
                <select
                  value={studentInstFilter}
                  onChange={(e) => setStudentInstFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  <option value="all">All Institutions ({institutions.length})</option>
                  {institutions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4">Student</th>
                      <th className="py-2.5 pr-4">Institution</th>
                      <th className="py-2.5 pr-4">Class / Group</th>
                      <th className="py-2.5 pr-4">Phone</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allStudents
                      .filter((st) => {
                        if (studentInstFilter !== 'all' && st.institution_id !== studentInstFilter) return false;
                        if (!studentSearch.trim()) return true;
                        const q = studentSearch.toLowerCase();
                        return (
                          st.full_name.toLowerCase().includes(q) ||
                          st.student_code.toLowerCase().includes(q) ||
                          (st.roll_number ?? '').toLowerCase().includes(q) ||
                          (st.phone ?? '').includes(q) ||
                          (st.guardian_phone ?? '').includes(q)
                        );
                      })
                      .map((st) => {
                        const instObj = Array.isArray(st.institutions) ? st.institutions[0] : st.institutions;
                        const clsObj = Array.isArray(st.classes) ? st.classes[0] : st.classes;
                        return (
                          <tr key={st.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-4">
                              <div className="font-bold text-slate-900">{st.full_name}</div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {st.student_code} · Roll {st.roll_number || '—'}
                              </div>
                            </td>
                            <td className="py-2.5 pr-4 font-semibold text-slate-700">
                              {instObj?.name ?? '—'}
                            </td>
                            <td className="py-2.5 pr-4 text-slate-600">
                              {clsObj?.name ?? '—'} · {st.academic_group || 'General'}
                            </td>
                            <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-600">
                              {st.guardian_phone || st.phone || '—'}
                            </td>
                            <td className="py-2.5 pr-4">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                                  st.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {st.status}
                              </span>
                            </td>
                            <td className="py-2.5 text-right">
                              <div className="inline-flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const next = st.status === 'active' ? 'inactive' : 'active';
                                    const { error: upErr } = await getSupabaseClient()
                                      .from('students')
                                      .update({ status: next })
                                      .eq('id', st.id);
                                    if (upErr) {
                                      setBanner({ text: upErr.message, type: 'err' });
                                      return;
                                    }
                                    setBanner({ text: `Student marked ${next}.`, type: 'ok' });
                                    loadData();
                                  }}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                                >
                                  {st.status === 'active' ? 'Deactivate' : 'Activate'}
                                </button>
                                {instObj?.slug && (
                                  <Link
                                    href={`/${instObj.slug}/students/${st.id}`}
                                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white hover:bg-slate-800"
                                  >
                                    <span>Profile</span>
                                    <ExternalLink className="h-3 w-3" />
                                  </Link>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* PLANS & BILLING SECTION */}
          {activeSection === 'billing' && (
            <div className="space-y-6">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">Subscription Plans</h2>
                    <p className="text-xs text-slate-500">
                      Pricing tiers and capacity limits available to Bpori school portals
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPlan(null);
                      setPlanName('');
                      setPlanCode('');
                      setPlanPrice('2500');
                      setPlanDays('30');
                      setPlanStudentLimit('500');
                      setPlanStaffLimit('50');
                      setPlanModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>New Plan</span>
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {plans.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] font-bold uppercase text-blue-700">
                            {p.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPlan(p);
                              setPlanName(p.name);
                              setPlanCode(p.code);
                              setPlanPrice(String(p.price_bdt));
                              setPlanDays(String(p.duration_days));
                              setPlanStudentLimit(String(p.student_limit));
                              setPlanStaffLimit(String(p.staff_limit));
                              setPlanModalOpen(true);
                            }}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Edit plan"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <h3 className="mt-1 text-base font-extrabold text-slate-900">{p.name}</h3>
                        <div className="mt-2 text-2xl font-extrabold text-slate-900 font-mono-num">
                          {formatBDT(p.price_bdt)}
                          <span className="text-xs font-medium text-slate-500">
                            {' '}
                            / {p.duration_days}d
                          </span>
                        </div>
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t border-slate-200/80 pt-3 text-xs text-slate-600">
                        <span>Up to {p.student_limit} students</span>
                        <span>{p.staff_limit} staff</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="mb-4">
                  <h2 className="text-base font-extrabold text-slate-900">
                    Institution Subscriptions ({institutions.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Activate, suspend, mark expired, or extend subscription expiry dates per institution
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-4">Institution</th>
                        <th className="py-2 pr-4">Plan</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 pr-4">Expires</th>
                        <th className="py-2 text-right">Subscription Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {institutions.map((inst) => (
                        <tr key={inst.id}>
                          <td className="py-2.5 pr-4 font-bold text-slate-900">{inst.name}</td>
                          <td className="py-2.5 pr-4">{inst.activeSub?.plan_name ?? 'No Plan'}</td>
                          <td className="py-2.5 pr-4 capitalize font-semibold">
                            {inst.activeSub?.status ?? 'none'}
                          </td>
                          <td className="py-2.5 pr-4 text-slate-500">
                            {inst.activeSub?.expires_at ? formatDateShort(inst.activeSub.expires_at) : '—'}
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="inline-flex flex-wrap gap-1.5">
                              {inst.activeSub ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const base = new Date(
                                        Math.max(Date.now(), new Date(inst.activeSub!.expires_at).getTime())
                                      );
                                      base.setDate(base.getDate() + 30);
                                      const { error: subErr } = await getSupabaseClient()
                                        .from('subscriptions')
                                        .update({ status: 'active', expires_at: base.toISOString() })
                                        .eq('id', inst.activeSub!.id);
                                      if (subErr) setBanner({ text: subErr.message, type: 'err' });
                                      else {
                                        setBanner({ text: `Extended ${inst.name} by 30 days.`, type: 'ok' });
                                        loadData();
                                      }
                                    }}
                                    className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                                  >
                                    Activate / +30d
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const next =
                                        inst.activeSub!.status === 'suspended' ? 'active' : 'suspended';
                                      const { error: subErr } = await getSupabaseClient()
                                        .from('subscriptions')
                                        .update({ status: next })
                                        .eq('id', inst.activeSub!.id);
                                      if (subErr) setBanner({ text: subErr.message, type: 'err' });
                                      else {
                                        setBanner({ text: `${inst.name} subscription ${next}.`, type: 'ok' });
                                        loadData();
                                      }
                                    }}
                                    className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                                  >
                                    {inst.activeSub.status === 'suspended' ? 'Resume' : 'Suspend'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const { error: subErr } = await getSupabaseClient()
                                        .from('subscriptions')
                                        .update({ status: 'expired' })
                                        .eq('id', inst.activeSub!.id);
                                      if (subErr) setBanner({ text: subErr.message, type: 'err' });
                                      else {
                                        setBanner({ text: `${inst.name} subscription marked expired.`, type: 'ok' });
                                        loadData();
                                      }
                                    }}
                                    className="rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                                  >
                                    Expire
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setSubTarget(inst)}
                                  className="rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white"
                                >
                                  Assign Plan
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Subscription Payments ({payments.length})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Verify manual bKash/Nagad/Bank receipts to activate tenant subscriptions
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['all', 'pending', 'verified', 'rejected'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setPaymentFilter(st)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold capitalize ${
                          paymentFilter === st
                            ? 'bg-slate-900 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-4">Institution</th>
                        <th className="py-2 pr-4">Plan</th>
                        <th className="py-2 pr-4">Amount</th>
                        <th className="py-2 pr-4">Method &amp; Ref</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 text-right">Verify</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPayments.map((pay) => {
                        const instObj = Array.isArray(pay.institutions)
                          ? pay.institutions[0]
                          : pay.institutions;
                        const planObj = Array.isArray(pay.subscription_plans)
                          ? pay.subscription_plans[0]
                          : pay.subscription_plans;
                        return (
                          <tr key={pay.id}>
                            <td className="py-2.5 pr-4 font-semibold">
                              {instObj?.name ?? pay.institution_id}
                            </td>
                            <td className="py-2.5 pr-4">{planObj?.name ?? '—'}</td>
                            <td className="py-2.5 pr-4 font-bold">{formatBDT(pay.amount_bdt)}</td>
                            <td className="py-2.5 pr-4 capitalize">
                              {pay.method} · {pay.transaction_ref || 'N/A'}
                            </td>
                            <td className="py-2.5 pr-4 capitalize">{pay.status}</td>
                            <td className="py-2.5 text-right">
                              {pay.status === 'pending' && (
                                <div className="inline-flex gap-1.5">
                                  <button
                                    onClick={() =>
                                      handleVerifyPayment(pay.id, pay.institution_id, 'verified')
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Verify
                                  </button>
                                  <button
                                    onClick={() =>
                                      handleVerifyPayment(pay.id, pay.institution_id, 'rejected')
                                    }
                                    className="rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-700"
                                  >
                                    Reject
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {filteredPayments.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                            No subscription payments in this state.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* AUDIT LOGS SECTION */}
          {activeSection === 'audit' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="mb-4">
                <h2 className="text-base font-extrabold text-slate-900">
                  Recent Platform Audit Events ({auditLogs.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Administrative tenant creation, updates, status switches, and support actions
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4">Action</th>
                      <th className="py-2.5 pr-4">Institution</th>
                      <th className="py-2.5 pr-4">Actor</th>
                      <th className="py-2.5 pr-4">Details</th>
                      <th className="py-2.5 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.map((log) => {
                      const inst = log.institution_id ? instLookup.get(log.institution_id) : null;
                      const actor = log.actor_user_id ? profileLookup.get(log.actor_user_id) : null;
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70">
                          <td className="py-3 pr-4 font-bold text-slate-900">
                            {log.action.replace(/_/g, ' ')}
                          </td>
                          <td className="py-3 pr-4 text-slate-700">
                            {inst ? `${inst.name} (/${inst.slug})` : 'Platform'}
                          </td>
                          <td className="py-3 pr-4 text-slate-600">
                            {actor?.email || log.actor_role || 'system'}
                          </td>
                          <td className="py-3 pr-4 font-mono text-[11px] text-slate-500">
                            {log.target_table}
                            {Object.keys(log.metadata ?? {}).length > 0
                              ? ` · ${JSON.stringify(log.metadata)}`
                              : ''}
                          </td>
                          <td className="py-3 text-right text-slate-500">
                            {formatDateShort(log.created_at)}
                          </td>
                        </tr>
                      );
                    })}
                    {auditLogs.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-xs text-slate-400">
                          No audit log events found yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* ACCOUNT & SECURITY SECTION */}
          {activeSection === 'security' && (
            <div className="grid gap-6 md:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-sm font-extrabold text-sky-400">
                    {adminIdentity.initials}
                  </div>
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">{adminIdentity.name}</h2>
                    <p className="text-xs text-slate-500">{adminIdentity.email}</p>
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                      <ShieldCheck className="h-3 w-3" />
                      Platform Super Admin
                    </span>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-2.5 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setPwModalOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Change Password</span>
                  </button>
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Back to User Workspace</span>
                  </Link>
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
                <h3 className="text-sm font-extrabold text-slate-900">Security Controls Active</h3>
                <ul className="mt-3 space-y-2 text-xs text-slate-600">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Strict RLS isolation enforced per school institution
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Non-members and fired accounts blocked at portal entry
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Super Admin actions recorded in platform audit logs
                  </li>
                </ul>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* CREATE / EDIT TENANT MODAL */}
      {tenantModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {editingTenant
                    ? `Edit ${editingTenant.name}`
                    : 'Create New School Website (Tenant)'}
                </h2>
                <p className="text-xs text-slate-500">
                  URL: <strong className="text-blue-700">bpori.com/{formSlug || '<school-slug>'}</strong>
                </p>
              </div>
              <button
                onClick={() => setTenantModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTenant} className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Institution Name *</label>
                  <input
                    required
                    value={formName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormName(val);
                      if (!slugTouched && !editingTenant) setFormSlug(slugify(val));
                    }}
                    placeholder="e.g. Oxford International School"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    URL Slug (bpori.com/&lt;slug&gt;) *
                  </label>
                  <input
                    required
                    value={formSlug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setFormSlug(slugify(e.target.value));
                    }}
                    placeholder="e.g. oxford"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Institution Code *</label>
                  <input
                    required
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Short Name</label>
                  <input
                    value={formShortName}
                    onChange={(e) => setFormShortName(e.target.value)}
                    placeholder="e.g. OIS"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Type</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  >
                    <option value="school">School</option>
                    <option value="college">College</option>
                    <option value="school_and_college">School &amp; College</option>
                    <option value="coaching_centre">Coaching Centre</option>
                    <option value="madrasah">Madrasah</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">EIIN (optional)</label>
                  <input
                    value={formEiin}
                    onChange={(e) => setFormEiin(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Contact Person *</label>
                  <input
                    required
                    value={formContact}
                    onChange={(e) => setFormContact(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Phone *</label>
                  <input
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Email *</label>
                  <input
                    required
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Established Year</label>
                  <input
                    value={formEstablished}
                    onChange={(e) => setFormEstablished(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Address *</label>
                <input
                  required
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">Tagline</label>
                <input
                  value={formTagline}
                  onChange={(e) => setFormTagline(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 outline-none focus:border-blue-600"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Subscription Plan</label>
                  <select
                    value={formPlanCode}
                    onChange={(e) => setFormPlanCode(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.code}>
                        {p.name} ({formatBDT(p.price_bdt)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Account Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                  >
                    <option value="active">Active (Live Immediately)</option>
                    <option value="pending">Pending Approval</option>
                    <option value="suspended">Suspended</option>
                    <option value="deactivated">Deactivated</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={formAdmissionOpen}
                    onChange={(e) => setFormAdmissionOpen(e.target.checked)}
                  />
                  Online Admissions Open
                </label>
                {!editingTenant && (
                  <label className="flex items-center gap-2 font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={formSeedClasses}
                      onChange={(e) => setFormSeedClasses(e.target.checked)}
                    />
                    Create Starter Classes (Class 6–10) &amp; Defaults
                  </label>
                )}
              </div>

              {!editingTenant && (
                <div className="space-y-2 rounded-xl border border-blue-100 bg-blue-50/60 p-3">
                  <div className="font-bold text-blue-900">
                    Optional: Assign Institution Admin Account
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      type="email"
                      value={formAdminEmail}
                      onChange={(e) => setFormAdminEmail(e.target.value)}
                      placeholder="Admin email (existing or new)"
                      className="rounded-lg border border-blue-200 bg-white px-3 py-1.5"
                    />
                    <input
                      type="password"
                      value={formAdminPassword}
                      onChange={(e) => setFormAdminPassword(e.target.value)}
                      placeholder="Temp password (if new user)"
                      className="rounded-lg border border-blue-200 bg-white px-3 py-1.5"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTenantModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTenant}
                  className="rounded-xl bg-blue-700 px-5 py-2 font-bold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {savingTenant ? 'Saving…' : editingTenant ? 'Save Changes' : 'Create Website'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PLAN CREATE/EDIT MODAL */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                {editingPlan ? `Edit Plan — ${editingPlan.name}` : 'Create Subscription Plan'}
              </h2>
              <button onClick={() => setPlanModalOpen(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSavePlan} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Plan Name *</label>
                <input
                  required
                  value={planName}
                  onChange={(e) => {
                    setPlanName(e.target.value);
                    if (!editingPlan) setPlanCode(slugify(e.target.value));
                  }}
                  placeholder="e.g. Standard Monthly"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Code *</label>
                <input
                  required
                  value={planCode}
                  onChange={(e) => setPlanCode(slugify(e.target.value))}
                  placeholder="standard"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Price (BDT) *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={planPrice}
                    onChange={(e) => setPlanPrice(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Duration (Days) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={planDays}
                    onChange={(e) => setPlanDays(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Student Limit *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={planStudentLimit}
                    onChange={(e) => setPlanStudentLimit(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Staff Limit *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={planStaffLimit}
                    onChange={(e) => setPlanStaffLimit(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="rounded-xl bg-slate-900 px-4 py-2 font-bold text-white"
                >
                  {savingPlan ? 'Saving…' : 'Save Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SUBSCRIPTION MODAL */}
      {subTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-base font-extrabold text-slate-900">
              Subscription — {subTarget.name}
            </h2>
            <form onSubmit={handleSaveSubscription} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Plan</label>
                <select
                  value={subPlanId}
                  onChange={(e) => setSubPlanId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatBDT(p.price_bdt)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Duration (Days)</label>
                <input
                  type="number"
                  min={1}
                  value={subDays}
                  onChange={(e) => setSubDays(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Status</label>
                <select
                  value={subStatus}
                  onChange={(e) => setSubStatus(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                >
                  <option value="active">Active</option>
                  <option value="trial">Trial</option>
                  <option value="suspended">Suspended</option>
                  <option value="expired">Expired</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={subSaving}
                  className="rounded-xl bg-blue-700 px-4 py-2 font-bold text-white"
                >
                  {subSaving ? 'Saving…' : 'Update Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SCHOOL TEAM / MEMBERS MODAL */}
      {teamTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  Team &amp; Faculty — {teamTarget.name}
                </h2>
                <p className="text-xs text-slate-500">
                  Assign teachers/staff, fire members, or re-assign previously fired accounts.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setAdminTarget(teamTarget);
                    setAssignEmail('');
                    setAssignName('');
                    setAssignRole('teacher');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Assign Member
                </button>
                <button
                  onClick={() => setTeamTarget(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {teamLoading ? (
              <p className="py-8 text-center text-xs text-slate-500">Loading members…</p>
            ) : teamMembers.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No members assigned yet.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Name &amp; Email</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teamMembers.map((m) => (
                    <tr key={m.member_id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-slate-900">{m.full_name || m.email}</div>
                        <div className="text-[11px] text-slate-500">{m.email}</div>
                      </td>
                      <td className="py-2.5 pr-3 capitalize">{m.role.replace('_', ' ')}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            m.is_active
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {m.is_active ? 'Active' : 'Fired / Inactive'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1.5">
                          {m.is_active ? (
                            <button
                              onClick={() => handleFireMember(teamTarget.id, m.user_id, false)}
                              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              Fire
                            </button>
                          ) : (
                            <button
                              onClick={() => handleReassignMember(teamTarget.id, m.email, m.role)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                            >
                              Re-assign
                            </button>
                          )}
                          <button
                            onClick={() => handleFireMember(teamTarget.id, m.user_id, true)}
                            className="rounded-lg border border-rose-200 px-2 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* ASSIGN ADMIN MODAL */}
      {adminTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-base font-extrabold text-slate-900">
              Assign Member — {adminTarget.name}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Link an existing Bpori account by email, or provide a temporary password (requires{' '}
              <code>SUPABASE_SERVICE_ROLE_KEY</code> on the server) to create one immediately.
            </p>
            <form onSubmit={handleAssignAdmin} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Full Name</label>
                <input
                  value={assignName}
                  onChange={(e) => setAssignName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Email *</label>
                <input
                  required
                  type="email"
                  value={assignEmail}
                  onChange={(e) => setAssignEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Role</label>
                <select
                  value={assignRole}
                  onChange={(e) => setAssignRole(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
                >
                  <option value="institution_admin">Institution Admin (Head Teacher)</option>
                  <option value="data_entry">Data Entry Operator</option>
                  <option value="teacher">Teacher</option>
                  <option value="staff">School Staff</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Temporary Password (only for new accounts)
                </label>
                <input
                  type="password"
                  value={assignPassword}
                  onChange={(e) => setAssignPassword(e.target.value)}
                  placeholder="Min 8 characters"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdminTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={assigning}
                  className="rounded-xl bg-blue-700 px-4 py-2 font-bold text-white"
                >
                  {assigning ? 'Assigning…' : 'Assign User'}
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
