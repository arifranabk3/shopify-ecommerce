import { Types } from 'mongoose';
import { 
  ApprovalRequestModel, 
  IApprovalRequest 
} from '@elvora/database';
import { 
  ApprovalStatus, 
  RiskLevel, 
  hashPayload, 
  PROHIBITED_AUTOMATIC_ACTIONS,
  ACTIONS_REQUIRING_APPROVAL,
  ActorType,
  AuditResult
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';

export interface CreateApprovalRequestParams {
  organizationId: string | Types.ObjectId;
  storeId?: string | Types.ObjectId;
  requestedBy: string | Types.ObjectId;
  actionType: string;
  resourceType: string;
  resourceId?: string | Types.ObjectId;
  payload: Record<string, unknown>;
  riskLevel?: RiskLevel;
  expiresInHours?: number;
  idempotencyKey?: string;
}

export interface ExecutionContext {
  organizationId: string | Types.ObjectId;
  storeId?: string | Types.ObjectId;
  executorId: string | Types.ObjectId;
  executorRole: string;
  idempotencyKey?: string;
}

export class ApprovalEngine {
  // In-memory registry of executed idempotency keys to prevent duplicate execution
  private static executedKeys: Set<string> = new Set();

  /**
   * Evaluates whether an action requires approval based on policy.
   */
  static isApprovalRequired(actionType: string): boolean {
    if (PROHIBITED_AUTOMATIC_ACTIONS.includes(actionType)) {
      throw new Error(`Action '${actionType}' is strictly prohibited without explicit user approval`);
    }
    return ACTIONS_REQUIRING_APPROVAL.includes(actionType);
  }

  /**
   * Creates a new pending approval request.
   */
  static async createRequest(params: CreateApprovalRequestParams): Promise<IApprovalRequest> {
    const payloadHash = hashPayload(params.payload);
    const expiresIn = params.expiresInHours !== undefined ? params.expiresInHours : 48;
    const expiresAt = new Date(Date.now() + expiresIn * 3600 * 1000);

    const request = new ApprovalRequestModel({
      organizationId: new Types.ObjectId(params.organizationId.toString()),
      storeId: params.storeId && Types.ObjectId.isValid(params.storeId.toString()) ? new Types.ObjectId(params.storeId.toString()) : undefined,
      requestedBy: new Types.ObjectId(params.requestedBy.toString()),
      actionType: params.actionType,
      resourceType: params.resourceType,
      resourceId: params.resourceId && Types.ObjectId.isValid(params.resourceId.toString()) ? new Types.ObjectId(params.resourceId.toString()) : undefined,
      payload: params.payload,
      payloadHash,
      riskLevel: params.riskLevel || RiskLevel.MEDIUM,
      status: ApprovalStatus.PENDING,
      expiresAt
    });

    return request.save();
  }

  /**
   * Approves a pending request with hash verification and expiry validation.
   */
  static async approve(
    requestId: string | Types.ObjectId, 
    reviewerId: string | Types.ObjectId,
    reviewerRole = 'OWNER'
  ): Promise<IApprovalRequest> {
    // Role check: Only OWNER, ADMIN, or MANAGER can approve requests
    const allowedRoles = ['OWNER', 'ADMIN', 'MANAGER'];
    if (!allowedRoles.includes(reviewerRole)) {
      throw new Error(`Role '${reviewerRole}' is not authorized to approve requests`);
    }

    const request = await ApprovalRequestModel.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    if (request.status !== ApprovalStatus.PENDING) {
      throw new Error(`Cannot approve request in status '${request.status}'`);
    }

    if (request.expiresAt && request.expiresAt < new Date()) {
      request.status = ApprovalStatus.EXPIRED;
      await request.save();

      await AuditEngine.record({
        organizationId: request.organizationId,
        storeId: request.storeId,
        actorType: ActorType.SYSTEM,
        action: 'APPROVAL_EXPIRED_BLOCKED',
        resourceType: 'ApprovalRequest',
        resourceId: request._id.toString(),
        result: AuditResult.BLOCKED,
        metadata: { reason: 'Approval request expired before review' }
      });

      throw new Error('Approval request has expired');
    }

    // Verify payload integrity
    const currentHash = hashPayload(request.payload);
    if (currentHash !== request.payloadHash) {
      await AuditEngine.record({
        organizationId: request.organizationId,
        storeId: request.storeId,
        actorType: ActorType.SYSTEM,
        action: 'APPROVAL_PAYLOAD_TAMPER_BLOCKED',
        resourceType: 'ApprovalRequest',
        resourceId: request._id.toString(),
        result: AuditResult.BLOCKED,
        metadata: { expectedHash: request.payloadHash, computedHash: currentHash }
      });
      throw new Error('Payload hash mismatch; request has been tampered with');
    }

    request.status = ApprovalStatus.APPROVED;
    request.reviewedBy = new Types.ObjectId(reviewerId.toString());
    request.reviewedAt = new Date();

    return request.save();
  }

  /**
   * Rejects a pending request.
   */
  static async reject(
    requestId: string | Types.ObjectId, 
    reviewerId: string | Types.ObjectId,
    reviewerRole = 'OWNER'
  ): Promise<IApprovalRequest> {
    const allowedRoles = ['OWNER', 'ADMIN', 'MANAGER'];
    if (!allowedRoles.includes(reviewerRole)) {
      throw new Error(`Role '${reviewerRole}' is not authorized to reject requests`);
    }

    const request = await ApprovalRequestModel.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    if (request.status !== ApprovalStatus.PENDING) {
      throw new Error(`Cannot reject request in status '${request.status}'`);
    }

    request.status = ApprovalStatus.REJECTED;
    request.reviewedBy = new Types.ObjectId(reviewerId.toString());
    request.reviewedAt = new Date();

    return request.save();
  }

  /**
   * Cancels a pending request.
   */
  static async cancel(requestId: string | Types.ObjectId): Promise<IApprovalRequest> {
    const request = await ApprovalRequestModel.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    if (request.status !== ApprovalStatus.PENDING) {
      throw new Error(`Cannot cancel request in status '${request.status}'`);
    }

    request.status = ApprovalStatus.CANCELLED;
    return request.save();
  }

  /**
   * Execution Policy: Approval is NOT equivalent to execution.
   * Enforces that an approved request is checked against separate execution policy
   * and idempotency keys before any underlying external write is enacted.
   */
  static async authorizeExecution(
    requestId: string | Types.ObjectId,
    ctx: ExecutionContext
  ): Promise<{ authorized: boolean; request: IApprovalRequest }> {
    const request = await ApprovalRequestModel.findById(requestId);
    if (!request) {
      throw new Error('Approval request not found');
    }

    // 1. Must be strictly APPROVED (Never REJECTED, EXPIRED, CANCELLED, or PENDING)
    if (request.status !== ApprovalStatus.APPROVED) {
      await AuditEngine.record({
        organizationId: ctx.organizationId,
        storeId: ctx.storeId,
        actorType: ActorType.SYSTEM,
        action: 'EXECUTION_POLICY_BLOCKED',
        resourceType: 'ApprovalRequest',
        resourceId: request._id.toString(),
        result: AuditResult.BLOCKED,
        metadata: { reason: `Request is in status '${request.status}'` }
      });
      throw new Error(`Execution blocked: Request must be in APPROVED state (current: '${request.status}')`);
    }

    // 2. Check Expiry
    if (request.expiresAt && request.expiresAt < new Date()) {
      request.status = ApprovalStatus.EXPIRED;
      await request.save();
      throw new Error('Execution blocked: Approved request has expired');
    }

    // 3. Verify payload hash again prior to execution
    const currentHash = hashPayload(request.payload);
    if (currentHash !== request.payloadHash) {
      throw new Error('Execution blocked: Payload integrity violation');
    }

    // 4. Enforce Idempotency Key protection
    if (ctx.idempotencyKey) {
      const compositeKey = `${ctx.organizationId}:${ctx.idempotencyKey}`;
      if (this.executedKeys.has(compositeKey)) {
        throw new Error(`Execution blocked: Duplicate execution detected for key '${ctx.idempotencyKey}'`);
      }
      this.executedKeys.add(compositeKey);
    }

    // 5. Audit successful execution authorization
    await AuditEngine.record({
      organizationId: ctx.organizationId,
      storeId: ctx.storeId,
      actorType: ActorType.USER,
      actorId: ctx.executorId,
      action: 'ACTION_EXECUTION_AUTHORIZED',
      resourceType: request.resourceType,
      resourceId: request.resourceId ? request.resourceId.toString() : request._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { actionType: request.actionType, idempotencyKey: ctx.idempotencyKey }
    });

    return { authorized: true, request };
  }
}

export * from './index';
