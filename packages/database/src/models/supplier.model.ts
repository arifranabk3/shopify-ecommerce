import mongoose, { Schema, Document, Types } from 'mongoose';
import { SupplierVerificationStatus } from '@elvora/shared';

export interface ISupplier extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  name: string;
  website?: string;
  country: string;
  contactInformation?: {
    email?: string;
    phone?: string;
    contactPerson?: string;
    address?: string;
  };
  verificationStatus: SupplierVerificationStatus;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const SupplierSchema = new Schema<ISupplier>(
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
      trim: true,
      maxlength: 200
    },
    website: {
      type: String,
      trim: true
    },
    country: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 3
    },
    contactInformation: {
      email: { type: String, trim: true },
      phone: { type: String, trim: true },
      contactPerson: { type: String, trim: true },
      address: { type: String, trim: true }
    },
    verificationStatus: {
      type: String,
      enum: Object.values(SupplierVerificationStatus),
      default: SupplierVerificationStatus.UNVERIFIED,
      required: true,
      index: true
    },
    notes: {
      type: String,
      trim: true
    }
  },
  { timestamps: true }
);

// Indexes
SupplierSchema.index({ organizationId: 1, name: 1 });
SupplierSchema.index({ organizationId: 1, country: 1 });
SupplierSchema.index({ organizationId: 1, verificationStatus: 1 });

export const SupplierModel =
  mongoose.models.Supplier ||
  mongoose.model<ISupplier>('Supplier', SupplierSchema);
