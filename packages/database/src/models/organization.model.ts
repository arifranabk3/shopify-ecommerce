import mongoose, { Schema, Document, Types } from 'mongoose';
import { OrganizationStatus } from '@elvora/shared';

export interface IOrganization extends Document {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  ownerId: Types.ObjectId;
  status: OrganizationStatus;
  settings: {
    timezone: string;
    defaultCurrency: string;
    defaultLanguage: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export const OrganizationSchema = new Schema<IOrganization>(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: Object.values(OrganizationStatus),
      default: OrganizationStatus.ACTIVE,
      required: true
    },
    settings: {
      timezone: { type: String, default: 'UTC' },
      defaultCurrency: { type: String, default: 'USD' },
      defaultLanguage: { type: String, default: 'en' }
    }
  },
  {
    timestamps: true
  }
);

export const OrganizationModel = mongoose.models.Organization || mongoose.model<IOrganization>('Organization', OrganizationSchema);
