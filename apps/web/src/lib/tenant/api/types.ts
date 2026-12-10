import type { Session, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import type { TenantAuthContext } from './auth';

export type Tables = Database['public']['Tables'];

export interface RouteContext {
  supabase: SupabaseClient<Database>;
  session: Session;
  auth: TenantAuthContext;
  instId: string;
  schoolSlug: string;
}

export interface RouteRequest {
  method: string;
  pathname: string;
  query: URLSearchParams;
  options: RequestInit;
  body: Record<string, unknown>;
}

export type RouteHandler = (ctx: RouteContext, req: RouteRequest) => Promise<unknown | undefined>;
