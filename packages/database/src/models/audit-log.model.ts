import mongoose, { Schema, Document, Types } from 'mongoose';
import { ActorType, AuditResult } from '@elvora/shared';

export interface IAuditLog extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId?: Types.ObjectId;
  actorType: ActorType;
  actorId?: Types.ObjectId;
  action: string;
  resourceType: string;
  resourceId?: string;
  result: AuditResult;
  metadata: Record<string, unknown>;
  ipAddress?: string;
  createdAt: Date;
}

export const AuditLogSchema = new Schema<IAuditLog>(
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
    actorType: {
      type: String,
      enum: Object.values(ActorType),
      required: true,
      index: true
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true
    },
    action: {
      type: String,
      required: true,
      index: true
    },
    resourceType: {
      type: String,
      required: true,
      index: true
    },
    resourceId: {
      type: String
    },
    result: {
      type: String,
      enum: Object.values(AuditResult),
      required: true
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {}
    },
    ipAddress: {
      type: String
    },
    createdAt: {
      type: Date,
      default: () => new Date(),
      immutable: true,
      index: true
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

export const AuditLogModel = mongoose.models.AuditLog || mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
