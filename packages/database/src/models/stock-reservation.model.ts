import mongoose, { Schema, Document, Types } from 'mongoose';

export type StockReservationStatus =
  | 'ACTIVE'
  | 'PARTIALLY_FULFILLED'
  | 'FULFILLED'
  | 'RELEASED'
  | 'CANCELLED';

export interface IStockReservation extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId: Types.ObjectId;
  warehouseId?: Types.ObjectId | null;
  inventoryItemId: Types.ObjectId;
  sku: string;
  orderReference: string;
  reservationKey: string;
  quantity: number;
  fulfilledQuantity: number;
  releasedQuantity: number;
  status: StockReservationStatus;
  reservedBy: Types.ObjectId;
  releasedBy?: Types.ObjectId | null;
  fulfilledBy?: Types.ObjectId | null;
  notes?: string;
  expiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const StockReservationSchema = new Schema<IStockReservation>(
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
    sku: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    orderReference: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    reservationKey: {
      type: String,
      required: true,
      trim: true
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    fulfilledQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    releasedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'PARTIALLY_FULFILLED', 'FULFILLED', 'RELEASED', 'CANCELLED'],
      default: 'ACTIVE',
      required: true,
      index: true
    },
    reservedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    releasedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    fulfilledBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000
    },
    expiresAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

StockReservationSchema.index({ organizationId: 1, reservationKey: 1 }, { unique: true });
StockReservationSchema.index({ organizationId: 1, status: 1, createdAt: -1 });

export const StockReservationModel =
  mongoose.models.StockReservation ||
  mongoose.model<IStockReservation>('StockReservation', StockReservationSchema);
