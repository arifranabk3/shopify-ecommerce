import { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const reqId = (req.headers['x-request-id'] as string) || crypto.randomUUID();
  (req as any).id = reqId;
  res.setHeader('x-request-id', reqId);
  next();
}

export function sendSuccess<T>(res: Response, data: T, meta: Record<string, unknown> = {}, statusCode = 200) {
  const reqId = (res.req as any)?.id || 'unknown';
  return res.status(statusCode).json({
    success: true,
    data,
    meta: {
      requestId: reqId,
      ...meta
    }
  });
}

export function sendError(res: Response, code: string, message: string, details: unknown[] = [], statusCode = 400) {
  const reqId = (res.req as any)?.id || 'unknown';
  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      details
    },
    meta: {
      requestId: reqId
    }
  });
}
