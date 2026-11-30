import { Types } from 'mongoose';
import { JobModel, IJob, OrganizationModel, StoreModel } from '@elvora/database';
import { JobStatus, ActorType, AuditResult } from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';

export interface EnqueueJobParams {
  organizationId: string | Types.ObjectId;
  storeId?: string | Types.ObjectId;
  type: string;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  runAt?: Date;
  maxAttempts?: number;
}

export type JobHandler = (job: IJob) => Promise<void>;

export class JobEngine {
  private static handlers: Map<string, JobHandler> = new Map();

  static registerHandler(type: string, handler: JobHandler): void {
    this.handlers.set(type, handler);
  }

  static getRegisteredTypes(): string[] {
    return Array.from(this.handlers.keys());
  }

  /**
   * Enqueue a job with idempotency key guarantee.
   */
  static async enqueue(params: EnqueueJobParams): Promise<IJob> {
    const orgId = new Types.ObjectId(params.organizationId.toString());
    const storeId = params.storeId ? new Types.ObjectId(params.storeId.toString()) : undefined;

    // Verify organization exists and is valid
    const org = await OrganizationModel.findById(orgId);
    if (!org) {
      throw new Error(`Cannot enqueue job: Organization '${params.organizationId}' not found`);
    }

    // Verify store belongs to organization if provided
    if (storeId) {
      const store = await StoreModel.findOne({ _id: storeId, organizationId: orgId });
      if (!store) {
        throw new Error(`Cannot enqueue job: Store '${params.storeId}' does not belong to organization '${params.organizationId}'`);
      }
    }

    // Check duplicate idempotency key
    const existing = await JobModel.findOne({
      organizationId: orgId,
      idempotencyKey: params.idempotencyKey
    });

    if (existing) {
      return existing;
    }

    const job = new JobModel({
      organizationId: orgId,
      storeId,
      type: params.type,
      payload: params.payload,
      idempotencyKey: params.idempotencyKey,
      runAt: params.runAt || new Date(),
      maxAttempts: params.maxAttempts || 3,
      status: JobStatus.QUEUED,
      attempts: 0
    });

    return job.save();
  }

  /**
   * Atomically claim the next runnable job.
   * Recovers stale jobs from crashed workers if locked longer than staleLockMs (default 5 min).
   */
  static async claimJob(workerId: string, staleLockMs = 5 * 60 * 1000, specificJobId?: string | Types.ObjectId): Promise<IJob | null> {
    const now = new Date();
    const staleLockThreshold = new Date(now.getTime() - staleLockMs);

    const baseFilter = specificJobId ? { _id: new Types.ObjectId(specificJobId.toString()) } : {};

    const job = await JobModel.findOneAndUpdate(
      {
        ...baseFilter,
        $or: [
          { status: JobStatus.QUEUED, runAt: { $lte: now } },
          { status: JobStatus.RUNNING, lockedAt: { $lte: staleLockThreshold } }
        ]
      },
      {
        $set: {
          status: JobStatus.RUNNING,
          lockedAt: now,
          lockedBy: workerId
        },
        $inc: { attempts: 1 }
      },
      { new: true, sort: { runAt: 1 } }
    );

    return job;
  }

  /**
   * Execute a single claimed job with exponential backoff and structured auditing.
   */
  static async executeJob(job: IJob): Promise<void> {
    const handler = this.handlers.get(job.type);

    if (!handler) {
      job.status = JobStatus.FAILED;
      job.lastError = `No handler registered for job type '${job.type}'`;
      job.lockedAt = undefined;
      job.lockedBy = undefined;
      await job.save();

      await AuditEngine.record({
        organizationId: job.organizationId,
        storeId: job.storeId,
        actorType: ActorType.SYSTEM,
        action: 'JOB_EXECUTION_FAILED',
        resourceType: 'Job',
        resourceId: job._id.toString(),
        result: AuditResult.FAILURE,
        metadata: { jobType: job.type, error: job.lastError }
      });
      return;
    }

    try {
      await handler(job);
      job.status = JobStatus.COMPLETED;
      job.lastError = undefined;
      job.lockedAt = undefined;
      job.lockedBy = undefined;
      await job.save();

      await AuditEngine.record({
        organizationId: job.organizationId,
        storeId: job.storeId,
        actorType: ActorType.SYSTEM,
        action: 'JOB_EXECUTION_COMPLETED',
        resourceType: 'Job',
        resourceId: job._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: { jobType: job.type, attempts: job.attempts }
      });
    } catch (err: any) {
      const errorMessage = err?.message || String(err);
      job.lastError = errorMessage;
      job.lockedAt = undefined;
      job.lockedBy = undefined;

      if (job.attempts >= job.maxAttempts) {
        job.status = JobStatus.FAILED;

        await AuditEngine.record({
          organizationId: job.organizationId,
          storeId: job.storeId,
          actorType: ActorType.SYSTEM,
          action: 'JOB_PERMANENTLY_FAILED',
          resourceType: 'Job',
          resourceId: job._id.toString(),
          result: AuditResult.FAILURE,
          metadata: {
            jobType: job.type,
            attempts: job.attempts,
            maxAttempts: job.maxAttempts,
            error: errorMessage
          }
        });
      } else {
        job.status = JobStatus.QUEUED;
        // Exponential backoff: 2s, 4s, 8s, 16s...
        const backoffSeconds = Math.pow(2, job.attempts) * 2;
        job.runAt = new Date(Date.now() + backoffSeconds * 1000);

        await AuditEngine.record({
          organizationId: job.organizationId,
          storeId: job.storeId,
          actorType: ActorType.SYSTEM,
          action: 'JOB_RETRY_SCHEDULED',
          resourceType: 'Job',
          resourceId: job._id.toString(),
          result: AuditResult.FAILURE,
          metadata: {
            jobType: job.type,
            attempt: job.attempts,
            nextRunAt: job.runAt,
            backoffSeconds
          }
        });
      }

      await job.save();
    }
  }

  /**
   * Release a locked job back to QUEUED (e.g. during graceful shutdown)
   */
  static async releaseJob(jobId: string | Types.ObjectId, workerId: string): Promise<void> {
    await JobModel.updateOne(
      { _id: jobId, lockedBy: workerId, status: JobStatus.RUNNING },
      {
        $set: { status: JobStatus.QUEUED },
        $unset: { lockedAt: '', lockedBy: '' }
      }
    );
  }
}

export * from './index';
