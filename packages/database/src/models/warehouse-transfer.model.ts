import mongoose, { Schema, Document, Types } from 'mongoose';
import { WarehouseTransferStatus } from '@elvora/shared';

export interface ITransferStatusHistoryEntry {
  fromStatus: WarehouseTransferStatus | null;
  toStatus: WarehouseTransferStatus;
  changedBy: Types.ObjectId;
  reason?: string;
  changedAt: Date;
}

export interface IWarehouseTransfer extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId: Types.ObjectId;
  transferNumber: string;
  idempotencyKey?: string;
  sourceWarehouseId: Types.ObjectId;
  destinationWarehouseId: Types.ObjectId;
  sku: string;
  productId?: Types.ObjectId | null;
  productVariantId?: string | null;
  quantity: number;
  status: WarehouseTransferStatus;
  reason: string;
  notes?: string;
  requestedBy: Types.ObjectId;
  approvalRequestId?: Types.ObjectId | null;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;
  approvalReason?: string;
  dispatchedBy?: Types.ObjectId | null;
  dispatchedAt?: Date | null;
  trackingNumber?: string;
  carrier?: string;
  receivedBy?: Types.ObjectId | null;
  receivedAt?: Date | null;
  receiptKey?: string;
  acceptedQuantity: number;
  damagedQuantity: number;
  missingQuantity: number;
  statusHistory: ITransferStatusHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const TransferStatusHistorySubSchema = new Schema<ITransferStatusHistoryEntry>(
  {
    fromStatus: {
      type: String,
      enum: [...Object.values(WarehouseTransferStatus), null],
      default: null
    },
    toStatus: {
      type: String,
      enum: Object.values(WarehouseTransferStatus),
      required: true
    },
    changedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    reason: { type: String, trim: true },
    changedAt: { type: Date, required: true, default: Date.now }
  },
  { _id: false }
);

export const WarehouseTransferSchema = new Schema<IWarehouseTransfer>(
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
    transferNumber: {
      type: String,
      required: true,
      trim: true
    },
    idempotencyKey: {
      type: String,
      trim: true
    },
    sourceWarehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
      index: true
    },
    destinationWarehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
      index: true
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductResearch',
      default: null
    },
    productVariantId: {
      type: String,
      trim: true,
      default: null
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    status: {
      type: String,
      enum: Object.values(WarehouseTransferStatus),
      default: WarehouseTransferStatus.DRAFT,
      required: true,
      index: true
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000
    },
    requestedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    approvalRequestId: {
      type: Schema.Types.ObjectId,
      ref: 'ApprovalRequest',
      default: null
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    approvedAt: {
      type: Date,
      default: null
    },
    approvalReason: {
      type: String,
      trim: true
    },
    dispatchedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    dispatchedAt: {
      type: Date,
      default: null
    },
    trackingNumber: {
      type: String,
      trim: true
    },
    carrier: {
      type: String,
      trim: true
    },
    receivedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    receivedAt: {
      type: Date,
      default: null
    },
    receiptKey: {
      type: String,
      trim: true
    },
    acceptedQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    damagedQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    missingQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    statusHistory: {
      type: [TransferStatusHistorySubSchema],
      default: []
    }
  },
  {
    timestamps: true
  }
);

WarehouseTransferSchema.index({ organizationId: 1, transferNumber: 1 }, { unique: true });
WarehouseTransferSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });
WarehouseTransferSchema.index({ organizationId: 1, status: 1, createdAt: -1 });

export const WarehouseTransferModel =
  mongoose.models.WarehouseTransfer ||
  mongoose.model<IWarehouseTransfer>('WarehouseTransfer', WarehouseTransferSchema);
