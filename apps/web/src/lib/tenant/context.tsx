'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useParams, usePathname } from 'next/navigation';
import {
  clearTenantCache,
  getTenantAuthContext,
  TenantAuthError,
  type TenantAuthUser,
  type TenantSchoolSummary,
} from '@/lib/tenant/api';
import { onAuthChange } from '@/lib/supabase/client';

export type TenantAccessStatus =
  | 'loading'
  | 'authorized'
  | 'unauthenticated'
  | 'forbidden'
  | 'inactive'
  | 'not_found'
  | 'public';

interface TenantContextValue {
  schoolSlug: string;
  status: TenantAccessStatus;
  user: TenantAuthUser | null;
  school: TenantSchoolSummary | null;
  errorMessage: string;
  refreshContext: (force?: boolean) => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const TenantContext = createContext<TenantContextValue>({
  schoolSlug: '',
  status: 'loading',
  user: null,
  school: null,
  errorMessage: '',
  refreshContext: async () => {},
  hasPermission: () => false,
});

export function isPublicTenantPath(pathname: string, slug: string): boolean {
  if (!slug) return true;
  const base = `/${slug}`;
  return (
    pathname === `${base}/login` ||
    pathname.startsWith(`${base}/login/`) ||
    pathname === `${base}/school` ||
    pathname.startsWith(`${base}/school/`) ||
    pathname === `${base}/verify` ||
    pathname.startsWith(`${base}/verify/`)
  );
}

export function TenantProvider({ children }: { children: React.ReactNode }) {
  const params = useParams<{ schoolSlug: string }>();
  const schoolSlug = (params?.schoolSlug ?? '').toLowerCase();
  const pathname = usePathname() ?? '';
  const isPublic = isPublicTenantPath(pathname, schoolSlug);

  const [status, setStatus] = useState<TenantAccessStatus>(isPublic ? 'public' : 'loading');
  const [user, setUser] = useState<TenantAuthUser | null>(null);
  const [school, setSchool] = useState<TenantSchoolSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const verifiedSlugRef = useRef<string>('');

  const verifyAccess = useCallback(
    async (force = false) => {
      if (!schoolSlug || isPublic) {
        setStatus('public');
        setErrorMessage('');
        return;
      }

      if (!force && verifiedSlugRef.current === schoolSlug && status === 'authorized' && user) {
        return;
      }

      if (verifiedSlugRef.current !== schoolSlug) {
        setStatus('loading');
        setUser(null);
        setSchool(null);
      }

      try {
        const ctx = await getTenantAuthContext(schoolSlug, { force });
        verifiedSlugRef.current = schoolSlug;
        setUser(ctx.user);
        setSchool(ctx.school);
        setErrorMessage('');
        setStatus('authorized');
      } catch (err) {
        verifiedSlugRef.current = '';
        setUser(null);
        if (err instanceof TenantAuthError) {
          setErrorMessage(err.message);
          if (err.code === 'UNAUTHENTICATED') setStatus('unauthenticated');
          else if (err.code === 'INACTIVE') setStatus('inactive');
          else if (err.code === 'NOT_FOUND') setStatus('not_found');
          else setStatus('forbidden');
        } else {
          setErrorMessage(err instanceof Error ? err.message : 'Access verification failed');
          setStatus('forbidden');
        }
      }
    },
    [schoolSlug, isPublic, status, user]
  );

  useEffect(() => {
    if (!schoolSlug) return;
    if (isPublic) {
      setStatus('public');
      return;
    }
    if (verifiedSlugRef.current === schoolSlug && status === 'authorized' && user) {
      return;
    }
    verifyAccess(false);
  }, [schoolSlug, isPublic, status, user, verifyAccess]);

  useEffect(() => {
    const {
      data: { subscription },
    } = onAuthChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session) {
        clearTenantCache();
        verifiedSlugRef.current = '';
        setUser(null);
        setSchool(null);
        if (!isPublic) {
          setStatus('unauthenticated');
        }
      } else if (event === 'SIGNED_IN') {
        verifiedSlugRef.current = '';
        if (!isPublic) {
          verifyAccess(true);
        }
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [isPublic, verifyAccess]);

  const hasPermission = useCallback(
    (permission: string) => {
      if (!user) return false;
      if (user.isSuperAdmin || user.role === 'institution_admin') return true;
      return Boolean(user.permissions?.[permission]);
    },
    [user]
  );

  return (
    <TenantContext.Provider
      value={{
        schoolSlug,
        status,
        user,
        school,
        errorMessage,
        refreshContext: (force = true) => verifyAccess(force),
        hasPermission,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
}

export function useTenant() {
  return useContext(TenantContext);
}
