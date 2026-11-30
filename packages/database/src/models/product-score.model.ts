import mongoose, { Schema, Document, Types } from 'mongoose';
import { ScoreDecisionCategory } from '@elvora/shared';

export interface IProductScore extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId?: Types.ObjectId;
  researchId: Types.ObjectId;
  scoringVersion: string;
  score: number; // 0-100 available-evidence score
  totalPossibleScore: number; // 0-100 absolute weighted score
  evidenceCoverage: number; // 0-100 % of total weight supported by evidence
  decisionCategory: ScoreDecisionCategory;
  factorScores: {
    profitability?: number | null;
    supplierReliability?: number | null;
    deliverySpeed?: number | null;
    stockAvailability?: number | null;
    competitionLevel?: number | null;
    marketDemand?: number | null;
    differentiation?: number | null;
  };
  factorDetails?: Record<string, any>;
  evidence: {
    profitabilitySource?: string;
    supplierSource?: string;
    deliverySource?: string;
    stockSource?: string;
    competitionSource?: string;
    demandSource?: string;
    differentiationSource?: string;
  };
  confidenceLevel: number; // 0-100
  missingInformation: string[]; // List of factors that were UNKNOWN
  scoringConfiguration?: Record<string, any>;
  calculatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const ProductScoreSchema = new Schema<IProductScore>(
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
    scoringVersion: {
      type: String,
      required: true,
      default: 'v2.0'
    },
    score: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    totalPossibleScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    evidenceCoverage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    decisionCategory: {
      type: String,
      enum: Object.values(ScoreDecisionCategory),
      default: ScoreDecisionCategory.INCOMPLETE,
      required: true,
      index: true
    },
    factorScores: {
      profitability: { type: Number, default: null, min: 0, max: 100 },
      supplierReliability: { type: Number, default: null, min: 0, max: 100 },
      deliverySpeed: { type: Number, default: null, min: 0, max: 100 },
      stockAvailability: { type: Number, default: null, min: 0, max: 100 },
      competitionLevel: { type: Number, default: null, min: 0, max: 100 },
      marketDemand: { type: Number, default: null, min: 0, max: 100 },
      differentiation: { type: Number, default: null, min: 0, max: 100 }
    },
    factorDetails: {
      type: Schema.Types.Mixed,
      default: {}
    },
    evidence: {
      profitabilitySource: { type: String, trim: true },
      supplierSource: { type: String, trim: true },
      deliverySource: { type: String, trim: true },
      stockSource: { type: String, trim: true },
      competitionSource: { type: String, trim: true },
      demandSource: { type: String, trim: true },
      differentiationSource: { type: String, trim: true }
    },
    confidenceLevel: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    missingInformation: {
      type: [String],
      default: []
    },
    scoringConfiguration: {
      type: Schema.Types.Mixed,
      default: {}
    },
    calculatedAt: {
      type: Date,
      default: Date.now,
      required: true
    }
  },
  { timestamps: true }
);

// Indexes
ProductScoreSchema.index({ organizationId: 1, researchId: 1, calculatedAt: -1 });
ProductScoreSchema.index({ organizationId: 1, score: -1 });
ProductScoreSchema.index({ organizationId: 1, decisionCategory: 1 });

export const ProductScoreModel =
  mongoose.models.ProductScore ||
  mongoose.model<IProductScore>('ProductScore', ProductScoreSchema);
