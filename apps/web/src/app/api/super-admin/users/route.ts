import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseAnonKey, getSupabaseUrl } from '@/lib/config/env';

export const runtime = 'nodejs';

/**
 * Server-side Super Admin user deletion endpoint (deletes auth.users + profiles).
 * Verifies the caller's Supabase JWT and checks public.platform_admins.
 */
export async function DELETE(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) {
    return NextResponse.json({ error: 'Missing Authorization token' }, { status: 401 });
  }

  const supabaseUrl = getSupabaseUrl();
  const callerClient = createClient(supabaseUrl, getSupabaseAnonKey(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userErr } = await callerClient.auth.getUser(token);
  if (userErr || !userData.user) {
    return NextResponse.json({ error: 'Invalid session' }, { status: 401 });
  }

  const { data: superAdmin } = await callerClient
    .from('platform_admins')
    .select('is_active')
    .eq('user_id', userData.user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (!superAdmin) {
    return NextResponse.json({ error: 'Super Admin access required' }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as { userId?: string } | null;
  const userId = body?.userId?.trim();
  if (!userId || userId === userData.user.id) {
    return NextResponse.json({ error: 'Valid target userId is required' }, { status: 400 });
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceRoleKey) {
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await adminClient.auth.admin.deleteUser(userId);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, deletedAuthUser: true });
  }

  // Fallback without SUPABASE_SERVICE_ROLE_KEY: delete profile & memberships via Super Admin RLS
  await callerClient.from('institution_members').delete().eq('user_id', userId);
  const { error: profErr } = await callerClient.from('profiles').delete().eq('id', userId);
  if (profErr) {
    return NextResponse.json({ error: profErr.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true, deletedAuthUser: false });
}
