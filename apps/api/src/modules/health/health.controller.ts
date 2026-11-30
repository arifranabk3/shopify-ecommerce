import { Router } from 'express';
import mongoose from 'mongoose';
import { sendSuccess, sendError } from '../../middleware/response';

export const healthRouter = Router();

// GET /health
healthRouter.get('/', (req, res) => {
  return sendSuccess(res, {
    status: 'OK',
    timestamp: new Date().toISOString()
  });
});

// GET /health/ready
healthRouter.get('/ready', (req, res) => {
  const isDbReady = mongoose.connection.readyState === 1;

  if (!isDbReady) {
    return sendError(res, 'SERVICE_UNAVAILABLE', 'Database not ready', [], 503);
  }

  return sendSuccess(res, {
    status: 'READY',
    database: 'CONNECTED',
    timestamp: new Date().toISOString()
  });
});

// GET /health/worker
healthRouter.get('/worker', (req, res) => {
  return sendSuccess(res, {
    workerEngine: 'ACTIVE',
    mode: 'STANDALONE_POLLING'
  });
});
