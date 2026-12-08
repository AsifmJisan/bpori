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
import { resolveRolePermission } from '@/lib/tenant/permissions';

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
  const authUserIdRef = useRef<string | null>(null);
  const requestIdRef = useRef<number>(0);
  const schoolSlugRef = useRef<string>(schoolSlug);
  const isPublicRef = useRef<boolean>(isPublic);
  schoolSlugRef.current = schoolSlug;
  isPublicRef.current = isPublic;

  const verifyAccess = useCallback(async (slug: string, isPub: boolean, force = false) => {
    if (!slug || isPub) {
      setStatus('public');
      setErrorMessage('');
      return;
    }

    if (!force && verifiedSlugRef.current === slug) {
      return;
    }

    const reqId = ++requestIdRef.current;
    if (verifiedSlugRef.current !== slug) {
      setStatus('loading');
      setUser(null);
      setSchool(null);
      setErrorMessage('');
    }

    try {
      const ctx = await getTenantAuthContext(slug, { force });
      if (reqId !== requestIdRef.current) return;
      verifiedSlugRef.current = slug;
      authUserIdRef.current = ctx.user.id;
      setUser(ctx.user);
      setSchool(ctx.school);
      setErrorMessage('');
      setStatus('authorized');
    } catch (err) {
      if (reqId !== requestIdRef.current) return;
      verifiedSlugRef.current = '';
      setUser(null);
      setSchool(null);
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
  }, []);

  useEffect(() => {
    verifyAccess(schoolSlug, isPublic, false);
  }, [schoolSlug, isPublic, verifyAccess]);

  useEffect(() => {
    const {
      data: { subscription },
    } = onAuthChange((event, session) => {
      const nextUid = session?.user?.id ?? null;
      if (event === 'SIGNED_OUT') {
        clearTenantCache();
        verifiedSlugRef.current = '';
        authUserIdRef.current = null;
        setUser(null);
        setSchool(null);
        if (!isPublicRef.current) {
          setStatus('unauthenticated');
        }
        return;
      }

      if (event === 'SIGNED_IN' && nextUid && nextUid !== authUserIdRef.current) {
        verifiedSlugRef.current = '';
        authUserIdRef.current = nextUid;
        if (!isPublicRef.current && schoolSlugRef.current) {
          verifyAccess(schoolSlugRef.current, false, true);
        }
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [verifyAccess]);

  const hasPermission = useCallback(
    (permission: string) => {
      if (!user) return false;
      return resolveRolePermission(user.role, user.isSuperAdmin, user.permissions, permission);
    },
    [user]
  );

  const refreshContext = useCallback(
    (force = true) => verifyAccess(schoolSlugRef.current, isPublicRef.current, force),
    [verifyAccess]
  );

  return (
    <TenantContext.Provider
      value={{
        schoolSlug,
        status,
        user,
        school,
        errorMessage,
        refreshContext,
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
