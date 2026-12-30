import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { AuthService } from '../services/authService.js';
import { extractToken } from '../middleware/auth.js';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export function createAuthRoutes(authService: AuthService): Router {
  const router = Router();

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
        return;
      }

      const result = await authService.authenticate(parsed.data.email, parsed.data.password);
      if (!result) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const isProd = env.nodeEnv === 'production';
      res.cookie(env.cookieName, result.token, {
        httpOnly: true,
        sameSite: isProd ? 'none' : 'lax',
        secure: isProd,
        maxAge: 12 * 60 * 60 * 1000,
        path: '/',
      });

      res.json({
        user: result.user,
        token: result.token,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (_req, res) => {
    const isProd = env.nodeEnv === 'production';
    res.clearCookie(env.cookieName, {
      httpOnly: true,
      sameSite: isProd ? 'none' : 'lax',
      secure: isProd,
      path: '/',
    });
    res.json({ ok: true });
  });

  router.get('/me', async (req, res, next) => {
    try {
      const token = extractToken(req);
      if (!token) {
        res.status(401).json({ error: 'Not authenticated.' });
        return;
      }
      const user = await authService.verifyToken(token);
      if (!user) {
        res.status(401).json({ error: 'Session expired or invalid.' });
        return;
      }
      res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
