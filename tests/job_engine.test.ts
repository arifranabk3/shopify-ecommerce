import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { 
  connectDatabase, 
  disconnectDatabase, 
  JobModel, 
  OrganizationModel, 
  StoreModel 
} from '@elvora/database';
import { 
  JobStatus, 
  OrganizationStatus, 
  StorePlatform, 
  StoreStatus 
} from '@elvora/shared';
import { JobEngine } from '../packages/job-engine/dist/engine.js';

describe('Job Engine & Worker Resilience Suite', () => {
  let mongod: MongoMemoryServer;
  let testOrg: any;
  let testStore: any;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());

    testOrg = await new OrganizationModel({
      name: 'Job Engine Test Org',
      slug: 'job-engine-test-org',
      ownerId: new Types.ObjectId(),
      status: OrganizationStatus.ACTIVE
    }).save();

    testStore = await new StoreModel({
      organizationId: testOrg._id,
      name: 'Job Test Store',
      slug: 'job-test-store',
      platform: StorePlatform.SHOPIFY,
      market: { countryCode: 'US', currency: 'USD', language: 'en', timezone: 'UTC' },
      status: StoreStatus.ACTIVE
    }).save();
  });

  after(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it('Context Validation: rejects enqueuing job for non-existent organization', async () => {
    const fakeOrgId = new Types.ObjectId();
    await assert.rejects(async () => {
      await JobEngine.enqueue({
        organizationId: fakeOrgId,
        type: 'TEST_JOB',
        payload: {},
        idempotencyKey: 'key-1'
      });
    }, /Organization .* not found/);
  });

  it('Context Validation: rejects enqueuing job for store not belonging to organization', async () => {
    const unassociatedStoreId = new Types.ObjectId();
    await assert.rejects(async () => {
      await JobEngine.enqueue({
        organizationId: testOrg._id,
        storeId: unassociatedStoreId,
        type: 'TEST_JOB',
        payload: {},
        idempotencyKey: 'key-store-mismatch'
      });
    }, /does not belong to organization/);
  });

  it('Idempotency: duplicate idempotency keys return existing job record', async () => {
    const key = 'idem-unique-key-100';

    const job1 = await JobEngine.enqueue({
      organizationId: testOrg._id,
      type: 'SYNC_TELEMETRY',
      payload: { factor: 1 },
      idempotencyKey: key
    });

    const job2 = await JobEngine.enqueue({
      organizationId: testOrg._id,
      type: 'SYNC_TELEMETRY',
      payload: { factor: 2 },
      idempotencyKey: key
    });

    assert.strictEqual(job1._id.toString(), job2._id.toString());
    const count = await JobModel.countDocuments({ organizationId: testOrg._id, idempotencyKey: key });
    assert.strictEqual(count, 1);
  });

  it('Execution: claims and executes successful job cleanly', async () => {
    let executed = false;
    JobEngine.registerHandler('SUCCESS_JOB', async (job) => {
      executed = true;
    });

    const job = await JobEngine.enqueue({
      organizationId: testOrg._id,
      type: 'SUCCESS_JOB',
      payload: { step: 'one' },
      idempotencyKey: 'succ-key-1'
    });

    const claimed = await JobEngine.claimJob('worker-a', undefined, job._id);
    assert.ok(claimed);
    assert.strictEqual(claimed._id.toString(), job._id.toString());
    assert.strictEqual(claimed.status, JobStatus.RUNNING);

    await JobEngine.executeJob(claimed);

    const refreshed = await JobModel.findById(job._id);
    assert.strictEqual(refreshed?.status, JobStatus.COMPLETED);
    assert.strictEqual(executed, true);
    assert.strictEqual(refreshed?.attempts, 1);
  });

  it('Retry & Exponential Backoff: schedules retry when attempt < maxAttempts', async () => {
    JobEngine.registerHandler('FAIL_ONCE_JOB', async (job) => {
      throw new Error('Temporary gateway timeout');
    });

    const job = await JobEngine.enqueue({
      organizationId: testOrg._id,
      type: 'FAIL_ONCE_JOB',
      payload: {},
      idempotencyKey: 'retry-key-1',
      maxAttempts: 3
    });

    const claimed = await JobEngine.claimJob('worker-a', undefined, job._id);
    assert.ok(claimed);
    await JobEngine.executeJob(claimed);

    const refreshed = await JobModel.findById(job._id);
    assert.strictEqual(refreshed?.status, JobStatus.QUEUED);
    assert.strictEqual(refreshed?.attempts, 1);
    assert.strictEqual(refreshed?.lastError, 'Temporary gateway timeout');
    assert.ok(refreshed!.runAt.getTime() > Date.now()); // Future retry scheduled
  });

  it('Dead Letter / Failed Tracking: permanently marks job as FAILED when maxAttempts reached', async () => {
    JobEngine.registerHandler('ALWAYS_FAIL_JOB', async (job) => {
      throw new Error('Fatal unrecoverable error');
    });

    const job = await JobEngine.enqueue({
      organizationId: testOrg._id,
      type: 'ALWAYS_FAIL_JOB',
      payload: {},
      idempotencyKey: 'fail-max-key',
      maxAttempts: 1
    });

    const claimed = await JobEngine.claimJob('worker-a', undefined, job._id);
    assert.ok(claimed);
    await JobEngine.executeJob(claimed);

    const refreshed = await JobModel.findById(job._id);
    assert.strictEqual(refreshed?.status, JobStatus.FAILED);
    assert.strictEqual(refreshed?.attempts, 1);
    assert.strictEqual(refreshed?.lastError, 'Fatal unrecoverable error');
  });

  it('Concurrent Workers: prevents two workers from claiming the same job', async () => {
    const job = await JobEngine.enqueue({
      organizationId: testOrg._id,
      type: 'CONCURRENT_JOB',
      payload: {},
      idempotencyKey: 'concurrent-key-1'
    });

    const workerAClaim = await JobEngine.claimJob('worker-A', undefined, job._id);
    const workerBClaim = await JobEngine.claimJob('worker-B', undefined, job._id);

    assert.ok(workerAClaim);
    assert.strictEqual(workerAClaim._id.toString(), job._id.toString());
    assert.strictEqual(workerBClaim, null, 'Worker B must not claim job already locked by Worker A');
  });

  it('Crash & Stale Lock Recovery: claims running job if lock exceeds threshold', async () => {
    const job = await JobEngine.enqueue({
      organizationId: testOrg._id,
      type: 'STALE_LOCK_JOB',
      payload: {},
      idempotencyKey: 'stale-key-1'
    });

    // Simulate crashed worker leaving job in RUNNING state with 10-minute old lock
    job.status = JobStatus.RUNNING;
    job.lockedAt = new Date(Date.now() - 10 * 60 * 1000);
    job.lockedBy = 'crashed-worker-99';
    await job.save();

    // New worker claims with 5 min stale lock threshold
    const recoveredClaim = await JobEngine.claimJob('worker-survivor', 5 * 60 * 1000, job._id);
    assert.ok(recoveredClaim);
    assert.strictEqual(recoveredClaim._id.toString(), job._id.toString());
    assert.strictEqual(recoveredClaim.lockedBy, 'worker-survivor');
  });
});
