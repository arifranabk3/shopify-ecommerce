import mongoose, { Schema, Document, Types } from 'mongoose';
import { ProductDecisionOutcome } from '@elvora/shared';

export interface IProductDecision extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId?: Types.ObjectId;
  researchId: Types.ObjectId;
  decision: ProductDecisionOutcome;
  reason: string;
  decidedBy: Types.ObjectId;
  approvalRequestId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const ProductDecisionSchema = new Schema<IProductDecision>(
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
    decision: {
      type: String,
      enum: Object.values(ProductDecisionOutcome),
      required: true,
      index: true
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 1000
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
    }
  },
  { timestamps: true }
);

// Indexes
ProductDecisionSchema.index({ organizationId: 1, researchId: 1, createdAt: -1 });
ProductDecisionSchema.index({ organizationId: 1, storeId: 1, decision: 1 });

export const ProductDecisionModel =
  mongoose.models.ProductDecision ||
  mongoose.model<IProductDecision>('ProductDecision', ProductDecisionSchema);
