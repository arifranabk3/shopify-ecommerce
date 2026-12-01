import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IInventoryReceipt extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId: Types.ObjectId;
  purchaseOrderId: Types.ObjectId;
  supplierId: Types.ObjectId;
  supplierProductId: Types.ObjectId;
  sku: string;
  receiptKey: string;
  fulfillmentEventId?: Types.ObjectId;
  acceptedQuantity: number;
  damagedQuantity: number;
  missingQuantity: number;
  warehouseId?: Types.ObjectId | null;
  warehouseLocation?: string;
  inspectionNotes?: string;
  verifiedBy: Types.ObjectId;
  receivedAt: Date;
  previousSellableQuantity: number;
  newSellableQuantity: number;
  productId?: Types.ObjectId | null;
  receivedQuantity?: number;
  remainingQuantity?: number;
  unitAcquisitionCost?: number | null;
  currency?: string;
  costCalculationMethod?: 'WEIGHTED_AVERAGE' | 'PO_UNIT_COST' | 'MIGRATED_HISTORICAL' | 'UNKNOWN';
  createdAt: Date;
  updatedAt: Date;
}

export const InventoryReceiptSchema = new Schema<IInventoryReceipt>(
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
    supplierProductId: {
      type: Schema.Types.ObjectId,
      ref: 'SupplierProduct',
      required: true
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    receiptKey: {
      type: String,
      required: true,
      trim: true
    },
    fulfillmentEventId: {
      type: Schema.Types.ObjectId,
      ref: 'FulfillmentEvent'
    },
    acceptedQuantity: {
      type: Number,
      required: true,
      min: 0
    },
    damagedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    missingQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
      index: true
    },
    warehouseLocation: {
      type: String,
      trim: true
    },
    inspectionNotes: {
      type: String,
      trim: true
    },
    verifiedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    receivedAt: {
      type: Date,
      required: true,
      default: Date.now
    },
    previousSellableQuantity: {
      type: Number,
      required: true,
      default: 0
    },
    newSellableQuantity: {
      type: Number,
      required: true,
      default: 0
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductResearch',
      default: null,
      index: true
    },
    receivedQuantity: {
      type: Number,
      min: 0,
      default: 0
    },
    remainingQuantity: {
      type: Number,
      min: 0,
      default: 0
    },
    unitAcquisitionCost: {
      type: Number,
      min: 0,
      default: null
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'USD'
    },
    costCalculationMethod: {
      type: String,
      enum: ['WEIGHTED_AVERAGE', 'PO_UNIT_COST', 'MIGRATED_HISTORICAL', 'UNKNOWN'],
      default: 'WEIGHTED_AVERAGE'
    }
  },
  {
    timestamps: true
  }
);

// Prevent duplicate receipt applications
InventoryReceiptSchema.index(
  { organizationId: 1, purchaseOrderId: 1, receiptKey: 1 },
  { unique: true }
);
InventoryReceiptSchema.index({ organizationId: 1, storeId: 1, sku: 1 });

export const InventoryReceiptModel =
  mongoose.models.InventoryReceipt ||
  mongoose.model<IInventoryReceipt>('InventoryReceipt', InventoryReceiptSchema);
