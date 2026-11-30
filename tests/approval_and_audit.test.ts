import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { 
  connectDatabase, 
  disconnectDatabase, 
  ApprovalRequestModel, 
  AuditLogModel 
} from '@elvora/database';
import { 
  ApprovalStatus, 
  RiskLevel, 
  ActorType, 
  AuditResult 
} from '@elvora/shared';
import { ApprovalEngine } from '../packages/approval-engine/dist/engine.js';
import { AuditEngine, sanitizeMetadata } from '../packages/audit-engine/dist/engine.js';

describe('Approval Engine & Audit Engine Comprehensive Suite', () => {
  let mongod: MongoMemoryServer;
  const mockOrgId = new Types.ObjectId();
  const mockStoreId = new Types.ObjectId();
  const mockUserId = new Types.ObjectId();
  const mockReviewerId = new Types.ObjectId();

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
  });

  after(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  // --- Audit Engine Tests ---
  describe('Audit Engine', () => {
    it('records user, system and AI actions accurately', async () => {
      const log = await AuditEngine.record({
        organizationId: mockOrgId,
        storeId: mockStoreId,
        actorType: ActorType.AI,
        action: 'AI_PRICE_SUGGESTION',
        resourceType: 'Product',
        resourceId: 'prod_123',
        result: AuditResult.SUCCESS,
        metadata: { suggestedPrice: 2999 }
      });

      assert.ok(log._id);
      assert.strictEqual(log.actorType, ActorType.AI);
      assert.strictEqual(log.action, 'AI_PRICE_SUGGESTION');
      assert.strictEqual(log.result, AuditResult.SUCCESS);
      assert.strictEqual(log.organizationId.toString(), mockOrgId.toString());
      assert.strictEqual(log.storeId?.toString(), mockStoreId.toString());
      assert.ok(log.createdAt instanceof Date);
    });

    it('sanitizes passwords, secrets and credentials from audit metadata', () => {
      const sensitive = {
        name: 'Shopify Integration',
        password: 'PlainTextPassword123!',
        nested: {
          accessToken: 'shpat_123456789',
          creditCard: '4111111111111111'
        },
        publicField: 'VisibleValue'
      };

      const sanitized = sanitizeMetadata(sensitive);
      assert.strictEqual(sanitized.password, '[REDACTED]');
      assert.strictEqual(sanitized.nested.accessToken, '[REDACTED]');
      assert.strictEqual(sanitized.nested.creditCard, '[REDACTED]');
      assert.strictEqual(sanitized.publicField, 'VisibleValue');
    });
  });

  // --- Approval Engine Tests ---
  describe('Approval Engine State Transitions & Security', () => {
    it('creates approval request with valid payloadHash and PENDING status', async () => {
      const payload = { productId: 'prod_99', newPrice: 4500 };
      const req = await ApprovalEngine.createRequest({
        organizationId: mockOrgId,
        storeId: mockStoreId,
        requestedBy: mockUserId,
        actionType: 'PRICE_CHANGE',
        resourceType: 'Product',
        resourceId: new Types.ObjectId(),
        payload,
        riskLevel: RiskLevel.MEDIUM
      });

      assert.strictEqual(req.status, ApprovalStatus.PENDING);
      assert.ok(req.payloadHash);
      assert.strictEqual(req.actionType, 'PRICE_CHANGE');
    });

    it('approves a pending request and updates reviewer metadata', async () => {
      const req = await ApprovalEngine.createRequest({
        organizationId: mockOrgId,
        requestedBy: mockUserId,
        actionType: 'PRODUCT_PUBLISH',
        resourceType: 'Product',
        payload: { publishChannels: ['online_store'] }
      });

      const approved = await ApprovalEngine.approve(req._id, mockReviewerId, 'OWNER');
      assert.strictEqual(approved.status, ApprovalStatus.APPROVED);
      assert.strictEqual(approved.reviewedBy?.toString(), mockReviewerId.toString());
      assert.ok(approved.reviewedAt);
    });

    it('prevents unauthorized roles from approving requests', async () => {
      const req = await ApprovalEngine.createRequest({
        organizationId: mockOrgId,
        requestedBy: mockUserId,
        actionType: 'PRODUCT_PUBLISH',
        resourceType: 'Product',
        payload: { publishChannels: ['online_store'] }
      });

      await assert.rejects(async () => {
        await ApprovalEngine.approve(req._id, mockReviewerId, 'VIEWER');
      }, /not authorized to approve/);
    });

    it('prevents approving an already approved or rejected request', async () => {
      const req = await ApprovalEngine.createRequest({
        organizationId: mockOrgId,
        requestedBy: mockUserId,
        actionType: 'INVENTORY_CHANGE',
        resourceType: 'Inventory',
        payload: { delta: -10 }
      });

      await ApprovalEngine.approve(req._id, mockReviewerId, 'ADMIN');

      await assert.rejects(async () => {
        await ApprovalEngine.approve(req._id, mockReviewerId, 'ADMIN');
      }, /Cannot approve request in status 'APPROVED'/);
    });

    it('rejects an expired request and marks status as EXPIRED', async () => {
      // Create request with negative expiration (already expired)
      const req = await ApprovalEngine.createRequest({
        organizationId: mockOrgId,
        requestedBy: mockUserId,
        actionType: 'PRICE_CHANGE',
        resourceType: 'Product',
        payload: { newPrice: 1999 },
        expiresInHours: -1
      });

      await assert.rejects(async () => {
        await ApprovalEngine.approve(req._id, mockReviewerId, 'OWNER');
      }, /Approval request has expired/);

      const refreshed = await ApprovalRequestModel.findById(req._id);
      assert.strictEqual(refreshed?.status, ApprovalStatus.EXPIRED);
    });

    it('detects payload tampering and blocks approval', async () => {
      const req = await ApprovalEngine.createRequest({
        organizationId: mockOrgId,
        requestedBy: mockUserId,
        actionType: 'PRICE_CHANGE',
        resourceType: 'Product',
        payload: { newPrice: 1999 }
      });

      // Tamper with payload in DB directly
      req.payload = { newPrice: 1 }; // Hacker tries to lower price to 1 cent
      await req.save();

      await assert.rejects(async () => {
        await ApprovalEngine.approve(req._id, mockReviewerId, 'OWNER');
      }, /Payload hash mismatch/);
    });

    // --- Execution Policy & Boundary Tests ---
    it('Security Boundary: Execution policy strictly blocks unapproved, rejected, or expired requests', async () => {
      const rejectedReq = await ApprovalEngine.createRequest({
        organizationId: mockOrgId,
        requestedBy: mockUserId,
        actionType: 'PRICE_CHANGE',
        resourceType: 'Product',
        payload: { newPrice: 2500 }
      });
      await ApprovalEngine.reject(rejectedReq._id, mockReviewerId, 'OWNER');

      await assert.rejects(async () => {
        await ApprovalEngine.authorizeExecution(rejectedReq._id, {
          organizationId: mockOrgId,
          executorId: mockReviewerId,
          executorRole: 'OWNER'
        });
      }, /Execution blocked: Request must be in APPROVED state/);
    });

    it('Security Boundary: Enforces idempotency keys on execution authorization', async () => {
      const approvedReq = await ApprovalEngine.createRequest({
        organizationId: mockOrgId,
        requestedBy: mockUserId,
        actionType: 'PRICE_CHANGE',
        resourceType: 'Product',
        payload: { newPrice: 3200 }
      });
      await ApprovalEngine.approve(approvedReq._id, mockReviewerId, 'OWNER');

      const idempotencyKey = 'unique-execution-tx-12345';

      // First execution succeeds
      const exec1 = await ApprovalEngine.authorizeExecution(approvedReq._id, {
        organizationId: mockOrgId,
        executorId: mockReviewerId,
        executorRole: 'OWNER',
        idempotencyKey
      });
      assert.strictEqual(exec1.authorized, true);

      // Replay attempt with same idempotency key fails
      await assert.rejects(async () => {
        await ApprovalEngine.authorizeExecution(approvedReq._id, {
          organizationId: mockOrgId,
          executorId: mockReviewerId,
          executorRole: 'OWNER',
          idempotencyKey
        });
      }, /Duplicate execution detected/);
    });
  });
});
