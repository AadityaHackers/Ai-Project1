export function requireTenantContext(req, res, next) {
  if (!req.auth?.tenantId) {
    return res.status(403).json({ error: { code: 'TENANT_CONTEXT_REQUIRED', message: 'A valid tenant context is required.' } });
  }
  req.tenantId = req.auth.tenantId;
  next();
}
