import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { 
  connectDatabase, 
  disconnectDatabase, 
  UserModel, 
  OrganizationModel, 
  MembershipModel, 
  ApprovalRequestModel,
  AuditLogModel 
} from '@elvora/database';
import { MembershipRole, MembershipStatus, UserStatus, RiskLevel, ApprovalStatus, ActorType, AuditResult } from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import jwt from 'jsonwebtoken';
import { config } from '../apps/api/dist/config/env.js';

describe('Approval & Audit Center: Module Verification & Security Boundaries Suite', () => {
  let mongod: MongoMemoryServer;
  let app: any;
  let server: any;
  let baseUrl: string;

  // Test Entities
  let ownerUser: any;
  let operatorUser: any;
  let viewerUser: any;
  let orgA: any;
  let orgB: any;

  let ownerToken: string;
  let operatorToken: string;
  let viewerToken: string;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());

    app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}/api/v1`;
        resolve();
      });
    });

    // Create Owner
    ownerUser = new UserModel({
      email: 'owner@approval.local',
      passwordHash: 'dummy-hash',
      name: 'Owner Approval',
      status: UserStatus.ACTIVE
    });
    await ownerUser.save();

    // Create Operator
    operatorUser = new UserModel({
      email: 'operator@approval.local',
      passwordHash: 'dummy-hash',
      name: 'Operator Approval',
      status: UserStatus.ACTIVE
    });
    await operatorUser.save();

    // Create Viewer
    viewerUser = new UserModel({
      email: 'viewer@approval.local',
      passwordHash: 'dummy-hash',
      name: 'Viewer Approval',
      status: UserStatus.ACTIVE
    });
    await viewerUser.save();

    // Create Org A
    orgA = new OrganizationModel({
      name: 'Org Approval A',
      slug: 'org-approval-a',
      ownerId: ownerUser._id
    });
    await orgA.save();

    // Memberships for Org A
    await new MembershipModel({
      organizationId: orgA._id,
      userId: ownerUser._id,
      role: MembershipRole.OWNER,
      permissions: ['*'],
      status: MembershipStatus.ACTIVE
    }).save();

    await new MembershipModel({
      organizationId: orgA._id,
      userId: operatorUser._id,
      role: MembershipRole.OPERATOR,
      permissions: ['create:approval'],
      status: MembershipStatus.ACTIVE
    }).save();

    await new MembershipModel({
      organizationId: orgA._id,
      userId: viewerUser._id,
      role: MembershipRole.VIEWER,
      permissions: ['read:approvals'],
      status: MembershipStatus.ACTIVE
    }).save();

    // Org B
    orgB = new OrganizationModel({
      name: 'Org Approval B',
      slug: 'org-approval-b',
      ownerId: ownerUser._id
    });
    await orgB.save();

    await new MembershipModel({
      organizationId: orgB._id,
      userId: ownerUser._id,
      role: MembershipRole.OWNER,
      permissions: ['*'],
      status: MembershipStatus.ACTIVE
    }).save();

    ownerToken = jwt.sign({ userId: ownerUser._id.toString() }, config.sessionSecret);
    operatorToken = jwt.sign({ userId: operatorUser._id.toString() }, config.sessionSecret);
    viewerToken = jwt.sign({ userId: viewerUser._id.toString() }, config.sessionSecret);
  });

  after(async () => {
    if (server) server.close();
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  let createdRequestId: string;

  it('Part A: Operator can create an approval request with risk level and cryptographic payload hash', async () => {
    const res = await fetch(`${baseUrl}/approvals`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${operatorToken}`,
        'x-organization-id': orgA._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        actionType: 'PUBLISH_PRODUCT_BATCH',
        resourceType: 'ProductBatch',
        resourceId: 'batch-001',
        payload: { productIds: ['prod-1', 'prod-2'], priceIncreasePct: 15 },
        riskLevel: 'HIGH'
      })
    });

    assert.strictEqual(res.status, 201);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.actionType, 'PUBLISH_PRODUCT_BATCH');
    assert.strictEqual(json.data.riskLevel, 'HIGH');
    assert.strictEqual(json.data.status, 'PENDING');
    assert.ok(json.data.payloadHash);

    createdRequestId = json.data._id || json.data.id;

    // Verify audit log generated for request creation
    const audit = await AuditLogModel.findOne({
      action: 'APPROVAL_REQUEST_CREATE',
      resourceId: createdRequestId
    });
    assert.ok(audit);
  });

  it('Part A: GET /approvals returns requests with pending count, search and filters', async () => {
    const res = await fetch(`${baseUrl}/approvals?status=PENDING&riskLevel=HIGH`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });

    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.data.length, 1);
    assert.strictEqual(json.meta.pendingCount, 1);
    assert.strictEqual(json.data[0].actionType, 'PUBLISH_PRODUCT_BATCH');
  });

  it('Part C: Unauthorized Reviewer (Viewer) is strictly blocked from approving or rejecting', async () => {
    const res = await fetch(`${baseUrl}/approvals/${createdRequestId}/approve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });

    assert.strictEqual(res.status, 403);
    const json = await res.json();
    assert.strictEqual(json.error.code, 'FORBIDDEN');
  });

  it('Part C: Cross-Organization Isolation: Tenant B cannot view or approve Tenant A request', async () => {
    // Org B attempt to view
    const resView = await fetch(`${baseUrl}/approvals/${createdRequestId}`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgB._id.toString()
      }
    });
    assert.strictEqual(resView.status, 404);

    // Org B attempt to approve
    const resApprove = await fetch(`${baseUrl}/approvals/${createdRequestId}/approve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgB._id.toString()
      }
    });
    assert.strictEqual(resApprove.status, 404); // Request does not belong to Org B
  });

  it('Part A: Owner/Admin can approve request and records reviewer metadata', async () => {
    const res = await fetch(`${baseUrl}/approvals/${createdRequestId}/approve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });

    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.data.status, 'APPROVED');
    assert.strictEqual(json.data.reviewedBy.toString(), ownerUser._id.toString());
    assert.ok(json.data.reviewedAt);

    // Verify audit log for approval
    const audit = await AuditLogModel.findOne({
      action: 'APPROVAL_REQUEST_APPROVE',
      resourceId: createdRequestId
    });
    assert.ok(audit);
  });

  it('Part A: Duplicate Approval Attempt is strictly blocked', async () => {
    const res = await fetch(`${baseUrl}/approvals/${createdRequestId}/approve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });

    assert.strictEqual(res.status, 400);
    const json = await res.json();
    assert.strictEqual(json.error.code, 'APPROVAL_FAILED');
  });

  it('Part B: Audit Center: GET /activity lists append-only logs with search, actor & result filters', async () => {
    const res = await fetch(`${baseUrl}/activity?actorType=USER&result=SUCCESS`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });

    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.ok(json.data.length >= 1);
    assert.ok(json.meta.total >= 1);
    assert.strictEqual(json.data[0].result, 'SUCCESS');
  });

  it('Part B: Audit Center: Single log retrieval GET /activity/:id returns forensic metadata', async () => {
    const latestAudit = await AuditLogModel.findOne({ organizationId: orgA._id });
    assert.ok(latestAudit);

    const res = await fetch(`${baseUrl}/activity/${latestAudit._id}`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });

    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.data._id.toString(), latestAudit._id.toString());
  });

  it('Part B: Immutability Guarantee: Audit log entries cannot be modified or deleted via ordinary API routes', async () => {
    const latestAudit = await AuditLogModel.findOne({ organizationId: orgA._id });
    assert.ok(latestAudit);

    // Verify no PUT/PATCH/DELETE endpoints exist on /activity
    const resPatch = await fetch(`${baseUrl}/activity/${latestAudit._id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(resPatch.status, 404);

    const resDelete = await fetch(`${baseUrl}/activity/${latestAudit._id}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(resDelete.status, 404);
  });
});
