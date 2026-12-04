import { Hono } from 'hono';
import { setCookie, deleteCookie } from 'hono/cookie';
import { eq } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db, users } from '../db/index.js';
import { signToken, requireAuth, type AuthPayload } from '../lib/auth.js';

const auth = new Hono<{ Variables: { user: AuthPayload } }>();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});

auth.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Please enter a valid email and password.' }, 400);
  }

  const { email, password, rememberMe } = parsed.data;
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.toLowerCase().trim()))
    .limit(1);

  if (!user) {
    return c.json({ error: 'Incorrect email or password.' }, 401);
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return c.json({ error: 'Incorrect email or password.' }, 401);
  }

  const payload: AuthPayload = {
    sub: String(user.id),
    email: user.email,
    name: user.name,
    role: user.role,
  };

  const token = await signToken(payload, rememberMe ? '30d' : '24h');
  setCookie(c, 'fasc_token', token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 24,
  });

  return c.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatarInitials: user.avatarInitials,
    },
  });
});

auth.post('/logout', (c) => {
  deleteCookie(c, 'fasc_token', { path: '/' });
  return c.json({ ok: true });
});

auth.get('/me', requireAuth, async (c) => {
  const authUser = c.get('user');
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      avatarInitials: users.avatarInitials,
    })
    .from(users)
    .where(eq(users.id, Number(authUser.sub)))
    .limit(1);

  if (!user) {
    return c.json({ error: 'User not found' }, 404);
  }
  return c.json({ user });
});

export default auth;
