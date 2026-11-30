import { Router } from 'express';
import { ApprovalRequestModel } from '@elvora/database';
import { 
  createApprovalRequestSchema, 
  reviewApprovalSchema 
} from '@elvora/validation';
import { ApprovalEngine } from '@elvora/approval-engine';
import { AuditEngine } from '@elvora/audit-engine';
import { ActorType, AuditResult } from '@elvora/shared';
import { sendSuccess, sendError } from '../../middleware/response';
import { authMiddleware, tenantMiddleware, AuthenticatedRequest } from '../../middleware/auth';

export const approvalRouter = Router();

approvalRouter.use(authMiddleware);

// GET /approvals (list approvals with search, status, riskLevel, pagination and counts)
approvalRouter.get('/', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const { status, riskLevel, search, page = '1', limit = '20' } = req.query as Record<string, string>;

  const filter: any = { organizationId: req.organizationId };

  if (status && status !== 'ALL') {
    filter.status = status;
  }

  if (riskLevel && riskLevel !== 'ALL') {
    filter.riskLevel = riskLevel;
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { actionType: searchRegex },
      { resourceType: searchRegex },
      { resourceId: searchRegex }
    ];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;

  const [total, pendingCount, requests] = await Promise.all([
    ApprovalRequestModel.countDocuments(filter),
    ApprovalRequestModel.countDocuments({ organizationId: req.organizationId, status: 'PENDING' }),
    ApprovalRequestModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .populate('requestedBy', 'name email')
      .populate('reviewedBy', 'name email')
      .populate('storeId', 'name slug')
  ]);

  return sendSuccess(res, requests, {
    page: pageNum,
    limit: limitNum,
    total,
    pages: Math.ceil(total / limitNum),
    pendingCount
  });
});

// POST /approvals (Create an approval request)
approvalRouter.post('/', tenantMiddleware(['OWNER', 'ADMIN', 'MANAGER', 'OPERATOR']), async (req: AuthenticatedRequest, res) => {
  const parse = createApprovalRequestSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  try {
    const request = await ApprovalEngine.createRequest({
      organizationId: req.organizationId!,
      storeId: parse.data.storeId,
      requestedBy: req.user!._id,
      actionType: parse.data.actionType,
      resourceType: parse.data.resourceType,
      resourceId: parse.data.resourceId,
      payload: parse.data.payload,
      riskLevel: parse.data.riskLevel
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: parse.data.storeId,
      actorType: ActorType.USER,
      actorId: req.user!._id,
      action: 'APPROVAL_REQUEST_CREATE',
      resourceType: 'ApprovalRequest',
      resourceId: request._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { actionType: parse.data.actionType, riskLevel: parse.data.riskLevel },
      ipAddress: req.ip
    });

    return sendSuccess(res, request, {}, 201);
  } catch (err: any) {
    return sendError(res, 'POLICY_VIOLATION', err.message || 'Action failed policy check', [], 400);
  }
});

// GET /approvals/:id
approvalRouter.get('/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const request = await ApprovalRequestModel.findOne({
    _id: req.params.id,
    organizationId: req.organizationId
  })
    .populate('requestedBy', 'name email')
    .populate('reviewedBy', 'name email')
    .populate('storeId', 'name slug');

  if (!request) {
    return sendError(res, 'NOT_FOUND', 'Approval request not found', [], 404);
  }

  return sendSuccess(res, request);
});

// POST /approvals/:id/approve
approvalRouter.post('/:id/approve', tenantMiddleware(['OWNER', 'ADMIN', 'MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await ApprovalRequestModel.findOne({
      _id: req.params.id,
      organizationId: req.organizationId
    });

    if (!existing) {
      return sendError(res, 'NOT_FOUND', 'Approval request not found in active organization', [], 404);
    }

    const updated = await ApprovalEngine.approve(req.params.id, req.user!._id, req.membership?.role);

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: updated.storeId,
      actorType: ActorType.USER,
      actorId: req.user!._id,
      action: 'APPROVAL_REQUEST_APPROVE',
      resourceType: 'ApprovalRequest',
      resourceId: updated._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { actionType: updated.actionType },
      ipAddress: req.ip
    });

    return sendSuccess(res, updated);
  } catch (err: any) {
    return sendError(res, 'APPROVAL_FAILED', err.message || 'Approval transition failed', [], 400);
  }
});

// POST /approvals/:id/reject
approvalRouter.post('/:id/reject', tenantMiddleware(['OWNER', 'ADMIN', 'MANAGER']), async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await ApprovalRequestModel.findOne({
      _id: req.params.id,
      organizationId: req.organizationId
    });

    if (!existing) {
      return sendError(res, 'NOT_FOUND', 'Approval request not found in active organization', [], 404);
    }

    const updated = await ApprovalEngine.reject(req.params.id, req.user!._id, req.membership?.role);

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: updated.storeId,
      actorType: ActorType.USER,
      actorId: req.user!._id,
      action: 'APPROVAL_REQUEST_REJECT',
      resourceType: 'ApprovalRequest',
      resourceId: updated._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { actionType: updated.actionType },
      ipAddress: req.ip
    });

    return sendSuccess(res, updated);
  } catch (err: any) {
    return sendError(res, 'REJECTION_FAILED', err.message || 'Rejection transition failed', [], 400);
  }
});

// POST /approvals/:id/cancel
approvalRouter.post('/:id/cancel', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await ApprovalRequestModel.findOne({
      _id: req.params.id,
      organizationId: req.organizationId
    });

    if (!existing) {
      return sendError(res, 'NOT_FOUND', 'Approval request not found in active organization', [], 404);
    }

    const updated = await ApprovalEngine.cancel(req.params.id);

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: updated.storeId,
      actorType: ActorType.USER,
      actorId: req.user!._id,
      action: 'APPROVAL_REQUEST_CANCEL',
      resourceType: 'ApprovalRequest',
      resourceId: updated._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { actionType: updated.actionType },
      ipAddress: req.ip
    });

    return sendSuccess(res, updated);
  } catch (err: any) {
    return sendError(res, 'CANCELLATION_FAILED', err.message || 'Cancellation failed', [], 400);
  }
});
