import mongoose, { Schema, Document, Types } from 'mongoose';
import { StockStatus } from '@elvora/shared';

export interface IInventoryItem extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId: Types.ObjectId;
  warehouseId?: Types.ObjectId | null;
  productId?: Types.ObjectId | null;
  productVariantId?: string | null;
  sku: string;
  supplierProductId?: Types.ObjectId;
  /** Phase 2.9 primary available quantity (synced with sellableQuantity for Phase 2.8 compatibility) */
  availableQuantity: number;
  sellableQuantity: number;
  reservedQuantity: number;
  incomingQuantity: number;
  damagedQuantity: number;
  inTransitQuantity: number;
  missingQuantity: number;
  reorderThreshold: number;
  unitCost: number;
  currency: string;
  costBasisSource?: 'WEIGHTED_AVERAGE' | 'MIGRATED_HISTORICAL' | 'MANUAL' | 'UNKNOWN';
  stockStatus: StockStatus;
  lastReceiptId?: Types.ObjectId;
  lastVerifiedReceiptAt?: Date | null;
  lastStockVerificationAt?: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export const InventoryItemSchema = new Schema<IInventoryItem>(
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
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      default: null,
      index: true
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductResearch',
      default: null,
      index: true
    },
    productVariantId: {
      type: String,
      trim: true,
      default: null
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    supplierProductId: {
      type: Schema.Types.ObjectId,
      ref: 'SupplierProduct'
    },
    availableQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    sellableQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    reservedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    incomingQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    damagedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    inTransitQuantity: {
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
    reorderThreshold: {
      type: Number,
      required: true,
      default: 10,
      min: 0
    },
    unitCost: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: 'USD'
    },
    costBasisSource: {
      type: String,
      enum: ['WEIGHTED_AVERAGE', 'MIGRATED_HISTORICAL', 'MANUAL', 'UNKNOWN'],
      default: 'UNKNOWN'
    },
    stockStatus: {
      type: String,
      enum: Object.values(StockStatus),
      default: StockStatus.OUT_OF_STOCK,
      required: true,
      index: true
    },
    lastReceiptId: {
      type: Schema.Types.ObjectId,
      ref: 'InventoryReceipt'
    },
    lastVerifiedReceiptAt: {
      type: Date,
      default: null
    },
    lastStockVerificationAt: {
      type: Date,
      default: null
    },
    version: {
      type: Number,
      required: true,
      default: 0
    }
  },
  {
    timestamps: true
  }
);

// Keep availableQuantity and sellableQuantity strictly synchronized on save
InventoryItemSchema.pre('validate', function (next) {
  if (this.isModified('availableQuantity') && !this.isModified('sellableQuantity')) {
    this.sellableQuantity = this.availableQuantity;
  } else if (this.isModified('sellableQuantity') && !this.isModified('availableQuantity')) {
    this.availableQuantity = this.sellableQuantity;
  }
  next();
});

// Multi-warehouse unique SKU index per org + store + warehouse
InventoryItemSchema.index({ organizationId: 1, storeId: 1, warehouseId: 1, sku: 1 }, { unique: true });
InventoryItemSchema.index({ organizationId: 1, warehouseId: 1, stockStatus: 1 });

export const InventoryItemModel =
  mongoose.models.InventoryItem ||
  mongoose.model<IInventoryItem>('InventoryItem', InventoryItemSchema);
