import mongoose from 'mongoose';
import { z } from 'zod';
import { Product, PRODUCT_CATEGORIES } from '../models/Product.js';
import {
  ApiError,
  assertValidObjectId,
  escapeRegex,
  parsePagination,
  slugify,
} from '../utils/errors.js';
import { recordAuditLog } from '../utils/audit.js';

const objectIdSchema = z
  .string({ invalid_type_error: 'ID must be a string' })
  .refine((val) => mongoose.isValidObjectId(val), 'Invalid ID');

const dateSchema = z
  .union([z.string().min(1), z.date()])
  .transform((val) => (val instanceof Date ? val : new Date(val)))
  .refine((date) => !Number.isNaN(date.getTime()), 'Invalid date');

const batchSchema = z.object({
  _id: objectIdSchema.optional(),
  batchCode: z
    .string({ required_error: 'Batch code is required', invalid_type_error: 'Batch code must be a string' })
    .trim()
    .min(1, 'Batch code is required')
    .max(60)
    .toUpperCase(),
  quantity: z
    .number({ required_error: 'Batch quantity is required', invalid_type_error: 'Batch quantity must be a number' })
    .int('Batch quantity must be an integer')
    .min(0, 'Batch quantity cannot be negative'),
  expiryDate: dateSchema,
  receivedAt: dateSchema.optional(),
});

const variantSchema = z.object({
  _id: objectIdSchema.optional(),
  sku: z
    .string({ required_error: 'Variant SKU is required', invalid_type_error: 'Variant SKU must be a string' })
    .trim()
    .min(1, 'Variant SKU is required')
    .max(60)
    .toUpperCase(),
  sizeMl: z
    .number({ required_error: 'Variant sizeMl is required', invalid_type_error: 'sizeMl must be a number' })
    .int('sizeMl must be an integer')
    .min(1, 'Size must be at least 1 ml'),
  label: z.string({ invalid_type_error: 'Label must be a string' }).trim().max(40).optional(),
  // Integer paise (1 INR = 100 paise)
  price: z
    .number({ required_error: 'Price is required', invalid_type_error: 'Price must be a number' })
    .int('Price must be an integer in paise')
    .min(0, 'Price cannot be negative'),
  reorderLevel: z
    .number({ invalid_type_error: 'Reorder level must be a number' })
    .int('Reorder level must be an integer')
    .min(0, 'Reorder level cannot be negative')
    .optional(),
  batches: z.array(batchSchema).default([]),
});

function validateUniqueVariantKeys(variants) {
  const skus = new Set();
  for (const variant of variants) {
    if (skus.has(variant.sku)) {
      throw new ApiError(400, `Duplicate variant SKU: ${variant.sku}`);
    }
    skus.add(variant.sku);

    const batchCodes = new Set();
    for (const batch of variant.batches || []) {
      if (batchCodes.has(batch.batchCode)) {
        throw new ApiError(
          400,
          `Duplicate batch code ${batch.batchCode} in variant ${variant.sku}`
        );
      }
      batchCodes.add(batch.batchCode);
    }
  }
}

function handleDuplicateKeyError(error) {
  const keyPattern = error?.keyPattern || {};
  if (keyPattern['variants.sku'] || /variants\.sku/.test(error?.message || '')) {
    return new ApiError(409, 'A variant with this SKU already exists');
  }
  return new ApiError(409, 'A product with this slug already exists');
}

const createProductSchema = z.object({
  name: z
    .string({ required_error: 'Product name is required', invalid_type_error: 'Product name must be a string' })
    .trim()
    .min(1, 'Product name is required')
    .max(140),
  slug: z
    .string({ invalid_type_error: 'Slug must be a string' })
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must contain only lowercase letters, numbers, and hyphens')
    .optional(),
  description: z.string({ invalid_type_error: 'Description must be a string' }).trim().max(2000).optional(),
  category: z.enum(PRODUCT_CATEGORIES, {
    errorMap: () => ({ message: `Category must be one of: ${PRODUCT_CATEGORIES.join(', ')}` }),
  }),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  image: z.string({ invalid_type_error: 'Image must be a string' }).trim().max(500).optional(),
  themeColor: z
    .string({ invalid_type_error: 'Theme color must be a string' })
    .trim()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'themeColor must be a valid hex color')
    .optional(),
  isFeatured: z.boolean({ invalid_type_error: 'isFeatured must be a boolean' }).optional(),
  isActive: z.boolean({ invalid_type_error: 'isActive must be a boolean' }).optional(),
  variants: z.array(variantSchema).min(1, 'Product must have at least one ml variant'),
});

