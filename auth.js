import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, SITE_URL } from './supabase-config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
});

const origin = () => (location.hostname === 'localhost' ? location.origin : SITE_URL);

// NOTE: no role is ever sent from the client. Roles live only in user_memberships.
export async function signUp(email, password, fullName) {
  return supabase.auth.signUp({
    email, password,
    options: { data: { full_name: fullName || '' }, emailRedirectTo: origin() + '/auth-callback.html' }
  });
}
export const signIn = (email, password) => supabase.auth.signInWithPassword({ email, password });
export const signOut = () => supabase.auth.signOut();
export const sendPasswordReset = (email) =>
  supabase.auth.resetPasswordForEmail(email, { redirectTo: origin() + '/reset-password.html' });
export const updatePassword = (newPassword) => supabase.auth.updateUser({ password: newPassword });
export const signInWithGoogle = () =>
  supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: origin() + '/auth-callback.html' } });

export async function getSession() { return (await supabase.auth.getSession()).data.session; }
export const onAuthChange = (cb) => supabase.auth.onAuthStateChange((event, session) => cb(event, session));

export async function getMyProfile() {
  const s = await getSession(); if (!s) return null;
  const { data, error } = await supabase.from('profiles').select('*').eq('id', s.user.id).single();
  return error ? null : data;
}
export async function getMyMemberships() {
  const s = await getSession(); if (!s) return [];
  const { data } = await supabase.from('user_memberships')
    .select('role, institution_id, is_active').eq('user_id', s.user.id).eq('is_active', true);
  return data || [];
}
