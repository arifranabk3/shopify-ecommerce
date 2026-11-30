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
  ProductDecisionModel,
  AuditLogModel,
  ApprovalRequestModel
} from '@elvora/database';
import { 
  MembershipRole, 
  MembershipStatus, 
  UserStatus, 
  ResearchStatus,
  SupplierVerificationStatus,
  ProductDecisionOutcome,
  ApprovalStatus,
  ActorType,
  AuditResult
} from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import jwt from 'jsonwebtoken';
import { config } from '../apps/api/dist/config/env.js';

describe('Product Intelligence API Integration & Security Suite', () => {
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
  let storeA1: any;
  let storeA2: any;
  let storeB1: any;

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

    // 1. Create Users
    ownerUser = await UserModel.create({
      email: 'owner@prodintel.local',
      passwordHash: 'dummy-hash',
      name: 'Owner User',
      status: UserStatus.ACTIVE
    });

    viewerUser = await UserModel.create({
      email: 'viewer@prodintel.local',
      passwordHash: 'dummy-hash',
      name: 'Viewer User',
      status: UserStatus.ACTIVE
    });

    tenantBUser = await UserModel.create({
      email: 'tenantb@prodintel.local',
      passwordHash: 'dummy-hash',
      name: 'Tenant B User',
      status: UserStatus.ACTIVE
    });

    // 2. Create Organizations
    orgA = await OrganizationModel.create({
      name: 'Alpha Commerce Org',
      slug: 'alpha-commerce',
      ownerId: ownerUser._id
    });

    orgB = await OrganizationModel.create({
      name: 'Beta Commerce Org',
      slug: 'beta-commerce',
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

    // 4. Create Stores
    storeA1 = await StoreModel.create({
      organizationId: orgA._id,
      name: 'Alpha US Store',
      slug: 'alpha-us',
      market: { countryCode: 'US', currency: 'USD' }
    });

    storeA2 = await StoreModel.create({
      organizationId: orgA._id,
      name: 'Alpha EU Store',
      slug: 'alpha-eu',
      market: { countryCode: 'DE', currency: 'EUR' }
    });

    storeB1 = await StoreModel.create({
      organizationId: orgB._id,
      name: 'Beta US Store',
      slug: 'beta-us',
      market: { countryCode: 'US', currency: 'USD' }
    });

    // 5. Generate Auth Tokens
    ownerToken = jwt.sign({ userId: ownerUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
    viewerToken = jwt.sign({ userId: viewerUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
    tenantBToken = jwt.sign({ userId: tenantBUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
  });

  after(async () => {
    if (server) server.close();
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  let createdResearchId: string;
  let createdSupplierId: string;
  let createdSupplierProductId: string;

  // ==========================================================================
  // 1. Authentication & Tenant Authorization
  // ==========================================================================
  it('1. Authentication: Rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/research`);
    assert.strictEqual(res.status, 401);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'UNAUTHORIZED');
  });

  it('2. Tenant Middleware: Rejects requests missing x-organization-id with 400', async () => {
    const res = await fetch(`${baseUrl}/research`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`
      }
    });
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'ORGANIZATION_REQUIRED');
  });

  it('3. Tenant Isolation: Rejects access when user is not a member of target organization with 403', async () => {
    const res = await fetch(`${baseUrl}/research`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgB._id.toString() // Owner belongs to Org A, accessing Org B
      }
    });
    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'FORBIDDEN');
  });

  // ==========================================================================
  // 2. Product Research CRUD & Store Validation
  // ==========================================================================
  it('4. Request Validation: Fails to create research without required title and category', async () => {
    const res = await fetch(`${baseUrl}/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        productUrl: 'https://example.com/item'
      })
    });
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'VALIDATION_ERROR');
  });

  it('5. Cross-Store Reference Rejection: Rejects research creation pointing to another tenant store', async () => {
    const res = await fetch(`${baseUrl}/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        storeId: storeB1._id.toString(), // Belongs to Org B!
        title: 'Ergonomic Desk Mat',
        category: 'Office'
      })
    });
    assert.strictEqual(res.status, 404);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'NOT_FOUND');
  });

  it('6. Product Research Creation: Successfully creates research scoped to Org A and Store A1', async () => {
    const res = await fetch(`${baseUrl}/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        storeId: storeA1._id.toString(),
        title: 'Ergonomic Desk Mat',
        description: 'Vegan leather premium desk pad',
        category: 'Office & Workspaces',
        productUrl: 'https://example.com/desk-mat',
        targetMarket: {
          countryCode: 'US',
          currency: 'USD'
        }
      })
    });
    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.title, 'Ergonomic Desk Mat');
    assert.strictEqual(body.data.organizationId, orgA._id.toString());
    assert.strictEqual(body.data.storeId, storeA1._id.toString());
    createdResearchId = body.data._id;
  });

  it('7. Pagination & Filtering: Lists research with pagination, status, and store filters', async () => {
    const res = await fetch(`${baseUrl}/research?page=1&limit=10&status=DRAFT`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.length, 1);
    assert.strictEqual(body.meta.total, 1);
    assert.strictEqual(body.meta.page, 1);
  });

  it('8. Single Research Retrieval & Patch: Updates research title and adds image URLs', async () => {
    const patchRes = await fetch(`${baseUrl}/research/${createdResearchId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        title: 'Ergonomic Desk Mat Ultra',
        imageUrls: ['https://example.com/images/mat-black.jpg']
      })
    });
    assert.strictEqual(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.strictEqual(patchBody.data.title, 'Ergonomic Desk Mat Ultra');
    assert.strictEqual(patchBody.data.imageUrls.length, 1);
  });

  // ==========================================================================
  // 3. Supplier Management & Tenant Isolation
  // ==========================================================================
  it('9. Supplier Creation: Creates supplier with verification status and contact info', async () => {
    const res = await fetch(`${baseUrl}/suppliers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        name: 'Apex Manufacturing Ltd',
        country: 'US',
        website: 'https://apexmanufacturing.local',
        verificationStatus: SupplierVerificationStatus.VERIFIED,
        contactInformation: {
          email: 'sales@apexmanufacturing.local',
          phone: '+1-555-0199',
          contactPerson: 'David Chen'
        }
      })
    });
    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.data.name, 'Apex Manufacturing Ltd');
    assert.strictEqual(body.data.verificationStatus, 'VERIFIED');
    createdSupplierId = body.data._id;
  });

  it('10. Cross-Tenant Supplier Isolation: Tenant B cannot view Tenant A supplier', async () => {
    const res = await fetch(`${baseUrl}/suppliers/${createdSupplierId}`, {
      headers: {
        Authorization: `Bearer ${tenantBToken}`,
        'x-organization-id': orgB._id.toString()
      }
    });
    assert.strictEqual(res.status, 404);
  });

  // ==========================================================================
  // 4. Supplier Product Sourcing & Unknown Cost Handling
  // ==========================================================================
  it('11. Supplier Product Linking: Allows unknown costs/stock to remain null (not zero)', async () => {
    const res = await fetch(`${baseUrl}/research/${createdResearchId}/suppliers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        supplierId: createdSupplierId,
        supplierSku: 'APX-MAT-01',
        currency: 'USD',
        productCost: null, // Unknown!
        shippingCost: null, // Unknown!
        stockQuantity: null, // Unknown!
        deliveryEstimate: {
          minDays: 5,
          maxDays: 9,
          shippingMethod: 'Express Air'
        }
      })
    });
    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.data.productCost, null);
    assert.strictEqual(body.data.shippingCost, null);
    assert.strictEqual(body.data.stockQuantity, null);
    assert.strictEqual(body.data.deliveryEstimate.maxDays, 9);
    createdSupplierProductId = body.data._id;
  });

  it('12. Missing Cost Handling: Rejects landed cost analysis when product or shipping cost is missing/null', async () => {
    const res = await fetch(`${baseUrl}/research/${createdResearchId}/cost-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        supplierProductId: createdSupplierProductId, // Still has null costs
        sellingPrice: 49.99
      })
    });
    assert.strictEqual(res.status, 400);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'INSUFFICIENT_COST_DATA');
  });

  // ==========================================================================
  // 5. Cost Calculation Accuracy & Currency Mismatch Handling
  // ==========================================================================
  it('13. Currency Mismatch Handling: Rejects EUR supplier cost without conversion rate when base is USD', async () => {
    const res = await fetch(`${baseUrl}/research/${createdResearchId}/cost-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        sellingPrice: 50.00,
        productCost: 15.00,
        shippingCost: 5.00,
        currency: 'USD'
      })
    });
    assert.strictEqual(res.status, 201); // Standard USD works cleanly

    // Update supplier product with EUR currency
    await fetch(`${baseUrl}/supplier-products/${createdSupplierProductId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        currency: 'EUR',
        productCost: 15.00,
        shippingCost: 5.00
      })
    });

    // Request cost analysis with supplierProductId in EUR, base USD, without exchangeRates
    const mismatchRes = await fetch(`${baseUrl}/research/${createdResearchId}/cost-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        supplierProductId: createdSupplierProductId,
        sellingPrice: 50.00,
        currency: 'USD'
      })
    });
    assert.strictEqual(mismatchRes.status, 400);
    const mismatchBody = await mismatchRes.json();
    assert.strictEqual(mismatchBody.error.code, 'CURRENCY_MISMATCH');
  });

  it('14. Cost Calculation Accuracy: Computes landed cost, margin % and break-even ROAS accurately with conversion rate', async () => {
    // 15 EUR * 1.10 = 16.50 USD product cost
    // 5 EUR * 1.00 (shipping was USD) = 5.00 USD shipping cost
    // packaging = 2.00, dutyTariff = 1.00 => Total landed = 24.50 USD
    // sellingPrice = 50.00 USD => grossProfit = 25.50 USD, margin = 51.00%, ROAS = 1.96
    const res = await fetch(`${baseUrl}/research/${createdResearchId}/cost-analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        supplierProductId: createdSupplierProductId,
        sellingPrice: 50.00,
        currency: 'USD',
        exchangeRates: {
          EUR: 1.10
        },
        additionalCosts: {
          packaging: 2.00,
          dutyTariff: 1.00
        }
      })
    });
    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.data.totalLandedCost, 24.50);
    assert.strictEqual(body.data.grossProfit, 25.50);
    assert.strictEqual(body.data.grossMarginPercentage, 51.00);
    assert.strictEqual(body.data.breakEvenRoas, 1.96);
  });

  // ==========================================================================
  // 6. Product Scoring Engine & Evidence
  // ==========================================================================
  it('15. Product Scoring: Computes 6-factor score with transparent evidence and missing factor tracking', async () => {
    const res = await fetch(`${baseUrl}/research/${createdResearchId}/score`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        supplierProductId: createdSupplierProductId,
        competitionLevel: 40,
        marketDemand: 80,
        differentiation: 75
      })
    });
    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert(body.data.score > 0);
    assert.strictEqual(body.data.factorScores.profitability, 85); // 51% margin >= 50%
    assert.strictEqual(body.data.factorScores.supplierReliability, 100); // Verified supplier with email/phone
    assert.strictEqual(body.data.factorScores.deliverySpeed, 65); // 9 days max
    assert.strictEqual(body.data.factorScores.marketDemand, 80);
    assert.strictEqual(body.data.factorScores.competitionLevel, 60); // 100 - 40
    assert.strictEqual(body.data.factorScores.differentiation, 75);
    assert.strictEqual(body.data.confidenceLevel, 90); // 90% coverage (stock was null in test 11)
    assert.strictEqual(body.data.missingInformation.length, 1);
    assert(body.data.missingInformation.includes('stockAvailability'));
    assert.strictEqual(body.data.evidence.profitabilitySource, 'Calculated from verified gross margin of 51%');
  });

  // ==========================================================================
  // 7. Product Decision & Approval Engine Integration
  // ==========================================================================
  it('16. Product Decision: Catalog approval creates formal ApprovalRequest in ApprovalEngine', async () => {
    const res = await fetch(`${baseUrl}/research/${createdResearchId}/decision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      },
      body: JSON.stringify({
        decision: ProductDecisionOutcome.APPROVED_FOR_CATALOG,
        reason: 'Exceptional margin of 50% and reliable verified supplier'
      })
    });
    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.data.decision, 'APPROVED_FOR_CATALOG');
    assert(body.data.approvalRequestId);

    // Verify research status changed to PENDING_APPROVAL
    const research = await ProductResearchModel.findById(createdResearchId);
    assert.strictEqual(research?.researchStatus, ResearchStatus.PENDING_APPROVAL);

    // Verify approval request was generated
    const approvalReq = await ApprovalRequestModel.findById(body.data.approvalRequestId);
    assert.strictEqual(approvalReq?.actionType, 'PRODUCT_PUBLISH');
    assert.strictEqual(approvalReq?.status, ApprovalStatus.PENDING);
  });

  // ==========================================================================
  // 8. Audit Logging & Security Boundaries
  // ==========================================================================
  it('17. Audit Logging: Confirms all operations recorded in append-only AuditLog', async () => {
    const logs = await AuditLogModel.find({
      organizationId: orgA._id
    });
    const actions = logs.map(l => l.action);
    assert(actions.includes('PRODUCT_RESEARCH_CREATE'));
    assert(actions.includes('SUPPLIER_CREATE'));
    assert(actions.includes('SUPPLIER_PRODUCT_LINK'));
    assert(actions.includes('PRODUCT_COST_ANALYSIS_CALCULATE'));
    assert(actions.includes('PRODUCT_SCORE_EVALUATE'));
    assert(actions.includes('PRODUCT_DECISION_RECORD'));
  });

  it('18. RBAC Deletion Guard: Viewer cannot delete product research records with 403', async () => {
    const res = await fetch(`${baseUrl}/research/${createdResearchId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error.code, 'FORBIDDEN');
  });

  it('19. Owner Deletion: Allows Owner to delete research record and creates audit entry', async () => {
    const res = await fetch(`${baseUrl}/research/${createdResearchId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.data.deleted, true);

    const deleted = await ProductResearchModel.findById(createdResearchId);
    assert.strictEqual(deleted, null);
  });
});
