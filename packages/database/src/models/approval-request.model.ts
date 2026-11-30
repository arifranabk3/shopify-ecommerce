import mongoose, { Schema, Document, Types } from 'mongoose';
import { RiskLevel, ApprovalStatus } from '@elvora/shared';

export interface IApprovalRequest extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId?: Types.ObjectId;
  requestedBy: Types.ObjectId;
  actionType: string;
  resourceType: string;
  resourceId?: Types.ObjectId;
  payload: Record<string, unknown>;
  payloadHash: string;
  riskLevel: RiskLevel;
  status: ApprovalStatus;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const ApprovalRequestSchema = new Schema<IApprovalRequest>(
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
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    actionType: {
      type: String,
      required: true,
      index: true
    },
    resourceType: {
      type: String,
      required: true
    },
    resourceId: {
      type: Schema.Types.ObjectId
    },
    payload: {
      type: Schema.Types.Mixed,
      required: true
    },
    payloadHash: {
      type: String,
      required: true
    },
    riskLevel: {
      type: String,
      enum: Object.values(RiskLevel),
      default: RiskLevel.MEDIUM,
      required: true
    },
    status: {
      type: String,
      enum: Object.values(ApprovalStatus),
      default: ApprovalStatus.PENDING,
      required: true,
      index: true
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    },
    reviewedAt: {
      type: Date
    },
    expiresAt: {
      type: Date
    }
  },
  {
    timestamps: true
  }
);

export const ApprovalRequestModel = mongoose.models.ApprovalRequest || mongoose.model<IApprovalRequest>('ApprovalRequest', ApprovalRequestSchema);
