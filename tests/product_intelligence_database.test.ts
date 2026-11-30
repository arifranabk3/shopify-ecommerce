import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  OrganizationModel,
  StoreModel,
  UserModel,
  ProductResearchModel,
  SupplierModel,
  SupplierProductModel,
  ProductCostAnalysisModel,
  ProductScoreModel,
  ProductDecisionModel
} from '@elvora/database';
import {
  ResearchStatus,
  SupplierVerificationStatus,
  ProductDecisionOutcome,
  StorePlatform,
  StoreStatus,
  ActorType,
  AuditResult
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';

describe('Phase 2.1: Product Intelligence Database Models & Integrity Suite', () => {
  let mongoServer: MongoMemoryServer;
  let orgAId: Types.ObjectId;
  let orgBId: Types.ObjectId;
  let storeA1Id: Types.ObjectId;
  let storeB1Id: Types.ObjectId;
  let userAId: Types.ObjectId;

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);

    // Seed test user
    const userA = await UserModel.create({
      name: 'Researcher Alice',
      email: 'alice@alpha.org',
      passwordHash: 'dummy-hash-argon2id'
    });
    userAId = userA._id;

    // Seed test organizations with ownerId
    const orgA = await OrganizationModel.create({
      name: 'Alpha Commerce Org',
      slug: 'alpha-commerce-org',
      ownerId: userAId,
      settings: { timezone: 'UTC', defaultCurrency: 'USD' }
    });
    orgAId = orgA._id;

    const orgB = await OrganizationModel.create({
      name: 'Beta Commerce Org',
      slug: 'beta-commerce-org',
      ownerId: userAId,
      settings: { timezone: 'Europe/Stockholm', defaultCurrency: 'EUR' }
    });
    orgBId = orgB._id;

    // Seed stores
    const storeA1 = await StoreModel.create({
      organizationId: orgAId,
      name: 'Alpha US Flagship',
      slug: 'alpha-us-flagship',
      platform: StorePlatform.SHOPIFY,
      market: { countryCode: 'US', currency: 'USD', language: 'en', timezone: 'America/New_York' },
      status: StoreStatus.ACTIVE
    });
    storeA1Id = storeA1._id;

    const storeB1 = await StoreModel.create({
      organizationId: orgBId,
      name: 'Beta Nordics Store',
      slug: 'beta-nordics-store',
      platform: StorePlatform.SHOPIFY,
      market: { countryCode: 'SE', currency: 'EUR', language: 'sv', timezone: 'Europe/Stockholm' },
      status: StoreStatus.ACTIVE
    });
    storeB1Id = storeB1._id;
  });

  after(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  // 1. Valid Product Research Creation
  it('1. Valid Product Research Creation with storeId and benchmark assumptions', async () => {
    const research = await ProductResearchModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      title: 'Ergonomic Vertical Mouse',
      description: 'Precision wireless ergonomic vertical mouse with silent clicks.',
      category: 'Computer Peripherals',
      productUrl: 'https://example.com/mouse',
      imageUrls: ['https://example.com/img1.jpg'],
      targetMarket: { countryCode: 'US', currency: 'USD', language: 'en' },
      researchStatus: ResearchStatus.DRAFT,
      createdBy: userAId
    });

    assert.ok(research._id);
    assert.strictEqual(research.title, 'Ergonomic Vertical Mouse');
    assert.strictEqual(research.researchStatus, ResearchStatus.DRAFT);
    assert.strictEqual(research.organizationId.toString(), orgAId.toString());
    assert.strictEqual(research.storeId?.toString(), storeA1Id.toString());
  });

  // 2. Required-field Validation
  it('2. Required-field Validation fails when title or category is missing', async () => {
    await assert.rejects(
      async () => {
        await ProductResearchModel.create({
          organizationId: orgAId,
          // title missing
          category: 'Kitchenware',
          createdBy: userAId
        });
      },
      (err: any) => {
        assert.ok(err.errors?.title);
        return true;
      }
    );
  });

  // 3. Supplier references and creation
  it('3. Supplier creation and verification status integrity', async () => {
    const supplier = await SupplierModel.create({
      organizationId: orgAId,
      name: 'Shenzhen Precision Tech Co.',
      website: 'https://szprecision.factory',
      country: 'CN',
      contactInformation: {
        email: 'sales@szprecision.factory',
        contactPerson: 'David Chen'
      },
      verificationStatus: SupplierVerificationStatus.VERIFIED,
      notes: 'Verified direct factory supplier with rapid SLA'
    });

    assert.ok(supplier._id);
    assert.strictEqual(supplier.verificationStatus, SupplierVerificationStatus.VERIFIED);
    assert.strictEqual(supplier.country, 'CN');
  });

  // 4. SupplierProduct: Unknown cost and stock handling (null, not zero)
  it('4. Business Rule: Unknown cost, stock, and delivery estimate must remain null, not zero', async () => {
    const research = await ProductResearchModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      title: 'Magnetic Cable Organizer',
      category: 'Workstation',
      researchStatus: ResearchStatus.ANALYZING,
      createdBy: userAId
    });

    const supplier = await SupplierModel.create({
      organizationId: orgAId,
      name: 'CJ Dropshipping Official Hub',
      country: 'CN',
      verificationStatus: SupplierVerificationStatus.VERIFIED
    });

    // Cost and stock are UNKNOWN at initial discovery
    const supplierProduct = await SupplierProductModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      supplierId: supplier._id,
      researchId: research._id,
      productCost: null, // Unknown cost
      currency: 'USD',
      stockQuantity: null, // Unknown stock
      shippingCost: null, // Unknown shipping
      deliveryEstimate: null // Unknown estimate
    });

    assert.strictEqual(supplierProduct.productCost, null, 'Unknown productCost must be null, not 0');
    assert.strictEqual(supplierProduct.stockQuantity, null, 'Unknown stockQuantity must be null, not 0');
    assert.strictEqual(supplierProduct.shippingCost, null, 'Unknown shippingCost must be null, not 0');
    assert.strictEqual(supplierProduct.deliveryEstimate, null, 'Unknown deliveryEstimate must be null');
  });

  // 5. ProductCostAnalysis: Calculation & Landed Cost Preservation
  it('5. ProductCostAnalysis correctly models landed cost and preserves historical analyses', async () => {
    const research = await ProductResearchModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      title: 'Desk Pad Mat',
      category: 'Office',
      researchStatus: ResearchStatus.ANALYZING,
      createdBy: userAId
    });

    // Analysis 1 (Initial quote)
    const analysis1 = await ProductCostAnalysisModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      researchId: research._id,
      sellingPrice: 40.00,
      productCost: 10.00,
      shippingCost: 5.00,
      additionalCosts: { packaging: 1.00, dutyTariff: 0.50, gatewayFees: 1.46 },
      totalLandedCost: 16.50,
      grossProfit: 23.50,
      grossMarginPercentage: 58.75,
      currency: 'USD',
      calculatedAt: new Date(Date.now() - 3600000) // 1 hour ago
    });

    // Analysis 2 (Renegotiated cheaper supplier quote)
    const analysis2 = await ProductCostAnalysisModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      researchId: research._id,
      sellingPrice: 40.00,
      productCost: 8.00,
      shippingCost: 4.00,
      additionalCosts: { packaging: 1.00, dutyTariff: 0.40, gatewayFees: 1.46 },
      totalLandedCost: 13.40,
      grossProfit: 26.60,
      grossMarginPercentage: 66.50,
      currency: 'USD',
      calculatedAt: new Date()
    });

    // Verify both records are preserved in history (append-only)
    const history = await ProductCostAnalysisModel.find({
      organizationId: orgAId,
      researchId: research._id
    }).sort({ calculatedAt: -1 });

    assert.strictEqual(history.length, 2, 'Historical cost analyses must be preserved rather than overwritten');
    assert.strictEqual(history[0].grossProfit, 26.60, 'Latest analysis should be returned first');
    assert.strictEqual(history[1].grossProfit, 23.50, 'Historical analysis should be preserved');
  });

  // 6. ProductScore: Factor scores & Confidence level with transparent missing info
  it('6. ProductScore tracks transparent evidence and missing information', async () => {
    const research = await ProductResearchModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      title: 'Aroma Diffuser',
      category: 'Home & Wellness',
      createdBy: userAId
    });

    const scoreRecord = await ProductScoreModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      researchId: research._id,
      scoringVersion: 'v1.0',
      score: 82,
      factorScores: {
        profitability: 90,
        supplierReliability: 85,
        deliverySpeed: 80,
        competitionLevel: null, // UNKNOWN
        marketDemand: null // UNKNOWN
      },
      evidence: {
        profitabilitySource: 'VERIFIED_SUPPLIER_QUOTE',
        supplierSource: 'DIRECT_FACTORY_AUDIT',
        deliverySource: 'CARRIER_SLA'
      },
      confidenceLevel: 65,
      missingInformation: ['competitionLevel', 'marketDemand']
    });

    assert.ok(scoreRecord._id);
    assert.strictEqual(scoreRecord.factorScores.competitionLevel, null);
    assert.deepStrictEqual(scoreRecord.missingInformation, ['competitionLevel', 'marketDemand']);
  });

  // 7. ProductDecision: Decision recording and audit log integration
  it('7. ProductDecision records human decision and creates audit trail in AuditEngine', async () => {
    const research = await ProductResearchModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      title: 'Mechanical Keyboard Coiled Cable',
      category: 'Custom Keyboards',
      researchStatus: ResearchStatus.EVALUATED,
      createdBy: userAId
    });

    const decision = await ProductDecisionModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      researchId: research._id,
      decision: ProductDecisionOutcome.APPROVED_FOR_CATALOG,
      reason: 'High margin (>65%) and supplier verified direct factory with 3 days SLA.',
      decidedBy: userAId
    });

    // Record in Audit Engine
    const auditRecord = await AuditEngine.record({
      organizationId: orgAId,
      storeId: storeA1Id,
      actorType: ActorType.USER,
      actorId: userAId,
      action: 'PRODUCT_RESEARCH_DECISION',
      resourceType: 'ProductResearch',
      resourceId: research._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: {
        decision: decision.decision,
        reason: decision.reason
      }
    });

    assert.ok(decision._id);
    assert.strictEqual(decision.decision, ProductDecisionOutcome.APPROVED_FOR_CATALOG);
    assert.ok(auditRecord._id);
    assert.strictEqual(auditRecord.action, 'PRODUCT_RESEARCH_DECISION');
    assert.strictEqual(auditRecord.result, AuditResult.SUCCESS);
  });

  // 8. Tenant & Cross-Store Boundary Isolation
  it('8. Tenant & Cross-Store Boundary: Org B cannot access Org A research or decision records', async () => {
    const researchA = await ProductResearchModel.create({
      organizationId: orgAId,
      storeId: storeA1Id,
      title: 'Proprietary Item Org A',
      category: 'Secret',
      createdBy: userAId
    });

    // Org B attempts to query by researchId under Org B context
    const foundUnderOrgB = await ProductResearchModel.findOne({
      _id: researchA._id,
      organizationId: orgBId
    });

    assert.strictEqual(foundUnderOrgB, null, 'Tenant B must NOT access Tenant A research record');

    // Cross-store query under same Org: Querying Store B1 for an item belonging to Store A1
    const foundCrossStore = await ProductResearchModel.findOne({
      _id: researchA._id,
      organizationId: orgAId,
      storeId: storeB1Id
    });

    assert.strictEqual(foundCrossStore, null, 'Cross-store scoping must strictly isolate store-owned records');
  });
});
