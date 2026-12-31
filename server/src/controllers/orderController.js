import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Order, ORDER_STATUSES, PAYMENT_STATUSES } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { Customer } from '../models/Customer.js';
import {
  ApiError,
  assertValidObjectId,
  escapeRegex,
  parsePagination,
} from '../utils/errors.js';
import { recordAuditLog } from '../utils/audit.js';

export const ALLOWED_STATUS_TRANSITIONS = {
  Pending: ['Processing', 'Cancelled'],
  Processing: ['Shipped', 'Cancelled'],
  Shipped: ['Delivered'],
  Delivered: [],
  Cancelled: [],
};

const objectIdSchema = z
  .string({ required_error: 'ID is required', invalid_type_error: 'ID must be a string' })
  .refine((val) => mongoose.isValidObjectId(val), 'Invalid ID');

const orderItemInputSchema = z.object({
  productId: objectIdSchema,
  variantId: objectIdSchema,
  quantity: z
    .number({ required_error: 'Quantity is required', invalid_type_error: 'Quantity must be a number' })
    .int('Quantity must be an integer')
    .min(1, 'Quantity must be at least 1'),
});

const shippingAddressSchema = z
  .object({
    line1: z.string({ invalid_type_error: 'line1 must be a string' }).trim().max(200).optional(),
    city: z.string({ invalid_type_error: 'city must be a string' }).trim().max(80).optional(),
    state: z.string({ invalid_type_error: 'state must be a string' }).trim().max(80).optional(),
    pincode: z.string({ invalid_type_error: 'pincode must be a string' }).trim().max(20).optional(),
  })
  .optional();

const createOrderSchema = z.object({
  customerId: objectIdSchema,
  items: z.array(orderItemInputSchema).min(1, 'Order must contain at least one item').max(50),
  paymentStatus: z
    .enum(PAYMENT_STATUSES.filter((status) => status !== 'Refunded'))
    .optional(),
  shippingAddress: shippingAddressSchema,
  notes: z.string({ invalid_type_error: 'Notes must be a string' }).trim().max(1000).optional(),
});

const updateStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES, {
    errorMap: () => ({ message: `Status must be one of: ${ORDER_STATUSES.join(', ')}` }),
  }),
});

function generateOrderNumber() {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `VLR-${y}${m}${d}-${suffix}`;
}

function assertSafePaise(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ApiError(400, `${label} must be a non-negative integer in paise`);
  }
  return value;
}

// Merge duplicate (productId, variantId) lines so FEFO runs once per variant
function mergeRequestedItems(items) {
  const merged = new Map();
  for (const item of items) {
    const key = `${item.productId}:${item.variantId}`;
    const existing = merged.get(key);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      merged.set(key, { ...item });
    }
  }
  return Array.from(merged.values());
}

