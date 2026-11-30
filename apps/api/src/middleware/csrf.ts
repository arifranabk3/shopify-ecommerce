import { Request, Response, NextFunction } from 'express';
import { sendError } from './response';
import { config } from '../config/env';

/**
 * Validates request origin on mutating state calls (POST, PATCH, PUT, DELETE)
 * to guard against cross-origin forgery when accessed through public tunnels.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) {
    return next();
  }

  const rawOrigin = req.headers.origin || req.headers.referer;

  // Direct programmatic server-to-server or test requests with Bearer token
  if (!rawOrigin && req.headers['authorization']) {
    return next();
  }

  // When browser cookies are used, verify that origin exists and matches allowed origins
  if (req.cookies?.['elvora_session']) {
    if (!rawOrigin) {
      return sendError(res, 'CSRF_BLOCKED', 'Origin header missing for state-changing request', [], 403);
    }

    try {
      const originUrl = new URL(typeof rawOrigin === 'string' ? rawOrigin : rawOrigin[0]);
      const normalizedOrigin = originUrl.origin;

      const isAllowed = config.allowedOrigins.some(allowed => {
        if (typeof allowed === 'string') {
          return allowed === normalizedOrigin;
        }
        if (allowed instanceof RegExp) {
          return allowed.test(normalizedOrigin);
        }
        return false;
      });

      if (!isAllowed) {
        return sendError(res, 'CSRF_BLOCKED', `Origin ${normalizedOrigin} unauthorized for state-changing request`, [], 403);
      }
    } catch {
      return sendError(res, 'CSRF_BLOCKED', 'Malformed origin or referer header', [], 403);
    }
  }

  next();
}
