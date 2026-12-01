import mongoose, { Schema, Document, Types } from 'mongoose';
import { WarehouseType, WarehouseStatus } from '@elvora/shared';

export interface IWarehouse extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeIds: Types.ObjectId[];
  code: string;
  name: string;
  country: string;
  city: string;
  address?: string;
  warehouseType: WarehouseType;
  status: WarehouseStatus;
  capacity?: number | null;
  managerId?: Types.ObjectId | null;
  managerName?: string;
  contactEmail?: string;
  contactPhone?: string;
  isDefault: boolean;
  notes?: string;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const WarehouseSchema = new Schema<IWarehouse>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    storeIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Store',
        index: true
      }
    ],
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160
    },
    country: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 3
    },
    city: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100
    },
    address: {
      type: String,
      trim: true,
      maxlength: 300
    },
    warehouseType: {
      type: String,
      enum: Object.values(WarehouseType),
      default: WarehouseType.OWN_WAREHOUSE,
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: Object.values(WarehouseStatus),
      default: WarehouseStatus.ACTIVE,
      required: true,
      index: true
    },
    capacity: {
      type: Number,
      default: null,
      min: 0
    },
    managerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    managerName: {
      type: String,
      trim: true,
      maxlength: 120
    },
    contactEmail: {
      type: String,
      trim: true
    },
    contactPhone: {
      type: String,
      trim: true
    },
    isDefault: {
      type: Boolean,
      default: false
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  {
    timestamps: true
  }
);

WarehouseSchema.index({ organizationId: 1, code: 1 }, { unique: true });
WarehouseSchema.index({ organizationId: 1, status: 1 });

export const WarehouseModel =
  mongoose.models.Warehouse || mongoose.model<IWarehouse>('Warehouse', WarehouseSchema);
