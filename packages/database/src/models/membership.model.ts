import mongoose, { Schema, Document, Types } from 'mongoose';
import { MembershipRole, MembershipStatus } from '@elvora/shared';

export interface IMembership extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  role: MembershipRole;
  permissions: string[];
  status: MembershipStatus;
  createdAt: Date;
  updatedAt: Date;
}

export const MembershipSchema = new Schema<IMembership>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    role: {
      type: String,
      enum: Object.values(MembershipRole),
      default: MembershipRole.VIEWER,
      required: true
    },
    permissions: {
      type: [String],
      default: []
    },
    status: {
      type: String,
      enum: Object.values(MembershipStatus),
      default: MembershipStatus.ACTIVE,
      required: true
    }
  },
  {
    timestamps: true
  }
);

MembershipSchema.index({ organizationId: 1, userId: 1 }, { unique: true });

export const MembershipModel = mongoose.models.Membership || mongoose.model<IMembership>('Membership', MembershipSchema);
