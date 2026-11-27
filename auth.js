import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY, SITE_URL } from './supabase-config.js';

// "Remember me": checked = session kept in localStorage (survives browser close);
// unchecked = sessionStorage (ends when the tab/browser closes).
const FLAG = 'bpori_persist';
const persistent = () => { try { return localStorage.getItem(FLAG) !== '0'; } catch { return true; } };
const storage = {
  getItem: (k) => { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { const [a, b] = persistent() ? [localStorage, sessionStorage] : [sessionStorage, localStorage]; a.setItem(k, v); b.removeItem(k); } catch {} },
  removeItem: (k) => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch {} }
};
export function setRemember(on) { try { localStorage.setItem(FLAG, on ? '1' : '0'); } catch {} }

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
});

// Stay on the same origin the user started on (bpori.com or www.bpori.com),
// otherwise the PKCE login can't complete. Both must be in Supabase Redirect URLs.
const OK_HOSTS = ['bpori.com', 'www.bpori.com', 'localhost', '127.0.0.1'];
const origin = () => (OK_HOSTS.includes(location.hostname) ? location.origin : SITE_URL);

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
