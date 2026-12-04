'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import '@/styles/bpori.css';
import { BporiCornerWaves } from '@/components/bpori/BporiBackdrop';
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
  institution_admin: 'Institution Admin',
  teacher: 'Teacher',
  staff: 'Staff',
  data_entry: 'Data Entry',
};

function formatRole(role: string): string {
  return ROLE_LABELS[role] ?? role;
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
  const [memberships, setMemberships] = useState<InstitutionMembership[]>([]);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const session = await getSession();
      if (!session) {
        router.replace('/');
        return;
      }

      const [profile, myMemberships] = await Promise.all([
        getMyProfile(),
        getMyMemberships(),
      ]);

      if (!myMemberships.length) {
        await signOut();
        router.replace('/?error=no_access');
        return;
      }

      const { data: instRows } = await getSupabaseClient()
        .from('institutions')
        .select('id, slug, name, code, status')
        .order('created_at', { ascending: false });

      if (cancelled) return;
      const name =
        (profile?.full_name && profile.full_name.trim()) ||
        (session.user.user_metadata?.full_name as string | undefined) ||
        session.user.email?.split('@')[0] ||
        'User';

      setDisplayName(`Welcome back, ${name}!`);
      setEmail(session.user.email ?? '');
      setMemberships(myMemberships);
      setTenants((instRows ?? []) as TenantSummary[]);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
    router.replace('/');
  }

  const primary = memberships[0] ?? null;
  const isSuperAdmin = memberships.some((m) => m.role === 'super_admin');
  const roleText = primary ? formatRole(primary.role) : 'Loading…';
  const institutionText = primary
    ? primary.institution_name || primary.institution_id || 'Global / Platform'
    : '—';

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

            <div className="bpori-dash-actions">
              {isSuperAdmin && (
                <Link
                  href="/super-admin"
                  className="bpori-primary-button bpori-dash-signout"
                  style={{ textDecoration: 'none', padding: '0 16px', width: 'auto' }}
                >
                  Super Admin Console
                </Link>
              )}
              <span className="bpori-dash-role-pill">{roleText}</span>
              <button
                type="button"
                className="bpori-secondary-button bpori-dash-signout"
                onClick={handleSignOut}
                disabled={signingOut}
              >
                Sign Out
              </button>
            </div>
          </header>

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
                <strong className="bpori-dash-meta-value">
                  {primary ? (primary.is_active ? 'Active' : 'Inactive') : 'Verified'}
                </strong>
              </div>
            </div>
          </section>

          <section className="bpori-dash-grid" aria-label="Workspace modules">
            {isSuperAdmin && (
              <Link href="/super-admin" className="bpori-card bpori-dash-module">
                <div className="bpori-dash-module-icon" aria-hidden="true">
                  🏫
                </div>
                <h2>Manage All Schools (CRUD)</h2>
                <p>
                  Create new school websites, edit details, assign admins, approve or suspend tenants, and manage subscriptions.
                </p>
              </Link>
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

            {isSuperAdmin && tenants.length === 0 && (
              <Link href="/super-admin" className="bpori-card bpori-dash-module">
                <div className="bpori-dash-module-icon" aria-hidden="true">
                  ➕
                </div>
                <h2>Add Your First School</h2>
                <p>Launch a new tenant portal under bpori.com/&lt;school-name&gt; with zero code changes.</p>
              </Link>
            )}
          </section>

          <footer className="bpori-footer">© 2026 Bpori.com · Education Management Platform</footer>
        </main>
      </div>
    </div>
  );
}
