import mongoose, { Schema, Document, Types } from 'mongoose';
import { SourcingDecisionStatus, SupplierRiskLevel, SupplierRiskProfile } from '@elvora/shared';

export interface ISourcingDecision extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId?: Types.ObjectId;
  researchId: Types.ObjectId;
  selectedSupplierId: Types.ObjectId;
  selectedSupplierProductId: Types.ObjectId;
  supplierName: string;
  status: SourcingDecisionStatus;
  
  // Financial & Operational snapshot
  sellingPrice: number;
  productCost: number;
  shippingCost: number;
  landedCost: number;
  currency: string;
  expectedGrossMargin: number;
  
  // Supplier Reliability Snapshot
  supplierReliabilityScore: number | null;
  supplierReliabilityConfidence: number;
  supplierSampleSize: number;
  
  // 10-Category Risk Assessment Snapshot
  riskAssessmentSnapshot: SupplierRiskProfile;
  overallRiskLevel: SupplierRiskLevel;
  
  // Decision Details
  decisionReason: string;
  decidedBy: Types.ObjectId;
  approvalRequestId?: Types.ObjectId;
  
  // Audit & Timestamps
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  reviewNotes?: string;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const SourcingDecisionSchema = new Schema<ISourcingDecision>(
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
    selectedSupplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
      index: true
    },
    selectedSupplierProductId: {
      type: Schema.Types.ObjectId,
      ref: 'SupplierProduct',
      required: true,
      index: true
    },
    supplierName: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: Object.values(SourcingDecisionStatus),
      default: SourcingDecisionStatus.DRAFT,
      required: true,
      index: true
    },
    sellingPrice: {
      type: Number,
      required: true
    },
    productCost: {
      type: Number,
      required: true
    },
    shippingCost: {
      type: Number,
      required: true
    },
    landedCost: {
      type: Number,
      required: true
    },
    currency: {
      type: String,
      required: true,
      default: 'USD'
    },
    expectedGrossMargin: {
      type: Number,
      required: true
    },
    supplierReliabilityScore: {
      type: Number,
      default: null
    },
    supplierReliabilityConfidence: {
      type: Number,
      default: 0
    },
    supplierSampleSize: {
      type: Number,
      default: 0
    },
    riskAssessmentSnapshot: {
      type: Schema.Types.Mixed,
      required: true
    },
    overallRiskLevel: {
      type: String,
      enum: Object.values(SupplierRiskLevel),
      required: true
    },
    decisionReason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 2000
    },
    decidedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    approvalRequestId: {
      type: Schema.Types.ObjectId,
      ref: 'ApprovalRequest',
      index: true
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    },
    reviewedAt: {
      type: Date
    },
    reviewNotes: {
      type: String,
      trim: true
    },
    expiresAt: {
      type: Date,
      index: true
    }
  },
  {
    timestamps: true
  }
);

// Indexes for tenant isolation and search
SourcingDecisionSchema.index({ organizationId: 1, researchId: 1, createdAt: -1 });
SourcingDecisionSchema.index({ organizationId: 1, status: 1 });
SourcingDecisionSchema.index({ organizationId: 1, selectedSupplierId: 1 });

export const SourcingDecisionModel = mongoose.models.SourcingDecision || 
  mongoose.model<ISourcingDecision>('SourcingDecision', SourcingDecisionSchema);
