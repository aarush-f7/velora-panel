import { z } from 'zod';
import { Customer, SKIN_TYPES } from '../models/Customer.js';
import {
  ApiError,
  assertValidObjectId,
  escapeRegex,
  parsePagination,
} from '../utils/errors.js';
import { recordAuditLog } from '../utils/audit.js';

const createCustomerSchema = z.object({
  name: z
    .string({ required_error: 'Customer name is required', invalid_type_error: 'Name must be a string' })
    .trim()
    .min(1, 'Customer name is required')
    .max(120),
  email: z
    .string({ required_error: 'Customer email is required', invalid_type_error: 'Email must be a string' })
    .trim()
    .min(1, 'Customer email is required')
    .email('Please provide a valid email address')
    .toLowerCase(),
  phone: z.string({ invalid_type_error: 'Phone must be a string' }).trim().max(30).optional(),
  city: z.string({ invalid_type_error: 'City must be a string' }).trim().max(80).optional(),
  state: z.string({ invalid_type_error: 'State must be a string' }).trim().max(80).optional(),
  skinType: z.enum(SKIN_TYPES, {
    errorMap: () => ({ message: `Skin type must be one of: ${SKIN_TYPES.join(', ')}` }),
  }),
  notes: z.string({ invalid_type_error: 'Notes must be a string' }).trim().max(1000).optional(),
});

const updateCustomerSchema = createCustomerSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'At least one field must be provided for update');

export async function listCustomers(req, res, next) {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 50 });
    const filter = { isDeleted: { $ne: true } };

    if (req.query.skinType !== undefined && req.query.skinType !== '') {
      if (typeof req.query.skinType !== 'string' || !SKIN_TYPES.includes(req.query.skinType)) {
        throw new ApiError(400, `Invalid skinType. Must be one of: ${SKIN_TYPES.join(', ')}`);
      }
      filter.skinType = req.query.skinType;
    }

    if (req.query.search !== undefined && req.query.search !== '') {
      if (typeof req.query.search !== 'string') {
        throw new ApiError(400, 'search must be a string');
      }
      const trimmedSearch = req.query.search.trim();
      if (trimmedSearch.length > 0) {
        const regex = new RegExp(escapeRegex(trimmedSearch), 'i');
        filter.$or = [
          { name: regex },
          { email: regex },
          { phone: regex },
          { city: regex },
        ];
      }
    }

    const [customers, total] = await Promise.all([
      Customer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Customer.countDocuments(filter),
    ]);

    return res.status(200).json({
      customers,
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

export async function getCustomer(req, res, next) {
  try {
    assertValidObjectId(req.params.id, 'customer ID');

    const customer = await Customer.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!customer) {
      throw new ApiError(404, 'Customer not found');
    }

    return res.status(200).json({ customer });
  } catch (error) {
    return next(error);
  }
}

export async function createCustomer(req, res, next) {
  try {
    const parsed = createCustomerSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid customer input');
    }

    const customer = await Customer.create(parsed.data);

    await recordAuditLog({
      actor: req.user,
      action: 'customer.created',
      entityType: 'Customer',
      entityId: customer._id,
      metadata: {
        skinType: customer.skinType,
      },
    }).catch(() => {});

    return res.status(201).json({ customer });
  } catch (error) {
    if (error?.code === 11000) {
      return next(new ApiError(409, 'A customer with this email already exists'));
    }
    return next(error);
  }
}

export async function updateCustomer(req, res, next) {
  try {
    assertValidObjectId(req.params.id, 'customer ID');

    const parsed = updateCustomerSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid customer update input');
    }

    const customer = await Customer.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!customer) {
      throw new ApiError(404, 'Customer not found');
    }

    const changedFields = Object.keys(parsed.data);
    Object.assign(customer, parsed.data);
    await customer.save();

    await recordAuditLog({
      actor: req.user,
      action: 'customer.updated',
      entityType: 'Customer',
      entityId: customer._id,
      metadata: {
        changedFields,
      },
    }).catch(() => {});

    return res.status(200).json({ customer });
  } catch (error) {
    if (error?.code === 11000) {
      return next(new ApiError(409, 'A customer with this email already exists'));
    }
    return next(error);
  }
}

export async function deleteCustomer(req, res, next) {
  try {
    assertValidObjectId(req.params.id, 'customer ID');

    const customer = await Customer.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!customer) {
      throw new ApiError(404, 'Customer not found');
    }

    customer.isDeleted = true;
    customer.deletedAt = new Date();
    customer.deletedBy = req.user._id;
    await customer.save();

    await recordAuditLog({
      actor: req.user,
      action: 'customer.deleted',
      entityType: 'Customer',
      entityId: customer._id,
      metadata: {
        skinType: customer.skinType,
        softDelete: true,
      },
    }).catch(() => {});

    return res.status(200).json({
      message: 'Customer deleted successfully',
      customer,
    });
  } catch (error) {
    return next(error);
  }
}
