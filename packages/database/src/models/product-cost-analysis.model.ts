import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IProductCostAnalysis extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId?: Types.ObjectId;
  researchId: Types.ObjectId;
  supplierProductId?: Types.ObjectId;
  sellingPrice: number;
  productCost: number;
  shippingCost: number;
  additionalCosts: {
    packaging?: number;
    dutyTariff?: number;
    gatewayFees?: number;
    estimatedVatTax?: number;
    other?: number;
  };
  totalLandedCost: number;
  grossProfit: number;
  grossMarginPercentage: number;
  currency: string;
  calculatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const ProductCostAnalysisSchema = new Schema<IProductCostAnalysis>(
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
    researchId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductResearch',
      required: true,
      index: true
    },
    supplierProductId: {
      type: Schema.Types.ObjectId,
      ref: 'SupplierProduct'
    },
    sellingPrice: {
      type: Number,
      required: true,
      min: 0
    },
    productCost: {
      type: Number,
      required: true,
      min: 0
    },
    shippingCost: {
      type: Number,
      required: true,
      min: 0
    },
    additionalCosts: {
      packaging: { type: Number, default: 0, min: 0 },
      dutyTariff: { type: Number, default: 0, min: 0 },
      gatewayFees: { type: Number, default: 0, min: 0 },
      estimatedVatTax: { type: Number, default: 0, min: 0 },
      other: { type: Number, default: 0, min: 0 }
    },
    totalLandedCost: {
      type: Number,
      required: true,
      min: 0
    },
    grossProfit: {
      type: Number,
      required: true
    },
    grossMarginPercentage: {
      type: Number,
      required: true
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: 'USD'
    },
    calculatedAt: {
      type: Date,
      default: Date.now,
      required: true
    }
  },
  { timestamps: true }
);

// Indexes: Historical preservation query support
ProductCostAnalysisSchema.index({ organizationId: 1, researchId: 1, calculatedAt: -1 });
ProductCostAnalysisSchema.index({ organizationId: 1, storeId: 1 });

export const ProductCostAnalysisModel =
  mongoose.models.ProductCostAnalysis ||
  mongoose.model<IProductCostAnalysis>('ProductCostAnalysis', ProductCostAnalysisSchema);
