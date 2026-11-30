import mongoose, { Schema, Document, Types } from 'mongoose';
import { StorePlatform, StoreStatus } from '@elvora/shared';

export interface IStore extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  name: string;
  slug: string;
  platform: StorePlatform;
  externalStoreId?: string;
  domain?: string;
  market: {
    countryCode: string;
    currency: string;
    language: string;
    timezone: string;
  };
  status: StoreStatus;
  settings: {
    approvalRequiredForPublishing: boolean;
    approvalRequiredForFinancialActions: boolean;
    automationMode: string;
    defaultProfitCurrency: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export const StoreSchema = new Schema<IStore>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    platform: {
      type: String,
      enum: Object.values(StorePlatform),
      default: StorePlatform.SHOPIFY,
      required: true
    },
    externalStoreId: {
      type: String,
      sparse: true
    },
    domain: {
      type: String,
      trim: true
    },
    market: {
      countryCode: { type: String, default: 'US' },
      currency: { type: String, default: 'USD' },
      language: { type: String, default: 'en' },
      timezone: { type: String, default: 'UTC' }
    },
    status: {
      type: String,
      enum: Object.values(StoreStatus),
      default: StoreStatus.ACTIVE,
      required: true
    },
    settings: {
      approvalRequiredForPublishing: { type: Boolean, default: true },
      approvalRequiredForFinancialActions: { type: Boolean, default: true },
      automationMode: { type: String, default: 'HYBRID' },
      defaultProfitCurrency: { type: String, default: 'USD' }
    }
  },
  {
    timestamps: true
  }
);

StoreSchema.index({ organizationId: 1, slug: 1 }, { unique: true });
StoreSchema.index(
  { platform: 1, externalStoreId: 1 },
  {
    unique: true,
    partialFilterExpression: { externalStoreId: { $type: 'string' } }
  }
);

export const StoreModel = mongoose.models.Store || mongoose.model<IStore>('Store', StoreSchema);
