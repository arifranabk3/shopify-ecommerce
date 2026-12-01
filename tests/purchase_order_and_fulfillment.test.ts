import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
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
  SourcingDecisionModel,
  PurchaseOrderModel,
  InventoryItemModel,
  AuditLogModel
} from '@elvora/database';
import {
  MembershipRole,
  MembershipStatus,
  UserStatus,
  SupplierVerificationStatus,
  SourcingDecisionStatus,
  SupplierRiskLevel,
  PurchaseOrderStatus,
  FulfillmentEventType,
  validateCurrencyCode,
  calculatePurchaseOrderTotals,
  calculateInventoryReceiptAdjustment,
  calculateSupplierPerformanceFromOrders
} from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import { config } from '../apps/api/dist/config/env.js';

describe('Phase 2.8 — Purchase Order & Fulfillment Management Suite', () => {
  let mongoServer: MongoMemoryServer;
  let server: any;
  let baseUrl: string;

  let orgAId: string;
  let orgBId: string;
  let storeAId: string;
  let storeBId: string;
  let supplierAId: string;
  let supplierBId: string;
  let supplierProductAId: string;
  let supplierProductBId: string;
  let sourcingDecisionAId: string;

  let ownerAToken: string;
  let operatorAToken: string;
  let viewerAToken: string;
  let ownerBToken: string;

  async function apiRequest(path: string, method = 'GET', token = ownerAToken, orgId = orgAId, body?: any) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'x-organization-id': orgId
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const json = await res.json();
    return { status: res.status, body: json };
  }

  before(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri());

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
        resolve();
      });
    });

    // Seed Users first, then Organizations with ownerId
    const [ownerA, operatorA, viewerA, ownerB] = await UserModel.create([
      { name: 'Owner Alpha', email: 'owner-po-a@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE },
      { name: 'Operator Alpha', email: 'operator-po-a@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE },
      { name: 'Viewer Alpha', email: 'viewer-po-a@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE },
      { name: 'Owner Beta', email: 'owner-po-b@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE }
    ]);

    const [orgA, orgB] = await OrganizationModel.create([
      { name: 'Org Alpha Procurement', slug: 'org-alpha-po', ownerId: ownerA._id },
      { name: 'Org Beta Tenant', slug: 'org-beta-po', ownerId: ownerB._id }
    ]);
    orgAId = orgA._id.toString();
    orgBId = orgB._id.toString();

    await MembershipModel.create([
      { organizationId: orgA._id, userId: ownerA._id, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE },
      { organizationId: orgA._id, userId: operatorA._id, role: MembershipRole.OPERATOR, status: MembershipStatus.ACTIVE },
      { organizationId: orgA._id, userId: viewerA._id, role: MembershipRole.VIEWER, status: MembershipStatus.ACTIVE },
      { organizationId: orgB._id, userId: ownerB._id, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE }
    ]);

    ownerAToken = jwt.sign({ userId: ownerA._id.toString() }, config.sessionSecret, { expiresIn: '2h' });
    operatorAToken = jwt.sign({ userId: operatorA._id.toString() }, config.sessionSecret, { expiresIn: '2h' });
    viewerAToken = jwt.sign({ userId: viewerA._id.toString() }, config.sessionSecret, { expiresIn: '2h' });
    ownerBToken = jwt.sign({ userId: ownerB._id.toString() }, config.sessionSecret, { expiresIn: '2h' });

    const [storeA, storeB] = await StoreModel.create([
      { organizationId: orgA._id, name: 'Alpha US Store', slug: 'alpha-us-store', country: 'US', currency: 'USD', platform: 'SHOPIFY' },
      { organizationId: orgB._id, name: 'Beta EU Store', slug: 'beta-eu-store', country: 'DE', currency: 'EUR', platform: 'SHOPIFY' }
    ]);
    storeAId = storeA._id.toString();
    storeBId = storeB._id.toString();

    const [researchA, researchB] = await ProductResearchModel.create([
      { organizationId: orgA._id, storeId: storeA._id, title: 'Smart Desk Lamp', category: 'Lighting', createdBy: ownerA._id },
      { organizationId: orgB._id, storeId: storeB._id, title: 'Beta Travel Mug', category: 'Home', createdBy: ownerB._id }
    ]);

    const [supplierA, supplierB] = await SupplierModel.create([
      {
        organizationId: orgA._id,
        name: 'Shenzhen Precision Lighting Ltd',
        country: 'CN',
        verificationStatus: SupplierVerificationStatus.VERIFIED
      },
      {
        organizationId: orgB._id,
        name: 'Berlin Ceramics GmbH',
        country: 'DE',
        verificationStatus: SupplierVerificationStatus.VERIFIED
      }
    ]);
    supplierAId = supplierA._id.toString();
    supplierBId = supplierB._id.toString();

    const [spA, spB] = await SupplierProductModel.create([
      {
        organizationId: orgA._id,
        storeId: storeA._id,
        supplierId: supplierA._id,
        researchId: researchA._id,
        supplierSku: 'LAMP-PRO-BLK',
        productCost: 15,
        shippingCost: 5,
        currency: 'USD',
        stockQuantity: 500
      },
      {
        organizationId: orgB._id,
        storeId: storeB._id,
        supplierId: supplierB._id,
        researchId: researchB._id,
        supplierSku: 'MUG-EU-01',
        productCost: 8,
        shippingCost: 3,
        currency: 'EUR',
        stockQuantity: 200
      }
    ]);
    supplierProductAId = spA._id.toString();
    supplierProductBId = spB._id.toString();

    const sdA = await SourcingDecisionModel.create({
      organizationId: orgA._id,
      storeId: storeA._id,
      researchId: researchA._id,
      selectedSupplierId: supplierA._id,
      selectedSupplierProductId: spA._id,
      supplierName: supplierA.name,
      status: SourcingDecisionStatus.APPROVED,
      sellingPrice: 65,
      productCost: 15,
      shippingCost: 5,
      landedCost: 20,
      currency: 'USD',
      expectedGrossMargin: 69.23,
      riskAssessmentSnapshot: { summary: 'Low risk' },
      overallRiskLevel: SupplierRiskLevel.LOW,
      decisionReason: 'Best margin and verified factory credentials',
      decidedBy: ownerA._id
    });
    sourcingDecisionAId = sdA._id.toString();
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await disconnectDatabase();
    if (mongoServer) await mongoServer.stop();
  });

  describe('1. Deterministic Calculators & Currency Validation', () => {
    it('validates ISO 4217 currencies strictly and rejects malformed codes', () => {
      assert.strictEqual(validateCurrencyCode('USD'), true);
      assert.strictEqual(validateCurrencyCode('eur'), true);
      assert.strictEqual(validateCurrencyCode('GBP'), true);
      assert.strictEqual(validateCurrencyCode('FAKE'), false);
      assert.strictEqual(validateCurrencyCode('US'), false);
      assert.strictEqual(validateCurrencyCode('123'), false);
      assert.strictEqual(validateCurrencyCode(''), false);
    });

    it('calculates total purchase cost deterministically across unit, shipping, and additional costs', () => {
      const totals = calculatePurchaseOrderTotals({
        quantity: 50,
        unitCost: 15.5,
        shippingCost: 120.25,
        additionalCosts: { packaging: 25, dutyTariff: 40.5, insurance: 10 }
      });
      assert.strictEqual(totals.subtotal, 775);
      assert.strictEqual(totals.additionalCostsTotal, 75.5);
      assert.strictEqual(totals.totalPurchaseCost, 970.75);
    });

    it('computes inventory receipt adjustment strictly increasing sellable stock by accepted quantity only', () => {
      const adj = calculateInventoryReceiptAdjustment({
        orderedQuantity: 50,
        alreadyAccepted: 0,
        alreadyDamaged: 0,
        alreadyMissing: 0,
        acceptedQuantity: 30,
        damagedQuantity: 5,
        missingQuantity: 2
      });
      assert.strictEqual(adj.sellableInventoryDelta, 30);
      assert.strictEqual(adj.cumulativeAccounted, 37);
      assert.strictEqual(adj.remainingQuantity, 13);
      assert.strictEqual(adj.isCompleteReceipt, false);
    });

    it('deduplicates fulfillment events when computing supplier performance metrics', () => {
      const perf = calculateSupplierPerformanceFromOrders(
        [
          {
            id: 'po-1',
            status: PurchaseOrderStatus.FULFILLED,
            submittedToSupplierAt: '2026-10-01T00:00:00Z',
            expectedDeliveryDate: '2026-10-10T00:00:00Z',
            actualDeliveryDate: '2026-10-08T00:00:00Z',
            receivedDamagedQuantity: 0
          },
          {
            id: 'po-1', // duplicate order ID ignored
            status: PurchaseOrderStatus.FULFILLED,
            submittedToSupplierAt: '2026-10-01T00:00:00Z',
            expectedDeliveryDate: '2026-10-10T00:00:00Z',
            actualDeliveryDate: '2026-10-08T00:00:00Z'
          },
          {
            id: 'po-draft', // draft never counted as placed
            status: PurchaseOrderStatus.DRAFT
          }
        ],
        [
          { eventKey: 'ev-1', purchaseOrderId: 'po-1', eventType: FulfillmentEventType.DELIVERED },
          { eventKey: 'ev-1', purchaseOrderId: 'po-1', eventType: FulfillmentEventType.DELIVERED }
        ]
      );
      assert.strictEqual(perf.ordersPlaced, 1);
      assert.strictEqual(perf.ordersFulfilled, 1);
      assert.strictEqual(perf.onTimeDeliveryRate, 100);
      assert.strictEqual(perf.averageFulfillmentTimeDays, 7);
    });
  });

  describe('2. Currency Validation, Duplicate Order Prevention & Cross-Tenant Rejection', () => {
    it('rejects purchase order creation with unsupported currency code', async () => {
      const res = await apiRequest('/purchase-orders', 'POST', operatorAToken, orgAId, {
        storeId: storeAId,
        supplierId: supplierAId,
        supplierProductId: supplierProductAId,
        sku: 'LAMP-PRO-BLK',
        quantity: 20,
        unitCost: 15,
        shippingCost: 50,
        currency: 'XYZ'
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.error.code, 'VALIDATION_ERROR');
    });

    it('rejects cross-tenant references when Org A attempts to reference Org B supplier or store', async () => {
      const res = await apiRequest('/purchase-orders', 'POST', ownerAToken, orgAId, {
        storeId: storeAId,
        supplierId: supplierBId,
        supplierProductId: supplierProductBId,
        sku: 'MUG-EU-01',
        quantity: 10,
        unitCost: 8,
        currency: 'EUR'
      });
      assert.strictEqual(res.status, 404);
    });

    it('creates a DRAFT PO and blocks duplicate idempotencyKey with 409 DUPLICATE_ORDER', async () => {
      const payload = {
        storeId: storeAId,
        supplierId: supplierAId,
        supplierProductId: supplierProductAId,
        sourcingDecisionId: sourcingDecisionAId,
        sku: 'LAMP-PRO-BLK',
        selectedVariant: { color: 'Matte Black', size: 'Pro' },
        quantity: 50,
        unitCost: 15,
        shippingCost: 100,
        additionalCosts: { packaging: 25, dutyTariff: 25 },
        currency: 'USD',
        expectedDeliveryDate: new Date(Date.now() + 14 * 86400000).toISOString(),
        idempotencyKey: 'po-idemp-unique-001'
      };

      const first = await apiRequest('/purchase-orders', 'POST', operatorAToken, orgAId, payload);
      assert.strictEqual(first.status, 201);
      assert.strictEqual(first.body.data.status, PurchaseOrderStatus.DRAFT);
      assert.strictEqual(first.body.data.totalPurchaseCost, 900); // 50*15 + 100 + 50

      // Retry with same idempotency key must fail with 409
      const dup = await apiRequest('/purchase-orders', 'POST', operatorAToken, orgAId, payload);
      assert.strictEqual(dup.status, 409);
      assert.strictEqual(dup.body.error.code, 'DUPLICATE_ORDER');

      // Cross-tenant read rejection: Org B cannot read Org A's PO
      const poId = first.body.data._id;
      const crossRead = await apiRequest(`/purchase-orders/${poId}`, 'GET', ownerBToken, orgBId);
      assert.strictEqual(crossRead.status, 404);

      // Cross-tenant header tampering: Org B token with Org A header is 403
      const crossOrgHeader = await apiRequest(`/purchase-orders/${poId}`, 'GET', ownerBToken, orgAId);
      assert.strictEqual(crossOrgHeader.status, 403);
    });
  });

  describe('3. Approval Governance, Unauthorized Rejection & Edit Invalidation', () => {
    let governedPoId: string;

    it('blocks unauthorized roles (Operator & Viewer) from approving and blocks unapproved submission', async () => {
      const createRes = await apiRequest('/purchase-orders', 'POST', operatorAToken, orgAId, {
        storeId: storeAId,
        supplierId: supplierAId,
        supplierProductId: supplierProductAId,
        sku: 'LAMP-GOV-01',
        quantity: 50,
        unitCost: 15,
        shippingCost: 100,
        currency: 'USD',
        expectedDeliveryDate: new Date(Date.now() + 10 * 86400000).toISOString(),
        idempotencyKey: 'po-gov-001'
      });
      assert.strictEqual(createRes.status, 201);
      governedPoId = createRes.body.data._id;

      // Attempt to submit DRAFT directly -> 403 APPROVAL_REQUIRED
      const unapprovedSubmit = await apiRequest(`/purchase-orders/${governedPoId}/submit`, 'POST', ownerAToken, orgAId, {
        supplierReferenceNumber: 'SUP-REF-ILLEGAL'
      });
      assert.strictEqual(unapprovedSubmit.status, 403);
      assert.strictEqual(unapprovedSubmit.body.error.code, 'APPROVAL_REQUIRED');

      // Request approval (DRAFT -> PENDING_APPROVAL)
      const reqRes = await apiRequest(`/purchase-orders/${governedPoId}/request-approval`, 'POST', operatorAToken, orgAId, {
        reason: 'Batch 1 replenishment order'
      });
      assert.strictEqual(reqRes.status, 200);
      assert.strictEqual(reqRes.body.data.status, PurchaseOrderStatus.PENDING_APPROVAL);

      // Operator cannot approve (403)
      const opApprove = await apiRequest(`/purchase-orders/${governedPoId}/review`, 'POST', operatorAToken, orgAId, {
        action: 'APPROVE',
        reason: 'Unauthorized self-approval attempt'
      });
      assert.strictEqual(opApprove.status, 403);

      // Viewer cannot approve (403)
      const viewerApprove = await apiRequest(`/purchase-orders/${governedPoId}/review`, 'POST', viewerAToken, orgAId, {
        action: 'APPROVE',
        reason: 'Viewer approval attempt'
      });
      assert.strictEqual(viewerApprove.status, 403);

      // Owner approves -> APPROVED, records amount, currency, reason, auditLogId
      const ownerApprove = await apiRequest(`/purchase-orders/${governedPoId}/review`, 'POST', ownerAToken, orgAId, {
        action: 'APPROVE',
        reason: 'Budget verified and approved for Q4 stock'
      });
      assert.strictEqual(ownerApprove.status, 200);
      assert.strictEqual(ownerApprove.body.data.status, PurchaseOrderStatus.APPROVED);
      assert.strictEqual(ownerApprove.body.data.approvalRecord.approvedAmount, 850);
      assert.strictEqual(ownerApprove.body.data.approvalRecord.currency, 'USD');
      assert.ok(ownerApprove.body.data.approvalRecord.auditLogId);

      // Inventory MUST NOT increase upon approval!
      const invAfterApprove = await InventoryItemModel.findOne({ organizationId: orgAId, storeId: storeAId, sku: 'LAMP-GOV-01' });
      assert.strictEqual(invAfterApprove, null);

      // Attempting receipt before supplier submission is blocked
      const earlyReceipt = await apiRequest(`/purchase-orders/${governedPoId}/receipts`, 'POST', operatorAToken, orgAId, {
        receiptKey: 'rcpt-early',
        acceptedQuantity: 50
      });
      assert.strictEqual(earlyReceipt.status, 400);
      assert.strictEqual(earlyReceipt.body.error.code, 'RECEIPT_NOT_ALLOWED');
    });

    it('invalidates prior approval immediately when quantity or cost is edited and requires re-approval', async () => {
      // Edit quantity from 50 -> 60 on APPROVED PO
      const editRes = await apiRequest(`/purchase-orders/${governedPoId}`, 'PATCH', operatorAToken, orgAId, {
        quantity: 60,
        editReason: 'Increased quantity by 10 units'
      });
      assert.strictEqual(editRes.status, 200);
      assert.strictEqual(editRes.body.data.approvalInvalidated, true);
      assert.strictEqual(editRes.body.data.purchaseOrder.status, PurchaseOrderStatus.DRAFT);
      assert.strictEqual(editRes.body.data.purchaseOrder.approvedBy, null);
      assert.strictEqual(editRes.body.data.purchaseOrder.totalPurchaseCost, 1000); // 60*15 + 100

      // Approval history preserved invalidated record
      const invalidatedEntries = editRes.body.data.purchaseOrder.approvalHistory.filter(
        (h: any) => h.action === 'INVALIDATED'
      );
      assert.strictEqual(invalidatedEntries.length, 1);

      // Submitting after edit is blocked until re-approved
      const blockedSubmit = await apiRequest(`/purchase-orders/${governedPoId}/submit`, 'POST', ownerAToken, orgAId, {
        supplierReferenceNumber: 'SUP-REF-STALE'
      });
      assert.strictEqual(blockedSubmit.status, 403);

      // Re-request approval and re-approve for new amount 1000
      const reReq = await apiRequest(`/purchase-orders/${governedPoId}/request-approval`, 'POST', operatorAToken, orgAId, {
        reason: 'Re-submitting after quantity increase to 60'
      });
      assert.strictEqual(reReq.status, 200);

      const reApprove = await apiRequest(`/purchase-orders/${governedPoId}/review`, 'POST', ownerAToken, orgAId, {
        action: 'APPROVE',
        reason: 'Re-approved for updated total of USD 1000'
      });
      assert.strictEqual(reApprove.status, 200);
      assert.strictEqual(reApprove.body.data.status, PurchaseOrderStatus.APPROVED);
      assert.strictEqual(reApprove.body.data.approvalRecord.approvedAmount, 1000);
    });
  });

  describe('4. Fulfillment Tracking, Deduplication, Partial Receipts, Cancellation & Supplier Metrics', () => {
    let po1Id: string;
    let po2Id: string;

    it('tracks submission, partial fulfillment, duplicate event rejection, and partial/full inventory receipts', async () => {
      // Create, request, approve, and submit PO #1 (quantity: 50)
      const c1 = await apiRequest('/purchase-orders', 'POST', operatorAToken, orgAId, {
        storeId: storeAId,
        supplierId: supplierAId,
        supplierProductId: supplierProductAId,
        sku: 'LAMP-RCV-01',
        quantity: 50,
        unitCost: 15,
        shippingCost: 50,
        currency: 'USD',
        expectedDeliveryDate: new Date(Date.now() + 7 * 86400000).toISOString(),
        idempotencyKey: 'po-fulfill-001'
      });
      po1Id = c1.body.data._id;

      await apiRequest(`/purchase-orders/${po1Id}/request-approval`, 'POST', operatorAToken, orgAId, {});
      await apiRequest(`/purchase-orders/${po1Id}/review`, 'POST', ownerAToken, orgAId, {
        action: 'APPROVE',
        reason: 'Approved batch for fulfillment test'
      });

      const submitRes = await apiRequest(`/purchase-orders/${po1Id}/submit`, 'POST', operatorAToken, orgAId, {
        supplierReferenceNumber: 'SUP-INV-2026-001',
        submissionChannel: 'EMAIL'
      });
      assert.strictEqual(submitRes.status, 200);
      assert.strictEqual(submitRes.body.data.status, PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER);

      // Event 1: ORDER_CONFIRMED
      const ev1 = await apiRequest(`/purchase-orders/${po1Id}/fulfillment`, 'POST', operatorAToken, orgAId, {
        eventKey: 'evt-confirm-001',
        eventType: FulfillmentEventType.ORDER_CONFIRMED,
        notes: 'Factory confirmed production schedule'
      });
      assert.strictEqual(ev1.status, 201);
      assert.strictEqual(ev1.body.data.purchaseOrder.status, PurchaseOrderStatus.CONFIRMED);

      // Duplicate eventKey MUST fail with 409 DUPLICATE_FULFILLMENT_EVENT
      const dupEv = await apiRequest(`/purchase-orders/${po1Id}/fulfillment`, 'POST', operatorAToken, orgAId, {
        eventKey: 'evt-confirm-001',
        eventType: FulfillmentEventType.ORDER_CONFIRMED,
        notes: 'Replayed webhook'
      });
      assert.strictEqual(dupEv.status, 409);
      assert.strictEqual(dupEv.body.error.code, 'DUPLICATE_FULFILLMENT_EVENT');

      // Event 2: PARTIAL_FULFILLMENT (30 units dispatched/delivered first)
      const ev2 = await apiRequest(`/purchase-orders/${po1Id}/fulfillment`, 'POST', operatorAToken, orgAId, {
        eventKey: 'evt-partial-001',
        eventType: FulfillmentEventType.PARTIAL_FULFILLMENT,
        shippingCarrier: 'DHL Express',
        trackingNumber: 'DHL-TRACK-1001',
        quantityFulfilled: 30,
        notes: 'First partial shipment of 30 units'
      });
      assert.strictEqual(ev2.status, 201);
      assert.strictEqual(ev2.body.data.purchaseOrder.status, PurchaseOrderStatus.PARTIALLY_FULFILLED);
      assert.strictEqual(ev2.body.data.purchaseOrder.fulfilledQuantity, 30);

      // Partial Physical Receipt #1: 25 accepted, 3 damaged, 2 missing (= 30 accounted)
      const rcpt1 = await apiRequest(`/purchase-orders/${po1Id}/receipts`, 'POST', operatorAToken, orgAId, {
        receiptKey: 'rcpt-batch-1',
        acceptedQuantity: 25,
        damagedQuantity: 3,
        missingQuantity: 2,
        warehouseLocation: 'US-EAST-1',
        inspectionNotes: '3 cartons crushed in transit, 2 units missing'
      });
      assert.strictEqual(rcpt1.status, 201);
      assert.strictEqual(rcpt1.body.data.inventory.sellableQuantity, 25); // ONLY accepted increases sellable!
      assert.strictEqual(rcpt1.body.data.inventory.damagedQuantity, 3);
      assert.strictEqual(rcpt1.body.data.inventory.missingQuantity, 2);
      assert.strictEqual(rcpt1.body.data.purchaseOrder.status, PurchaseOrderStatus.PARTIALLY_FULFILLED);

      // Duplicate receiptKey rejected with 409
      const dupRcpt = await apiRequest(`/purchase-orders/${po1Id}/receipts`, 'POST', operatorAToken, orgAId, {
        receiptKey: 'rcpt-batch-1',
        acceptedQuantity: 25
      });
      assert.strictEqual(dupRcpt.status, 409);

      // Over-receipt rejected with 400 (only 20 remaining)
      const overRcpt = await apiRequest(`/purchase-orders/${po1Id}/receipts`, 'POST', operatorAToken, orgAId, {
        receiptKey: 'rcpt-over',
        acceptedQuantity: 25
      });
      assert.strictEqual(overRcpt.status, 400);

      // Partial Physical Receipt #2: remaining 20 accepted -> completes PO to FULFILLED
      const rcpt2 = await apiRequest(`/purchase-orders/${po1Id}/receipts`, 'POST', operatorAToken, orgAId, {
        receiptKey: 'rcpt-batch-2',
        acceptedQuantity: 20,
        damagedQuantity: 0,
        missingQuantity: 0,
        warehouseLocation: 'US-EAST-1'
      });
      assert.strictEqual(rcpt2.status, 201);
      assert.strictEqual(rcpt2.body.data.inventory.sellableQuantity, 45); // 25 + 20 accepted
      assert.strictEqual(rcpt2.body.data.purchaseOrder.status, PurchaseOrderStatus.FULFILLED);

      // Cannot cancel an already FULFILLED order
      const badCancel = await apiRequest(`/purchase-orders/${po1Id}/cancel`, 'POST', ownerAToken, orgAId, {
        reason: 'Too late to cancel'
      });
      assert.strictEqual(badCancel.status, 400);
    });

    it('handles cancelled submitted PO with refund and updates supplier performance + audit logs accurately', async () => {
      // Create, approve, submit PO #2 then cancel with refund
      const c2 = await apiRequest('/purchase-orders', 'POST', operatorAToken, orgAId, {
        storeId: storeAId,
        supplierId: supplierAId,
        supplierProductId: supplierProductAId,
        sku: 'LAMP-CANCEL-02',
        quantity: 20,
        unitCost: 15,
        shippingCost: 40,
        currency: 'USD',
        idempotencyKey: 'po-cancel-002'
      });
      po2Id = c2.body.data._id;

      await apiRequest(`/purchase-orders/${po2Id}/request-approval`, 'POST', operatorAToken, orgAId, {});
      await apiRequest(`/purchase-orders/${po2Id}/review`, 'POST', ownerAToken, orgAId, {
        action: 'APPROVE',
        reason: 'Approved second batch'
      });
      await apiRequest(`/purchase-orders/${po2Id}/submit`, 'POST', operatorAToken, orgAId, {
        supplierReferenceNumber: 'SUP-INV-2026-002'
      });

      const cancelRes = await apiRequest(`/purchase-orders/${po2Id}/cancel`, 'POST', ownerAToken, orgAId, {
        reason: 'Supplier could not meet production deadline',
        isRefunded: true
      });
      assert.strictEqual(cancelRes.status, 200);
      assert.strictEqual(cancelRes.body.data.status, PurchaseOrderStatus.CANCELLED);
      assert.strictEqual(cancelRes.body.data.isRefunded, true);

      // Check Supplier Order History & recalculated operational metrics
      const historyRes = await apiRequest(`/purchase-orders/supplier/${supplierAId}/history`, 'GET', ownerAToken, orgAId);
      assert.strictEqual(historyRes.status, 200);

      const metrics = historyRes.body.data.performanceMetrics;
      // Only 2 POs were submitted to supplier (po1 FULFILLED, po2 CANCELLED+REFUNDED); unsubmitted drafts ignored!
      assert.strictEqual(metrics.ordersPlaced, 2);
      assert.strictEqual(metrics.ordersFulfilled, 1);
      assert.strictEqual(metrics.onTimeDeliveryRate, 100);
      assert.strictEqual(metrics.cancellationRate, 50);
      assert.strictEqual(metrics.refundRate, 50);
      assert.strictEqual(metrics.qualityComplaints, 1); // From 3 damaged units on PO #1

      // Verify persisted SupplierModel reflects recalculated metrics
      const supplierDoc = await SupplierModel.findById(supplierAId).lean() as any;
      assert.strictEqual(supplierDoc.performanceMetrics.ordersPlaced, 2);
      assert.strictEqual(supplierDoc.performanceMetrics.ordersFulfilled, 1);
      assert.strictEqual(supplierDoc.performanceMetrics.cancellationRate, 50);

      // Verify append-only AuditLog recorded full procurement lifecycle
      const auditLogs = await AuditLogModel.find({ organizationId: orgAId }).lean();
      const actions = new Set(auditLogs.map((l: any) => l.action));
      assert.ok(actions.has('PURCHASE_ORDER_CREATE'));
      assert.ok(actions.has('PURCHASE_ORDER_APPROVAL_REQUEST'));
      assert.ok(actions.has('PURCHASE_ORDER_APPROVED'));
      assert.ok(actions.has('PURCHASE_ORDER_APPROVAL_INVALIDATED'));
      assert.ok(actions.has('PURCHASE_ORDER_REVIEW_UNAUTHORIZED'));
      assert.ok(actions.has('PURCHASE_ORDER_SUBMITTED_TO_SUPPLIER'));
      assert.ok(actions.has('FULFILLMENT_EVENT_RECORDED'));
      assert.ok(actions.has('INVENTORY_RECEIPT_RECORD'));
      assert.ok(actions.has('PURCHASE_ORDER_CANCELLED'));
    });
  });
});
