import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';
import { connectDatabase, disconnectDatabase, IJob } from '@elvora/database';
import { JobEngine } from '@elvora/job-engine';

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const workerId = `worker-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
const pollIntervalMs = parseInt(process.env.JOB_POLL_INTERVAL_MS || '3000', 10);
const mongodbUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/elvora_os';

let isShuttingDown = false;
let currentExecutingJob: IJob | null = null;

function logStructured(level: 'INFO' | 'WARN' | 'ERROR', message: string, context: Record<string, unknown> = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    workerId,
    level,
    message,
    ...context
  };
  console.log(JSON.stringify(entry));
}

// Register generic core handlers
JobEngine.registerHandler('SYSTEM_HEALTH_CHECK', async (job) => {
  logStructured('INFO', 'Executing system health check', { jobId: job._id.toString() });
});

JobEngine.registerHandler('STORE_METRICS_AGGREGATE', async (job) => {
  logStructured('INFO', 'Aggregating store telemetry metrics', {
    jobId: job._id.toString(),
    storeId: job.storeId?.toString()
  });
});

JobEngine.registerHandler('AUDIT_LOG_COMPACT', async (job) => {
  logStructured('INFO', 'Running background audit log maintenance', {
    jobId: job._id.toString(),
    organizationId: job.organizationId.toString()
  });
});

async function runWorkerLoop() {
  while (!isShuttingDown) {
    try {
      const job = await JobEngine.claimJob(workerId);
      if (job) {
        currentExecutingJob = job;
        logStructured('INFO', 'Claimed job for execution', {
          jobId: job._id.toString(),
          type: job.type,
          attempt: job.attempts,
          maxAttempts: job.maxAttempts
        });

        await JobEngine.executeJob(job);

        logStructured('INFO', 'Completed job execution', {
          jobId: job._id.toString(),
          type: job.type,
          finalStatus: job.status
        });
        currentExecutingJob = null;
      } else {
        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      }
    } catch (err: any) {
      logStructured('ERROR', 'Error encountered in worker loop', { error: err?.message || String(err) });
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  }
}

async function gracefulShutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logStructured('WARN', `Received ${signal}. Starting graceful shutdown sequence...`);

  if (currentExecutingJob) {
    logStructured('WARN', 'Releasing in-progress job back to queue', {
      jobId: currentExecutingJob._id.toString()
    });
    try {
      await JobEngine.releaseJob(currentExecutingJob._id, workerId);
    } catch (err) {
      logStructured('ERROR', 'Failed to release job during shutdown', { error: String(err) });
    }
  }

  try {
    await disconnectDatabase();
    logStructured('INFO', 'Disconnected from database. Worker terminated cleanly.');
  } catch (err) {
    logStructured('ERROR', 'Error closing database connection', { error: String(err) });
  }

  process.exit(0);
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

async function start() {
  try {
    await connectDatabase(mongodbUri);
    logStructured('INFO', 'Worker initialized and connected to database', {
      databaseConnected: true,
      pollIntervalMs,
      registeredJobTypes: JobEngine.getRegisteredTypes()
    });

    await runWorkerLoop();
  } catch (err: any) {
    logStructured('ERROR', 'Fatal initialization failure', { error: err?.message || String(err) });
    process.exit(1);
  }
}

start();