const updateProductSchema = createProductSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, 'At least one field must be provided for update');

export async function listProducts(req, res, next) {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 50 });
    const filter = { isDeleted: { $ne: true } };

    if (req.query.category !== undefined && req.query.category !== '') {
      if (typeof req.query.category !== 'string' || !PRODUCT_CATEGORIES.includes(req.query.category)) {
        throw new ApiError(400, `Invalid category. Must be one of: ${PRODUCT_CATEGORIES.join(', ')}`);
      }
      filter.category = req.query.category;
    }

    if (req.query.isActive !== undefined && req.query.isActive !== '') {
      if (req.query.isActive !== 'true' && req.query.isActive !== 'false') {
        throw new ApiError(400, 'isActive must be "true" or "false"');
      }
      filter.isActive = req.query.isActive === 'true';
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
          { description: regex },
          { tags: regex },
          { 'variants.sku': regex },
        ];
      }
    }

    const [products, total] = await Promise.all([
      Product.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Product.countDocuments(filter),
    ]);

    return res.status(200).json({
      products,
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

export async function getProduct(req, res, next) {
  try {
    assertValidObjectId(req.params.id, 'product ID');

    const product = await Product.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!product) {
      throw new ApiError(404, 'Product not found');
    }

    return res.status(200).json({ product });
  } catch (error) {
    return next(error);
  }
}

export async function createProduct(req, res, next) {
  try {
    const parsed = createProductSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid product input');
    }

    const data = parsed.data;
    validateUniqueVariantKeys(data.variants);

    const slug = data.slug || slugify(data.name);
    if (!slug) {
      throw new ApiError(400, 'Could not generate a valid slug from product name');
    }

    const product = await Product.create({
      ...data,
      slug,
    });

    await recordAuditLog({
      actor: req.user,
      action: 'product.created',
      entityType: 'Product',
      entityId: product._id,
      metadata: {
        name: product.name,
        slug: product.slug,
        category: product.category,
        skus: product.variants.map((v) => v.sku),
      },
    }).catch(() => {});

    return res.status(201).json({ product });
  } catch (error) {
    if (error?.code === 11000) {
      return next(handleDuplicateKeyError(error));
    }
    return next(error);
  }
}

export async function updateProduct(req, res, next) {
  try {
    assertValidObjectId(req.params.id, 'product ID');

    const parsed = updateProductSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid product update input');
    }

    const data = parsed.data;
    if (data.variants) {
      validateUniqueVariantKeys(data.variants);
    }

    const product = await Product.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!product) {
      throw new ApiError(404, 'Product not found');
    }

    const changedFields = Object.keys(data);
    Object.assign(product, data);
    await product.save();

    await recordAuditLog({
      actor: req.user,
      action: 'product.updated',
      entityType: 'Product',
      entityId: product._id,
      metadata: {
        name: product.name,
        changedFields,
      },
    }).catch(() => {});

    return res.status(200).json({ product });
  } catch (error) {
    if (error?.code === 11000) {
      return next(handleDuplicateKeyError(error));
    }
    return next(error);
  }
}

export async function deleteProduct(req, res, next) {
  try {
    assertValidObjectId(req.params.id, 'product ID');

    const product = await Product.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!product) {
      throw new ApiError(404, 'Product not found');
    }

    product.isDeleted = true;
    product.deletedAt = new Date();
    product.deletedBy = req.user._id;
    product.isActive = false;
    await product.save();

    await recordAuditLog({
      actor: req.user,
      action: 'product.deleted',
      entityType: 'Product',
      entityId: product._id,
      metadata: {
        name: product.name,
        slug: product.slug,
        skus: product.variants.map((v) => v.sku),
        softDelete: true,
      },
    }).catch(() => {});

    return res.status(200).json({
      message: 'Product deleted successfully',
      product,
    });
  } catch (error) {
    return next(error);
  }
}
