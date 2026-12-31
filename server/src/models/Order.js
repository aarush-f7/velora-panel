import mongoose from 'mongoose';
import { PRODUCT_CATEGORIES } from './Product.js';
import { SKIN_TYPES } from './Customer.js';

export const ORDER_STATUSES = [
  'Pending',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

export const PAYMENT_STATUSES = ['Paid', 'Pending', 'Refunded'];

const integerValidator = {
  validator: (value) => Number.isSafeInteger(value),
  message: '{PATH} must be a safe integer',
};

const batchAllocationSchema = new mongoose.Schema(
  {
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    batchCode: {
      type: String,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: integerValidator,
    },
    expiryDate: {
      type: Date,
      required: true,
    },
  },
  { _id: false }
);

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: PRODUCT_CATEGORIES,
      required: true,
    },
    variantId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    sku: {
      type: String,
      required: true,
      trim: true,
    },
    sizeMl: {
      type: Number,
      required: true,
      min: 1,
      validate: integerValidator,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: integerValidator,
    },
    // Stored in integer paise (1 INR = 100 paise)
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
    lineTotal: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
    batchAllocations: {
      type: [batchAllocationSchema],
      default: [],
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true,
    },
    customerSkinType: {
      type: String,
      enum: SKIN_TYPES,
      required: true,
      index: true,
    },
    items: {
      type: [orderItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must contain at least one item',
      },
    },
    currency: {
      type: String,
      default: 'INR',
      enum: ['INR'],
    },
    // All monetary fields stored in integer paise (1 INR = 100 paise)
    subtotal: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    shippingFee: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    total: {
      type: Number,
      required: true,
      min: 0,
      validate: integerValidator,
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'Pending',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'Paid',
    },
    shippingAddress: {
      line1: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
      state: { type: String, trim: true, default: '' },
      pincode: { type: String, trim: true, default: '' },
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

orderSchema.pre('validate', function (next) {
  let computedSubtotal = 0;

  for (const item of this.items || []) {
    if (
      Number.isSafeInteger(item.unitPrice) &&
      Number.isSafeInteger(item.quantity) &&
      item.lineTotal !== item.unitPrice * item.quantity
    ) {
      return next(new Error(`Order item lineTotal mismatch for SKU ${item.sku}`));
    }
    computedSubtotal += item.lineTotal || 0;
  }

  if (Number.isSafeInteger(this.subtotal) && this.subtotal !== computedSubtotal) {
    return next(new Error('Order subtotal does not match sum of item lineTotals'));
  }

  if (
    Number.isSafeInteger(this.subtotal) &&
    Number.isSafeInteger(this.discount) &&
    Number.isSafeInteger(this.shippingFee) &&
    Number.isSafeInteger(this.total) &&
    this.total !== this.subtotal - this.discount + this.shippingFee
  ) {
    return next(new Error('Order total does not match subtotal - discount + shippingFee'));
  }

  return next();
});

orderSchema.index({ createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ paymentStatus: 1, status: 1 });

export const Order = mongoose.model('Order', orderSchema);
