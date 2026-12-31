import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from '../models/User.js';
import {
  AUTH_COOKIE_NAME,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  verifyToken,
} from '../utils/token.js';
import { recordAuditLog } from '../utils/audit.js';

const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

// Used to keep response timing consistent when an email does not exist
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('dummy-timing-check', 10);

const loginSchema = z.object({
  email: z
    .string({
      required_error: 'Email is required',
      invalid_type_error: 'Email must be a string',
    })
    .trim()
    .min(1, 'Email is required')
    .email('Please provide a valid email address')
    .toLowerCase(),
  password: z
    .string({
      required_error: 'Password is required',
      invalid_type_error: 'Password must be a string',
    })
    .min(1, 'Password is required'),
});

export async function login(req, res, next) {
  try {
    const parsed = loginSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return res.status(400).json({
        message: firstIssue?.message || 'Invalid login input',
      });
    }

    const { email, password } = parsed.data;

    const user = await User.findOne({ email }).select('+passwordHash');
    const passwordToCompare = user?.passwordHash || DUMMY_PASSWORD_HASH;
    const isPasswordValid = await bcrypt.compare(password, passwordToCompare);

    if (!user || !user.isActive || !isPasswordValid) {
      return res.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
    }

    const now = new Date();
    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
    user.lastLoginAt = now;

    const token = signToken(user);
    setAuthCookie(res, token);

    await recordAuditLog({
      actor: user,
      action: 'auth.login',
      entityType: 'Auth',
      entityId: user._id,
      metadata: { role: user.role },
    }).catch(() => {});

    return res.status(200).json({
      user: user.toSafeJSON(),
    });
  } catch (error) {
    return next(error);
  }
}

export async function logout(req, res) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (token && typeof token === 'string') {
    try {
      const decoded = verifyToken(token);
      if (decoded?.sub && mongoose.isValidObjectId(decoded.sub)) {
        const user = await User.findById(decoded.sub).select('email role');
        if (user) {
          await recordAuditLog({
            actor: user,
            action: 'auth.logout',
            entityType: 'Auth',
            entityId: user._id,
            metadata: { role: user.role },
          });
        }
      }
    } catch {
      // Never block logout on expired/invalid token or audit write error
    }
  }

  clearAuthCookie(res);
  return res.status(200).json({ message: 'Logged out successfully' });
}

export function getMe(req, res) {
  return res.status(200).json({
    user: req.user.toSafeJSON(),
  });
}
