import mongoose, { Schema, Document, Types } from 'mongoose';
import { ResearchStatus } from '@elvora/shared';

export interface IProductResearch extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId?: Types.ObjectId;
  title: string;
  description?: string;
  category: string;
  productUrl?: string;
  imageUrls: string[];
  targetMarket?: {
    countryCode?: string;
    currency?: string;
    language?: string;
  };
  researchStatus: ResearchStatus;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const ProductResearchSchema = new Schema<IProductResearch>(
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
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250
    },
    description: {
      type: String,
      trim: true
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    productUrl: {
      type: String,
      trim: true
    },
    imageUrls: {
      type: [String],
      default: []
    },
    targetMarket: {
      countryCode: { type: String, trim: true, uppercase: true },
      currency: { type: String, trim: true, uppercase: true },
      language: { type: String, trim: true }
    },
    researchStatus: {
      type: String,
      enum: Object.values(ResearchStatus),
      default: ResearchStatus.DRAFT,
      required: true,
      index: true
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  { timestamps: true }
);

// Compound Index: Organization + Store + Status
ProductResearchSchema.index({ organizationId: 1, storeId: 1, researchStatus: 1 });
ProductResearchSchema.index({ organizationId: 1, category: 1 });
ProductResearchSchema.index({ organizationId: 1, createdAt: -1 });

export const ProductResearchModel =
  mongoose.models.ProductResearch ||
  mongoose.model<IProductResearch>('ProductResearch', ProductResearchSchema);