export async function listOrders(req, res, next) {
  try {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10, maxLimit: 50 });
    const filter = {};

    if (req.query.status !== undefined && req.query.status !== '') {
      if (typeof req.query.status !== 'string' || !ORDER_STATUSES.includes(req.query.status)) {
        throw new ApiError(400, `Invalid status. Must be one of: ${ORDER_STATUSES.join(', ')}`);
      }
      filter.status = req.query.status;
    }

    if (req.query.customerId !== undefined && req.query.customerId !== '') {
      assertValidObjectId(req.query.customerId, 'customer ID');
      filter.customer = req.query.customerId;
    }

    if (req.query.search !== undefined && req.query.search !== '') {
      if (typeof req.query.search !== 'string') {
        throw new ApiError(400, 'search must be a string');
      }
      const trimmedSearch = req.query.search.trim();
      if (trimmedSearch.length > 0) {
        filter.orderNumber = new RegExp(escapeRegex(trimmedSearch), 'i');
      }
    }

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .populate('customer', 'name email skinType isDeleted')
        .populate('updatedBy', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Order.countDocuments(filter),
    ]);

    return res.status(200).json({
      orders,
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

export async function getOrder(req, res, next) {
  try {
    assertValidObjectId(req.params.id, 'order ID');

    const order = await Order.findById(req.params.id)
      .populate('customer', 'name email phone city state skinType isDeleted')
      .populate('updatedBy', 'name email role');

    if (!order) {
      throw new ApiError(404, 'Order not found');
    }

    return res.status(200).json({ order });
  } catch (error) {
    return next(error);
  }
}

export async function createOrder(req, res, next) {
  const session = await mongoose.startSession();
  try {
    const parsed = createOrderSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid order input');
    }

    const { customerId, paymentStatus, shippingAddress, notes } = parsed.data;
    const requestedItems = mergeRequestedItems(parsed.data.items);

    let createdOrder;

    await session.withTransaction(async () => {
      const customer = await Customer.findOne({
        _id: customerId,
        isDeleted: { $ne: true },
      }).session(session);
      if (!customer) {
        throw new ApiError(404, 'Customer not found');
      }

      const now = new Date();
      const productCache = new Map();
      const dirtyProductIds = new Set();
      const orderItems = [];
      let subtotal = 0;

      for (const reqItem of requestedItems) {
        let product = productCache.get(reqItem.productId);
        if (!product) {
          product = await Product.findOne({
            _id: reqItem.productId,
            isActive: true,
            isDeleted: { $ne: true },
          }).session(session);
          if (!product) {
            throw new ApiError(404, `Active product not found: ${reqItem.productId}`);
          }
          productCache.set(reqItem.productId, product);
        }

        const variant = product.variants.id(reqItem.variantId);
        if (!variant) {
          throw new ApiError(404, `Variant not found: ${reqItem.variantId}`);
        }

        // Only consider non-expired batches with stock > 0, sorted earliest expiry first (FEFO)
        const eligibleBatches = variant.batches
          .filter((batch) => batch.quantity > 0 && batch.expiryDate && new Date(batch.expiryDate) > now)
          .sort((a, b) => {
            const expiryDiff = new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime();
            if (expiryDiff !== 0) return expiryDiff;
            const receivedDiff =
              new Date(a.receivedAt || 0).getTime() - new Date(b.receivedAt || 0).getTime();
            if (receivedDiff !== 0) return receivedDiff;
            return a._id.toString().localeCompare(b._id.toString());
          });

        const totalAvailable = eligibleBatches.reduce((sum, batch) => sum + batch.quantity, 0);
        if (totalAvailable < reqItem.quantity) {
          throw new ApiError(
            400,
            `Insufficient non-expired stock for ${product.name} (${variant.sku}). Available: ${totalAvailable}, requested: ${reqItem.quantity}`
          );
        }

        let remaining = reqItem.quantity;
        const batchAllocations = [];

        for (const batch of eligibleBatches) {
          if (remaining === 0) break;
          const take = Math.min(batch.quantity, remaining);
          batch.quantity -= take;
          remaining -= take;

          batchAllocations.push({
            batchId: batch._id,
            batchCode: batch.batchCode,
            quantity: take,
            expiryDate: batch.expiryDate,
          });
        }

        dirtyProductIds.add(reqItem.productId);

        // Server calculates prices and totals exclusively in integer paise
        const unitPrice = assertSafePaise(variant.price, 'unitPrice');
        const lineTotal = assertSafePaise(unitPrice * reqItem.quantity, 'lineTotal');
        subtotal = assertSafePaise(subtotal + lineTotal, 'subtotal');

        orderItems.push({
          product: product._id,
          productName: product.name,
          category: product.category,
          variantId: variant._id,
          sku: variant.sku,
          sizeMl: variant.sizeMl,
          quantity: reqItem.quantity,
          unitPrice,
          lineTotal,
          batchAllocations,
        });
      }

      for (const productId of dirtyProductIds) {
        const product = productCache.get(productId);
        await product.save({ session });
      }

      const discount = 0;
      const shippingFee = 0;
      const total = assertSafePaise(subtotal - discount + shippingFee, 'total');

      const [order] = await Order.create(
        [
          {
            orderNumber: generateOrderNumber(),
            customer: customer._id,
            customerSkinType: customer.skinType,
            items: orderItems,
            currency: 'INR',
            subtotal,
            discount,
            shippingFee,
            total,
            status: 'Pending',
            paymentStatus: paymentStatus || 'Paid',
            shippingAddress: shippingAddress || {},
            notes: notes || '',
            updatedBy: req.user._id,
          },
        ],
        { session }
      );

      await Customer.updateOne(
        { _id: customer._id },
        {
          $inc: {
            totalOrders: 1,
            totalSpent: total,
          },
        },
        { session }
      );

      await recordAuditLog({
        actor: req.user,
        action: 'order.created',
        entityType: 'Order',
        entityId: order._id,
        metadata: {
          orderNumber: order.orderNumber,
          itemCount: order.items.length,
          total: order.total,
          batchAllocations: order.items.map((item) => ({
            sku: item.sku,
            batches: item.batchAllocations.map((b) => ({
              batchCode: b.batchCode,
              quantity: b.quantity,
            })),
          })),
        },
        session,
      });

      createdOrder = order;
    });

    return res.status(201).json({ order: createdOrder });
  } catch (error) {
    return next(error);
  } finally {
    await session.endSession();
  }
}

export async function updateOrderStatus(req, res, next) {
  const session = await mongoose.startSession();
  try {
    assertValidObjectId(req.params.id, 'order ID');

    const parsed = updateStatusSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message || 'Invalid status input');
    }

    const nextStatus = parsed.data.status;
    let updatedOrder;

    await session.withTransaction(async () => {
      const order = await Order.findById(req.params.id).session(session);
      if (!order) {
        throw new ApiError(404, 'Order not found');
      }

      const previousStatus = order.status;
      const allowedNext = ALLOWED_STATUS_TRANSITIONS[previousStatus] || [];
      if (!allowedNext.includes(nextStatus)) {
        throw new ApiError(
          400,
          `Invalid status transition from ${previousStatus} to ${nextStatus}`
        );
      }

      const updateFields = {
        status: nextStatus,
        updatedBy: req.user._id,
      };
      if (nextStatus === 'Cancelled' && order.paymentStatus === 'Paid') {
        updateFields.paymentStatus = 'Refunded';
      }

      // Guard transition atomically on the expected current status so cancel restores stock once
      const transitioned = await Order.findOneAndUpdate(
        { _id: order._id, status: previousStatus },
        { $set: updateFields },
        { new: true, session }
      );

      if (!transitioned) {
        throw new ApiError(409, 'Order status was changed concurrently. Please retry.');
      }

      if (nextStatus === 'Cancelled') {
        const productCache = new Map();
        const dirtyProductIds = new Set();

        for (const item of transitioned.items) {
          const productId = item.product.toString();
          let product = productCache.get(productId);
          if (!product) {
            product = await Product.findById(productId).session(session);
            if (!product) continue;
            productCache.set(productId, product);
          }

          const variant = product.variants.id(item.variantId);
          if (!variant) continue;

          for (const alloc of item.batchAllocations || []) {
            const batch = variant.batches.id(alloc.batchId);
            if (batch) {
              batch.quantity += alloc.quantity;
            } else {
              variant.batches.push({
                _id: alloc.batchId,
                batchCode: alloc.batchCode,
                quantity: alloc.quantity,
                expiryDate: alloc.expiryDate,
              });
            }
          }

          dirtyProductIds.add(productId);
        }

        for (const productId of dirtyProductIds) {
          const product = productCache.get(productId);
          await product.save({ session });
        }

        const customer = await Customer.findById(transitioned.customer).session(session);
        if (customer) {
          customer.totalOrders = Math.max(0, customer.totalOrders - 1);
          customer.totalSpent = Math.max(0, customer.totalSpent - transitioned.total);
          await customer.save({ session });
        }
      }

      await recordAuditLog({
        actor: req.user,
        action: nextStatus === 'Cancelled' ? 'order.cancelled' : 'order.status_updated',
        entityType: 'Order',
        entityId: transitioned._id,
        metadata: {
          orderNumber: transitioned.orderNumber,
          fromStatus: previousStatus,
          toStatus: nextStatus,
        },
        session,
      });

      updatedOrder = transitioned;
    });

    return res.status(200).json({ order: updatedOrder });
  } catch (error) {
    return next(error);
  } finally {
    await session.endSession();
  }
}
