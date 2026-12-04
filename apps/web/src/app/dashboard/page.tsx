'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [displayName, setDisplayName] = useState('Loading workspace…');
  const [email, setEmail] = useState('');
  const [isApproved, setIsApproved] = useState(false);
  const [memberships, setMemberships] = useState<InstitutionMembership[]>([]);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);

  // Self-service school creation modal (Step 3)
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

    if (profile?.is_active === false || profile?.approval_status === 'suspended' || profile?.approval_status === 'rejected') {
      await signOut();
      router.replace('/?error=no_access');
      return;
    }

    const approved = profile?.approval_status === 'approved' || myMemberships.length > 0;
    if (!approved) {
      await signOut();
      router.replace('/?error=pending_approval');
      return;
    }

    const { data: instRows } = await getSupabaseClient()
      .from('institutions')
      .select('id, slug, name, code, status')
      .order('created_at', { ascending: false });

    const name =
      (profile?.full_name && profile.full_name.trim()) ||
      (session.user.user_metadata?.full_name as string | undefined) ||
      session.user.email?.split('@')[0] ||
      'User';

    setDisplayName(`Welcome back, ${name}!`);
    setEmail(session.user.email ?? '');
    setIsApproved(true);
    setMemberships(myMemberships);
    setTenants((instRows ?? []) as TenantSummary[]);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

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
  const roleText = primary ? formatRole(primary.role) : isApproved ? 'Approved Member' : 'Loading…';
  const institutionText = primary
    ? primary.institution_name || primary.institution_id || 'Global / Platform'
    : 'Ready to Create School';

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
              Checking your Bpori session and assigned role.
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
            <div className="bpori-dash-brand">
              <span className="bpori-dash-brand-bn">বই পড়ি</span>
              <span className="bpori-dash-brand-en">Bpori</span>
            </div>

            <div className="bpori-dash-actions" style={{ position: 'relative' }}>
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
                <span>{roleText}</span>
                <span style={{ opacity: 0.55 }}>▾</span>
              </button>

              {accountMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 8px)',
                    zIndex: 40,
                    minWidth: '220px',
                    background: '#ffffff',
                    border: '1px solid #d7e3f7',
                    borderRadius: '14px',
                    boxShadow: '0 14px 36px rgba(10, 31, 92, 0.14)',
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
                    Change Password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      handleSignOut();
                    }}
                    disabled={signingOut}
                    style={{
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
                    {signingOut ? 'Signing Out…' : 'Sign Out'}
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
              }}
            >
              {createSuccess}
            </div>
          )}

          <section className="bpori-card bpori-dash-hero">
            <div className="bpori-dash-hero-top">
              <div>
                <p className="bpori-dash-kicker">Education Management Platform</p>
                <h1 className="bpori-dash-title">{displayName}</h1>
                <p className="bpori-dash-subtitle">{email}</p>
              </div>
              <div className="bpori-dash-status-badge">Active Session</div>
            </div>

            <div className="bpori-dash-meta-grid">
              <div className="bpori-dash-meta-item">
                <span className="bpori-dash-meta-label">Assigned Role</span>
                <strong className="bpori-dash-meta-value">{roleText}</strong>
              </div>
              <div className="bpori-dash-meta-item">
                <span className="bpori-dash-meta-label">Institution</span>
                <strong className="bpori-dash-meta-value">{institutionText}</strong>
              </div>
              <div className="bpori-dash-meta-item">
                <span className="bpori-dash-meta-label">Account Status</span>
                <strong className="bpori-dash-meta-value">Approved &amp; Active</strong>
              </div>
            </div>

            {(isSuperAdmin || isApproved) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '18px' }}>
                {isSuperAdmin && (
                  <Link
                    href="/super-admin"
                    className="bpori-primary-button"
                    style={{ textDecoration: 'none', width: 'auto', padding: '0 20px', height: '44px', fontSize: '14px' }}
                  >
                    Open Bpori Admin Console
                  </Link>
                )}
                {isApproved && (
                  <button
                    type="button"
                    className={isSuperAdmin ? 'bpori-secondary-button' : 'bpori-primary-button'}
                    style={{ width: 'auto', padding: '0 20px', height: '44px', fontSize: '14px' }}
                    onClick={() => {
                      setCreateError('');
                      setCreateOpen(true);
                    }}
                  >
                    + Create School Website
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="bpori-dash-grid" aria-label="Workspace modules">
            {isSuperAdmin && (
              <Link href="/super-admin" className="bpori-card bpori-dash-module">
                <div className="bpori-dash-module-icon" aria-hidden="true">
                  🏫
                </div>
                <h2>Super Admin Console</h2>
                <p>
                  Approve accounts, create/edit/delete schools, assign or fire teachers, and manage plans.
                </p>
              </Link>
            )}

            {isApproved && (
              <button
                type="button"
                onClick={() => {
                  setCreateError('');
                  setCreateOpen(true);
                }}
                className="bpori-card bpori-dash-module"
                style={{ textAlign: 'left', cursor: 'pointer' }}
              >
                <div className="bpori-dash-module-icon" aria-hidden="true">
                  ➕
                </div>
                <h2>Create Your School Website</h2>
                <p>Launch your own school portal under bpori.com/&lt;school-name&gt; with zero code.</p>
              </button>
            )}

            {tenants.map((t) => (
              <Link key={t.id} href={`/${t.slug}`} className="bpori-card bpori-dash-module">
                <div className="bpori-dash-module-icon" aria-hidden="true">
                  🎓
                </div>
                <h2>{t.name}</h2>
                <p>
                  Open portal at <strong>/{t.slug}</strong> ({t.status}) · Public site at /{t.slug}/school
                </p>
              </Link>
            ))}
          </section>

          <footer className="bpori-footer">© 2026 Bpori.com · Education Management Platform</footer>
        </main>
      </div>

      {createOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'grid',
            placeItems: 'center',
            background: 'rgba(15, 23, 42, 0.55)',
            padding: '16px',
          }}
        >
          <div className="bpori-card" style={{ width: 'min(94vw, 520px)', marginTop: 0, padding: '24px' }}>
            <h2 className="bpori-page-title" style={{ fontSize: '22px', marginBottom: '6px' }}>
              Launch Your School Website
            </h2>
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
