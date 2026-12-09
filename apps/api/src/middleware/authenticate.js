import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function authenticate(req, res, next) {
  const token = req.cookies?.[env.AUTH_COOKIE_NAME];
  if (!token) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });

  try {
    const claims = jwt.verify(token, env.JWT_SECRET, {
      issuer: 'marketpulse-api',
      audience: 'marketpulse-dashboard'
    });
    req.auth = {
      userId: claims.sub,
      tenantId: claims.tenantId,
      role: claims.role
    };
    return next();
  } catch {
    return res.status(401).json({ error: { code: 'INVALID_SESSION', message: 'Your session is invalid or expired.' } });
  }
}
