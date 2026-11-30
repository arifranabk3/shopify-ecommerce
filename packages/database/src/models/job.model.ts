import mongoose, { Schema, Document, Types } from 'mongoose';
import { JobStatus } from '@elvora/shared';

export interface IJob extends Document {
  _id: Types.ObjectId;
  organizationId: Types.ObjectId;
  storeId?: Types.ObjectId;
  type: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  runAt: Date;
  lockedAt?: Date;
  lockedBy?: string;
  lastError?: string;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

export const JobSchema = new Schema<IJob>(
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
      index: true
    },
    type: {
      type: String,
      required: true,
      index: true
    },
    payload: {
      type: Schema.Types.Mixed,
      default: {}
    },
    status: {
      type: String,
      enum: Object.values(JobStatus),
      default: JobStatus.QUEUED,
      required: true,
      index: true
    },
    attempts: {
      type: Number,
      default: 0
    },
    maxAttempts: {
      type: Number,
      default: 3
    },
    runAt: {
      type: Date,
      default: () => new Date(),
      index: true
    },
    lockedAt: {
      type: Date
    },
    lockedBy: {
      type: String
    },
    lastError: {
      type: String
    },
    idempotencyKey: {
      type: String,
      required: true
    }
  },
  {
    timestamps: true
  }
);

JobSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true });
JobSchema.index({ status: 1, runAt: 1, lockedAt: 1 });

export const JobModel = mongoose.models.Job || mongoose.model<IJob>('Job', JobSchema);
