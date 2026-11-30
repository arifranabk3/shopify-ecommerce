import { Router } from 'express';
import { AuditLogModel } from '@elvora/database';
import { sendSuccess, sendError } from '../../middleware/response';
import { authMiddleware, tenantMiddleware, AuthenticatedRequest } from '../../middleware/auth';

export const activityRouter = Router();

activityRouter.use(authMiddleware);

// GET /activity (list activity logs with actorType, action, result, date ranges, search and pagination)
activityRouter.get('/', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const { 
    actorType, 
    action, 
    result, 
    search, 
    startDate, 
    endDate, 
    page = '1', 
    limit = '25' 
  } = req.query as Record<string, string>;

  const filter: any = { organizationId: req.organizationId };

  if (actorType && actorType !== 'ALL') filter.actorType = actorType;
  if (action && action !== 'ALL') filter.action = action;
  if (result && result !== 'ALL') filter.result = result;

  if (startDate || endDate) {
    filter.createdAt = {};
    if (startDate) {
      filter.createdAt.$gte = new Date(startDate);
    }
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = end;
    }
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { action: searchRegex },
      { resourceType: searchRegex },
      { resourceId: searchRegex }
    ];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));
  const skip = (pageNum - 1) * limitNum;

  const [total, logs] = await Promise.all([
    AuditLogModel.countDocuments(filter),
    AuditLogModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .populate('actorId', 'name email')
      .populate('storeId', 'name slug')
  ]);

  return sendSuccess(res, logs, {
    page: pageNum,
    limit: limitNum,
    total,
    pages: Math.ceil(total / limitNum)
  });
});

// GET /activity/:id
activityRouter.get('/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const log = await AuditLogModel.findOne({
    _id: req.params.id,
    organizationId: req.organizationId
  })
    .populate('actorId', 'name email')
    .populate('storeId', 'name slug');

  if (!log) {
    return sendError(res, 'NOT_FOUND', 'Audit log entry not found', [], 404);
  }

  return sendSuccess(res, log);
});
