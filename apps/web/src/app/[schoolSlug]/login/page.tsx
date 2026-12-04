'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Mail, Lock, Eye, EyeOff, LogIn, ArrowRight, Globe, LogOut } from 'lucide-react';
import { SchoolCrest } from '@/components/tenant/SchoolCrest';
import {
  clearTenantCache,
  getTenantAuthContext,
  tenantApiFetch,
  tenantHref,
} from '@/lib/tenant/api';
import {
  getSession,
  sendPasswordReset,
  signIn,
  signInWithGoogle,
  signOut,
} from '@/lib/supabase/client';

interface SchoolPublicInfo {
  schoolName: string;
  shortName: string;
  establishedYear: string;
  address: string;
  tagline: string;
}

export default function TenantLoginPage() {
  const params = useParams<{ schoolSlug: string }>();
  const schoolSlug = params?.schoolSlug ?? '';
  const router = useRouter();

  const [school, setSchool] = useState<SchoolPublicInfo | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [signedInMismatchEmail, setSignedInMismatchEmail] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!schoolSlug) return;
    let cancelled = false;

    tenantApiFetch<{ settings: SchoolPublicInfo | null }>(schoolSlug, '/public/landing')
      .then((res) => {
        if (!cancelled && res.settings) setSchool(res.settings);
      })
      .catch(() => {});

    getSession()
      .then(async (s) => {
        if (!s || cancelled) return;
        try {
          await getTenantAuthContext(schoolSlug, { force: true });
          if (!cancelled) router.replace(tenantHref(schoolSlug, '/'));
        } catch (err) {
          if (!cancelled) {
            setSignedInMismatchEmail(s.user.email ?? 'current account');
            setError(
              err instanceof Error
                ? err.message
                : 'Your signed-in account does not have access to this institution.'
            );
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [schoolSlug, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      clearTenantCache();
      const { error: authErr } = await signIn(email.trim(), password);
      if (authErr) throw authErr;
      await getTenantAuthContext(schoolSlug, { force: true });
      router.replace(tenantHref(schoolSlug, '/'));
    } catch (err) {
      await signOut().catch(() => {});
      clearTenantCache();
      setError(err instanceof Error ? err.message : 'Incorrect email or password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    setError('');
    setInfoMsg('');
    if (!email.trim()) {
      setError('Enter your email address first to receive a password reset link.');
      return;
    }
    const { error: resetErr } = await sendPasswordReset(email.trim());
    if (resetErr) {
      setError(resetErr.message);
      return;
    }
    setInfoMsg('Password reset link sent to your email.');
  }

  async function handleSwitchAccount() {
    clearTenantCache();
    await signOut().catch(() => {});
    setSignedInMismatchEmail('');
    setError('');
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#f1f5f9] px-4 py-10">
      <div className="animate-fade-up w-full max-w-md">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-7 shadow-xl shadow-slate-900/5 sm:p-9">
          <div className="mb-7 flex flex-col items-center text-center">
            <SchoolCrest
              className="mb-3 h-14 w-14"
              shortCode={school?.shortName}
              year={school?.establishedYear}
            />
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
              {school?.schoolName ?? schoolSlug.toUpperCase()}
            </h1>
            <p className="mt-1 text-xs font-medium text-slate-500">
              {school?.address ?? 'Bpori Institutional Portal'}
            </p>
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Powered by Bpori SaaS
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@institution.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-10 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-600/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handleForgotPassword}
                className="text-xs font-semibold text-blue-700 hover:text-blue-800"
              >
                Forgot password?
              </button>
              {signedInMismatchEmail && (
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  <LogOut className="h-3 w-3" />
                  <span>Sign out ({signedInMismatchEmail})</span>
                </button>
              )}
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            {infoMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
                {infoMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              <span>{loading ? 'Signing in...' : 'Sign In to Portal'}</span>
            </button>

            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span>Continue with Google (Bpori SSO)</span>
            </button>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
            <Link
              href={tenantHref(schoolSlug, '/school')}
              className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:text-blue-800"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Public School Website</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
            <Link href="/" className="text-slate-500 hover:text-slate-800">
              Bpori Home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
