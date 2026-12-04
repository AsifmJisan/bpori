'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Building2,
  Plus,
  Search,
  ExternalLink,
  Globe,
  Edit3,
  Trash2,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  CreditCard,
  UserPlus,
  Users,
  GraduationCap,
  Briefcase,
  ArrowLeft,
  X,
  ShieldCheck,
  KeyRound,
} from 'lucide-react';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import {
  getMyMemberships,
  getSession,
  getSupabaseClient,
  signOut,
} from '@/lib/supabase/client';
import { formatBDT, formatDateShort } from '@/lib/tenant/api';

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
  amount_bdt: number;
  method: string;
  transaction_ref: string;
  status: string;
  created_at: string;
  institutions?: { name: string; slug: string } | { name: string; slug: string }[];
  subscription_plans?: { name: string } | { name: string }[];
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

export default function SuperAdminPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [institutions, setInstitutions] = useState<InstitutionRow[]>([]);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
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
  });

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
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
      { count: teacherCount },
      { count: staffCount },
    ] = await Promise.all([
      supabase.from('institutions').select('*').order('created_at', { ascending: false }),
      supabase.from('subscription_plans').select('*').order('sort_order'),
      supabase.from('subscriptions').select('id, institution_id, plan_id, status, expires_at, subscription_plans(name)').order('created_at', { ascending: false }),
      supabase.from('payments').select('id, institution_id, amount_bdt, method, transaction_ref, status, created_at, institutions(name, slug), subscription_plans(name)').order('created_at', { ascending: false }).limit(20),
      supabase.from('profiles').select('id, email, full_name, approval_status, is_active, created_at').order('created_at', { ascending: false }),
      supabase.from('students').select('institution_id'),
      supabase.from('teachers').select('*', { count: 'exact', head: true }),
      supabase.from('staff').select('*', { count: 'exact', head: true }),
    ]);

    if (instErr) {
      setBanner({ text: instErr.message, type: 'err' });
      setLoading(false);
      return;
    }

    const stCountMap = new Map<string, number>();
    for (const s of studentRows ?? []) {
      stCountMap.set(s.institution_id, (stCountMap.get(s.institution_id) ?? 0) + 1);
    }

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

    const hydrated = ((instRows ?? []) as InstitutionRow[]).map((inst) => ({
      ...inst,
      studentCount: stCountMap.get(inst.id) ?? 0,
      activeSub: subMap.get(inst.id) ?? null,
    }));

    setInstitutions(hydrated);
    setPlans((planRows ?? []) as PlanRow[]);
    setPayments((payRows ?? []) as PaymentRow[]);
    setProfiles((profileRows ?? []) as ProfileRow[]);

    setStats({
      totalInstitutions: hydrated.length,
      activeInstitutions: hydrated.filter((i) => i.status === 'active').length,
      pendingInstitutions: hydrated.filter((i) => i.status === 'pending').length,
      suspendedInstitutions: hydrated.filter((i) => i.status === 'suspended').length,
      totalStudents: (studentRows ?? []).length,
      totalTeachers: teacherCount ?? 0,
      totalStaff: staffCount ?? 0,
      pendingPayments: (payRows ?? []).filter((p) => p.status === 'pending').length,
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
      const memberships = await getMyMemberships();
      const isSuper = memberships.some((m) => m.role === 'super_admin');
      if (!isSuper) {
        router.replace('/dashboard');
        return;
      }
      setAuthorized(true);
      await loadData();
    })();
  }, [router, loadData]);

  function openCreateModal() {
    setEditingTenant(null);
    setSlugTouched(false);
    setFormName('');
    setFormSlug('');
    setFormCode(`BPORI-${Math.floor(1000 + Math.random() * 8999)}`);
    setFormShortName('');
    setFormType('school');
    setFormEiin('');
    setFormContact('');
    setFormPhone('');
    setFormEmail('');
    setFormAddress('');
    setFormTagline('Quality Education & Modern Campus Management');
    setFormEstablished(String(new Date().getFullYear()));
    setFormPlanCode(plans[1]?.code ?? plans[0]?.code ?? 'standard');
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
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(data.error ?? 'Failed to provision admin');
  }

  async function handleSaveTenant(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    const cleanSlug = slugify(formSlug);
    if (!cleanSlug || RESERVED_SLUGS.has(cleanSlug)) {
      setBanner({ text: 'Choose a valid URL slug (cannot be a reserved platform route).', type: 'err' });
      return;
    }

    setSavingTenant(true);
    const supabase = getSupabaseClient();
    try {
      const session = await getSession();
      const shortName =
        formShortName.trim() ||
        formName
          .split(/\s+/)
          .filter(Boolean)
          .map((w) => w[0]?.toUpperCase() ?? '')
          .join('')
          .slice(0, 6) ||
        cleanSlug.toUpperCase().slice(0, 6);

      const payload = {
        slug: cleanSlug,
        code: formCode.trim(),
        name: formName.trim(),
        short_name: shortName,
        tagline: formTagline.trim(),
        institution_type: formType,
        eiin: formEiin.trim(),
        contact_person: formContact.trim(),
        phone: formPhone.trim(),
        email: formEmail.trim(),
        address: formAddress.trim(),
        website: `https://bpori.com/${cleanSlug}`,
        established_year: formEstablished.trim() || '2026',
        hero_title: formName.trim(),
        hero_subtitle: formTagline.trim() || `${formName.trim()} — Official Academic Portal`,
        desired_plan_code: formPlanCode,
        status: formStatus,
        admission_open: formAdmissionOpen,
        approved_by: formStatus === 'active' ? session?.user.id ?? null : null,
        approved_at: formStatus === 'active' ? new Date().toISOString() : null,
      };

      if (editingTenant) {
        const { error } = await supabase
          .from('institutions')
          .update(payload)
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
        });
        setBanner({ text: `Updated ${formName.trim()} (/${cleanSlug}).`, type: 'ok' });
      } else {
        const { data: created, error } = await supabase
          .from('institutions')
          .insert({
            ...payload,
            created_by: session?.user.id ?? null,
          })
          .select('*')
          .single();
        if (error) throw new Error(error.message);

        // Provision default settings, academic year, grading scale & starter classes
        const { error: provErr } = await supabase.rpc('provision_institution_defaults', {
          p_institution_id: created.id,
          p_seed_sample_classes: formSeedClasses,
        });
        if (provErr) throw new Error(provErr.message);

        // Create initial subscription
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

        // Optional: provision Institution Admin account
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
        });

        setBanner({
          text: `School website live at /${cleanSlug} and /${cleanSlug}/school!${adminNote}`,
          type: 'ok',
        });
      }

      setTenantModalOpen(false);
      await loadData();
    } catch (err) {
      setBanner({ text: err instanceof Error ? err.message : 'Failed to save institution', type: 'err' });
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
      })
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
    });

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
        status: subStatus,
        expires_at: expires.toISOString(),
      });
      if (error) throw new Error(error.message);

      const chosenPlan = plans.find((p) => p.id === subPlanId);
      if (chosenPlan) {
        await supabase
          .from('institutions')
          .update({ desired_plan_code: chosenPlan.code })
          .eq('id', subTarget.id);
      }

      setBanner({ text: `Subscription updated for ${subTarget.name}.`, type: 'ok' });
      setSubTarget(null);
      await loadData();
    } catch (err) {
      setBanner({ text: err instanceof Error ? err.message : 'Failed to update subscription', type: 'err' });
    } finally {
      setSubSaving(false);
    }
  }

  async function handleVerifyPayment(paymentId: string, instId: string, nextStatus: 'verified' | 'rejected') {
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
      setTeamMembers((data ?? []) as MemberRow[]);
    }
    setTeamLoading(false);
  }

  async function handleFireMember(instId: string, userId: string, hardDelete = false) {
    const { error } = await getSupabaseClient().rpc('fire_institution_member', {
      p_institution_id: instId,
      p_user_id: userId,
      p_hard_delete: hardDelete,
    });
    if (error) {
      setBanner({ text: error.message, type: 'err' });
      return;
    }
    setBanner({ text: hardDelete ? 'Member removed permanently.' : 'Member fired (deactivated).', type: 'ok' });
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

  async function handleProfileApproval(userId: string, nextStatus: 'approved' | 'rejected' | 'suspended') {
    const supabase = getSupabaseClient();
    const session = await getSession();
    const { error } = await supabase
      .from('profiles')
      .update({
        approval_status: nextStatus,
        is_active: nextStatus === 'approved',
        approved_by: nextStatus === 'approved' ? session?.user.id ?? null : null,
        approved_at: nextStatus === 'approved' ? new Date().toISOString() : null,
      })
      .eq('id', userId);
    if (error) {
      setBanner({ text: error.message, type: 'err' });
      return;
    }
    setBanner({ text: `Account status set to ${nextStatus}.`, type: 'ok' });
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
      setBanner({ text: `Assigned ${assignEmail.trim()} as ${assignRole} for ${adminTarget.name}.`, type: 'ok' });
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

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-500">
        Verifying Super Admin access…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Dashboard</span>
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-blue-800">বই পড়ি · Bpori</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                  <ShieldCheck className="h-3 w-3" />
                  Super Admin
                </span>
              </div>
              <p className="text-xs text-slate-500">Multi-Tenant SaaS Control Center</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-800"
            >
              <Plus className="h-4 w-4" />
              <span>Create School Website</span>
            </button>
            <button
              onClick={() => setPwModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Change Password</span>
            </button>
            <button
              onClick={async () => {
                await signOut();
                router.replace('/');
              }}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {banner && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium ${
              banner.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <span>{banner.text}</span>
            <button onClick={() => setBanner(null)} className="text-xs font-bold opacity-70 hover:opacity-100">
              Dismiss
            </button>
          </div>
        )}

        {/* Platform KPIs */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Total Institutions', value: stats.totalInstitutions, sub: `${stats.activeInstitutions} active · ${stats.pendingInstitutions} pending`, icon: Building2 },
            { label: 'Total Students', value: stats.totalStudents, sub: 'Across all tenants', icon: Users },
            { label: 'Teachers & Staff', value: stats.totalTeachers + stats.totalStaff, sub: `${stats.totalTeachers} teachers · ${stats.totalStaff} staff`, icon: GraduationCap },
            { label: 'Suspended / Pending Pay', value: `${stats.suspendedInstitutions} / ${stats.pendingPayments}`, sub: 'Needs attention', icon: Briefcase },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-xs font-semibold">{card.label}</span>
                  <Icon className="h-4 w-4 text-blue-600" />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-slate-900">{card.value}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">{card.sub}</div>
              </div>
            );
          })}
        </section>

        {/* Institutions CRUD Table */}
        <section className="rounded-2xl border border-slate-200 bg-white shadow-2xs">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Registered Schools &amp; Tenants</h1>
              <p className="text-xs text-slate-500">
                Create, configure, approve, suspend, or open any tenant website at{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5">bpori.com/&lt;slug&gt;</code>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, slug, email..."
                  className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="suspended">Suspended</option>
                <option value="deactivated">Deactivated</option>
              </select>
            </div>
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

        {/* User Accounts & Approvals */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                User Accounts &amp; Approvals ({profiles.length})
              </h2>
              <p className="text-xs text-slate-500">
                Approve new accounts so they can create schools, or suspend/delete test accounts.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">User</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Approval Status</th>
                  <th className="py-2 pr-4">Joined</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profiles.map((prof) => {
                  const statusVal = prof.approval_status ?? 'approved';
                  return (
                    <tr key={prof.id}>
                      <td className="py-2.5 pr-4 font-semibold text-slate-900">
                        {prof.full_name || prof.email.split('@')[0]}
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-[11px] text-slate-600">{prof.email}</td>
                      <td className="py-2.5 pr-4">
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
                      <td className="py-2.5 pr-4 text-slate-500">{formatDateShort(prof.created_at)}</td>
                      <td className="py-2.5 text-right">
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
              </tbody>
            </table>
          </div>
        </section>

        {/* Manual Payments Queue */}
        {payments.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <h2 className="mb-3 text-base font-extrabold text-slate-900">Subscription Payments</h2>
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
                  {payments.map((pay) => {
                    const instObj = Array.isArray(pay.institutions) ? pay.institutions[0] : pay.institutions;
                    const planObj = Array.isArray(pay.subscription_plans) ? pay.subscription_plans[0] : pay.subscription_plans;
                    return (
                      <tr key={pay.id}>
                        <td className="py-2.5 pr-4 font-semibold">{instObj?.name ?? pay.institution_id}</td>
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
                                onClick={() => handleVerifyPayment(pay.id, pay.institution_id, 'verified')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Verify
                              </button>
                              <button
                                onClick={() => handleVerifyPayment(pay.id, pay.institution_id, 'rejected')}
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
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* CREATE / EDIT TENANT MODAL */}
      {tenantModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {editingTenant ? `Edit ${editingTenant.name}` : 'Create New School Website (Tenant)'}
                </h2>
                <p className="text-xs text-slate-500">
                  URL: <strong className="text-blue-700">bpori.com/{formSlug || '<school-slug>'}</strong>
                </p>
              </div>
              <button onClick={() => setTenantModalOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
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
                  <label className="mb-1 block font-bold text-slate-700">URL Slug (bpori.com/&lt;slug&gt;) *</label>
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
                <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3 space-y-2">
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

      {/* SCHOOL TEAM / MEMBERS MODAL (Assign, Fire, Re-assign) */}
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
                <button onClick={() => setTeamTarget(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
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
                            m.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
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
                  <option value="institution_admin">Institution Admin</option>
                  <option value="staff">Staff</option>
                  <option value="teacher">Teacher</option>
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
