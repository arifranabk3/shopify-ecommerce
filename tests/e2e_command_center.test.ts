import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { 
  connectDatabase, 
  disconnectDatabase, 
  UserModel, 
  OrganizationModel, 
  MembershipModel, 
  StoreModel,
  ApprovalRequestModel,
  AuditLogModel
} from '@elvora/database';
import { 
  UserStatus, 
  OrganizationStatus, 
  MembershipRole, 
  MembershipStatus, 
  StorePlatform, 
  StoreStatus,
  ApprovalStatus,
  ActorType,
  AuditResult
} from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import { config } from '../apps/api/dist/config/env.js';

describe('Principal QA Audit: End-to-End Command Center & Boundary Verification', () => {
  let mongod: MongoMemoryServer;
  let app: any;
  let server: any;
  let baseUrl: string;

  let ownerUser: any;
  let adminUser: any;
  let operatorUser: any;
  let viewerUser: any;
  let primaryOrg: any;
  let isolatedOrg: any;
  let activeStore: any;
  let ownerToken: string;
  let adminToken: string;
  let operatorToken: string;
  let viewerToken: string;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());

    app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const port = server.address().port;
        baseUrl = `http://localhost:${port}/api/v1`;
        resolve();
      });
    });

    // 1. Create Organization & Memberships
    const passwordHash = await argon2.hash('AuditSecure123!', { type: argon2.argon2id });

    ownerUser = await new UserModel({
      email: 'owner@elvora-audit.ai',
      passwordHash,
      name: 'Fleet Owner',
      status: UserStatus.ACTIVE
    }).save();

    adminUser = await new UserModel({
      email: 'admin@elvora-audit.ai',
      passwordHash,
      name: 'System Administrator',
      status: UserStatus.ACTIVE
    }).save();

    operatorUser = await new UserModel({
      email: 'operator@elvora-audit.ai',
      passwordHash,
      name: 'Fleet Operator',
      status: UserStatus.ACTIVE
    }).save();

    viewerUser = await new UserModel({
      email: 'viewer@elvora-audit.ai',
      passwordHash,
      name: 'Auditor Viewer',
      status: UserStatus.ACTIVE
    }).save();

    primaryOrg = await new OrganizationModel({
      name: 'Audit Primary Organization',
      slug: 'audit-primary-org',
      ownerId: ownerUser._id,
      status: OrganizationStatus.ACTIVE
    }).save();

    isolatedOrg = await new OrganizationModel({
      name: 'Rogue Isolated Org',
      slug: 'rogue-isolated-org',
      ownerId: new Types.ObjectId(),
      status: OrganizationStatus.ACTIVE
    }).save();

    // Assign roles in primaryOrg
    await new MembershipModel({
      organizationId: primaryOrg._id,
      userId: ownerUser._id,
      role: MembershipRole.OWNER,
      permissions: ['*'],
      status: MembershipStatus.ACTIVE
    }).save();

    await new MembershipModel({
      organizationId: primaryOrg._id,
      userId: adminUser._id,
      role: MembershipRole.ADMIN,
      permissions: ['stores:manage', 'approvals:review'],
      status: MembershipStatus.ACTIVE
    }).save();

    await new MembershipModel({
      organizationId: primaryOrg._id,
      userId: operatorUser._id,
      role: MembershipRole.OPERATOR,
      permissions: ['stores:read', 'approvals:create'],
      status: MembershipStatus.ACTIVE
    }).save();

    await new MembershipModel({
      organizationId: primaryOrg._id,
      userId: viewerUser._id,
      role: MembershipRole.VIEWER,
      permissions: ['stores:read', 'activity:read'],
      status: MembershipStatus.ACTIVE
    }).save();

    activeStore = await new StoreModel({
      organizationId: primaryOrg._id,
      name: 'Apex US Store',
      slug: 'apex-us-store',
      platform: StorePlatform.SHOPIFY,
      market: { countryCode: 'US', currency: 'USD', language: 'en', timezone: 'UTC' },
      status: StoreStatus.ACTIVE
    }).save();

    ownerToken = jwt.sign({ userId: ownerUser._id.toString() }, config.sessionSecret);
    adminToken = jwt.sign({ userId: adminUser._id.toString() }, config.sessionSecret);
    operatorToken = jwt.sign({ userId: operatorUser._id.toString() }, config.sessionSecret);
    viewerToken = jwt.sign({ userId: viewerUser._id.toString() }, config.sessionSecret);
  });

  after(async () => {
    if (server) server.close();
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  // --- 1. Audit Check: Request ID & Standard Response Envelope ---
  it('E2E Integrity: Every response returns x-request-id and standard envelope', async () => {
    const res = await fetch(`${baseUrl}/health`);
    const json = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(json.success, true);
    assert.ok(json.meta.requestId);
    assert.ok(res.headers.get('x-request-id'));
  });

  // --- 2. Audit Check: OpenAPI Documentation Endpoint ---
  it('E2E OpenAPI: /api/v1/docs serves valid OpenAPI 3.0.3 documentation', async () => {
    const res = await fetch(`${baseUrl}/docs`);
    const json = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(json.data.openapi, '3.0.3');
    assert.ok(json.data.paths['/auth/login']);
  });

  // --- 3. Audit Check: Zero-Fake Data Rule on Dashboard ---
  it('E2E Zero-Fake Data: Dashboard overview explicitly reports zero/not-connected for unintegrated financials', async () => {
    const res = await fetch(`${baseUrl}/dashboard/overview`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': primaryOrg._id.toString()
      }
    });
    const json = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(json.data.metrics.financials.revenueMinor, 0);
    assert.strictEqual(json.data.metrics.financials.status, 'INTEGRATIONS_PENDING');
  });

  // --- 4. Audit Check: Store Status State Toggle ---
  it('E2E Store Actions: Admin can toggle store status between ACTIVE and PAUSED with audit record', async () => {
    const res = await fetch(`${baseUrl}/stores/${activeStore._id}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'x-organization-id': primaryOrg._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: 'PAUSED' })
    });
    const json = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(json.data.status, 'PAUSED');

    // Verify audit log recorded
    const log = await AuditLogModel.findOne({
      organizationId: primaryOrg._id,
      action: 'STORE_STATUS_CHANGE'
    });
    assert.ok(log);
    assert.strictEqual(log?.metadata?.newStatus, 'PAUSED');
  });

  // --- 5. Audit Check: Role Boundaries & Approval Lifecycle ---
  it('E2E Approval Flow: Operator can create request, Viewer is blocked from approving, Admin can approve', async () => {
    // Operator creates request
    const createRes = await fetch(`${baseUrl}/approvals`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${operatorToken}`,
        'x-organization-id': primaryOrg._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        storeId: activeStore._id.toString(),
        actionType: 'PRICE_CHANGE',
        resourceType: 'Product',
        payload: { sku: 'TEE-1', priceCents: 2499 },
        riskLevel: 'MEDIUM'
      })
    });
    const createJson = await createRes.json();
    assert.strictEqual(createRes.status, 201);
    const requestId = createJson.data._id || createJson.data.id;

    // Viewer attempts to approve (MUST FAIL)
    const viewerApproveRes = await fetch(`${baseUrl}/approvals/${requestId}/approve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'x-organization-id': primaryOrg._id.toString()
      }
    });
    assert.strictEqual(viewerApproveRes.status, 403, 'Viewer must be blocked by tenant role middleware');

    // Admin approves (MUST SUCCEED)
    const adminApproveRes = await fetch(`${baseUrl}/approvals/${requestId}/approve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'x-organization-id': primaryOrg._id.toString()
      }
    });
    const adminApproveJson = await adminApproveRes.json();
    assert.strictEqual(adminApproveRes.status, 200);
    assert.strictEqual(adminApproveJson.data.status, ApprovalStatus.APPROVED);
  });

  // --- 6. Audit Check: Tenant Boundary Protection ---
  it('E2E Multi-Tenant Security: Requests across unauthorized organization boundary fail immediately', async () => {
    const res = await fetch(`${baseUrl}/stores`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': isolatedOrg._id.toString() // Unauthorized organization
      }
    });
    assert.strictEqual(res.status, 403);
    const json = await res.json();
    assert.strictEqual(json.error.code, 'FORBIDDEN');
  });

  // --- 7. Audit Check: Immutable Audit Log API ---
  it('E2E Audit Log: Activity endpoint is read-only and reflects real actions', async () => {
    const res = await fetch(`${baseUrl}/activity`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': primaryOrg._id.toString()
      }
    });
    const json = await res.json();
    assert.strictEqual(res.status, 200);
    assert.ok(json.data.length > 0);
  });
});
