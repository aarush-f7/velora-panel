import mongoose from 'mongoose';

export const SKIN_TYPES = ['Normal', 'Dry', 'Oily', 'Combination', 'Sensitive'];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const integerValidator = {
  validator: (value) => Number.isSafeInteger(value),
  message: '{PATH} must be a safe integer',
};

const customerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: [true, 'Customer email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, 'Please provide a valid email address'],
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    city: {
      type: String,
      trim: true,
      default: '',
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    skinType: {
      type: String,
      enum: SKIN_TYPES,
      required: [true, 'Skin type is required'],
      index: true,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    totalOrders: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
    },
    // Stored in integer paise (1 INR = 100 paise)
    totalSpent: {
      type: Number,
      default: 0,
      min: 0,
      validate: integerValidator,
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
  },
  {
    timestamps: true,
  }
);

customerSchema.index({ isDeleted: 1, skinType: 1, createdAt: -1 });
customerSchema.index({ isDeleted: 1, createdAt: -1 });

export const Customer = mongoose.model('Customer', customerSchema);
