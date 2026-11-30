import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ISupplierProduct extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId?: Types.ObjectId;
  supplierId: Types.ObjectId;
  researchId: Types.ObjectId;
  supplierProductUrl?: string;
  supplierSku?: string;
  variantInformation?: {
    color?: string;
    size?: string;
    material?: string;
    specifications?: Record<string, any>;
  };
  productCost: number | null; // Null when unknown (not zero)
  currency: string;
  stockQuantity: number | null; // Null when unknown
  shippingCost: number | null; // Null when unknown
  shippingCurrency?: string;
  deliveryEstimate?: {
    minDays?: number | null;
    maxDays?: number | null;
    shippingMethod?: string;
  } | null;
  stockVerifiedAt?: Date | null;
  costVerifiedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const SupplierProductSchema = new Schema<ISupplierProduct>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    storeId: {
      type: Schema.Types.ObjectId,
      ref: 'Store',
      index: true
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
      index: true
    },
    researchId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductResearch',
      required: true,
      index: true
    },
    supplierProductUrl: {
      type: String,
      trim: true
    },
    supplierSku: {
      type: String,
      trim: true
    },
    variantInformation: {
      color: { type: String, trim: true },
      size: { type: String, trim: true },
      material: { type: String, trim: true },
      specifications: { type: Schema.Types.Mixed, default: {} }
    },
    productCost: {
      type: Number,
      default: null,
      min: 0
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: 'USD'
    },
    stockQuantity: {
      type: Number,
      default: null,
      min: 0
    },
    shippingCost: {
      type: Number,
      default: null,
      min: 0
    },
    shippingCurrency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'USD'
    },
    deliveryEstimate: {
      type: new Schema({
        minDays: { type: Number, default: null },
        maxDays: { type: Number, default: null },
        shippingMethod: { type: String, trim: true }
      }, { _id: false }),
      default: null
    },
    stockVerifiedAt: {
      type: Date,
      default: null
    },
    costVerifiedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

// Compound Indexes for fast retrieval and tenant queries
SupplierProductSchema.index({ organizationId: 1, researchId: 1, supplierId: 1 });
SupplierProductSchema.index({ organizationId: 1, storeId: 1 });

export const SupplierProductModel =
  mongoose.models.SupplierProduct ||
  mongoose.model<ISupplierProduct>('SupplierProduct', SupplierProductSchema);
