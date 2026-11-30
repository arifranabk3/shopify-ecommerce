import mongoose, { Schema, Document, Types } from 'mongoose';
import { ScoringConfig, DEFAULT_SCORING_CONFIG } from '@elvora/shared';

export interface IScoringConfiguration extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  version: string;
  weights: {
    grossMargin: number;
    supplierReliability: number;
    deliveryTime: number;
    stockAvailability: number;
    productDifferentiation: number;
    marketDemand: number;
    competition: number;
  };
  thresholds: {
    strongCandidateMin: number;
    reviewRequiredMin: number;
    minEvidenceCoverageForRecommendation: number;
  };
  stockStalenessDaysThreshold: number;
  isDefault: boolean;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const ScoringConfigurationSchema = new Schema<IScoringConfiguration>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    version: {
      type: String,
      required: true,
      index: true
    },
    weights: {
      grossMargin: { type: Number, required: true },
      supplierReliability: { type: Number, required: true },
      deliveryTime: { type: Number, required: true },
      stockAvailability: { type: Number, required: true },
      productDifferentiation: { type: Number, required: true },
      marketDemand: { type: Number, required: true },
      competition: { type: Number, required: true }
    },
    thresholds: {
      strongCandidateMin: { type: Number, required: true, default: 80 },
      reviewRequiredMin: { type: Number, required: true, default: 65 },
      minEvidenceCoverageForRecommendation: { type: Number, required: true, default: 60 }
    },
    stockStalenessDaysThreshold: {
      type: Number,
      default: 30
    },
    isDefault: {
      type: Boolean,
      default: false
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  { timestamps: true }
);

ScoringConfigurationSchema.index({ organizationId: 1, createdAt: -1 });

export const ScoringConfigurationModel =
  mongoose.models.ScoringConfiguration ||
  mongoose.model<IScoringConfiguration>('ScoringConfiguration', ScoringConfigurationSchema);
