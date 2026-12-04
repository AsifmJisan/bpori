'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabaseClient, updatePassword } from '@/lib/supabase/client';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [msg, setMsg] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const {
      data: { subscription },
    } = getSupabaseClient().auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') {
        setReady(true);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (p1 !== p2) {
      setMsg('দুটি পাসওয়ার্ড মিলছে না।');
      return;
    }

    const supabase = getSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session && !ready) {
      setMsg('লিংকটি মেয়াদোত্তীর্ণ। আবার Forgot Password করুন।');
      return;
    }

    const { error } = await updatePassword(p1);
    if (error) {
      setMsg(error.message);
      return;
    }

    setMsg('পাসওয়ার্ড পরিবর্তন হয়েছে।');
    await supabase.auth.signOut();
    setTimeout(() => router.replace('/'), 1500);
  }

  return (
    <div
      lang="bn"
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: '#0a1730',
        color: '#fff',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          width: 'min(92vw, 380px)',
          padding: '28px',
          borderRadius: '18px',
          background: 'rgba(255,255,255,.08)',
          backdropFilter: 'blur(14px)',
          border: '1px solid rgba(255,215,128,.35)',
        }}
      >
        <h1 style={{ fontSize: '1.2rem', color: '#f5d98a', margin: '0 0 16px' }}>
          নতুন পাসওয়ার্ড দিন
        </h1>
        <input
          type="password"
          minLength={8}
          value={p1}
          onChange={(e) => setP1(e.target.value)}
          placeholder="নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)"
          required
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '12px',
            margin: '6px 0',
            borderRadius: '10px',
            border: '1px solid #456',
            fontSize: '1rem',
            color: '#0f172a',
            background: '#fff',
          }}
        />
        <input
          type="password"
          minLength={8}
          value={p2}
          onChange={(e) => setP2(e.target.value)}
          placeholder="পাসওয়ার্ড আবার লিখুন"
          required
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '12px',
            margin: '6px 0',
            borderRadius: '10px',
            border: '1px solid #456',
            fontSize: '1rem',
            color: '#0f172a',
            background: '#fff',
          }}
        />
        <button
          type="submit"
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: '12px',
            margin: '6px 0',
            borderRadius: '10px',
            border: 0,
            fontSize: '1rem',
            background: '#d4a63c',
            color: '#0a1730',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          পাসওয়ার্ড পরিবর্তন করুন
        </button>
        <p style={{ minHeight: '1.4em', fontSize: '.9rem', color: '#f5d98a' }}>{msg}</p>
      </form>
    </div>
  );
}
