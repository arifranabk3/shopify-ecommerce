import mongoose, { Schema, Document, Types } from 'mongoose';
import { PurchaseOrderStatus, FulfillmentStatus } from '@elvora/shared';

export interface IPOApprovalRecord {
  action: 'APPROVED' | 'REJECTED' | 'INVALIDATED';
  approverId: Types.ObjectId;
  approvedAt: Date;
  approvedAmount: number;
  currency: string;
  reason: string;
  approvalRequestId?: Types.ObjectId;
  auditLogId?: Types.ObjectId;
  invalidatedAt?: Date;
  invalidationReason?: string;
}

export interface IPOStatusHistoryEntry {
  fromStatus: PurchaseOrderStatus | null;
  toStatus: PurchaseOrderStatus;
  changedBy: Types.ObjectId;
  reason?: string;
  metadata?: Record<string, any>;
  changedAt: Date;
}

export interface IPurchaseOrder extends Document {
  _id: Types.ObjectId;
  poNumber: string;
  idempotencyKey?: string;
  organizationId: Types.ObjectId;
  storeId: Types.ObjectId;
  supplierId: Types.ObjectId;
  supplierProductId: Types.ObjectId;
  sourcingDecisionId?: Types.ObjectId;
  sku: string;
  selectedVariant?: {
    color?: string;
    size?: string;
    material?: string;
    label?: string;
    specifications?: Record<string, any>;
  };
  quantity: number;
  unitCost: number;
  shippingCost: number;
  additionalCosts: {
    packaging: number;
    dutyTariff: number;
    insurance: number;
    inspection: number;
    other: number;
  };
  additionalCostsTotal: number;
  totalPurchaseCost: number;
  currency: string;
  expectedDeliveryDate?: Date | null;
  actualDeliveryDate?: Date | null;
  supplierReferenceNumber?: string;
  submissionChannel?: string;
  status: PurchaseOrderStatus;
  fulfillmentStatus: FulfillmentStatus;
  trackingNumber?: string;
  shippingCarrier?: string;
  fulfilledQuantity: number;
  receivedAcceptedQuantity: number;
  receivedDamagedQuantity: number;
  receivedMissingQuantity: number;
  createdBy: Types.ObjectId;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;
  approvalRequestId?: Types.ObjectId | null;
  approvalRecord?: IPOApprovalRecord | null;
  approvalHistory: IPOApprovalRecord[];
  submittedToSupplierAt?: Date | null;
  submittedBy?: Types.ObjectId | null;
  confirmedAt?: Date | null;
  cancelledAt?: Date | null;
  cancellationReason?: string;
  isRefunded: boolean;
  notes?: string;
  statusHistory: IPOStatusHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const ApprovalRecordSubSchema = new Schema<IPOApprovalRecord>(
  {
    action: {
      type: String,
      enum: ['APPROVED', 'REJECTED', 'INVALIDATED'],
      required: true
    },
    approverId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    approvedAt: {
      type: Date,
      required: true
    },
    approvedAmount: {
      type: Number,
      required: true
    },
    currency: {
      type: String,
      required: true,
      uppercase: true
    },
    reason: {
      type: String,
      required: true,
      trim: true
    },
    approvalRequestId: {
      type: Schema.Types.ObjectId,
      ref: 'ApprovalRequest'
    },
    auditLogId: {
      type: Schema.Types.ObjectId,
      ref: 'AuditLog'
    },
    invalidatedAt: {
      type: Date
    },
    invalidationReason: {
      type: String,
      trim: true
    }
  },
  { _id: false }
);

const StatusHistorySubSchema = new Schema<IPOStatusHistoryEntry>(
  {
    fromStatus: {
      type: String,
      enum: [...Object.values(PurchaseOrderStatus), null],
      default: null
    },
    toStatus: {
      type: String,
      enum: Object.values(PurchaseOrderStatus),
      required: true
    },
    changedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    reason: {
      type: String,
      trim: true
    },
    metadata: {
      type: Schema.Types.Mixed
    },
    changedAt: {
      type: Date,
      required: true,
      default: Date.now
    }
  },
  { _id: false }
);

export const PurchaseOrderSchema = new Schema<IPurchaseOrder>(
  {
    poNumber: {
      type: String,
      required: true,
      trim: true
    },
    idempotencyKey: {
      type: String,
      trim: true
    },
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
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
      index: true
    },
    supplierProductId: {
      type: Schema.Types.ObjectId,
      ref: 'SupplierProduct',
      required: true,
      index: true
    },
    sourcingDecisionId: {
      type: Schema.Types.ObjectId,
      ref: 'SourcingDecision',
      index: true
    },
    sku: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    selectedVariant: {
      color: { type: String, trim: true },
      size: { type: String, trim: true },
      material: { type: String, trim: true },
      label: { type: String, trim: true },
      specifications: { type: Schema.Types.Mixed, default: {} }
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    unitCost: {
      type: Number,
      required: true,
      min: 0
    },
    shippingCost: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    additionalCosts: {
      packaging: { type: Number, default: 0, min: 0 },
      dutyTariff: { type: Number, default: 0, min: 0 },
      insurance: { type: Number, default: 0, min: 0 },
      inspection: { type: Number, default: 0, min: 0 },
      other: { type: Number, default: 0, min: 0 }
    },
    additionalCostsTotal: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    totalPurchaseCost: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      default: 'USD'
    },
    expectedDeliveryDate: {
      type: Date,
      default: null
    },
    actualDeliveryDate: {
      type: Date,
      default: null
    },
    supplierReferenceNumber: {
      type: String,
      trim: true
    },
    submissionChannel: {
      type: String,
      trim: true
    },
    status: {
      type: String,
      enum: Object.values(PurchaseOrderStatus),
      default: PurchaseOrderStatus.DRAFT,
      required: true,
      index: true
    },
    fulfillmentStatus: {
      type: String,
      enum: Object.values(FulfillmentStatus),
      default: FulfillmentStatus.PENDING,
      required: true
    },
    trackingNumber: {
      type: String,
      trim: true
    },
    shippingCarrier: {
      type: String,
      trim: true
    },
    fulfilledQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    receivedAcceptedQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    receivedDamagedQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    receivedMissingQuantity: {
      type: Number,
      default: 0,
      min: 0
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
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
    approvalRequestId: {
      type: Schema.Types.ObjectId,
      ref: 'ApprovalRequest',
      default: null,
      index: true
    },
    approvalRecord: {
      type: ApprovalRecordSubSchema,
      default: null
    },
    approvalHistory: {
      type: [ApprovalRecordSubSchema],
      default: []
    },
    submittedToSupplierAt: {
      type: Date,
      default: null
    },
    submittedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    confirmedAt: {
      type: Date,
      default: null
    },
    cancelledAt: {
      type: Date,
      default: null
    },
    cancellationReason: {
      type: String,
      trim: true
    },
    isRefunded: {
      type: Boolean,
      default: false
    },
    notes: {
      type: String,
      trim: true
    },
    statusHistory: {
      type: [StatusHistorySubSchema],
      default: []
    }
  },
  {
    timestamps: true
  }
);

PurchaseOrderSchema.index({ organizationId: 1, poNumber: 1 }, { unique: true });
PurchaseOrderSchema.index(
  { organizationId: 1, idempotencyKey: 1 },
  { unique: true, sparse: true }
);
PurchaseOrderSchema.index({ organizationId: 1, storeId: 1, status: 1 });
PurchaseOrderSchema.index({ organizationId: 1, supplierId: 1, createdAt: -1 });

export const PurchaseOrderModel =
  mongoose.models.PurchaseOrder ||
  mongoose.model<IPurchaseOrder>('PurchaseOrder', PurchaseOrderSchema);
