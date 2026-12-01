import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import jwt from 'jsonwebtoken';
import {
  connectDatabase,
  disconnectDatabase,
  UserModel,
  OrganizationModel,
  MembershipModel,
  StoreModel,
  WarehouseModel,
  InventoryItemModel,
  PurchaseOrderModel
} from '@elvora/database';
import {
  MembershipRole,
  MembershipStatus,
  UserStatus,
  WarehouseType,
  StockStatus,
  calculateStockAvailability,
  calculateDetailedInventoryValuation,
  analyzeStockIntelligence,
  generateDetailedReorderRecommendations
} from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import { config } from '../apps/api/dist/config/env.js';

describe('Phase 2.10 — Inventory Operations & Stock Intelligence Suite', () => {
  let mongoServer: MongoMemoryReplSet;
  let server: any;
  let baseUrl: string;

  let orgAId: string;
  let orgBId: string;
  let storeAId: string;
  let storeBId: string;
  let whA1Id: string;
  let whA2Id: string;
  let whBId: string;
  let itemA1Id: string;
  let itemA2Id: string;

  let ownerAToken: string;
  let operatorAToken: string;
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
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await connectDatabase(mongoServer.getUri());

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
        resolve();
      });
    });

    const [ownerA, operatorA, ownerB] = await UserModel.create([
      { name: 'Owner A', email: 'owner-210-a@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE },
      { name: 'Operator A', email: 'op-210-a@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE },
      { name: 'Owner B', email: 'owner-210-b@elvora.ai', passwordHash: 'hashed', status: UserStatus.ACTIVE }
    ]);

    const [orgA, orgB] = await OrganizationModel.create([
      { name: 'Org A 210', slug: 'org-a-210', ownerId: ownerA._id },
      { name: 'Org B 210', slug: 'org-b-210', ownerId: ownerB._id }
    ]);
    orgAId = orgA._id.toString();
    orgBId = orgB._id.toString();

    await MembershipModel.create([
      { organizationId: orgA._id, userId: ownerA._id, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE },
      { organizationId: orgA._id, userId: operatorA._id, role: MembershipRole.OPERATOR, status: MembershipStatus.ACTIVE },
      { organizationId: orgB._id, userId: ownerB._id, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE }
    ]);

    ownerAToken = jwt.sign({ userId: ownerA._id.toString() }, config.sessionSecret, { expiresIn: '2h' });
    operatorAToken = jwt.sign({ userId: operatorA._id.toString() }, config.sessionSecret, { expiresIn: '2h' });
    ownerBToken = jwt.sign({ userId: ownerB._id.toString() }, config.sessionSecret, { expiresIn: '2h' });

    const [storeA, storeB] = await StoreModel.create([
      { organizationId: orgA._id, name: 'Alpha Store', slug: 'alpha-210', country: 'US', currency: 'USD', platform: 'SHOPIFY' },
      { organizationId: orgB._id, name: 'Beta Store', slug: 'beta-210', country: 'DE', currency: 'EUR', platform: 'SHOPIFY' }
    ]);
    storeAId = storeA._id.toString();
    storeBId = storeB._id.toString();

    const [whA1, whA2, whB] = await WarehouseModel.create([
      { organizationId: orgA._id, code: 'WH-A1', name: 'East Hub', country: 'US', city: 'Newark', warehouseType: WarehouseType.OWN_WAREHOUSE, storeIds: [storeA._id] },
      { organizationId: orgA._id, code: 'WH-A2', name: 'West Hub', country: 'US', city: 'LA', warehouseType: WarehouseType.OWN_WAREHOUSE, storeIds: [storeA._id] },
      { organizationId: orgB._id, code: 'WH-B1', name: 'Berlin Hub', country: 'DE', city: 'Berlin', warehouseType: WarehouseType.OWN_WAREHOUSE, storeIds: [storeB._id] }
    ]);
    whA1Id = whA1._id.toString();
    whA2Id = whA2._id.toString();
    whBId = whB._id.toString();

    const [i1, i2] = await InventoryItemModel.create([
      {
        organizationId: orgA._id,
        storeId: storeA._id,
        warehouseId: whA1._id,
        sku: 'SKU-210-USD',
        availableQuantity: 30,
        sellableQuantity: 30,
        reservedQuantity: 0,
        damagedQuantity: 2,
        incomingQuantity: 15,
        inTransitQuantity: 5,
        reorderThreshold: 10,
        unitCost: 20,
        currency: 'USD',
        stockStatus: StockStatus.IN_STOCK,
        lastStockVerificationAt: new Date(Date.now() - 100 * 86400000)
      },
      {
        organizationId: orgA._id,
        storeId: storeA._id,
        warehouseId: whA2._id,
        sku: 'SKU-210-EUR',
        availableQuantity: 5,
        sellableQuantity: 5,
        reservedQuantity: 0,
        damagedQuantity: 0,
        incomingQuantity: 0,
        inTransitQuantity: 0,
        reorderThreshold: 10,
        unitCost: 10,
        currency: 'EUR',
        stockStatus: StockStatus.LOW_STOCK
      }
    ]);
    itemA1Id = i1._id.toString();
    itemA2Id = i2._id.toString();
  });

  after(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectDatabase();
    if (mongoServer) await mongoServer.stop();
  });

  describe('1. Stock Availability & Multi-Currency Valuation', () => {
    it('calculates Available = Physical - Reserved - Damaged and excludes incoming/in-transit', () => {
      const res = calculateStockAvailability({
        physicalStock: 32,
        reservedStock: 5,
        damagedStock: 2,
        incomingStock: 15,
        inTransitStock: 5
      });
      assert.strictEqual(res.availableStock, 25);
      assert.strictEqual(res.incomingStock, 15);
      assert.strictEqual(res.inTransitStock, 5);
    });

    it('rejects mixing currencies without explicit exchange rate and converts when rate is provided', async () => {
      const noRate = await apiRequest('/inventory/valuation?targetCurrency=USD', 'GET', ownerAToken, orgAId);
      assert.strictEqual(noRate.status, 400);
      assert.strictEqual(noRate.body.error.code, 'CURRENCY_MISMATCH');

      const withRate = await apiRequest(
        `/inventory/valuation?targetCurrency=USD&exchangeRates=${encodeURIComponent(JSON.stringify({ EUR: 1.1 }))}`,
        'GET',
        ownerAToken,
        orgAId
      );
      assert.strictEqual(withRate.status, 200);
      // USD: (30+2)*20 = 640; EUR: 5*10 = 50 * 1.1 = 55 -> total 695
      assert.strictEqual(withRate.body.data.convertedTotal.totalInventoryValue, 695);
    });
  });

  describe('2. Concurrent Reservations, Overselling Prevention, Partial Fulfillment, Release & Cancel', () => {
    it('prevents overselling under concurrent reservation requests', async () => {
      // itemA1 has 30 available. Fire 4 concurrent reservations of 12 each -> 2 succeed (24), 2 fail (409)
      const results = await Promise.all(
        [1, 2, 3, 4].map((i) =>
          apiRequest('/inventory/reservations', 'POST', operatorAToken, orgAId, {
            inventoryItemId: itemA1Id,
            orderReference: `ORD-CONC-${i}`,
            reservationKey: `resv-conc-${i}`,
            quantity: 12
          })
        )
      );

      const ok = results.filter((r) => r.status === 201);
      const conflict = results.filter((r) => r.status === 409);
      assert.strictEqual(ok.length, 2);
      assert.strictEqual(conflict.length, 2);

      const resv1Id = ok[0].body.data.reservation._id;
      const resv2Id = ok[1].body.data.reservation._id;

      // Partial fulfillment of resv1 (7 of 12)
      const pf = await apiRequest(`/inventory/reservations/${resv1Id}/fulfill`, 'POST', operatorAToken, orgAId, {
        fulfillmentKey: 'fulfill-part-1',
        quantity: 7
      });
      assert.strictEqual(pf.status, 200);
      assert.strictEqual(pf.body.data.reservation.status, 'PARTIALLY_FULFILLED');

      // Duplicate fulfillmentKey rejected with 409
      const dupPf = await apiRequest(`/inventory/reservations/${resv1Id}/fulfill`, 'POST', operatorAToken, orgAId, {
        fulfillmentKey: 'fulfill-part-1',
        quantity: 5
      });
      assert.strictEqual(dupPf.status, 409);

      // Release remaining 5 of resv1 back to available
      const rel = await apiRequest(`/inventory/reservations/${resv1Id}/release`, 'POST', operatorAToken, orgAId, {
        actionKey: 'rel-1',
        reason: 'Customer reduced order quantity'
      });
      assert.strictEqual(rel.status, 200);
      assert.strictEqual(rel.body.data.reservation.status, 'RELEASED');

      // Cancel resv2 (releases all 12 back to available)
      const can = await apiRequest(`/inventory/reservations/${resv2Id}/cancel`, 'POST', operatorAToken, orgAId, {
        actionKey: 'can-2',
        reason: 'Order cancelled by customer'
      });
      assert.strictEqual(can.status, 200);
      assert.strictEqual(can.body.data.reservation.status, 'CANCELLED');

      // Final availableQuantity: 30 - 7 fulfilled = 23
      const itemAfter = await InventoryItemModel.findById(itemA1Id).lean() as any;
      assert.strictEqual(itemAfter.availableQuantity, 23);
      assert.strictEqual(itemAfter.reservedQuantity, 0);
    });
  });

  describe('3. Stock Intelligence, Missing Sales History & Draft-Only Reorder Recommendations', () => {
    it('does not fabricate turnover when sales history is missing and never auto-creates POs on reorder', async () => {
      const intelRes = await apiRequest('/inventory/intelligence', 'GET', ownerAToken, orgAId);
      assert.strictEqual(intelRes.status, 200);
      const eurRow = intelRes.body.data.itemsWithTurnover.find((x: any) => x.sku === 'SKU-210-EUR');
      assert.strictEqual(eurRow.turnoverStatus, 'INSUFFICIENT_SALES_HISTORY');
      assert.strictEqual(eurRow.inventoryTurnover, null);

      const poCountBefore = await PurchaseOrderModel.countDocuments({ organizationId: orgAId });
      const recRes = await apiRequest('/inventory/reorder-recommendations', 'GET', ownerAToken, orgAId);
      assert.strictEqual(recRes.status, 200);
      assert.strictEqual(recRes.body.data.totalRecommendations, 1);
      assert.strictEqual(recRes.body.data.recommendations[0].sku, 'SKU-210-EUR');
      assert.strictEqual(recRes.body.data.recommendations[0].isDraftOnly, true);
      assert.strictEqual(recRes.body.data.recommendations[0].autoOrderCreated, false);
      const poCountAfter = await PurchaseOrderModel.countDocuments({ organizationId: orgAId });
      assert.strictEqual(poCountAfter, poCountBefore);
    });

    it('enforces tenant and warehouse isolation across availability and reservations', async () => {
      // Org B cannot reserve Org A inventory item
      const crossResv = await apiRequest('/inventory/reservations', 'POST', ownerBToken, orgBId, {
        inventoryItemId: itemA1Id,
        orderReference: 'ORD-CROSS',
        reservationKey: 'resv-cross',
        quantity: 1
      });
      assert.strictEqual(crossResv.status, 404);

      // Org A querying Org B warehouse returns 404
      const crossWh = await apiRequest(`/inventory/availability?warehouseId=${whBId}`, 'GET', ownerAToken, orgAId);
      assert.strictEqual(crossWh.status, 404);
    });
  });
});
