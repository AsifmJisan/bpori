'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getMyMemberships, getMyProfile, getSupabaseClient, signOut } from '@/lib/supabase/client';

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

        const [profile, memberships] = await Promise.all([
          getMyProfile(),
          getMyMemberships(),
        ]);

        const allowed =
          memberships.length > 0 ||
          (profile?.approval_status === 'approved' && profile?.is_active !== false);

        if (!allowed) {
          await signOut();
          setStatus('এই অ্যাকাউন্টটি এখনো অ্যাডমিন অনুমোদনের অপেক্ষায় আছে।');
          timer = setTimeout(
            () =>
              router.replace(
                profile?.approval_status === 'pending'
                  ? '/?error=pending_approval'
                  : '/?error=no_access'
              ),
            1000
          );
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
