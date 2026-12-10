function requireEnv(value: string | undefined, name: string): string {
  if (!value || !value.trim()) {
    throw new Error(
      `Missing required environment variable: ${name}. Set it in .env.local or your deployment environment.`
    );
  }
  return value.trim();
}

export function getSupabaseUrl(): string {
  return requireEnv(process.env.NEXT_PUBLIC_SUPABASE_URL, 'NEXT_PUBLIC_SUPABASE_URL');
}

export function getSupabaseAnonKey(): string {
  return requireEnv(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, 'NEXT_PUBLIC_SUPABASE_ANON_KEY');
}

export function getSiteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://www.bpori.com';
}
