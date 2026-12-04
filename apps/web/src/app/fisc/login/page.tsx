'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, Eye, EyeOff, LogIn, ArrowRight, Globe } from 'lucide-react';
import { SchoolCrest } from '@/components/fisc/SchoolCrest';
import { apiFetch, setStoredToken } from '@/lib/fisc/api';

interface SchoolPublicInfo {
  schoolName: string;
  address: string;
  tagline: string;
}

export default function LoginPage() {
  const router = useRouter();
  const [school, setSchool] = useState<SchoolPublicInfo | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiFetch<{ settings: SchoolPublicInfo | null }>('/public/landing')
      .then((res) => {
        if (res.settings) setSchool(res.settings);
      })
      .catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, rememberMe }),
      });
      setStoredToken(res.token);
      router.push('/fisc');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect email or password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#f1f5f9] px-4 py-10">
      <div className="animate-fade-up w-full max-w-md">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-7 shadow-xl shadow-slate-900/5 sm:p-9">
          {/* Header */}
          <div className="mb-7 flex flex-col items-center text-center">
            <SchoolCrest className="mb-3 h-14 w-14" />
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
              {school?.schoolName || 'School Management Portal'}
            </h1>
            <p className="mt-1 text-xs font-medium text-slate-500">
              {school?.address
                ? `${school.address} • Administrative Sign In`
                : 'Administrative & Faculty Portal'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Mail className="h-3.5 w-3.5 text-slate-500" />
                <span>Email address</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@futureintschool2015.com"
                autoComplete="email"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:bg-white focus:ring-3 focus:ring-blue-700/10"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Lock className="h-3.5 w-3.5 text-slate-500" />
                <span>Password</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-4 pr-11 text-sm text-slate-900 outline-none transition focus:border-blue-700 focus:bg-white focus:ring-3 focus:ring-blue-700/10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <span>Remember me</span>
              </label>
              <button
                type="button"
                onClick={() =>
                  setInfo('Please contact your institution System Administrator to reset credentials.')
                }
                className="font-semibold text-blue-700 hover:text-blue-800"
              >
                Forgot password?
              </button>
            </div>

            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-center text-xs font-semibold text-rose-700">
                {error}
              </p>
            )}
            {info && (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-center text-xs font-medium text-slate-700">
                {info}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5 text-center">
            <Link
              href="/fisc/school"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition hover:text-blue-700"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Visit Public Institution Website</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} {school?.schoolName || 'Future International School & College'}
        </p>
      </div>
    </div>
  );
}
