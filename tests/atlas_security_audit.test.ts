import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import mongoose, { Types } from 'mongoose';
import { 
  connectDatabase, 
  disconnectDatabase, 
  UserModel, 
  OrganizationModel, 
  MembershipModel, 
  StoreModel,
  ProductResearchModel,
  SupplierModel,
  SupplierProductModel,
  ProductScoreModel,
  ScoringConfigurationModel
} from '@elvora/database';
import { 
  MembershipRole, 
  MembershipStatus, 
  UserStatus, 
  SupplierVerificationStatus,
  ScoreDecisionCategory 
} from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import { config } from '../apps/api/dist/config/env.js';
import jwt from 'jsonwebtoken';

describe('Phase 2.3.2: MongoDB Atlas Live Security & Tenant Isolation Audit Suite', () => {
  let app: any;
  let server: any;
  let baseUrl: string;

  // Dedicated Audit Test Entities (tagged with timestamp for clean teardown)
  const auditRunTag = `audit_${Date.now()}`;
  let ownerUser: any;
  let operatorUser: any;
  let tenantBUser: any;

  let orgA: any;
  let orgB: any;
  let storeA: any;
  let storeB: any;

  let ownerToken: string;
  let operatorToken: string;
  let tenantBToken: string;

  let researchA: any;
  let supplierA: any;
  let supplierProductA: any;
  let researchB: any;

  before(async () => {
    // 1. Connect to live configured MongoDB Atlas
    await connectDatabase(config.mongodbUri);

    app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}/api/v1`;
        resolve();
      });
    });

    // 2. Create Audit Users with distinct roles
    ownerUser = await UserModel.create({
      email: `${auditRunTag}_owner@audit.local`,
      passwordHash: 'dummy_hash_for_jwt_test',
      name: 'Audit Owner User',
      status: UserStatus.ACTIVE
    });

    operatorUser = await UserModel.create({
      email: `${auditRunTag}_operator@audit.local`,
      passwordHash: 'dummy_hash_for_jwt_test',
      name: 'Audit Operator User',
      status: UserStatus.ACTIVE
    });

    tenantBUser = await UserModel.create({
      email: `${auditRunTag}_tenantb@audit.local`,
      passwordHash: 'dummy_hash_for_jwt_test',
      name: 'Audit Tenant B Owner',
      status: UserStatus.ACTIVE
    });

    // 3. Create Multi-Tenant Organizations
    orgA = await OrganizationModel.create({
      name: `Org A (${auditRunTag})`,
      slug: `org-a-${auditRunTag}`,
      ownerId: ownerUser._id
    });

    orgB = await OrganizationModel.create({
      name: `Org B (${auditRunTag})`,
      slug: `org-b-${auditRunTag}`,
      ownerId: tenantBUser._id
    });

    // 4. Assign Memberships
    await MembershipModel.create({
      organizationId: orgA._id,
      userId: ownerUser._id,
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE
    });

    await MembershipModel.create({
      organizationId: orgA._id,
      userId: operatorUser._id,
      role: MembershipRole.OPERATOR,
      status: MembershipStatus.ACTIVE
    });

    await MembershipModel.create({
      organizationId: orgB._id,
      userId: tenantBUser._id,
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE
    });

    // 5. Create Stores
    storeA = await StoreModel.create({
      organizationId: orgA._id,
      name: `Store A (${auditRunTag})`,
      slug: `store-a-${auditRunTag}`,
      market: { countryCode: 'US', currency: 'USD' }
    });

    storeB = await StoreModel.create({
      organizationId: orgB._id,
      name: `Store B (${auditRunTag})`,
      slug: `store-b-${auditRunTag}`,
      market: { countryCode: 'DE', currency: 'EUR' }
    });

    // 6. Generate JWT Session Tokens
    ownerToken = jwt.sign({ userId: ownerUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
    operatorToken = jwt.sign({ userId: operatorUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
    tenantBToken = jwt.sign({ userId: tenantBUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });

    // 7. Seed Org A Test Research & Supplier
    researchA = await ProductResearchModel.create({
      organizationId: orgA._id,
      storeId: storeA._id,
      title: `Audited Sourcing Item (${auditRunTag})`,
      category: 'Electronics',
      createdBy: ownerUser._id
    });

    supplierA = await SupplierModel.create({
      organizationId: orgA._id,
      name: `Apex Supplier (${auditRunTag})`,
      country: 'US',
      verificationStatus: SupplierVerificationStatus.VERIFIED
    });

    supplierProductA = await SupplierProductModel.create({
      organizationId: orgA._id,
      storeId: storeA._id,
      supplierId: supplierA._id,
      researchId: researchA._id,
      productCost: 15.00,
      shippingCost: 5.00,
      currency: 'USD',
      stockQuantity: 200,
      stockVerifiedAt: new Date()
    });

    // Org B Research
    researchB = await ProductResearchModel.create({
      organizationId: orgB._id,
      storeId: storeB._id,
      title: `Tenant B Confidential Sourcing (${auditRunTag})`,
      category: 'Apparel',
      createdBy: tenantBUser._id
    });
  });

  after(async () => {
    // Controlled Teardown: Clean up ONLY the temporary audit records created during this run
    if (orgA && orgB) {
      await ProductResearchModel.deleteMany({ organizationId: { $in: [orgA._id, orgB._id] } });
      await SupplierProductModel.deleteMany({ organizationId: { $in: [orgA._id, orgB._id] } });
      await SupplierModel.deleteMany({ organizationId: { $in: [orgA._id, orgB._id] } });
      await ProductScoreModel.deleteMany({ organizationId: { $in: [orgA._id, orgB._id] } });
      await ScoringConfigurationModel.deleteMany({ organizationId: { $in: [orgA._id, orgB._id] } });
      await StoreModel.deleteMany({ organizationId: { $in: [orgA._id, orgB._id] } });
      await MembershipModel.deleteMany({ organizationId: { $in: [orgA._id, orgB._id] } });
      await OrganizationModel.deleteMany({ _id: { $in: [orgA._id, orgB._id] } });
      await UserModel.deleteMany({ _id: { $in: [ownerUser._id, operatorUser._id, tenantBUser._id] } });
    }

    if (server) server.close();
    await disconnectDatabase();
  });

  // ==========================================================================
  // 1. CONNECTIVITY, PING & CONTROLLED CRUD
  // ==========================================================================
  it('1.1: Database Ping & Health Check: API and Atlas ping return 200 and readyState 1', async () => {
    assert.strictEqual(mongoose.connection.readyState, 1);
    const adminPing = await mongoose.connection.db?.admin().ping();
    assert.strictEqual(adminPing?.ok, 1);

    const healthRes = await fetch(`${baseUrl}/health/ready`);
    assert.strictEqual(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as any;
    assert.strictEqual(healthBody.success, true);
    assert.strictEqual(healthBody.data.status, 'READY');
    assert.strictEqual(healthBody.data.database, 'CONNECTED');
  });

  it('1.2: Controlled Write/Read/Delete Test: Proves Atlas cluster persistence without polluting dataset', async () => {
    const probeColl = mongoose.connection.db?.collection('ephemeral_security_audit_probe');
    assert(probeColl);

    const probeId = new Types.ObjectId();
    const insertRes = await probeColl.insertOne({
      _id: probeId,
      auditMarker: 'PHASE_2_3_2_PROBE',
      timestamp: new Date()
    });
    assert.strictEqual(insertRes.acknowledged, true);

    const fetched = await probeColl.findOne({ _id: probeId });
    assert.strictEqual(fetched?.auditMarker, 'PHASE_2_3_2_PROBE');

    const deleteRes = await probeColl.deleteOne({ _id: probeId });
    assert.strictEqual(deleteRes.deletedCount, 1);

    const verifyGone = await probeColl.findOne({ _id: probeId });
    assert.strictEqual(verifyGone, null);
  });

  // ==========================================================================
  // 2. TENANT ISOLATION BOUNDARIES
  // ==========================================================================
  it('2.1: Cross-Organization Isolation: Tenant B cannot read Organization A research records (404)', async () => {
    const res = await fetch(`${baseUrl}/product-intelligence/research/${researchA._id}`, {
      headers: {
        Authorization: `Bearer ${tenantBToken}`,
        'x-organization-id': orgB._id.toString()
      }
    });
    assert.strictEqual(res.status, 404);
  });

  it('2.2: Cross-Organization Supplier Isolation: Tenant B cannot read Organization A suppliers (404)', async () => {
    const res = await fetch(`${baseUrl}/product-intelligence/suppliers/${supplierA._id}`, {
      headers: {
        Authorization: `Bearer ${tenantBToken}`,
        'x-organization-id': orgB._id.toString()
      }
    });
    assert.strictEqual(res.status, 404);
  });

  it('2.3: Cross-Tenant Supplier Reference Rejection: Scoring fails when referencing foreign supplierProduct', async () => {
    const res = await fetch(`${baseUrl}/product-intelligence/research/${researchB._id}/score`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tenantBToken}`,
        'x-organization-id': orgB._id.toString()
      },
      body: JSON.stringify({
        supplierProductId: supplierProductA._id.toString() // Belongs to Org A!
      })
    });
    assert.strictEqual(res.status, 404);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'NOT_FOUND');
  });

  it('2.4: Store-Level Scoped Query Isolation: Listing research filtered by Store B returns 0 records in Org A', async () => {
    const res = await fetch(`${baseUrl}/product-intelligence/research?storeId=${storeB._id}`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.data.length, 0); // Foreign store yields empty list under Org A
  });

  // ==========================================================================
  // 3. RBAC PRIVILEGE ESCALATION GUARDS
  // ==========================================================================
  it('3.1: RBAC Guard: Operator cannot perform Owner/Admin-only deletion of product research (403)', async () => {
    const res = await fetch(`${baseUrl}/product-intelligence/research/${researchA._id}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${operatorToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'FORBIDDEN');
  });

  it('3.2: RBAC Guard: Operator cannot modify scoring weights or configuration thresholds (403)', async () => {
    const res = await fetch(`${baseUrl}/product-intelligence/scoring-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${operatorToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        weights: {
          grossMargin: 30,
          supplierReliability: 15,
          deliveryTime: 15,
          stockAvailability: 10,
          productDifferentiation: 10,
          marketDemand: 10,
          competition: 10
        }
      })
    });
    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'FORBIDDEN');
  });

  it('3.3: Authorized Owner Operation: Owner updates scoring configuration and persists to Atlas', async () => {
    const res = await fetch(`${baseUrl}/product-intelligence/scoring-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        weights: {
          grossMargin: 25,
          supplierReliability: 15,
          deliveryTime: 15,
          stockAvailability: 10,
          productDifferentiation: 10,
          marketDemand: 15,
          competition: 10
        },
        stockStalenessDaysThreshold: 25
      })
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.stockStalenessDaysThreshold, 25);
  });
});
