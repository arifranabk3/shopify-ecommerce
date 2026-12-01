import mongoose, { Schema, Document, Types } from 'mongoose';
import { FulfillmentEventType } from '@elvora/shared';

export interface IFulfillmentEvent extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId: Types.ObjectId;
  purchaseOrderId: Types.ObjectId;
  supplierId: Types.ObjectId;
  eventKey: string;
  eventType: FulfillmentEventType;
  trackingNumber?: string;
  shippingCarrier?: string;
  quantityFulfilled?: number;
  actualDeliveryDate?: Date | null;
  estimatedDeliveryDate?: Date | null;
  isDelayed: boolean;
  notes?: string;
  recordedBy: Types.ObjectId;
  occurredAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const FulfillmentEventSchema = new Schema<IFulfillmentEvent>(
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
    purchaseOrderId: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      required: true,
      index: true
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
      index: true
    },
    eventKey: {
      type: String,
      required: true,
      trim: true
    },
    eventType: {
      type: String,
      enum: Object.values(FulfillmentEventType),
      required: true,
      index: true
    },
    trackingNumber: {
      type: String,
      trim: true
    },
    shippingCarrier: {
      type: String,
      trim: true
    },
    quantityFulfilled: {
      type: Number,
      min: 0
    },
    actualDeliveryDate: {
      type: Date,
      default: null
    },
    estimatedDeliveryDate: {
      type: Date,
      default: null
    },
    isDelayed: {
      type: Boolean,
      default: false
    },
    notes: {
      type: String,
      trim: true
    },
    recordedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    occurredAt: {
      type: Date,
      required: true,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

// Prevent duplicate fulfillment event recording / webhook replay double-counting
FulfillmentEventSchema.index(
  { organizationId: 1, purchaseOrderId: 1, eventKey: 1 },
  { unique: true }
);
FulfillmentEventSchema.index({ organizationId: 1, supplierId: 1, occurredAt: -1 });

export const FulfillmentEventModel =
  mongoose.models.FulfillmentEvent ||
  mongoose.model<IFulfillmentEvent>('FulfillmentEvent', FulfillmentEventSchema);
