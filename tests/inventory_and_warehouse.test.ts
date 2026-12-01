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
  PurchaseOrderModel,
  InventoryItemModel,
  InventoryMovementModel,
  AuditLogModel
} from '@elvora/database';
import {
  MembershipRole,
  MembershipStatus,
  UserStatus,
  SupplierVerificationStatus,
  WarehouseType,
  StockStatus,
  InventoryMovementType,
  WarehouseTransferStatus,
  FulfillmentEventType,
  PurchaseOrderStatus,
  computeStockStatus,
  calculateInventoryValuation,
  calculateStockAging,
  generateReorderSuggestions
} from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import { config } from '../apps/api/dist/config/env.js';

describe('Phase 2.9 — Inventory & Warehouse Management Engine Suite', () => {
  let mongoServer: MongoMemoryServer;
  let server: any;
  let baseUrl: string;

  let orgAId: string;
  let orgBId: string;
  let storeA1Id: string;
  let storeA2Id: string;
  let storeBId: string;
  let supplierAId: string;
  let supplierProductAId: string;

  let whEastId: string;
  let whWestId: string;
  let whBetaId: string;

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

    const [ownerA, operatorA, viewerA, ownerB] = await UserModel.create([
      { name: 'Owner Alpha', email: 'owner-inv-a@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE },
      { name: 'Operator Alpha', email: 'op-inv-a@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE },
      { name: 'Viewer Alpha', email: 'view-inv-a@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE },
      { name: 'Owner Beta', email: 'owner-inv-b@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE }
    ]);

    const [orgA, orgB] = await OrganizationModel.create([
      { name: 'Org Alpha Logistics', slug: 'org-alpha-inv', ownerId: ownerA._id },
      { name: 'Org Beta Commerce', slug: 'org-beta-inv', ownerId: ownerB._id }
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

    const [storeA1, storeA2, storeB] = await StoreModel.create([
      { organizationId: orgA._id, name: 'Alpha US Store', slug: 'alpha-us-inv', country: 'US', currency: 'USD', platform: 'SHOPIFY' },
      { organizationId: orgA._id, name: 'Alpha UK Store', slug: 'alpha-uk-inv', country: 'GB', currency: 'GBP', platform: 'SHOPIFY' },
      { organizationId: orgB._id, name: 'Beta Store', slug: 'beta-inv', country: 'DE', currency: 'EUR', platform: 'SHOPIFY' }
    ]);
    storeA1Id = storeA1._id.toString();
    storeA2Id = storeA2._id.toString();
    storeBId = storeB._id.toString();

    const researchA = await ProductResearchModel.create({
      organizationId: orgA._id,
      storeId: storeA1._id,
      title: 'Ergonomic Desk Lamp',
      category: 'Lighting',
      createdBy: ownerA._id
    });

    const supplierA = await SupplierModel.create({
      organizationId: orgA._id,
      name: 'Guangzhou Optics Factory',
      country: 'CN',
      verificationStatus: SupplierVerificationStatus.VERIFIED
    });
    supplierAId = supplierA._id.toString();

    const spA = await SupplierProductModel.create({
      organizationId: orgA._id,
      storeId: storeA1._id,
      supplierId: supplierA._id,
      researchId: researchA._id,
      supplierSku: 'WH-SKU-001',
      productCost: 20,
      shippingCost: 4,
      currency: 'USD',
      stockQuantity: 1000
    });
    supplierProductAId = spA._id.toString();
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await disconnectDatabase();
    if (mongoServer) await mongoServer.stop();
  });

  describe('1. Deterministic Inventory & Stock Control Calculators', () => {
    it('classifies all 6 stock statuses accurately without fabricating availability', () => {
      assert.strictEqual(computeStockStatus({ availableQuantity: 25, reorderThreshold: 10 }), StockStatus.IN_STOCK);
      assert.strictEqual(computeStockStatus({ availableQuantity: 8, reorderThreshold: 10 }), StockStatus.LOW_STOCK);
      assert.strictEqual(computeStockStatus({ availableQuantity: 0, reservedQuantity: 5 }), StockStatus.RESERVED);
      assert.strictEqual(computeStockStatus({ availableQuantity: 0, inTransitQuantity: 10 }), StockStatus.IN_TRANSIT);
      assert.strictEqual(computeStockStatus({ availableQuantity: 0, damagedQuantity: 3 }), StockStatus.DAMAGED);
      assert.strictEqual(computeStockStatus({ availableQuantity: 0 }), StockStatus.OUT_OF_STOCK);
    });

    it('computes valuation, stock aging, and advisory reorder suggestions without auto-creating POs', () => {
      const val = calculateInventoryValuation([
        {
          sku: 'SKU-1',
          warehouseId: 'wh-1',
          warehouseName: 'East Hub',
          availableQuantity: 40,
          reservedQuantity: 10,
          damagedQuantity: 2,
          inTransitQuantity: 5,
          incomingQuantity: 20,
          unitCost: 15,
          currency: 'USD'
        }
      ]);
      assert.strictEqual(val.valuationByCurrency.USD.availableValue, 600);
      assert.strictEqual(val.valuationByCurrency.USD.damagedValue, 30);

      const oldDate = new Date(Date.now() - 100 * 86400000).toISOString();
      const aging = calculateStockAging([{ sku: 'SKU-1', availableQuantity: 40, lastStockVerificationAt: oldDate }]);
      assert.strictEqual(aging.buckets.stale_over_90_days.units, 40);

      const suggestions = generateReorderSuggestions([
        {
          inventoryItemId: 'id-1',
          sku: 'SKU-LOW',
          warehouseId: 'wh-1',
          warehouseName: 'East Hub',
          storeId: 'st-1',
          availableQuantity: 0,
          reservedQuantity: 0,
          incomingQuantity: 0,
          inTransitQuantity: 0,
          reorderThreshold: 15,
          unitCost: 10,
          currency: 'USD'
        }
      ]);
      assert.strictEqual(suggestions.totalAlerts, 1);
      assert.strictEqual(suggestions.suggestions[0].urgency, 'CRITICAL');
      assert.strictEqual(suggestions.suggestions[0].autoOrderCreated, false);
    });
  });

  describe('2. Multi-Warehouse Management, Tenant Isolation & Store Isolation', () => {
    it('creates warehouses for Org A and Org B and enforces strict cross-tenant & store isolation', async () => {
      // Create WH-EAST bound exclusively to Store A1
      const eastRes = await apiRequest('/inventory/warehouses', 'POST', ownerAToken, orgAId, {
        code: 'WH-US-EAST',
        name: 'Newark East Fulfillment',
        country: 'US',
        city: 'Newark',
        warehouseType: WarehouseType.OWN_WAREHOUSE,
        capacity: 10000,
        managerName: 'Maya Chen',
        storeIds: [storeA1Id]
      });
      assert.strictEqual(eastRes.status, 201);
      whEastId = eastRes.body.data._id;

      // Create WH-WEST open to Org A stores
      const westRes = await apiRequest('/inventory/warehouses', 'POST', ownerAToken, orgAId, {
        code: 'WH-US-WEST',
        name: 'Los Angeles 3PL Hub',
        country: 'US',
        city: 'Los Angeles',
        warehouseType: WarehouseType.THIRD_PARTY_3PL,
        capacity: 25000,
        storeIds: [storeA1Id]
      });
      assert.strictEqual(westRes.status, 201);
      whWestId = westRes.body.data._id;

      // Create WH-BETA in Org B
      const betaRes = await apiRequest('/inventory/warehouses', 'POST', ownerBToken, orgBId, {
        code: 'WH-EU-BER',
        name: 'Berlin Hub',
        country: 'DE',
        city: 'Berlin',
        warehouseType: WarehouseType.OWN_WAREHOUSE,
        storeIds: [storeBId]
      });
      assert.strictEqual(betaRes.status, 201);
      whBetaId = betaRes.body.data._id;

      // Tenant isolation: Org B cannot view Org A warehouse
      const crossRead = await apiRequest(`/inventory/warehouses/${whEastId}`, 'GET', ownerBToken, orgBId);
      assert.strictEqual(crossRead.status, 404);

      // Tenant isolation: Org A cannot create warehouse referencing Org B store
      const crossStoreWh = await apiRequest('/inventory/warehouses', 'POST', ownerAToken, orgAId, {
        code: 'WH-CROSS',
        name: 'Illegal Cross Store WH',
        country: 'US',
        city: 'Miami',
        storeIds: [storeBId]
      });
      assert.strictEqual(crossStoreWh.status, 404);

      // Store isolation: Registering a SKU for Store A2 inside WH-EAST (scoped to Store A1 only) is blocked with 403
      const wrongStoreSku = await apiRequest('/inventory/items', 'POST', operatorAToken, orgAId, {
        storeId: storeA2Id,
        warehouseId: whEastId,
        sku: 'WRONG-STORE-SKU',
        reorderThreshold: 5
      });
      assert.strictEqual(wrongStoreSku.status, 403);
      assert.strictEqual(wrongStoreSku.body.error.code, 'STORE_MISMATCH');

      // Store isolation: Querying Org A items with Org B storeId returns 404
      const foreignStoreQuery = await apiRequest(`/inventory/items?storeId=${storeBId}`, 'GET', ownerAToken, orgAId);
      assert.strictEqual(foreignStoreQuery.status, 404);
    });
  });

  describe('3. Purchase Order Integration: Partial Receiving, Damaged Stock, Duplicate Prevention & Cancelled POs', () => {
    it('ensures approved PO and supplier dispatch NEVER increase available stock; only verified receipt does', async () => {
      // Create PO for 50 units of WH-SKU-001
      const poRes = await apiRequest('/purchase-orders', 'POST', operatorAToken, orgAId, {
        storeId: storeA1Id,
        supplierId: supplierAId,
        supplierProductId: supplierProductAId,
        sku: 'WH-SKU-001',
        quantity: 50,
        unitCost: 20,
        shippingCost: 100,
        currency: 'USD',
        idempotencyKey: 'po-inv-int-001'
      });
      assert.strictEqual(poRes.status, 201);
      const poId = poRes.body.data._id;

      // Request approval & Approve PO
      await apiRequest(`/purchase-orders/${poId}/request-approval`, 'POST', operatorAToken, orgAId, {});
      const approveRes = await apiRequest(`/purchase-orders/${poId}/review`, 'POST', ownerAToken, orgAId, {
        action: 'APPROVE',
        reason: 'Approved batch for East Warehouse'
      });
      assert.strictEqual(approveRes.status, 200);

      // Approved PO must NOT create or increase available stock
      const invAfterApprove = await InventoryItemModel.findOne({ organizationId: orgAId, warehouseId: whEastId, sku: 'WH-SKU-001' });
      assert.strictEqual(invAfterApprove, null);

      // Submit PO & record DISPATCHED event -> available stock STILL 0!
      await apiRequest(`/purchase-orders/${poId}/submit`, 'POST', operatorAToken, orgAId, {
        supplierReferenceNumber: 'SUP-WH-001'
      });
      await apiRequest(`/purchase-orders/${poId}/fulfillment`, 'POST', operatorAToken, orgAId, {
        eventKey: 'evt-disp-wh-001',
        eventType: FulfillmentEventType.DISPATCHED,
        shippingCarrier: 'FedEx',
        trackingNumber: 'FDX-998811'
      });

      const invAfterDispatch = await InventoryItemModel.findOne({ organizationId: orgAId, warehouseId: whEastId, sku: 'WH-SKU-001' });
      assert.strictEqual(invAfterDispatch, null);

      // Partial Verified Receipt #1 into WH-EAST: 30 accepted, 5 damaged, 2 missing
      const rcv1 = await apiRequest('/inventory/receive-po', 'POST', operatorAToken, orgAId, {
        purchaseOrderId: poId,
        warehouseId: whEastId,
        receiptKey: 'wh-rcpt-001',
        acceptedQuantity: 30,
        damagedQuantity: 5,
        missingQuantity: 2,
        inspectionNotes: 'Partial shipment 1 inspected at dock'
      });
      assert.strictEqual(rcv1.status, 201);
      assert.strictEqual(rcv1.body.data.inventory.availableQuantity, 30);
      assert.strictEqual(rcv1.body.data.inventory.sellableQuantity, 30);
      assert.strictEqual(rcv1.body.data.inventory.damagedQuantity, 5);
      assert.strictEqual(rcv1.body.data.inventory.missingQuantity, 2);
      assert.strictEqual(rcv1.body.data.purchaseOrder.status, PurchaseOrderStatus.PARTIALLY_FULFILLED);

      // Duplicate receiving prevention -> 409 DUPLICATE_RECEIPT
      const dupRcv = await apiRequest('/inventory/receive-po', 'POST', operatorAToken, orgAId, {
        purchaseOrderId: poId,
        warehouseId: whEastId,
        receiptKey: 'wh-rcpt-001',
        acceptedQuantity: 30
      });
      assert.strictEqual(dupRcv.status, 409);
      assert.strictEqual(dupRcv.body.error.code, 'DUPLICATE_RECEIPT');

      // Partial Verified Receipt #2 into WH-EAST: remaining 13 accepted -> total 43 available, PO FULFILLED
      const rcv2 = await apiRequest('/inventory/receive-po', 'POST', operatorAToken, orgAId, {
        purchaseOrderId: poId,
        warehouseId: whEastId,
        receiptKey: 'wh-rcpt-002',
        acceptedQuantity: 13,
        damagedQuantity: 0,
        missingQuantity: 0
      });
      assert.strictEqual(rcv2.status, 201);
      assert.strictEqual(rcv2.body.data.inventory.availableQuantity, 43);
      assert.strictEqual(rcv2.body.data.purchaseOrder.status, PurchaseOrderStatus.FULFILLED);
    });

    it('handles cancelled POs cleanly without adding available stock and rejects receiving cancelled POs', async () => {
      const poRes = await apiRequest('/purchase-orders', 'POST', operatorAToken, orgAId, {
        storeId: storeA1Id,
        supplierId: supplierAId,
        supplierProductId: supplierProductAId,
        sku: 'WH-SKU-001',
        quantity: 25,
        unitCost: 20,
        currency: 'USD',
        idempotencyKey: 'po-inv-cancel-002'
      });
      const poId = poRes.body.data._id;
      await apiRequest(`/purchase-orders/${poId}/request-approval`, 'POST', operatorAToken, orgAId, {});
      await apiRequest(`/purchase-orders/${poId}/review`, 'POST', ownerAToken, orgAId, { action: 'APPROVE', reason: 'Approve batch 2' });
      await apiRequest(`/purchase-orders/${poId}/submit`, 'POST', operatorAToken, orgAId, { supplierReferenceNumber: 'SUP-CAN-2' });

      // Cancel submitted PO
      const cancelRes = await apiRequest(`/purchase-orders/${poId}/cancel`, 'POST', ownerAToken, orgAId, {
        reason: 'Supplier factory shutdown',
        isRefunded: true
      });
      assert.strictEqual(cancelRes.status, 200);

      // Attempting to receive cancelled PO must fail (400)
      const badReceipt = await apiRequest('/inventory/receive-po', 'POST', operatorAToken, orgAId, {
        purchaseOrderId: poId,
        warehouseId: whEastId,
        receiptKey: 'rcpt-cancelled-po',
        acceptedQuantity: 25
      });
      assert.strictEqual(badReceipt.status, 400);
      assert.strictEqual(badReceipt.body.error.code, 'RECEIPT_NOT_ALLOWED');

      // Available quantity in WH-EAST remains exactly 43
      const item = await InventoryItemModel.findOne({ organizationId: orgAId, warehouseId: whEastId, sku: 'WH-SKU-001' }).lean() as any;
      assert.strictEqual(item.availableQuantity, 43);
      assert.strictEqual(item.incomingQuantity, 0);
    });
  });

  describe('4. Unauthorized Adjustments, Duplicate Movements, Ledger Immutability & Concurrency', () => {
    it('blocks Operator/Viewer from manual adjustments, allows Owner DAMAGED adjustment, blocks duplicates & enforces ledger immutability', async () => {
      const item = await InventoryItemModel.findOne({ organizationId: orgAId, warehouseId: whEastId, sku: 'WH-SKU-001' }).lean() as any;
      const itemId = item._id.toString();

      // Operator blocked (403)
      const opAdj = await apiRequest('/inventory/adjust', 'POST', operatorAToken, orgAId, {
        inventoryItemId: itemId,
        movementKey: 'adj-unauth-op',
        movementType: InventoryMovementType.MANUAL_ADJUSTMENT,
        quantityDelta: -3,
        reason: 'Unauthorized operator adjustment'
      });
      assert.strictEqual(opAdj.status, 403);

      // Viewer blocked (403)
      const viewAdj = await apiRequest('/inventory/adjust', 'POST', viewerAToken, orgAId, {
        inventoryItemId: itemId,
        movementKey: 'adj-unauth-view',
        movementType: InventoryMovementType.MANUAL_ADJUSTMENT,
        quantityDelta: 5,
        reason: 'Unauthorized viewer adjustment'
      });
      assert.strictEqual(viewAdj.status, 403);

      // Owner marks 3 units damaged -> available: 43 -> 40, damaged: 5 -> 8
      const dmgAdj = await apiRequest('/inventory/adjust', 'POST', ownerAToken, orgAId, {
        inventoryItemId: itemId,
        movementKey: 'adj-dmg-001',
        movementType: InventoryMovementType.DAMAGED,
        quantityDelta: 3,
        reason: 'Forklift pallet damage in aisle B'
      });
      assert.strictEqual(dmgAdj.status, 201);
      assert.strictEqual(dmgAdj.body.data.item.availableQuantity, 40);
      assert.strictEqual(dmgAdj.body.data.item.damagedQuantity, 8);

      // Duplicate movementKey rejected with 409 DUPLICATE_MOVEMENT
      const dupAdj = await apiRequest('/inventory/adjust', 'POST', ownerAToken, orgAId, {
        inventoryItemId: itemId,
        movementKey: 'adj-dmg-001',
        movementType: InventoryMovementType.DAMAGED,
        quantityDelta: 3,
        reason: 'Duplicate replay'
      });
      assert.strictEqual(dupAdj.status, 409);
      assert.strictEqual(dupAdj.body.error.code, 'DUPLICATE_MOVEMENT');

      // Verify immutable ledger blocks direct updateOne/deleteOne
      await assert.rejects(
        async () => {
          await InventoryMovementModel.updateOne({ movementKey: 'adj-dmg-001' }, { $set: { quantity: 999 } });
        },
        /immutable/i
      );
      await assert.rejects(
        async () => {
          await InventoryMovementModel.deleteOne({ movementKey: 'adj-dmg-001' });
        },
        /immutable/i
      );
    });

    it('handles concurrent stock reservations atomically without overselling or negative stock', async () => {
      // Currently WH-EAST has 40 available units of WH-SKU-001.
      // Fire 5 CONCURRENT reservations of 15 units each -> at most 2 can succeed (30 reserved, 10 available), 3 MUST fail with 409!
      const item = await InventoryItemModel.findOne({ organizationId: orgAId, warehouseId: whEastId, sku: 'WH-SKU-001' }).lean() as any;
      const itemId = item._id.toString();

      const results = await Promise.all(
        [1, 2, 3, 4, 5].map((i) =>
          apiRequest('/inventory/movements/order-event', 'POST', operatorAToken, orgAId, {
            inventoryItemId: itemId,
            movementKey: `conc-resv-${i}`,
            movementType: InventoryMovementType.CUSTOMER_ORDER_RESERVED,
            quantity: 15,
            referenceId: `ORD-CONC-${i}`,
            reason: `Concurrent checkout reservation #${i}`
          })
        )
      );

      const successes = results.filter((r) => r.status === 201);
      const conflicts = results.filter((r) => r.status === 409);

      assert.strictEqual(successes.length, 2, 'Exactly 2 reservations of 15 should succeed out of 40 available');
      assert.strictEqual(conflicts.length, 3, 'Remaining 3 concurrent reservations must safely fail with 409 INSUFFICIENT_STOCK');

      const afterConc = await InventoryItemModel.findById(itemId).lean() as any;
      assert.strictEqual(afterConc.availableQuantity, 10);
      assert.strictEqual(afterConc.reservedQuantity, 30);

      // Fulfill 10 reserved units & cancel 20 reserved units back to available -> available becomes 30, reserved becomes 0
      const fulfillRes = await apiRequest('/inventory/movements/order-event', 'POST', operatorAToken, orgAId, {
        inventoryItemId: itemId,
        movementKey: 'ord-fulfill-001',
        movementType: InventoryMovementType.ORDER_FULFILLED,
        quantity: 10,
        referenceId: 'ORD-CONC-1',
        reason: 'Shipped order to customer'
      });
      assert.strictEqual(fulfillRes.status, 201);

      const cancelOrdRes = await apiRequest('/inventory/movements/order-event', 'POST', operatorAToken, orgAId, {
        inventoryItemId: itemId,
        movementKey: 'ord-cancel-001',
        movementType: InventoryMovementType.ORDER_CANCELLED,
        quantity: 20,
        referenceId: 'ORD-CONC-2',
        reason: 'Customer cancelled before dispatch'
      });
      assert.strictEqual(cancelOrdRes.status, 201);
      assert.strictEqual(cancelOrdRes.body.data.item.availableQuantity, 30);
      assert.strictEqual(cancelOrdRes.body.data.item.reservedQuantity, 0);
    });
  });

  describe('5. Warehouse Transfers Integrity, Low-Stock Alerts, Reports & Audit Trail', () => {
    it('enforces transfer approval, holds destination stock in-transit until receipt confirmation, and records full audit history', async () => {
      // WH-EAST currently has 30 available units of WH-SKU-001. Transfer 20 units to WH-WEST.
      const createTrf = await apiRequest('/inventory/transfers', 'POST', operatorAToken, orgAId, {
        storeId: storeA1Id,
        sourceWarehouseId: whEastId,
        destinationWarehouseId: whWestId,
        sku: 'WH-SKU-001',
        quantity: 20,
        reason: 'Rebalance inventory to West Coast 3PL',
        submitForApproval: true,
        idempotencyKey: 'trf-idemp-001'
      });
      assert.strictEqual(createTrf.status, 201);
      const trfId = createTrf.body.data._id;
      assert.strictEqual(createTrf.body.data.status, WarehouseTransferStatus.PENDING_APPROVAL);

      // Cannot dispatch before approval (403)
      const earlyDispatch = await apiRequest(`/inventory/transfers/${trfId}/dispatch`, 'POST', operatorAToken, orgAId, {});
      assert.strictEqual(earlyDispatch.status, 403);

      // Operator cannot approve transfer (403)
      const opReview = await apiRequest(`/inventory/transfers/${trfId}/review`, 'POST', operatorAToken, orgAId, {
        action: 'APPROVE',
        reason: 'Unauthorized self-approval'
      });
      assert.strictEqual(opReview.status, 403);

      // Owner approves transfer
      const approveTrf = await apiRequest(`/inventory/transfers/${trfId}/review`, 'POST', ownerAToken, orgAId, {
        action: 'APPROVE',
        reason: 'Approved regional stock balancing'
      });
      assert.strictEqual(approveTrf.status, 200);
      assert.strictEqual(approveTrf.body.data.status, WarehouseTransferStatus.APPROVED);

      // Dispatch transfer: source drops 30 -> 10, destination has available=0 & inTransit=20!
      const dispatchTrf = await apiRequest(`/inventory/transfers/${trfId}/dispatch`, 'POST', operatorAToken, orgAId, {
        carrier: 'UPS Freight',
        trackingNumber: 'UPS-TRF-5544'
      });
      assert.strictEqual(dispatchTrf.status, 200);
      assert.strictEqual(dispatchTrf.body.data.sourceInventory.availableQuantity, 10);
      assert.strictEqual(dispatchTrf.body.data.destinationInventory.availableQuantity, 0); // NOT available yet!
      assert.strictEqual(dispatchTrf.body.data.destinationInventory.inTransitQuantity, 20);
      assert.strictEqual(dispatchTrf.body.data.destinationInventory.stockStatus, StockStatus.IN_TRANSIT);

      // Confirm receipt at WH-WEST: 18 accepted, 1 damaged, 1 missing (= 20)
      const receiveTrf = await apiRequest(`/inventory/transfers/${trfId}/receive`, 'POST', operatorAToken, orgAId, {
        receiptKey: 'trf-rcpt-001',
        acceptedQuantity: 18,
        damagedQuantity: 1,
        missingQuantity: 1,
        notes: 'Received at LA dock with 1 crushed unit and 1 short'
      });
      assert.strictEqual(receiveTrf.status, 200);
      assert.strictEqual(receiveTrf.body.data.transfer.status, WarehouseTransferStatus.RECEIVED);
      assert.strictEqual(receiveTrf.body.data.destinationInventory.availableQuantity, 18); // ONLY accepted added!
      assert.strictEqual(receiveTrf.body.data.destinationInventory.inTransitQuantity, 0);
      assert.strictEqual(receiveTrf.body.data.destinationInventory.damagedQuantity, 1);
      assert.strictEqual(receiveTrf.body.data.destinationInventory.missingQuantity, 1);

      // Check Low Stock Alerts: WH-EAST now has 10 available (<= 10 threshold -> LOW_STOCK) and NO automatic PO created!
      const poCountBeforeAlerts = await PurchaseOrderModel.countDocuments({ organizationId: orgAId });
      const alertsRes = await apiRequest('/inventory/alerts/low-stock', 'GET', ownerAToken, orgAId);
      assert.strictEqual(alertsRes.status, 200);
      assert.ok(alertsRes.body.data.totalAlerts >= 1);
      assert.strictEqual(alertsRes.body.data.suggestions[0].autoOrderCreated, false);
      const poCountAfterAlerts = await PurchaseOrderModel.countDocuments({ organizationId: orgAId });
      assert.strictEqual(poCountAfterAlerts, poCountBeforeAlerts, 'Reorder suggestions must never auto-create Purchase Orders');

      // Check Reports (Valuation, Aging, Discrepancies)
      const reportsRes = await apiRequest('/inventory/reports', 'GET', ownerAToken, orgAId);
      assert.strictEqual(reportsRes.status, 200);
      assert.strictEqual(reportsRes.body.data.valuation.totalAvailableUnits, 28); // 10 East + 18 West
      assert.strictEqual(reportsRes.body.data.discrepancies.totalDamagedOnReceipts, 5);
      assert.strictEqual(reportsRes.body.data.discrepancies.totalMissingOnReceipts, 2);

      // Verify full Audit Trail recorded
      const logs = await AuditLogModel.find({ organizationId: orgAId }).lean();
      const actions = new Set(logs.map((l: any) => l.action));
      assert.ok(actions.has('WAREHOUSE_CREATE'));
      assert.ok(actions.has('INVENTORY_RECEIPT_RECORD'));
      assert.ok(actions.has('INVENTORY_MANUAL_ADJUSTMENT_UNAUTHORIZED'));
      assert.ok(actions.has('INVENTORY_MANUAL_ADJUSTMENT'));
      assert.ok(actions.has('INVENTORY_CUSTOMER_ORDER_RESERVED'));
      assert.ok(actions.has('WAREHOUSE_TRANSFER_CREATE'));
      assert.ok(actions.has('WAREHOUSE_TRANSFER_REVIEW_UNAUTHORIZED'));
      assert.ok(actions.has('WAREHOUSE_TRANSFER_APPROVED'));
      assert.ok(actions.has('WAREHOUSE_TRANSFER_DISPATCHED'));
      assert.ok(actions.has('WAREHOUSE_TRANSFER_RECEIVED'));
    });
  });
});
