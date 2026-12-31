import mongoose from 'mongoose';

export const PRODUCT_CATEGORIES = [
  'Serum',
  'Perfume',
  'Cream',
  'Cleanser',
  'Body Care',
  'Gift Set',
];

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
    },
    label: {
      type: String,
      trim: true,
    },
    price: {
      type: Number,
      required: [true, 'Price in INR is required'],
      min: [0, 'Price cannot be negative'],
    },
    reorderLevel: {
      type: Number,
      default: 10,
      min: [0, 'Reorder level cannot be negative'],
    },
    batches: {
      type: [batchSchema],
      default: [],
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
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    variants: {
      type: [variantSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Product must have at least one ml variant',
      },
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

productSchema.index({ 'variants.sku': 1 });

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
