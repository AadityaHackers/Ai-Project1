import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../../models/User.js';
import { Tenant } from '../../models/Tenant.js';
import { env } from '../../config/env.js';

const PASSWORD_ROUNDS = 12;

export async function authenticateUser(email, password) {
  const user = await User.findOne({ email: email.toLowerCase(), status: 'active' })
    .select('+passwordHash');
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return null;

  const tenant = await Tenant.findOne({ _id: user.tenantId, status: 'active' }).select('_id');
  if (!tenant) return null;

  user.lastLoginAt = new Date();
  await user.save();

  const token = jwt.sign({
    tenantId: user.tenantId.toString(),
    role: user.role
  }, env.JWT_SECRET, {
    subject: user._id.toString(),
    expiresIn: env.JWT_EXPIRES_IN,
    issuer: 'marketpulse-api',
    audience: 'marketpulse-dashboard'
  });

  return {
    token,
    user: {
      id: user._id.toString(),
      tenantId: user.tenantId.toString(),
      email: user.email,
      role: user.role
    }
  };
}

export async function getCurrentUser(userId, tenantId) {
  return User.findOne({ _id: userId, tenantId, status: 'active' })
    .select('_id tenantId email role')
    .lean();
}

export async function hashPassword(password) {
  return bcrypt.hash(password, PASSWORD_ROUNDS);
}
