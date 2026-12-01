import mongoose, { Schema, Document, Types } from 'mongoose';
import { SupplierVerificationStatus } from '@elvora/shared';

export interface IVerificationItem {
  verified: boolean;
  notes?: string;
  verifiedAt?: Date;
  verifiedBy?: Types.ObjectId;
}

export interface ISupplierVerificationEvidence {
  evidenceSource: string;
  verificationDate: Date;
  verifiedBy: Types.ObjectId;
  expirationDate?: Date;
  verificationNotes?: string;
  checklist?: {
    websiteAndIdentity?: IVerificationItem;
    contactInformation?: IVerificationItem;
    warehouseLocations?: IVerificationItem;
    productCatalogue?: IVerificationItem;
    variantAvailability?: IVerificationItem;
    shippingInformation?: IVerificationItem;
    deliveryEstimates?: IVerificationItem;
    communicationHistory?: IVerificationItem;
  };
}

export interface ISupplierPerformanceMetrics {
  ordersPlaced: number;
  ordersFulfilled: number;
  onTimeDeliveryRate: number | null; // percentage e.g. 96.5, null if no orders
  cancellationRate: number | null; // percentage e.g. 1.2, null if no orders
  refundRate: number | null; // percentage e.g. 0.8, null if no orders
  qualityComplaints: number;
  averageFulfillmentTimeDays: number | null;
  lastCalculatedAt?: Date;
}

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
  supplierType?: 'DIRECT_FACTORY' | 'WHOLESALER' | 'DROPSHIPPING_AGENT' | 'DISTRIBUTOR' | 'TRADING_COMPANY';
  warehouseLocations?: Array<{
    country: string;
    city?: string;
    isPrimary?: boolean;
    fulfillmentLeadDays?: number;
  }>;
  verificationStatus: SupplierVerificationStatus;
  verificationEvidence?: ISupplierVerificationEvidence;
  performanceMetrics?: ISupplierPerformanceMetrics;
  internalNotes?: string;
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
    supplierType: {
      type: String,
      enum: ['DIRECT_FACTORY', 'WHOLESALER', 'DROPSHIPPING_AGENT', 'DISTRIBUTOR', 'TRADING_COMPANY'],
      default: 'DIRECT_FACTORY'
    },
    warehouseLocations: [
      {
        country: { type: String, required: true, uppercase: true, trim: true },
        city: { type: String, trim: true },
        isPrimary: { type: Boolean, default: false },
        fulfillmentLeadDays: { type: Number, min: 0 }
      }
    ],
    verificationStatus: {
      type: String,
      enum: Object.values(SupplierVerificationStatus),
      default: SupplierVerificationStatus.UNVERIFIED,
      required: true,
      index: true
    },
    verificationEvidence: {
      evidenceSource: { type: String, trim: true },
      verificationDate: { type: Date },
      verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      expirationDate: { type: Date },
      verificationNotes: { type: String, trim: true },
      checklist: {
        websiteAndIdentity: { verified: Boolean, notes: String, verifiedAt: Date },
        contactInformation: { verified: Boolean, notes: String, verifiedAt: Date },
        warehouseLocations: { verified: Boolean, notes: String, verifiedAt: Date },
        productCatalogue: { verified: Boolean, notes: String, verifiedAt: Date },
        variantAvailability: { verified: Boolean, notes: String, verifiedAt: Date },
        shippingInformation: { verified: Boolean, notes: String, verifiedAt: Date },
        deliveryEstimates: { verified: Boolean, notes: String, verifiedAt: Date },
        communicationHistory: { verified: Boolean, notes: String, verifiedAt: Date }
      }
    },
    performanceMetrics: {
      ordersPlaced: { type: Number, default: 0, min: 0 },
      ordersFulfilled: { type: Number, default: 0, min: 0 },
      onTimeDeliveryRate: { type: Number, default: null },
      cancellationRate: { type: Number, default: null },
      refundRate: { type: Number, default: null },
      qualityComplaints: { type: Number, default: 0, min: 0 },
      averageFulfillmentTimeDays: { type: Number, default: null },
      lastCalculatedAt: { type: Date }
    },
    internalNotes: {
      type: String,
      trim: true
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
