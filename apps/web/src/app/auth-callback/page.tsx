'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getMyMemberships, getSupabaseClient, signOut } from '@/lib/supabase/client';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [status, setStatus] = useState('যাচাই করা হচ্ছে…');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    (async () => {
      try {
        const {
          data: { session },
        } = await getSupabaseClient().auth.getSession();

        if (!session) {
          setStatus('ইমেইল নিশ্চিত হয়েছে। এখন লগইন করুন।');
          timer = setTimeout(() => router.replace('/'), 1000);
          return;
        }

        const memberships = await getMyMemberships();
        if (!memberships.length) {
          await signOut();
          setStatus('এই অ্যাকাউন্টে এখনো অ্যাক্সেস নেই।');
          timer = setTimeout(() => router.replace('/?error=no_access'), 1000);
          return;
        }

        setStatus('সফল! পাঠানো হচ্ছে…');
        timer = setTimeout(() => router.replace('/dashboard'), 600);
      } catch {
        setStatus('যাচাই সম্পন্ন হয়েছে। লগইন পেজে পাঠানো হচ্ছে…');
        timer = setTimeout(() => router.replace('/'), 1000);
      }
    })();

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
