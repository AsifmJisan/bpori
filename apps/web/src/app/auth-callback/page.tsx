'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getSupabaseClient } from '@/lib/supabase/client';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [status, setStatus] = useState('যাচাই করা হচ্ছে…');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    getSupabaseClient()
      .auth.getSession()
      .then(({ data: { session } }) => {
        setStatus(
          session ? 'সফল! পাঠানো হচ্ছে…' : 'ইমেইল নিশ্চিত হয়েছে। এখন লগইন করুন।'
        );
        timer = setTimeout(() => {
          router.replace(session ? '/dashboard' : '/');
        }, 1200);
      })
      .catch(() => {
        setStatus('ইমেইল নিশ্চিত হয়েছে। এখন লগইন করুন।');
        timer = setTimeout(() => router.replace('/'), 1200);
      });

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [router]);

  return (
    <div
      lang="bn"
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: '#0a1730',
        color: '#f5e6b3',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <p>{status}</p>
    </div>
  );
}
