import mongoose, { Schema, Document, Types } from 'mongoose';
import { InventoryMovementType } from '@elvora/shared';

export interface IInventoryMovement extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId: Types.ObjectId;
  warehouseId?: Types.ObjectId | null;
  inventoryItemId: Types.ObjectId;
  productId?: Types.ObjectId | null;
  productVariantId?: string | null;
  sku: string;
  movementKey: string;
  movementType: InventoryMovementType;
  affectedField: 'availableQuantity' | 'reservedQuantity' | 'damagedQuantity' | 'incomingQuantity' | 'inTransitQuantity';
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  referenceType?: string;
  referenceId?: string;
  performedBy: Types.ObjectId;
  approvalRequestId?: Types.ObjectId;
  reason: string;
  metadata?: Record<string, any>;
  occurredAt: Date;
  createdAt: Date;
}

export const InventoryMovementSchema = new Schema<IInventoryMovement>(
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
    inventoryItemId: {
      type: Schema.Types.ObjectId,
      ref: 'InventoryItem',
      required: true,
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
    sku: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    movementKey: {
      type: String,
      required: true,
      trim: true
    },
    movementType: {
      type: String,
      enum: Object.values(InventoryMovementType),
      required: true,
      index: true
    },
    affectedField: {
      type: String,
      enum: ['availableQuantity', 'reservedQuantity', 'damagedQuantity', 'incomingQuantity', 'inTransitQuantity'],
      default: 'availableQuantity',
      required: true
    },
    quantity: {
      type: Number,
      required: true
    },
    previousQuantity: {
      type: Number,
      required: true,
      min: 0
    },
    newQuantity: {
      type: Number,
      required: true,
      min: 0
    },
    referenceType: {
      type: String,
      trim: true
    },
    referenceId: {
      type: String,
      trim: true,
      index: true
    },
    performedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    approvalRequestId: {
      type: Schema.Types.ObjectId,
      ref: 'ApprovalRequest'
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 1000
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {}
    },
    occurredAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

// Prevent duplicate movements per organization
InventoryMovementSchema.index({ organizationId: 1, movementKey: 1 }, { unique: true });
InventoryMovementSchema.index({ organizationId: 1, warehouseId: 1, occurredAt: -1 });
InventoryMovementSchema.index({ organizationId: 1, sku: 1, occurredAt: -1 });

// Enforce append-only immutability on the inventory movement ledger
function blockMutation(next: (err?: Error) => void) {
  next(new Error('InventoryMovement ledger is immutable and cannot be modified or deleted'));
}
InventoryMovementSchema.pre('updateOne', blockMutation);
InventoryMovementSchema.pre('updateMany', blockMutation);
InventoryMovementSchema.pre('findOneAndUpdate', blockMutation);
InventoryMovementSchema.pre('deleteOne', blockMutation);
InventoryMovementSchema.pre('findOneAndDelete', blockMutation);

export const InventoryMovementModel =
  mongoose.models.InventoryMovement ||
  mongoose.model<IInventoryMovement>('InventoryMovement', InventoryMovementSchema);
