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
  ScoringConfigurationModel,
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

describe('Phase 2.3.1: Scoring Engine Independent Audit & Hardening Suite', () => {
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
  let storeB: any;

  let ownerToken: string;
  let viewerToken: string;
  let tenantBToken: string;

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

    // 1. Users
    ownerUser = await UserModel.create({
      email: 'owner@audit.local',
      passwordHash: 'dummy-hash',
      name: 'Owner Audit',
      status: UserStatus.ACTIVE
    });

    viewerUser = await UserModel.create({
      email: 'viewer@audit.local',
      passwordHash: 'dummy-hash',
      name: 'Viewer Audit',
      status: UserStatus.ACTIVE
    });

    tenantBUser = await UserModel.create({
      email: 'tenantb@audit.local',
      passwordHash: 'dummy-hash',
      name: 'Tenant B User',
      status: UserStatus.ACTIVE
    });

    // 2. Organizations
    orgA = await OrganizationModel.create({
      name: 'Org A Hardening',
      slug: 'org-a-hardening',
      ownerId: ownerUser._id
    });

    orgB = await OrganizationModel.create({
      name: 'Org B Hardening',
      slug: 'org-b-hardening',
      ownerId: tenantBUser._id
    });

    // 3. Memberships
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

    // 4. Stores
    storeA = await StoreModel.create({
      organizationId: orgA._id,
      name: 'Store A US',
      slug: 'store-a-us',
      market: { countryCode: 'US', currency: 'USD' }
    });

    storeB = await StoreModel.create({
      organizationId: orgB._id,
      name: 'Store B US',
      slug: 'store-b-us',
      market: { countryCode: 'US', currency: 'USD' }
    });

    // 5. Auth Tokens
    ownerToken = jwt.sign({ userId: ownerUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
    viewerToken = jwt.sign({ userId: viewerUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
    tenantBToken = jwt.sign({ userId: tenantBUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
  });

  after(async () => {
    if (server) server.close();
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  // ==========================================================================
  // SECTION 1: MATHEMATICAL & THRESHOLD BOUNDARY TESTS
  // ==========================================================================
  describe('Section 1: Mathematical Boundary & Priority Tests', () => {
    it('1.1: Boundary 0% Evidence Coverage => available score 0, category INCOMPLETE', () => {
      const res = calculateProductScore({});
      assert.strictEqual(res.evidenceCoverage, 0);
      assert.strictEqual(res.score, 0);
      assert.strictEqual(res.decisionCategory, ScoreDecisionCategory.INCOMPLETE);
      assert.strictEqual(res.missingInformation.length, 7);
    });

    it('1.2: Boundary 59% Evidence Coverage (< 60% threshold) => INCOMPLETE takes absolute priority even with 100 factor score', () => {
      // Configure weights to produce exactly 59% coverage
      // grossMargin: 25, deliveryTime: 15, marketDemand: 19 = 59%
      const customConfig = {
        ...DEFAULT_SCORING_CONFIG,
        weights: {
          grossMargin: 25,
          supplierReliability: 11,
          deliveryTime: 15,
          stockAvailability: 10,
          productDifferentiation: 10,
          marketDemand: 19,
          competition: 10
        }
      };

      const res = calculateProductScore({
        marginPercentage: 70, // 100 points
        deliveryMaxDays: 2,   // 100 points
        marketDemand: { score: 100, evidence: 'Verified viral demand' } // 100 points
      }, customConfig);

      assert.strictEqual(res.evidenceCoverage, 59);
      assert.strictEqual(res.score, 100); // 100 on verified factors
      // Crucial: Must be marked INCOMPLETE despite a perfect 100 score on available data
      assert.strictEqual(res.decisionCategory, ScoreDecisionCategory.INCOMPLETE);
    });

    it('1.3: Boundary 60% Evidence Coverage (Exact Threshold) => allows recommendation category', () => {
      // grossMargin: 25, deliveryTime: 15, supplierReliability: 15, stockAvailability: 5 (wt sum: 60)
      const customConfig = {
        ...DEFAULT_SCORING_CONFIG,
        weights: {
          grossMargin: 25,
          supplierReliability: 15,
          deliveryTime: 15,
          stockAvailability: 5,
          productDifferentiation: 15,
          marketDemand: 15,
          competition: 10
        }
      };

      const res = calculateProductScore({
        marginPercentage: 70, // score 100 (wt: 25)
        supplierVerificationStatus: 'VERIFIED',
        hasDirectContact: true, // score 100 (wt: 15)
        deliveryMaxDays: 2,   // score 100 (wt: 15)
        stockQuantity: 500    // score 100 (wt: 5)
      }, customConfig);

      assert.strictEqual(res.evidenceCoverage, 60);
      assert.strictEqual(res.score, 100);
      assert.strictEqual(res.decisionCategory, ScoreDecisionCategory.STRONG_CANDIDATE);
    });

    it('1.4: Boundary 65% Score Threshold => exact boundary transitions from WEAK_CANDIDATE to REVIEW_REQUIRED', () => {
      // Test at 64 score (below 65) vs 65 score (at 65)
      // Custom config with 100% coverage
      const customConfig = {
        ...DEFAULT_SCORING_CONFIG,
        thresholds: {
          strongCandidateMin: 80,
          reviewRequiredMin: 65,
          minEvidenceCoverageForRecommendation: 50
        }
      };

      // Construct factors to yield score = 64
      const res64 = calculateProductScore({
        marginPercentage: 35, // 70 (wt 25) => 17.5
        supplierVerificationStatus: 'PENDING_VERIFICATION', // 60 (wt 15) => 9.0
        deliveryMaxDays: 12, // 65 (wt 15) => 9.75
        stockQuantity: 150, // 80 (wt 10) => 8.0
        productDifferentiation: { score: 60, evidence: 'Moderate' }, // 60 (wt 10) => 6.0
        marketDemand: { score: 60, evidence: 'Steady' }, // 60 (wt 15) => 9.0
        competition: { score: 50, evidence: '50% sat' } // 50 (wt 10) => 5.0
        // Total = 17.5 + 9.0 + 9.75 + 8.0 + 6.0 + 9.0 + 5.0 = 64.25 => round(64)
      }, customConfig);

      assert.strictEqual(res64.score, 64);
      assert.strictEqual(res64.decisionCategory, ScoreDecisionCategory.WEAK_CANDIDATE);

      // Adjust differentiation by +10 to cross into 65
      const res65 = calculateProductScore({
        marginPercentage: 35,
        supplierVerificationStatus: 'PENDING_VERIFICATION',
        deliveryMaxDays: 12,
        stockQuantity: 150,
        productDifferentiation: { score: 70, evidence: 'Good' }, // +1.0 weighted
        marketDemand: { score: 60, evidence: 'Steady' },
        competition: { score: 50, evidence: '50% sat' }
      }, customConfig);

      assert.strictEqual(res65.score, 65);
      assert.strictEqual(res65.decisionCategory, ScoreDecisionCategory.REVIEW_REQUIRED);
    });

    it('1.5: Boundary 79% vs 80% Threshold => exact transition from REVIEW_REQUIRED to STRONG_CANDIDATE', () => {
      const customConfig = {
        ...DEFAULT_SCORING_CONFIG,
        thresholds: {
          strongCandidateMin: 80,
          reviewRequiredMin: 65,
          minEvidenceCoverageForRecommendation: 60
        }
      };

      // 79 score
      const res79 = calculateProductScore({
        marginPercentage: 50, // 85 (wt 25) => 21.25
        supplierVerificationStatus: 'VERIFIED',
        hasDirectContact: false, // 90 (wt 15) => 13.5
        deliveryMaxDays: 7, // 85 (wt 15) => 12.75
        stockQuantity: 150, // 80 (wt 10) => 8.0
        productDifferentiation: { score: 70, evidence: 'Solid' }, // 70 (wt 10) => 7.0
        marketDemand: { score: 70, evidence: 'Verified' }, // 70 (wt 15) => 10.5
        competition: { score: 40, evidence: '40% sat => 60' } // 60 (wt 10) => 6.0
        // Total = 21.25 + 13.5 + 12.75 + 8.0 + 7.0 + 10.5 + 6.0 = 79.0 => 79
      }, customConfig);

      assert.strictEqual(res79.score, 79);
      assert.strictEqual(res79.decisionCategory, ScoreDecisionCategory.REVIEW_REQUIRED);

      // 80 score (increase competition inverted score by +10 => +1.0 weighted)
      const res80 = calculateProductScore({
        marginPercentage: 50,
        supplierVerificationStatus: 'VERIFIED',
        hasDirectContact: false,
        deliveryMaxDays: 7,
        stockQuantity: 150,
        productDifferentiation: { score: 70, evidence: 'Solid' },
        marketDemand: { score: 70, evidence: 'Verified' },
        competition: { score: 30, evidence: '30% sat => 70' } // 70 (wt 10) => 7.0
        // Total = 79.0 + 1.0 = 80.0 => 80
      }, customConfig);

      assert.strictEqual(res80.score, 80);
      assert.strictEqual(res80.decisionCategory, ScoreDecisionCategory.STRONG_CANDIDATE);
    });

    it('1.6: Boundary 100% Evidence Coverage & Perfect Score', () => {
      const res100 = calculateProductScore({
        marginPercentage: 80, // 100 (wt 25)
        supplierVerificationStatus: 'VERIFIED',
        hasDirectContact: true, // 100 (wt 15)
        deliveryMaxDays: 2,   // 100 (wt 15)
        stockQuantity: 1000,  // 100 (wt 10)
        productDifferentiation: { score: 100, evidence: 'Exclusive utility patent' }, // 100 (wt 10)
        marketDemand: { score: 100, evidence: 'Explosive viral conversion' }, // 100 (wt 15)
        competition: { score: 0, evidence: 'Zero direct market competitors' } // 100 (wt 10)
      });

      assert.strictEqual(res100.evidenceCoverage, 100);
      assert.strictEqual(res100.score, 100);
      assert.strictEqual(res100.decisionCategory, ScoreDecisionCategory.STRONG_CANDIDATE);
      assert.strictEqual(res100.missingInformation.length, 0);
    });
  });

  // ==========================================================================
  // SECTION 2: DATA INTEGRITY & EVIDENCE CAVEATS
  // ==========================================================================
  describe('Section 2: Data Quality, Staleness & Zero Stock Verification', () => {
    it('2.1: Verified Zero Stock is penalized as score 0 (NOT treated as null/unknown)', () => {
      const res = calculateProductScore({
        marginPercentage: 50,
        stockQuantity: 0, // Known 0 stock!
        stockVerifiedAt: new Date()
      });

      assert.strictEqual(res.factorScores.stockAvailability, 0);
      assert.strictEqual(res.factorDetails.stockAvailability.isKnown, true);
      assert(!res.missingInformation.includes('stockAvailability'));
      assert(res.factorDetails.stockAvailability.evidence.includes('Verified stock: 0 units'));
    });

    it('2.2: Unknown Stock remains null and is recorded in missingInformation', () => {
      const res = calculateProductScore({
        marginPercentage: 50,
        stockQuantity: null // Explicitly unknown
      });

      assert.strictEqual(res.factorScores.stockAvailability, null);
      assert.strictEqual(res.factorDetails.stockAvailability.isKnown, false);
      assert(res.missingInformation.includes('stockAvailability'));
      assert(res.factorDetails.stockAvailability.evidence.includes('UNKNOWN'));
    });

    it('2.3: Configurable Staleness Threshold: Stock verified 15 days ago is fresh with 30-day threshold, but stale with 10-day threshold', () => {
      const date15DaysAgo = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);

      // Default (30 days threshold) => Fresh
      const resDefault = calculateProductScore({
        marginPercentage: 50,
        stockQuantity: 500, // 100 points
        stockVerifiedAt: date15DaysAgo
      });
      assert.strictEqual(resDefault.factorScores.stockAvailability, 100);
      assert.strictEqual(resDefault.factorDetails.stockAvailability.freshness?.isStale, false);

      // Strict (10 days threshold) => Stale (-30% deduction)
      const strictConfig = {
        ...DEFAULT_SCORING_CONFIG,
        stockStalenessDaysThreshold: 10
      };
      const resStrict = calculateProductScore({
        marginPercentage: 50,
        stockQuantity: 500, // 100 * 0.70 = 70 points
        stockVerifiedAt: date15DaysAgo
      }, strictConfig);
      assert.strictEqual(resStrict.factorScores.stockAvailability, 70);
      assert.strictEqual(resStrict.factorDetails.stockAvailability.freshness?.isStale, true);
      assert(resStrict.factorDetails.stockAvailability.evidence.includes('STALE'));
    });
  });

  // ==========================================================================
  // SECTION 3: MULTI-TENANT & PERSISTENCE SECURITY AUDIT
  // ==========================================================================
  describe('Section 3: Security & Tenancy Audit', () => {
    let researchA: any;
    let researchB: any;
    let supplierA: any;
    let supplierProductA: any;

    before(async () => {
      researchA = await ProductResearchModel.create({
        organizationId: orgA._id,
        storeId: storeA._id,
        title: 'Audited Wireless Earbuds',
        category: 'Audio',
        createdBy: ownerUser._id
      });

      researchB = await ProductResearchModel.create({
        organizationId: orgB._id,
        storeId: storeB._id,
        title: 'Tenant B Secret Product',
        category: 'Audio',
        createdBy: tenantBUser._id
      });

      supplierA = await SupplierModel.create({
        organizationId: orgA._id,
        name: 'Acoustic Labs Ltd',
        country: 'US',
        verificationStatus: SupplierVerificationStatus.VERIFIED
      });

      supplierProductA = await SupplierProductModel.create({
        organizationId: orgA._id,
        storeId: storeA._id,
        supplierId: supplierA._id,
        researchId: researchA._id,
        productCost: 20,
        shippingCost: 5,
        currency: 'USD',
        stockQuantity: 100,
        stockVerifiedAt: new Date()
      });

      await ProductCostAnalysisModel.create({
        organizationId: orgA._id,
        storeId: storeA._id,
        researchId: researchA._id,
        sellingPrice: 50,
        productCost: 20,
        shippingCost: 5,
        totalLandedCost: 25,
        grossProfit: 25,
        grossMarginPercentage: 50,
        currency: 'USD'
      });
    });

    it('3.1: Tenant Isolation: Tenant B cannot score or view Tenant A product research', async () => {
      // Score attempt by Tenant B on Tenant A research
      const res = await fetch(`${baseUrl}/research/${researchA._id}/score`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tenantBToken}`,
          'x-organization-id': orgB._id.toString()
        },
        body: JSON.stringify({
          marketDemand: { score: 80, evidence: 'Tenant B intruder test' }
        })
      });
      assert.strictEqual(res.status, 404);
    });

    it('3.2: Cross-Store Isolation: Rejects referencing supplier product from a different organization', async () => {
      // Create supplier product in Org B
      const supplierProductB = await SupplierProductModel.create({
        organizationId: orgB._id,
        storeId: storeB._id,
        supplierId: supplierA._id,
        researchId: researchB._id,
        productCost: 10,
        shippingCost: 5,
        currency: 'USD'
      });

      // Org A attempts to score using Org B's supplierProduct
      const res = await fetch(`${baseUrl}/research/${researchA._id}/score`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
          'x-organization-id': orgA._id.toString()
        },
        body: JSON.stringify({
          supplierProductId: supplierProductB._id.toString() // Belongs to Org B!
        })
      });
      assert.strictEqual(res.status, 404);
      const body = await res.json();
      assert.strictEqual(body.error.code, 'NOT_FOUND');
    });

    it('3.3: Persistent Scoring Configuration: Configuration changes survive in database collection', async () => {
      // Update Org A configuration
      const updateRes = await fetch(`${baseUrl}/scoring-config`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
          'x-organization-id': orgA._id.toString()
        },
        body: JSON.stringify({
          weights: {
            grossMargin: 35,
            supplierReliability: 15,
            deliveryTime: 10,
            stockAvailability: 10,
            productDifferentiation: 10,
            marketDemand: 10,
            competition: 10
          },
          stockStalenessDaysThreshold: 20
        })
      });
      assert.strictEqual(updateRes.status, 200);

      // Verify stored in Mongo ScoringConfigurationModel
      const stored = await ScoringConfigurationModel.findOne({
        organizationId: orgA._id
      }).sort({ createdAt: -1 });

      assert(stored);
      assert.strictEqual(stored.weights.grossMargin, 35);
      assert.strictEqual(stored.stockStalenessDaysThreshold, 20);

      // Verify Org B still receives DEFAULT_SCORING_CONFIG (Complete Tenant Config Isolation)
      const orgBConfigRes = await fetch(`${baseUrl}/scoring-config`, {
        headers: {
          Authorization: `Bearer ${tenantBToken}`,
          'x-organization-id': orgB._id.toString()
        }
      });
      const orgBBody = await orgBConfigRes.json();
      assert.strictEqual(orgBBody.data.weights.grossMargin, 25); // Default intact!
    });

    it('3.4: Historical Scores Immutability: New evaluations append history without mutating prior scores', async () => {
      // First score evaluation
      await fetch(`${baseUrl}/research/${researchA._id}/score`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
          'x-organization-id': orgA._id.toString()
        },
        body: JSON.stringify({
          supplierProductId: supplierProductA._id.toString(),
          marketDemand: { score: 60, evidence: 'V1 benchmark' }
        })
      });

      // Second score evaluation with updated demand
      await fetch(`${baseUrl}/research/${researchA._id}/score`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
          'x-organization-id': orgA._id.toString()
        },
        body: JSON.stringify({
          supplierProductId: supplierProductA._id.toString(),
          marketDemand: { score: 95, evidence: 'V2 upgraded viral study' }
        })
      });

      // Fetch history
      const historyRes = await fetch(`${baseUrl}/research/${researchA._id}/score`, {
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          'x-organization-id': orgA._id.toString()
        }
      });
      const historyBody = await historyRes.json();
      assert.strictEqual(historyBody.data.history.length >= 2, true);
      assert.strictEqual(historyBody.data.latest.factorScores.marketDemand, 95);
      // Verify historical record preserved with original score
      const older = historyBody.data.history.find((s: any) => s.factorScores.marketDemand === 60);
      assert(older);
    });

    it('3.5: RBAC Guard: Viewer is blocked from updating configuration with 403', async () => {
      const res = await fetch(`${baseUrl}/scoring-config`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${viewerToken}`,
          'x-organization-id': orgA._id.toString()
        },
        body: JSON.stringify({
          weights: {
            grossMargin: 35,
            supplierReliability: 15,
            deliveryTime: 10,
            stockAvailability: 10,
            productDifferentiation: 10,
            marketDemand: 10,
            competition: 10
          }
        })
      });
      assert.strictEqual(res.status, 403);
    });
  });
});
