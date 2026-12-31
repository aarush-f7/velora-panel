import mongoose from 'mongoose';

export class ApiError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
  }
}

export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function slugify(text) {
  return text
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function assertValidObjectId(id, label = 'ID') {
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) {
    throw new ApiError(400, `Invalid ${label}`);
  }
}

export function parsePagination(query, { defaultLimit = 10, maxLimit = 50 } = {}) {
  const rawPage = query?.page;
  const rawLimit = query?.limit;

  let page = 1;
  if (rawPage !== undefined) {
    if (typeof rawPage !== 'string' || !/^\d+$/.test(rawPage) || Number(rawPage) < 1) {
      throw new ApiError(400, 'page must be a positive integer');
    }
    page = Number(rawPage);
  }

  let limit = defaultLimit;
  if (rawLimit !== undefined) {
    if (typeof rawLimit !== 'string' || !/^\d+$/.test(rawLimit) || Number(rawLimit) < 1) {
      throw new ApiError(400, 'limit must be a positive integer');
    }
    limit = Math.min(Number(rawLimit), maxLimit);
  }

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}
