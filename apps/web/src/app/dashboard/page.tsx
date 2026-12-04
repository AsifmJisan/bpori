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

export default function BporiDashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [displayName, setDisplayName] = useState('Loading workspace…');
  const [email, setEmail] = useState('');
  const [primary, setPrimary] = useState<InstitutionMembership | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const session = await getSession();
      if (!session) {
        router.replace('/');
        return;
      }

      const [profile, memberships] = await Promise.all([
        getMyProfile(),
        getMyMemberships(),
      ]);

      if (!memberships.length) {
        await signOut();
        router.replace('/?error=no_access');
        return;
      }

      if (cancelled) return;
      const first = memberships[0];
      const name =
        (profile?.full_name && profile.full_name.trim()) ||
        (session.user.user_metadata?.full_name as string | undefined) ||
        session.user.email?.split('@')[0] ||
        'User';

      setDisplayName(`Welcome back, ${name}!`);
      setEmail(session.user.email ?? '');
      setPrimary(first);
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
              <div className="bpori-dash-status-badge">
                {loading ? 'Verifying Session' : 'Active Session'}
              </div>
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
            <Link href="/fisc" className="bpori-card bpori-dash-module">
              <div className="bpori-dash-module-icon" aria-hidden="true">
                🎓
              </div>
              <h2>FISC Portal (/fisc)</h2>
              <p>Open Future International School &amp; College academic &amp; finance portal.</p>
            </Link>

            <article className="bpori-card bpori-dash-module">
              <div className="bpori-dash-module-icon" aria-hidden="true">
                🏫
              </div>
              <h2>Institutions</h2>
              <p>Manage schools, campuses, and institutional settings.</p>
            </article>

            <article className="bpori-card bpori-dash-module">
              <div className="bpori-dash-module-icon" aria-hidden="true">
                👥
              </div>
              <h2>Users &amp; Roles</h2>
              <p>Review staff, teachers, and role assignments.</p>
            </article>

            <article className="bpori-card bpori-dash-module">
              <div className="bpori-dash-module-icon" aria-hidden="true">
                📚
              </div>
              <h2>Academic Records</h2>
              <p>Access classes, students, and learning resources.</p>
            </article>

            <article className="bpori-card bpori-dash-module">
              <div className="bpori-dash-module-icon" aria-hidden="true">
                📊
              </div>
              <h2>Reports</h2>
              <p>View platform activity and institutional summaries.</p>
            </article>
          </section>

          <footer className="bpori-footer">© 2026 Bpori.com · Education Management Platform</footer>
        </main>
      </div>
    </div>
  );
}
