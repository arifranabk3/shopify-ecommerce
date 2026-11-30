import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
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
  ProductCostAnalysisModel,
  ProductScoreModel,
  AuditLogModel
} from '@elvora/database';
import { 
  MembershipRole, 
  MembershipStatus, 
  UserStatus, 
  SupplierVerificationStatus,
  ScoreDecisionCategory,
  calculateProductScore,
  validateScoringWeights,
  DEFAULT_SCORING_CONFIG
} from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import jwt from 'jsonwebtoken';
import { config } from '../apps/api/dist/config/env.js';

describe('Phase 2.3: Configurable Product Intelligence Scoring Engine Suite', () => {
  let mongod: MongoMemoryServer;
  let app: any;
  let server: any;
  let baseUrl: string;

  // Test Entities
  let ownerUser: any;
  let viewerUser: any;
  let tenantBUser: any;
  let orgA: any;
  let orgB: any;
  let storeA: any;

  let ownerToken: string;
  let viewerToken: string;
  let tenantBToken: string;

  let testResearch: any;
  let testSupplier: any;
  let testSupplierProduct: any;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());

    app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}/api/product-intelligence`;
        resolve();
      });
    });

    // 1. Create Users
    ownerUser = await UserModel.create({
      email: 'owner@scoring.local',
      passwordHash: 'dummy-hash',
      name: 'Owner Scoring',
      status: UserStatus.ACTIVE
    });

    viewerUser = await UserModel.create({
      email: 'viewer@scoring.local',
      passwordHash: 'dummy-hash',
      name: 'Viewer Scoring',
      status: UserStatus.ACTIVE
    });

    tenantBUser = await UserModel.create({
      email: 'tenantb@scoring.local',
      passwordHash: 'dummy-hash',
      name: 'Tenant B User',
      status: UserStatus.ACTIVE
    });

    // 2. Create Organizations
    orgA = await OrganizationModel.create({
      name: 'Alpha Scoring Org',
      slug: 'alpha-scoring',
      ownerId: ownerUser._id
    });

    orgB = await OrganizationModel.create({
      name: 'Beta Scoring Org',
      slug: 'beta-scoring',
      ownerId: tenantBUser._id
    });

    // 3. Create Memberships
    await MembershipModel.create({
      organizationId: orgA._id,
      userId: ownerUser._id,
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE
    });

    await MembershipModel.create({
      organizationId: orgA._id,
      userId: viewerUser._id,
      role: MembershipRole.VIEWER,
      status: MembershipStatus.ACTIVE
    });

    await MembershipModel.create({
      organizationId: orgB._id,
      userId: tenantBUser._id,
      role: MembershipRole.OWNER,
      status: MembershipStatus.ACTIVE
    });

    // 4. Create Store
    storeA = await StoreModel.create({
      organizationId: orgA._id,
      name: 'Alpha US Store',
      slug: 'alpha-us-scoring',
      market: { countryCode: 'US', currency: 'USD' }
    });

    // 5. Auth Tokens
    ownerToken = jwt.sign({ userId: ownerUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
    viewerToken = jwt.sign({ userId: viewerUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
    tenantBToken = jwt.sign({ userId: tenantBUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });

    // 6. Base Fixtures
    testResearch = await ProductResearchModel.create({
      organizationId: orgA._id,
      storeId: storeA._id,
      title: 'Precision Mechanical Keyboard',
      category: 'Electronics',
      createdBy: ownerUser._id
    });

    testSupplier = await SupplierModel.create({
      organizationId: orgA._id,
      name: 'Apex Keyboards Inc',
      country: 'US',
      verificationStatus: SupplierVerificationStatus.VERIFIED,
      contactInformation: {
        email: 'supply@apex.local',
        phone: '+1-555-0144'
      }
    });

    testSupplierProduct = await SupplierProductModel.create({
      organizationId: orgA._id,
      storeId: storeA._id,
      supplierId: testSupplier._id,
      researchId: testResearch._id,
      supplierSku: 'APX-KB-01',
      productCost: 40.00,
      currency: 'USD',
      shippingCost: 10.00,
      shippingCurrency: 'USD',
      stockQuantity: 250,
      stockVerifiedAt: new Date(), // Fresh
      deliveryEstimate: {
        minDays: 3,
        maxDays: 6,
        shippingMethod: 'Courier Air'
      }
    });

    // Add cost analysis: selling 100, cost 50 => margin 50%
    await ProductCostAnalysisModel.create({
      organizationId: orgA._id,
      storeId: storeA._id,
      researchId: testResearch._id,
      supplierProductId: testSupplierProduct._id,
      sellingPrice: 100.00,
      productCost: 40.00,
      shippingCost: 10.00,
      totalLandedCost: 50.00,
      grossProfit: 50.00,
      grossMarginPercentage: 50.00,
      currency: 'USD',
      calculatedAt: new Date()
    });
  });

  after(async () => {
    if (server) server.close();
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  // ==========================================================================
  // PART A: PURE SCORING CALCULATION UNIT TESTS
  // ==========================================================================
  it('1. Weight Validation: Throws error when scoring weights do not sum to 100', () => {
    assert.throws(() => {
      validateScoringWeights({
        grossMargin: 30,
        supplierReliability: 20,
        deliveryTime: 20,
        stockAvailability: 10,
        productDifferentiation: 10,
        marketDemand: 10,
        competition: 10 // Sum = 110
      });
    }, /must sum to exactly 100/);
  });

  it('2. Pure 7-Factor Scoring: Computes accurate weighted scores across all 7 verified factors', () => {
    const result = calculateProductScore({
      marginPercentage: 50.0, // Score: 85 (wt: 25) => 21.25
      supplierVerificationStatus: 'VERIFIED',
      hasDirectContact: true, // Score: 100 (wt: 15) => 15.00
      deliveryMaxDays: 6,     // Score: 85 (wt: 15) => 12.75
      stockQuantity: 250,     // Score: 80 (wt: 10) => 8.00
      stockVerifiedAt: new Date(),
      productDifferentiation: { score: 90, evidence: 'Patented magnetic switches' }, // Score: 90 (wt: 10) => 9.00
      marketDemand: { score: 80, evidence: 'Google Search volume index 80' },        // Score: 80 (wt: 15) => 12.00
      competition: { score: 30, evidence: 'Low saturation in gaming niche' }          // Score: 70 (wt: 10) => 7.00
    });

    // Sum of weighted = 21.25 + 15.00 + 12.75 + 8.00 + 9.00 + 12.00 + 7.00 = 85.00
    assert.strictEqual(result.evidenceCoverage, 100);
    assert.strictEqual(result.score, 85);
    assert.strictEqual(result.decisionCategory, ScoreDecisionCategory.STRONG_CANDIDATE);
    assert.strictEqual(result.missingInformation.length, 0);
  });

  it('3. Missing Evidence & INCOMPLETE Category: Marks product as INCOMPLETE when evidence coverage < threshold (60%)', () => {
    // Only gross margin and delivery known => coverage: 25 + 15 = 40% (< 60% min)
    const result = calculateProductScore({
      marginPercentage: 55.0,
      deliveryMaxDays: 5
    });

    assert.strictEqual(result.evidenceCoverage, 40);
    assert.strictEqual(result.decisionCategory, ScoreDecisionCategory.INCOMPLETE);
    assert.strictEqual(result.missingInformation.length, 5);
    assert(result.missingInformation.includes('supplierReliability'));
    assert(result.missingInformation.includes('stockAvailability'));
  });

  it('4. Stale Supplier Stock: Applies 30% staleness deduction when stock data is older than threshold', () => {
    const staleDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000); // 45 days ago
    const result = calculateProductScore({
      marginPercentage: 50.0,
      supplierVerificationStatus: 'VERIFIED',
      hasDirectContact: true,
      deliveryMaxDays: 5,
      stockQuantity: 600, // Normally 100 points, stale => 70 points
      stockVerifiedAt: staleDate,
      productDifferentiation: { score: 80, evidence: 'Custom tooling' },
      marketDemand: { score: 70, evidence: 'Stable interest' },
      competition: { score: 40, evidence: 'Moderate players' }
    });

    const stockFactor = result.factorDetails.stockAvailability;
    assert.strictEqual(stockFactor.score, 70); // 100 * 0.7 = 70
    assert.strictEqual(stockFactor.freshness?.isStale, true);
    assert(stockFactor.evidence.includes('STALE'));
  });

  // ==========================================================================
  // PART B: REST API ENDPOINTS & INTEGRATION TESTS
  // ==========================================================================
  it('5. GET /scoring-config: Retrieves active organization scoring configuration with default weights', async () => {
    const res = await fetch(`${baseUrl}/scoring-config`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.weights.grossMargin, 25);
    assert.strictEqual(body.data.weights.supplierReliability, 15);
    assert.strictEqual(body.data.thresholds.strongCandidateMin, 80);
  });

  it('6. PUT /scoring-config: Viewer is forbidden from updating scoring configuration with 403', async () => {
    const res = await fetch(`${baseUrl}/scoring-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${viewerToken}`,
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

  it('7. PUT /scoring-config: Rejects invalid weight distribution not summing to 100 with 400', async () => {
    const res = await fetch(`${baseUrl}/scoring-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        weights: {
          grossMargin: 50,
          supplierReliability: 50,
          deliveryTime: 15,
          stockAvailability: 10,
          productDifferentiation: 10,
          marketDemand: 10,
          competition: 10
        }
      })
    });
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
  });

  it('8. PUT /scoring-config: Owner updates scoring configuration and writes audit record', async () => {
    const res = await fetch(`${baseUrl}/scoring-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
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
        },
        thresholds: {
          strongCandidateMin: 80,
          reviewRequiredMin: 65,
          minEvidenceCoverageForRecommendation: 50
        }
      })
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.data.weights.grossMargin, 30);
    assert.strictEqual(body.data.thresholds.strongCandidateMin, 80);

    // Verify audit record created
    const log = await AuditLogModel.findOne({
      organizationId: orgA._id,
      action: 'SCORING_CONFIG_UPDATE'
    });
    assert(log);
  });

  it('9. POST /research/:id/score: Generates score using active organization configuration and recorded evidence', async () => {
    const res = await fetch(`${baseUrl}/research/${testResearch._id}/score`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        supplierProductId: testSupplierProduct._id.toString(),
        productDifferentiation: {
          score: 85,
          evidence: 'Anodized aluminum body with custom QMK firmware'
        },
        marketDemand: {
          score: 80,
          evidence: 'High search volume on targeted mechanical keyboard queries'
        },
        competition: {
          score: 40,
          evidence: 'Moderate competition with 4 direct boutique brands'
        }
      })
    });
    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.evidenceCoverage, 100);
    assert(body.data.score > 0);
    assert.strictEqual(body.data.decisionCategory, ScoreDecisionCategory.STRONG_CANDIDATE);
    assert.strictEqual(body.data.factorScores.stockAvailability, 80);
    assert.strictEqual(body.data.missingInformation.length, 0);
  });

  it('10. GET /research/:id/score/explain: Provides comprehensive factor breakdown, evidence and caveats', async () => {
    const res = await fetch(`${baseUrl}/research/${testResearch._id}/score/explain`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.evidenceCoverage, 100);
    assert(body.data.factorDetails.grossMargin);
    assert(body.data.factorDetails.stockAvailability);
    assert(body.data.explanation.disclaimer.includes('do not guarantee commercial success'));
  });

  it('11. Tenant Isolation: Tenant B cannot view or explain Tenant A product score with 404', async () => {
    const res = await fetch(`${baseUrl}/research/${testResearch._id}/score/explain`, {
      headers: {
        Authorization: `Bearer ${tenantBToken}`,
        'x-organization-id': orgB._id.toString()
      }
    });
    assert.strictEqual(res.status, 404);
  });
});
