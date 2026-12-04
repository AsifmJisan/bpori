import { SignJWT, jwtVerify } from 'jose';
import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? 'fasc-super-secret-jwt-key-2026-keraniganj-dhaka'
);

export interface AuthPayload {
  sub: string;
  email: string;
  name: string;
  role: string;
}

export async function signToken(payload: AuthPayload, expiresIn = '7d'): Promise<string> {
  return new SignJWT({
    email: payload.email,
    name: payload.name,
    role: payload.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(SECRET);
}

export async function verifyToken(token: string): Promise<AuthPayload | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    if (!payload.sub || typeof payload.email !== 'string') return null;
    return {
      sub: payload.sub,
      email: payload.email,
      name: String(payload.name ?? 'Admin'),
      role: String(payload.role ?? 'admin'),
    };
  } catch {
    return null;
  }
}

export function extractToken(c: Context): string | null {
  const authHeader = c.req.header('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = getCookie(c, 'fasc_token');
  return cookieToken ?? null;
}

export async function requireAuth(c: Context, next: Next) {
  const token = extractToken(c);
  if (!token) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  const user = await verifyToken(token);
  if (!user) {
    return c.json({ error: 'Invalid or expired session' }, 401);
  }
  c.set('user', user);
  await next();
}
