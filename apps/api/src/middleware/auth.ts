import { Types } from 'mongoose';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env';
import { UserModel, MembershipModel, StoreModel, IUser, IMembership } from '@elvora/database';
import { MembershipStatus, UserStatus } from '@elvora/shared';
import { sendError } from './response';

export interface AuthenticatedRequest extends Request {
  user?: IUser;
  membership?: IMembership;
  organizationId?: string;
  storeId?: string;
}

export async function authMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.['elvora_session'] || req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      return sendError(res, 'UNAUTHORIZED', 'Authentication token required', [], 401);
    }

    const decoded = jwt.verify(token, config.sessionSecret) as { userId: string; exp?: number };
    
    // Explicit session expiration check
    if (decoded.exp && decoded.exp * 1000 < Date.now()) {
      return sendError(res, 'SESSION_EXPIRED', 'Session has expired', [], 401);
    }

    const user = await UserModel.findById(decoded.userId);

    if (!user || user.status !== UserStatus.ACTIVE) {
      return sendError(res, 'UNAUTHORIZED', 'User not found or inactive', [], 401);
    }

    req.user = user;
    next();
  } catch (err) {
    return sendError(res, 'UNAUTHORIZED', 'Invalid or expired session', [], 401);
  }
}

export function tenantMiddleware(requiredRole?: string[]) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        return sendError(res, 'UNAUTHORIZED', 'Authentication required', [], 401);
      }

      const orgId = (req.headers['x-organization-id'] as string) || req.query.organizationId as string;
      if (!orgId) {
        return sendError(res, 'ORGANIZATION_REQUIRED', 'x-organization-id header is required', [], 400);
      }

      if (!Types.ObjectId.isValid(orgId)) {
        return sendError(res, 'INVALID_ORGANIZATION_ID', 'Malformed organization identifier', [], 400);
      }

      const membership = await MembershipModel.findOne({
        organizationId: new Types.ObjectId(orgId),
        userId: req.user._id,
        status: MembershipStatus.ACTIVE
      });

      if (!membership) {
        return sendError(res, 'FORBIDDEN', 'User is not an active member of this organization', [], 403);
      }

      if (requiredRole && requiredRole.length > 0) {
        if (!requiredRole.includes(membership.role) && membership.role !== 'OWNER') {
          return sendError(res, 'FORBIDDEN', 'Insufficient permissions for this action', [], 403);
        }
      }

      req.organizationId = orgId;
      req.membership = membership;
      next();
    } catch (err: any) {
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Tenant verification failed', [], 500);
    }
  };
}

export function storeGuardMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const storeId = req.params.storeId || req.params.id || (req.body?.storeId as string);

  if (!storeId) {
    return next();
  }

  if (!Types.ObjectId.isValid(storeId)) {
    return sendError(res, 'INVALID_STORE_ID', 'Malformed store identifier', [], 400);
  }

  StoreModel.findOne({
    _id: new Types.ObjectId(storeId),
    organizationId: new Types.ObjectId(req.organizationId!)
  })
    .then((store) => {
      if (!store) {
        return sendError(res, 'STORE_NOT_FOUND', 'Store not found or does not belong to active organization', [], 404);
      }
      req.storeId = store._id.toString();
      next();
    })
    .catch((err) => {
      return sendError(res, 'INVALID_STORE_ID', 'Invalid store identifier', [], 400);
    });
}
