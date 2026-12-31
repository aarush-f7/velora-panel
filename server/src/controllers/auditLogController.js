import { AuditLog, AUDIT_ENTITY_TYPES } from '../models/AuditLog.js';
import { ApiError, assertValidObjectId, parsePagination } from '../utils/errors.js';
import { formatAuditLog } from '../utils/audit.js';

export async function listAuditLogs(req, res, next) {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });
    const filter = {};

    if (req.query.entityType !== undefined && req.query.entityType !== '') {
      if (
        typeof req.query.entityType !== 'string' ||
        !AUDIT_ENTITY_TYPES.includes(req.query.entityType)
      ) {
        throw new ApiError(
          400,
          `Invalid entityType. Must be one of: ${AUDIT_ENTITY_TYPES.join(', ')}`
        );
      }
      filter.entityType = req.query.entityType;
    }

    if (req.query.action !== undefined && req.query.action !== '') {
      if (typeof req.query.action !== 'string') {
        throw new ApiError(400, 'action must be a string');
      }
      const trimmedAction = req.query.action.trim();
      if (trimmedAction.length > 0) {
        filter.action = trimmedAction;
      }
    }

    if (req.query.actorId !== undefined && req.query.actorId !== '') {
      assertValidObjectId(req.query.actorId, 'actor ID');
      filter['actor.userId'] = req.query.actorId;
    }

    const [logs, total] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      AuditLog.countDocuments(filter),
    ]);

    return res.status(200).json({
      logs: logs.map(formatAuditLog),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (error) {
    return next(error);
  }
}
