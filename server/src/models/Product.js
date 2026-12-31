import mongoose from 'mongoose';

export const PRODUCT_CATEGORIES = [
  'Serum',
  'Perfume',
  'Cream',
  'Cleanser',
  'Body Care',
  'Gift Set',
];

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX_COLOR_REGEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const integerValidator = {
  validator: (value) => Number.isSafeInteger(value),
  message: '{PATH} must be a safe integer',
};

const batchSchema = new mongoose.Schema(
  {
    batchCode: {
      type: String,
      required: [true, 'Batch code is required'],
      trim: true,
      uppercase: true,
    },
    quantity: {
      type: Number,
      required: [true, 'Batch quantity is required'],
      min: [0, 'Batch quantity cannot be negative'],
      validate: integerValidator,
    },
    expiryDate: {
      type: Date,
      required: [true, 'Expiry date is required'],
    },
    receivedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const variantSchema = new mongoose.Schema(
  {
    sku: {
      type: String,
      required: [true, 'Variant SKU is required'],
      trim: true,
      uppercase: true,
    },
    sizeMl: {
      type: Number,
      required: [true, 'Variant size in ml is required'],
      min: [1, 'Size must be at least 1 ml'],
      validate: integerValidator,
    },
    label: {
      type: String,
      trim: true,
    },
    // Stored in integer paise (1 INR = 100 paise)
    price: {
      type: Number,
      required: [true, 'Price in paise is required'],
      min: [0, 'Price cannot be negative'],
      validate: integerValidator,
    },
    reorderLevel: {
      type: Number,
      default: 10,
      min: [0, 'Reorder level cannot be negative'],
      validate: integerValidator,
    },
    batches: {
      type: [batchSchema],
      default: [],
      validate: {
        validator: (batches) => {
          const codes = new Set();
          for (const batch of batches || []) {
            const code = (batch.batchCode || '').trim().toUpperCase();
            if (codes.has(code)) return false;
            codes.add(code);
          }
          return true;
        },
        message: 'Duplicate batch code within a variant',
      },
    },
  },
  { _id: true }
);

variantSchema.pre('validate', function (next) {
  if (!this.label && this.sizeMl) {
    this.label = `${this.sizeMl} ml`;
  }
  next();
});

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      maxlength: 140,
    },
    slug: {
      type: String,
      required: [true, 'Slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [SLUG_REGEX, 'Slug must contain only lowercase letters, numbers, and hyphens'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    category: {
      type: String,
      enum: PRODUCT_CATEGORIES,
      required: [true, 'Category is required'],
      index: true,
    },
    tags: {
      type: [String],
      default: [],
    },
    image: {
      type: String,
      trim: true,
      default: '',
    },
    themeColor: {
      type: String,
      trim: true,
      default: '#E6EDE3',
      match: [HEX_COLOR_REGEX, 'themeColor must be a valid hex color'],
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    variants: {
      type: [variantSchema],
      validate: [
        {
          validator: (arr) => Array.isArray(arr) && arr.length > 0,
          message: 'Product must have at least one ml variant',
        },
        {
          validator: (arr) => {
            const skus = new Set();
            for (const variant of arr || []) {
              const sku = (variant.sku || '').trim().toUpperCase();
              if (skus.has(sku)) return false;
              skus.add(sku);
            }
            return true;
          },
          message: 'Duplicate variant SKU within product',
        },
      ],
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Strictly unique across ALL products, including soft-deleted ones
productSchema.index({ 'variants.sku': 1 }, { unique: true });
productSchema.index({ isDeleted: 1, isActive: 1, category: 1, createdAt: -1 });
productSchema.index({ isDeleted: 1, isFeatured: 1 });
productSchema.index({ 'variants.batches.expiryDate': 1 });

// Total non-expired stock across all variants
productSchema.virtual('totalAvailableStock').get(function () {
  const now = new Date();
  return (this.variants || []).reduce((sum, variant) => {
    const variantStock = (variant.batches || []).reduce((bSum, batch) => {
      if (batch.expiryDate && new Date(batch.expiryDate) > now) {
        return bSum + (batch.quantity || 0);
      }
      return bSum;
    }, 0);
    return sum + variantStock;
  }, 0);
});

export const Product = mongoose.model('Product', productSchema);
