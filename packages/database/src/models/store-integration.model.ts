import mongoose, { Schema, Document, Types } from 'mongoose';
import { IntegrationProvider, IntegrationStatus } from '@elvora/shared';

export interface IStoreIntegration extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId: Types.ObjectId;
  provider: IntegrationProvider;
  status: IntegrationStatus;
  credentialsEncrypted: string;
  scopes: string[];
  lastSyncAt?: Date;
  lastError?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const StoreIntegrationSchema = new Schema<IStoreIntegration>(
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
      required: true,
      index: true
    },
    provider: {
      type: String,
      enum: Object.values(IntegrationProvider),
      required: true
    },
    status: {
      type: String,
      enum: Object.values(IntegrationStatus),
      default: IntegrationStatus.DISCONNECTED,
      required: true
    },
    credentialsEncrypted: {
      type: String,
      required: true
    },
    scopes: {
      type: [String],
      default: []
    },
    lastSyncAt: {
      type: Date
    },
    lastError: {
      type: String
    }
  },
  {
    timestamps: true
  }
);

StoreIntegrationSchema.index({ storeId: 1, provider: 1 }, { unique: true });

export const StoreIntegrationModel = mongoose.models.StoreIntegration || mongoose.model<IStoreIntegration>('StoreIntegration', StoreIntegrationSchema);
