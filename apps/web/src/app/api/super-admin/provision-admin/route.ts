import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseAnonKey, getSupabaseUrl } from '@/lib/config/env';

export const runtime = 'nodejs';

/**
 * Server-side Super Admin helper to create or link an Institution Admin account.
 * Verifies the caller's Supabase JWT and checks public.platform_admins before acting.
 * Uses SUPABASE_SERVICE_ROLE_KEY (server-only) when configured to create new Auth users;
 * falls back to linking an already-registered user profile by email if omitted.
 */
export async function POST(req: NextRequest) {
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

  const body = (await req.json().catch(() => null)) as {
    institutionId?: string;
    email?: string;
    password?: string;
    fullName?: string;
    role?: string;
  } | null;

  const institutionId = body?.institutionId?.trim();
  const email = body?.email?.trim().toLowerCase();
  const password = body?.password?.trim();
  const fullName = body?.fullName?.trim() ?? '';
  const role = body?.role ?? 'institution_admin';

  if (!institutionId || !email) {
    return NextResponse.json({ error: 'institutionId and email are required' }, { status: 400 });
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceRoleKey) {
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Try finding existing profile first
    const { data: existingProfile } = await adminClient
      .from('profiles')
      .select('id')
      .ilike('email', email)
      .maybeSingle();

    let targetUserId = existingProfile?.id;

    if (!targetUserId) {
      if (!password || password.length < 8) {
        return NextResponse.json(
          { error: 'Provide a temporary password (min 8 chars) to create this new admin user.' },
          { status: 400 }
        );
      }

      const { data: createdUser, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

      if (createErr || !createdUser.user) {
        return NextResponse.json(
          { error: createErr?.message ?? 'Failed to create auth user' },
          { status: 400 }
        );
      }
      targetUserId = createdUser.user.id;
    }

    await adminClient.from('profiles').upsert(
      { id: targetUserId, email, full_name: fullName || email.split('@')[0] },
      { onConflict: 'id' }
    );

    const { error: memberErr } = await adminClient.from('institution_members').upsert(
      {
        institution_id: institutionId,
        user_id: targetUserId,
        role,
        is_active: true,
        invited_by: userData.user.id,
      },
      { onConflict: 'institution_id,user_id' }
    );

    if (memberErr) {
      return NextResponse.json({ error: memberErr.message }, { status: 400 });
    }

    await adminClient.from('audit_logs').insert({
      institution_id: institutionId,
      actor_user_id: userData.user.id,
      actor_role: 'super_admin',
      action: 'provision_institution_admin',
      target_table: 'institution_members',
      target_id: targetUserId,
      metadata: { email, role },
    });

    return NextResponse.json({ ok: true, userId: targetUserId });
  }

  // Fallback without SUPABASE_SERVICE_ROLE_KEY: assign already-registered user via caller's Super Admin RLS
  const { data: profile, error: profErr } = await callerClient
    .from('profiles')
    .select('id')
    .ilike('email', email)
    .maybeSingle();

  if (profErr || !profile) {
    return NextResponse.json(
      {
        error:
          'User has not signed up yet. Add SUPABASE_SERVICE_ROLE_KEY in server env to create new Auth users directly, or have the admin sign up once first.',
      },
      { status: 400 }
    );
  }

  const { error: memErr } = await callerClient.from('institution_members').upsert(
    {
      institution_id: institutionId,
      user_id: profile.id,
      role,
      is_active: true,
      invited_by: userData.user.id,
    },
    { onConflict: 'institution_id,user_id' }
  );

  if (memErr) {
    return NextResponse.json({ error: memErr.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, userId: profile.id });
}
