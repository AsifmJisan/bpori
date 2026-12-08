'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  Globe,
  GraduationCap,
  KeyRound,
  LogOut,
  Mail,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import '@/styles/bpori.css';
import { BporiCornerWaves } from '@/components/bpori/BporiBackdrop';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import {
  getMyMemberships,
  getMyProfile,
  getSession,
  getSupabaseClient,
  signOut,
  type InstitutionMembership,
} from '@/lib/supabase/client';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  institution_admin: 'Head Teacher / Admin',
  teacher: 'Teacher',
  staff: 'Staff',
  data_entry: 'Data Entry',
};

function formatRole(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

interface TenantSummary {
  id: string;
  slug: string;
  name: string;
  code: string;
  status: string;
}

export default function BporiDashboardPage() {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);

  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [displayName, setDisplayName] = useState('Loading workspace…');
  const [email, setEmail] = useState('');
  const [canCreateSchool, setCanCreateSchool] = useState(false);
  const [memberships, setMemberships] = useState<InstitutionMembership[]>([]);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [tenantSearch, setTenantSearch] = useState('');

  // Self-service school creation modal
  const [createOpen, setCreateOpen] = useState(false);
  const [schoolName, setSchoolName] = useState('');
  const [schoolSlug, setSchoolSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [schoolPhone, setSchoolPhone] = useState('');
  const [schoolAddress, setSchoolAddress] = useState('');
  const [schoolTagline, setSchoolTagline] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createSuccess, setCreateSuccess] = useState('');
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    const session = await getSession();
    if (!session) {
      router.replace('/');
      return;
    }

    const [profile, myMemberships] = await Promise.all([
      getMyProfile(),
      getMyMemberships(),
    ]);

    if (
      profile?.is_active === false ||
      profile?.approval_status === 'suspended' ||
      profile?.approval_status === 'rejected'
    ) {
      await signOut();
      router.replace('/?error=no_access');
      return;
    }

    const superAdmin = myMemberships.some((m) => m.role === 'super_admin');
    const approvedForSchool = profile?.approval_status === 'approved' || superAdmin;

    const { data: instRows } = await getSupabaseClient()
      .from('institutions')
      .select('id, slug, name, code, status')
      .order('created_at', { ascending: false });

    const name =
      (profile?.full_name && profile.full_name.trim()) ||
      (session.user.user_metadata?.full_name as string | undefined) ||
      session.user.email?.split('@')[0] ||
      'User';

    setDisplayName(`Welcome back, ${name}`);
    setEmail(session.user.email ?? '');
    setCanCreateSchool(approvedForSchool);
    setMemberships(myMemberships);
    setTenants((instRows ?? []) as TenantSummary[]);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    }
    if (accountMenuOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [accountMenuOpen]);

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
    router.replace('/');
  }

  async function handleCreateMySchool(e: React.FormEvent) {
    e.preventDefault();
    setCreateError('');
    setCreateSuccess('');
    setCreating(true);
    try {
      const { data, error } = await getSupabaseClient().rpc('create_my_institution', {
        p_name: schoolName.trim(),
        p_slug: slugify(schoolSlug),
        p_institution_type: 'school',
        p_phone: schoolPhone.trim(),
        p_email: email,
        p_address: schoolAddress.trim(),
        p_tagline: schoolTagline.trim(),
        p_seed_sample_classes: true,
      });
      if (error) throw new Error(error.message);

      const created = data as { slug?: string; name?: string } | null;
      setCreateOpen(false);
      setSchoolName('');
      setSchoolSlug('');
      setSlugTouched(false);
      setCreateSuccess(
        `Created ${created?.name ?? 'your school'}! Open it at /${created?.slug ?? ''}.`
      );
      await loadWorkspace();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create school');
    } finally {
      setCreating(false);
    }
  }

  const primary = memberships[0] ?? null;
  const isSuperAdmin = memberships.some((m) => m.role === 'super_admin');
  const roleText = primary
    ? formatRole(primary.role)
    : canCreateSchool
      ? 'Approved Member'
      : 'Registered User';
  const institutionText = primary
    ? primary.institution_name || primary.institution_id || 'Global Platform'
    : canCreateSchool
      ? 'Ready to Create School'
      : 'No School Assigned';

  const filteredTenants = tenants.filter((t) => {
    if (!tenantSearch.trim()) return true;
    const q = tenantSearch.toLowerCase();
    return (
      t.name.toLowerCase().includes(q) ||
      t.slug.toLowerCase().includes(q) ||
      t.code.toLowerCase().includes(q)
    );
  });

  if (loading) {
    return (
      <div className="bpori-body">
        <BporiCornerWaves />
        <div className="bpori-page bpori-page-wide" style={{ justifyContent: 'center' }}>
          <section className="bpori-card" style={{ textAlign: 'center', maxWidth: '460px' }}>
            <p className="bpori-dash-kicker">Education Management Platform</p>
            <h1 className="bpori-page-title" style={{ fontSize: '26px' }}>
              Verifying workspace…
            </h1>
            <p className="bpori-page-subtitle" style={{ marginBottom: 0 }}>
              Confirming your Bpori session and permissions.
            </p>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="bpori-body">
      <BporiCornerWaves />

      <div className="bpori-page bpori-page-wide">
        <main className="bpori-dash-container">
          <header className="bpori-dash-topbar">
            <div className="bpori-dash-brand" style={{ alignItems: 'center' }}>
              <span
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '11px',
                  background: 'linear-gradient(135deg, #0b57d0, #0a2c85)',
                  color: '#ffffff',
                  display: 'grid',
                  placeItems: 'center',
                  boxShadow: '0 6px 14px rgba(11, 87, 208, 0.25)',
                }}
                aria-hidden="true"
              >
                <GraduationCap size={19} />
              </span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                <span className="bpori-dash-brand-bn">বই পড়ি</span>
                <span className="bpori-dash-brand-en">Bpori</span>
              </div>
            </div>

            <div className="bpori-dash-actions" ref={menuRef} style={{ position: 'relative' }}>
              {isSuperAdmin && (
                <Link
                  href="/super-admin"
                  className="bpori-dash-role-pill"
                  style={{
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <ShieldCheck size={14} />
                  <span>Admin Console</span>
                </Link>
              )}

              <button
                type="button"
                className="bpori-secondary-button bpori-dash-signout"
                style={{
                  width: 'auto',
                  padding: '0 14px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
                onClick={() => setAccountMenuOpen((v) => !v)}
              >
                <ShieldCheck size={15} color="#0b57d0" />
                <span>{roleText}</span>
                <ChevronDown size={14} style={{ opacity: 0.6 }} />
              </button>

              {accountMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 8px)',
                    zIndex: 60,
                    minWidth: '235px',
                    background: '#ffffff',
                    border: '1px solid #d7e3f7',
                    borderRadius: '14px',
                    boxShadow: '0 16px 40px rgba(10, 31, 92, 0.16)',
                    padding: '8px',
                    display: 'grid',
                    gap: '4px',
                  }}
                >
                  <div
                    style={{
                      padding: '8px 10px',
                      borderBottom: '1px solid #eef2fb',
                      fontSize: '12px',
                      color: '#4a608e',
                    }}
                  >
                    <strong style={{ display: 'block', color: '#0a1f5c', fontSize: '13px' }}>
                      {roleText}
                    </strong>
                    <span>{email}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setPwModalOpen(true);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: '10px',
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      fontSize: '13px',
                      fontWeight: 600,
                      color: '#0a1f5c',
                    }}
                  >
                    <KeyRound size={14} />
                    <span>Change Password</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      handleSignOut();
                    }}
                    disabled={signingOut}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: '10px',
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: '#be123c',
                    }}
                  >
                    <LogOut size={14} />
                    <span>{signingOut ? 'Signing Out…' : 'Sign Out'}</span>
                  </button>
                </div>
              )}
            </div>
          </header>

          {createSuccess && (
            <div
              className="bpori-card"
              style={{
                width: '100%',
                marginTop: 0,
                padding: '14px 20px',
                background: 'rgba(236, 253, 245, 0.95)',
                borderColor: '#6ee7b7',
                color: '#065f46',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <CheckCircle2 size={18} />
              <span>{createSuccess}</span>
            </div>
          )}

          <section className="bpori-card bpori-dash-hero">
            <div className="bpori-dash-hero-top">
              <div>
                <p className="bpori-dash-kicker">Education Management Platform</p>
                <h1 className="bpori-dash-title">{displayName}</h1>
                <p
                  className="bpori-dash-subtitle"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Mail size={14} />
                  <span>{email}</span>
                </p>
              </div>
              <div
                className="bpori-dash-status-badge"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <CheckCircle2 size={14} />
                <span>Active Session</span>
              </div>
            </div>

            <div className="bpori-dash-meta-grid">
              <div className="bpori-dash-meta-item">
                <span
                  className="bpori-dash-meta-label"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <ShieldCheck size={13} color="#0b57d0" />
                  <span>Assigned Role</span>
                </span>
                <strong className="bpori-dash-meta-value">{roleText}</strong>
              </div>
              <div className="bpori-dash-meta-item">
                <span
                  className="bpori-dash-meta-label"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Building2 size={13} color="#0b57d0" />
                  <span>Primary Scope</span>
                </span>
                <strong className="bpori-dash-meta-value">{institutionText}</strong>
              </div>
              <div className="bpori-dash-meta-item">
                <span
                  className="bpori-dash-meta-label"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  {canCreateSchool ? (
                    <CheckCircle2 size={13} color="#0f7a43" />
                  ) : (
                    <Clock size={13} color="#b45309" />
                  )}
                  <span>School Creation</span>
                </span>
                <strong className="bpori-dash-meta-value">
                  {canCreateSchool ? 'Approved & Active' : 'Pending Approval'}
                </strong>
              </div>
            </div>

            {isSuperAdmin || canCreateSchool ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '20px' }}>
                {isSuperAdmin && (
                  <Link
                    href="/super-admin"
                    className="bpori-primary-button"
                    style={{
                      textDecoration: 'none',
                      width: 'auto',
                      padding: '0 20px',
                      height: '44px',
                      fontSize: '14px',
                    }}
                  >
                    <ShieldCheck size={16} />
                    <span>Open Bpori Admin Console</span>
                  </Link>
                )}
                {canCreateSchool && (
                  <button
                    type="button"
                    className={isSuperAdmin ? 'bpori-secondary-button' : 'bpori-primary-button'}
                    style={{
                      width: 'auto',
                      padding: '0 20px',
                      height: '44px',
                      fontSize: '14px',
                    }}
                    onClick={() => {
                      setCreateError('');
                      setCreateOpen(true);
                    }}
                  >
                    <Plus size={16} />
                    <span>Create School Website</span>
                  </button>
                )}
              </div>
            ) : (
              <div
                style={{
                  marginTop: '18px',
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  fontSize: '13.5px',
                  lineHeight: 1.5,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                }}
              >
                <Clock size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>School creation requires Super Admin approval.</strong> Your account is active and you can be assigned to any existing school as a teacher, staff, or data-entry operator, or launch your own school once approved.
                </div>
              </div>
            )}
          </section>

          <div className="bpori-dash-section-header">
            <h2 className="bpori-dash-section-title">Platform Actions</h2>
          </div>

          <section className="bpori-dash-grid" aria-label="Platform actions">
            {isSuperAdmin && (
              <Link href="/super-admin" className="bpori-card bpori-dash-module">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="bpori-dash-module-icon" aria-hidden="true">
                    <ShieldCheck size={20} />
                  </div>
                  <ArrowUpRight size={16} color="#0b57d0" />
                </div>
                <h2>Super Admin Console</h2>
                <p>
                  Approve school creation, manage institutions, monitor students, verify subscriptions, and audit activity.
                </p>
              </Link>
            )}

            {canCreateSchool ? (
              <button
                type="button"
                onClick={() => {
                  setCreateError('');
                  setCreateOpen(true);
                }}
                className="bpori-card bpori-dash-module"
                style={{ textAlign: 'left', cursor: 'pointer' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="bpori-dash-module-icon" aria-hidden="true">
                    <Plus size={20} />
                  </div>
                  <ArrowUpRight size={16} color="#0b57d0" />
                </div>
                <h2>Create Your School Website</h2>
                <p>Launch your own isolated school portal under bpori.com/&lt;school-name&gt; with zero code.</p>
              </button>
            ) : (
              <div
                className="bpori-card bpori-dash-module"
                style={{ opacity: 0.76, cursor: 'not-allowed' }}
                aria-disabled="true"
              >
                <div className="bpori-dash-module-icon" aria-hidden="true">
                  <Clock size={20} />
                </div>
                <h2>Create Your School Website</h2>
                <p>Approval Required — waiting for Bpori Super Admin to approve school creation.</p>
              </div>
            )}
          </section>

          <div className="bpori-dash-section-header">
            <h2 className="bpori-dash-section-title">
              Institutions ({filteredTenants.length})
            </h2>
            {tenants.length > 3 && (
              <div style={{ position: 'relative', width: 'min(100%, 260px)' }}>
                <Search
                  size={14}
                  color="#4a608e"
                  style={{
                    position: 'absolute',
                    left: '12px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                  }}
                />
                <input
                  value={tenantSearch}
                  onChange={(e) => setTenantSearch(e.target.value)}
                  placeholder="Filter institutions…"
                  className="bpori-form-input"
                  style={{
                    height: '36px',
                    paddingLeft: '34px',
                    fontSize: '13px',
                    borderRadius: '12px',
                  }}
                />
              </div>
            )}
          </div>

          {filteredTenants.length === 0 ? (
            <section className="bpori-card" style={{ width: '100%', marginTop: 0, textAlign: 'center', padding: '28px' }}>
              <Building2 size={28} color="#4a608e" style={{ margin: '0 auto 8px' }} />
              <p style={{ margin: 0, fontWeight: 700, color: '#0a1f5c', fontSize: '15px' }}>
                No institutions found
              </p>
              <p style={{ margin: '4px 0 0', color: '#4a608e', fontSize: '13px' }}>
                {tenants.length === 0
                  ? 'You are not assigned to any school yet.'
                  : 'Try clearing your search filter.'}
              </p>
            </section>
          ) : (
            <section className="bpori-dash-grid" aria-label="Institution portals">
              {filteredTenants.map((t) => {
                const isActive = t.status === 'active';
                return (
                  <div
                    key={t.id}
                    className="bpori-card bpori-dash-module"
                    style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '14px' }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                        <div className="bpori-dash-module-icon" style={{ marginBottom: 0 }} aria-hidden="true">
                          <GraduationCap size={20} />
                        </div>
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: 700,
                            textTransform: 'capitalize',
                            background: isActive ? 'rgba(15, 122, 67, 0.1)' : 'rgba(180, 83, 9, 0.1)',
                            color: isActive ? '#0f7a43' : '#b45309',
                            border: isActive
                              ? '1px solid rgba(15, 122, 67, 0.25)'
                              : '1px solid rgba(180, 83, 9, 0.25)',
                          }}
                        >
                          {t.status}
                        </span>
                      </div>
                      <h2 style={{ marginBottom: '4px' }}>{t.name}</h2>
                      <p style={{ fontSize: '12.5px', fontFamily: 'monospace' }}>/{t.slug}</p>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', borderTop: '1px solid #e6eefc', paddingTop: '12px' }}>
                      <Link
                        href={`/${t.slug}`}
                        className="bpori-primary-button"
                        style={{
                          textDecoration: 'none',
                          flex: 1,
                          height: '36px',
                          fontSize: '12.5px',
                          padding: '0 12px',
                        }}
                      >
                        <span>Open Portal</span>
                        <ArrowUpRight size={14} />
                      </Link>
                      <Link
                        href={`/${t.slug}/school`}
                        className="bpori-secondary-button"
                        style={{
                          textDecoration: 'none',
                          width: 'auto',
                          height: '36px',
                          fontSize: '12.5px',
                          padding: '0 12px',
                        }}
                        title="Open Public School Website"
                      >
                        <Globe size={14} />
                        <span>Site</span>
                      </Link>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          <footer className="bpori-footer">© 2026 Bpori.com · Education Management Platform</footer>
        </main>
      </div>

      {createOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 70,
            display: 'grid',
            placeItems: 'center',
            background: 'rgba(15, 23, 42, 0.55)',
            padding: '16px',
          }}
        >
          <div className="bpori-card" style={{ width: 'min(94vw, 520px)', marginTop: 0, padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <h2 className="bpori-page-title" style={{ fontSize: '22px', margin: 0 }}>
                Launch Your School Website
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#4a608e' }}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>
            <p className="bpori-page-subtitle" style={{ marginBottom: '16px', fontSize: '13.5px' }}>
              Your portal will go live at <strong>bpori.com/{schoolSlug || '<school-name>'}</strong>
            </p>

            <form onSubmit={handleCreateMySchool} style={{ display: 'grid', gap: '12px' }}>
              <div>
                <label className="bpori-form-label" style={{ fontSize: '13px', marginBottom: '4px' }}>
                  School Name *
                </label>
                <input
                  required
                  className="bpori-form-input"
                  style={{ height: '42px', fontSize: '14px' }}
                  value={schoolName}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSchoolName(v);
                    if (!slugTouched) setSchoolSlug(slugify(v));
                  }}
                  placeholder="e.g. Greenwood International School"
                />
              </div>

              <div>
                <label className="bpori-form-label" style={{ fontSize: '13px', marginBottom: '4px' }}>
                  URL Slug (bpori.com/&lt;slug&gt;) *
                </label>
                <input
                  required
                  className="bpori-form-input"
                  style={{ height: '42px', fontSize: '14px' }}
                  value={schoolSlug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSchoolSlug(slugify(e.target.value));
                  }}
                  placeholder="e.g. greenwood"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label className="bpori-form-label" style={{ fontSize: '13px', marginBottom: '4px' }}>
                    Phone
                  </label>
                  <input
                    className="bpori-form-input"
                    style={{ height: '42px', fontSize: '14px' }}
                    value={schoolPhone}
                    onChange={(e) => setSchoolPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                  />
                </div>
                <div>
                  <label className="bpori-form-label" style={{ fontSize: '13px', marginBottom: '4px' }}>
                    Address
                  </label>
                  <input
                    className="bpori-form-input"
                    style={{ height: '42px', fontSize: '14px' }}
                    value={schoolAddress}
                    onChange={(e) => setSchoolAddress(e.target.value)}
                    placeholder="City / Campus"
                  />
                </div>
              </div>

              <div>
                <label className="bpori-form-label" style={{ fontSize: '13px', marginBottom: '4px' }}>
                  Tagline
                </label>
                <input
                  className="bpori-form-input"
                  style={{ height: '42px', fontSize: '14px' }}
                  value={schoolTagline}
                  onChange={(e) => setSchoolTagline(e.target.value)}
                  placeholder="Excellence in Education"
                />
              </div>

              {createError && (
                <div className="bpori-message error" style={{ marginTop: 0 }}>
                  {createError}
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                <button
                  type="button"
                  className="bpori-secondary-button"
                  style={{ height: '44px', fontSize: '14px' }}
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bpori-primary-button"
                  style={{ height: '44px', fontSize: '14px' }}
                  disabled={creating}
                >
                  {creating ? 'Creating…' : 'Create School'}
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
