import mongoose from 'mongoose';
import { User, USER_ROLES } from '../models/User.js';
import { AUTH_COOKIE_NAME, verifyToken } from '../utils/token.js';

export async function protect(req, res, next) {
  try {
    const token = req.cookies?.[AUTH_COOKIE_NAME];

    if (!token || typeof token !== 'string') {
      return res.status(401).json({ message: 'Authentication required' });
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch (error) {
      if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
        return res.status(401).json({ message: 'Invalid or expired token' });
      }
      throw error;
    }

    if (!decoded?.sub || !mongoose.isValidObjectId(decoded.sub)) {
      return res.status(401).json({ message: 'Invalid or expired token' });
    }

    const user = await User.findById(decoded.sub);
    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'User no longer exists or is inactive' });
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function authorize(...allowedRoles) {
  const invalidRoles = allowedRoles.filter((role) => !USER_ROLES.includes(role));
  if (invalidRoles.length > 0) {
    throw new Error(`Invalid role(s) passed to authorize: ${invalidRoles.join(', ')}`);
  }

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
    }

    return next();
  };
}
