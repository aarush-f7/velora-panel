import { AuditLog } from '../models/AuditLog.js';

const REDACTED_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'secret',
  'ip',
  'ipAddress',
  'clientIp',
]);

export function maskEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) {
    return '***';
  }

  const [localPart, domain] = email.split('@');
  if (!localPart || !domain) {
    return '***';
  }

  const visibleCount = localPart.length <= 3 ? 1 : 2;
  return `${localPart.slice(0, visibleCount)}***@${domain}`;
}

export function sanitizeAuditMetadata(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(sanitizeAuditMetadata);
  if (value instanceof Date) return value;
  if (typeof value !== 'object') return value;

  // Preserve ObjectId-like values as strings
  if (typeof value.toHexString === 'function') {
    return value.toString();
  }

  const clean = {};
  for (const [key, val] of Object.entries(value)) {
    if (REDACTED_KEYS.has(key)) continue;
    if (key.toLowerCase().includes('email') && typeof val === 'string') {
      clean[key] = maskEmail(val);
    } else {
      clean[key] = sanitizeAuditMetadata(val);
    }
  }
  return clean;
}

export function formatAuditLog(logDoc) {
  return {
    id: logDoc._id,
    actor: {
      userId: logDoc.actor?.userId || null,
      email: maskEmail(logDoc.actor?.email),
      role: logDoc.actor?.role || null,
    },
    action: logDoc.action,
    entityType: logDoc.entityType,
    entityId: logDoc.entityId || null,
    metadata: sanitizeAuditMetadata(logDoc.metadata || {}),
    createdAt: logDoc.createdAt,
  };
}

export async function recordAuditLog({
  actor,
  action,
  entityType,
  entityId = null,
  metadata = {},
  session = null,
}) {
  const payload = {
    actor: {
      userId: actor?._id || actor?.userId || null,
      email: actor?.email || '',
      role: actor?.role || null,
    },
    action,
    entityType,
    entityId,
    metadata: sanitizeAuditMetadata(metadata),
  };

  if (session) {
    await AuditLog.create([payload], { session });
    return;
  }

  await AuditLog.create(payload);
}
