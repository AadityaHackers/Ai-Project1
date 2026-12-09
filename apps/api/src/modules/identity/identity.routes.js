import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { authenticateUser, getCurrentUser } from './identity.service.js';
import { authenticate } from '../../middleware/authenticate.js';
import { requireTenantContext } from '../../middleware/tenant-context.js';
import { env } from '../../config/env.js';

const router = Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'LOGIN_RATE_LIMITED', message: 'Too many login attempts. Try again later.' } }
});
const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128)
});

function setAuthCookie(res, token) {
  res.cookie(env.AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/v1/auth',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {})
  });
}

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'A valid email and password are required.' } });
    }

    const result = await authenticateUser(parsed.data.email, parsed.data.password);
    if (!result) {
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
    }

    setAuthCookie(res, result.token);
    return res.status(200).json({ data: { user: result.user } });
  } catch (error) {
    return next(error);
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie(env.AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/v1/auth',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {})
  });
  return res.status(204).end();
});

router.get('/me', authenticate, requireTenantContext, async (req, res, next) => {
  try {
    const user = await getCurrentUser(req.auth.userId, req.tenantId);
    if (!user) return res.status(401).json({ error: { code: 'SESSION_REVOKED', message: 'Your session is no longer active.' } });
    return res.json({ data: { user: { id: user._id.toString(), tenantId: user.tenantId.toString(), email: user.email, role: user.role } } });
  } catch (error) {
    return next(error);
  }
});

export default router;
