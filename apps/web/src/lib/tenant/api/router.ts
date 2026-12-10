import { getSupabaseClient } from '@/lib/supabase/client';
import {
  clearTenantCache,
  getTenantAuthContext,
  requireAuthenticatedSession,
} from './auth';
import { handle as handleAcademics } from './routes/academics';
import { handle as handleAdmissions } from './routes/admissions';
import { handle as handleAssignments } from './routes/assignments';
import { handle as handleAttendance } from './routes/attendance';
import { handle as handleCertificates } from './routes/certificates';
import { handle as handleCommunication } from './routes/communication';
import { handle as handleExams } from './routes/exams';
import { handle as handleFinance } from './routes/finance';
import { handle as handlePublic, handleUnauthenticated as handlePublicUnauth } from './routes/public';
import { handle as handleStudents } from './routes/students';
import { handle as handleTeachersStaff } from './routes/teachers-staff';
import type { RouteContext, RouteHandler, RouteRequest } from './types';

function parseBody(options?: RequestInit): Record<string, unknown> {
  if (!options?.body || typeof options.body !== 'string') return {};
  try {
    return JSON.parse(options.body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

const ROUTE_HANDLERS: RouteHandler[] = [
  handlePublic,
  handleStudents,
  handleAcademics,
  handleAdmissions,
  handleTeachersStaff,
  handleAssignments,
  handleAttendance,
  handleExams,
  handleFinance,
  handleCertificates,
  handleCommunication,
];

export async function tenantApiFetch<T = unknown>(
  schoolSlug: string,
  rawPath: string,
  options: RequestInit = {}
): Promise<T> {
  const supabase = getSupabaseClient();
  const method = (options.method ?? 'GET').toUpperCase();
  const [pathname, queryStr = ''] = rawPath.split('?');
  const query = new URLSearchParams(queryStr);
  const req: RouteRequest = {
    method,
    pathname,
    query,
    options,
    body: parseBody(options),
  };

  const publicRes = await handlePublicUnauth(supabase, schoolSlug, req);
  if (publicRes !== undefined) {
    return publicRes as T;
  }

  if (pathname === '/auth/logout' && method === 'POST') {
    clearTenantCache();
    await supabase.auth.signOut();
    return { ok: true } as T;
  }

  if (pathname === '/auth/me' && method === 'GET') {
    const ctx = await getTenantAuthContext(schoolSlug);
    return { user: ctx.user, school: ctx.school } as T;
  }

  const session = await requireAuthenticatedSession(schoolSlug);
  const auth = await getTenantAuthContext(schoolSlug);
  const ctx: RouteContext = {
    supabase,
    session,
    auth,
    instId: auth.institution.id,
    schoolSlug,
  };

  for (const handler of ROUTE_HANDLERS) {
    const res = await handler(ctx, req);
    if (res !== undefined) {
      return res as T;
    }
  }

  throw new Error(`Unsupported route: ${method} ${pathname}`);
}
