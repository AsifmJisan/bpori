'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import '@/styles/bpori.css';
import {
  BporiBrandHeader,
  BporiCornerWaves,
  BporiDecorativeBooks,
  BporiPortalBadge,
} from '@/components/bpori/BporiBackdrop';
import {
  getMyMemberships,
  getSession,
  sendPasswordReset,
  setRemember,
  signIn,
  signInWithGoogle,
  signOut,
} from '@/lib/supabase/client';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REMEMBER_KEY = 'bpori_remembered_email';

function friendlyError(err: unknown): string {
  const message =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message ?? '').toLowerCase()
      : '';
  if (message.includes('email not confirmed')) {
    return 'Please confirm your email first. Check your inbox for the confirmation link.';
  }
  if (message.includes('rate limit') || message.includes('too many')) {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (message.includes('failed to fetch') || message.includes('network')) {
    return 'Network problem. Check your connection and try again.';
  }
  return 'Incorrect email or password.';
}

export default function BporiLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; type: '' | 'error' | 'success' }>({
    text: '',
    type: '',
  });

  async function afterSignIn() {
    const memberships = await getMyMemberships();
    if (!memberships.length) {
      await signOut();
      setMsg({
        text: 'Your account has no access yet. Please contact your institution administrator.',
        type: 'error',
      });
      return;
    }
    setMsg({ text: 'Signed in successfully. Redirecting…', type: 'success' });
    router.replace('/dashboard');
  }

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('error') === 'no_access') {
        setMsg({
          text: 'Your account has no access yet. Please contact your institution administrator.',
          type: 'error',
        });
      }
      const savedEmail = window.localStorage.getItem(REMEMBER_KEY);
      if (savedEmail) {
        setEmail(savedEmail);
        setRememberMe(true);
      }
    } catch {
      // ignore storage errors
    }

    getSession()
      .then((session) => {
        if (session) return afterSignIn();
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg({ text: '', type: '' });

    const emailValue = email.trim();
    if (!EMAIL_RE.test(emailValue)) {
      setMsg({ text: 'Enter a valid email address.', type: 'error' });
      return;
    }
    if (password.length < 6) {
      setMsg({ text: 'Enter your password (at least 6 characters).', type: 'error' });
      return;
    }

    try {
      if (rememberMe) window.localStorage.setItem(REMEMBER_KEY, emailValue);
      else window.localStorage.removeItem(REMEMBER_KEY);
    } catch {
      // ignore storage errors
    }

    setBusy(true);
    try {
      setRemember(rememberMe);
      const { error } = await signIn(emailValue, password);
      if (error) throw error;
      await afterSignIn();
    } catch (err) {
      setMsg({ text: friendlyError(err), type: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotPassword(e: React.MouseEvent) {
    e.preventDefault();
    setMsg({ text: '', type: '' });
    const emailValue = email.trim();
    if (!EMAIL_RE.test(emailValue)) {
      setMsg({
        text: 'Enter your email address first, then choose Forgot password.',
        type: 'error',
      });
      return;
    }
    try {
      await sendPasswordReset(emailValue);
    } catch {
      // never reveal whether the email exists
    }
    setMsg({
      text: 'If this email is registered, a password reset link has been sent.',
      type: 'success',
    });
  }

  async function handleGoogleLogin() {
    setMsg({ text: '', type: '' });
    setBusy(true);
    try {
      setRemember(rememberMe);
      const { error } = await signInWithGoogle();
      if (error) throw error;
    } catch {
      setMsg({ text: 'Google sign-in is not available right now.', type: 'error' });
      setBusy(false);
    }
  }

  function handleAccessNote(e: React.MouseEvent) {
    e.preventDefault();
    setMsg({ text: 'Accounts are created by your institution administrator.', type: 'success' });
  }

  return (
    <div className="bpori-body">
      <BporiCornerWaves />

      <div className="bpori-page">
        <BporiPortalBadge />
        <BporiDecorativeBooks />

        <main className="bpori-auth-container">
          <BporiBrandHeader />

          <section className="bpori-card">
            <h1 className="bpori-page-title">Welcome back!</h1>
            <p className="bpori-page-subtitle">Sign in to access your institution’s workspace.</p>

            <form onSubmit={handleSubmit} noValidate>
              <div className="bpori-form-group">
                <label className="bpori-form-label" htmlFor="email">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="1.5" y="4" width="21" height="16" rx="3" fill="#0a2a7a" />
                    <path
                      d="M4 8.5l8 5.5 8-5.5"
                      fill="none"
                      stroke="#fff"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  Email address
                </label>
                <input
                  className="bpori-form-input"
                  type="email"
                  id="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (msg.type === 'error') setMsg({ text: '', type: '' });
                  }}
                  placeholder="Enter your email address"
                  autoComplete="email"
                  required
                />
              </div>

              <div className="bpori-form-group">
                <label className="bpori-form-label" htmlFor="password">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5"
                      fill="none"
                      stroke="#0a2a7a"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                    <rect x="4" y="10" width="16" height="12" rx="3.2" fill="#0a2a7a" />
                    <circle cx="12" cy="15.4" r="1.7" fill="#fff" />
                    <rect x="11.2" y="16" width="1.6" height="3" rx=".8" fill="#fff" />
                  </svg>
                  Password
                </label>
                <div className="bpori-password-wrap">
                  <input
                    className="bpori-form-input"
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (msg.type === 'error') setMsg({ text: '', type: '' });
                    }}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="bpori-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    style={{ opacity: showPassword ? 1 : 0.8 }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        d="M1.5 12S5.5 5 12 5s10.5 7 10.5 7-4 7-10.5 7S1.5 12 1.5 12Z"
                        fill="none"
                        stroke="#3d4f73"
                        strokeWidth="2.2"
                        strokeLinejoin="round"
                      />
                      <circle cx="12" cy="12" r="3.8" fill="#3d4f73" />
                      <circle cx="13" cy="11" r="1.1" fill="#fff" />
                    </svg>
                  </button>
                </div>
              </div>

              <div className="bpori-form-options">
                <label className="bpori-remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Remember me</span>
                </label>
                <a href="#forgot" onClick={handleForgotPassword}>
                  Forgot password?
                </a>
              </div>

              <button type="submit" className="bpori-primary-button" disabled={busy}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M15 3.5h3.5A2 2 0 0 1 20.5 5.500v13a2 2 0 0 1-2 2H15M3.500 12H15M10.500 7.500L15 12l-4.500 4.500"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Sign In
              </button>
            </form>

            <div className="bpori-divider">
              <span>OR</span>
            </div>

            <button
              type="button"
              className="bpori-secondary-button"
              onClick={handleGoogleLogin}
              disabled={busy}
            >
              <svg viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.5 0 6.6 1.2 9.1 3.600l6.800-6.800C35.800 2.400 30.300 0 24 0 14.600 0 6.500 5.400 2.600 13.200l7.900 6.100C12.400 13.600 17.700 9.500 24 9.500Z"
                />
                <path
                  fill="#4285F4"
                  d="M46.500 24.500c0-1.600-.1-3.100-.4-4.500H24v9h12.700c-.6 3-2.300 5.500-4.800 7.200l7.500 5.800c4.400-4.100 7.100-10.100 7.100-17.500Z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.500 28.700c-.5-1.500-.8-3.100-.8-4.700s.3-3.200.8-4.700l-7.900-6.100C.9 16.400 0 20.100 0 24s.9 7.600 2.600 10.800l7.900-6.100Z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.500-5.800c-2.100 1.400-4.800 2.300-8.400 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48Z"
                />
              </svg>
              Continue with Google
            </button>

            <div
              className={`bpori-message${msg.type ? ` ${msg.type}` : ''}`}
              role="status"
              aria-live="polite"
            >
              {msg.text}
            </div>

            <p className="bpori-card-note">
              Don’t have an account?
              <br />
              <a href="#access" onClick={handleAccessNote}>
                Contact your institution administrator for access.
              </a>
            </p>
          </section>

          <footer className="bpori-footer">
            © 2026 Bpori.com · Education Management Platform ·{' '}
            <Link href="/fisc" className="bpori-link">
              FISC Portal
            </Link>
          </footer>
        </main>
      </div>
    </div>
  );
}
