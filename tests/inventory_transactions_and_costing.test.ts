import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import http from 'http';
import appPkg from '../apps/api/dist/app.js';
const { createApp } = appPkg;
import envPkg from '../apps/api/dist/config/env.js';
const { config } = envPkg;
import {
  connectDatabase,
  disconnectDatabase,
  UserModel,
  OrganizationModel,
  MembershipModel,
  StoreModel,
  WarehouseModel,
  InventoryItemModel,
  InventoryMovementModel,
  InventoryReceiptModel,
  StockReservationModel
} from '@elvora/database';
import { StockStatus, calculateWeightedAverageCost } from '@elvora/shared';
import invServicePkg from '../apps/api/dist/modules/inventory/inventory.service.js';
const { migrateInventoryCostHistory } = invServicePkg;
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'elvora-dev-secret-key-change-in-production';

let replSet: MongoMemoryReplSet;
let server: http.Server;
let baseUrl: string;
let authToken: string;
let orgId: Types.ObjectId;
let userId: Types.ObjectId;
let storeId: Types.ObjectId;
let warehouseId: Types.ObjectId;
let itemId: Types.ObjectId;

async function postJson(path: string, body: Record<string, any>) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      'x-organization-id': orgId.toString()
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000)
  });
  const json = await res.json();
  return { status: res.status, body: json };
}

describe('Phase 2.10.2 — Reservation Transaction Safety & Weighted-Average Costing', () => {
  before(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    const uri = replSet.getUri();
    await connectDatabase(uri);
    await mongoose.connect(uri);
    server = http.createServer(createApp());
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await disconnectDatabase();
    await mongoose.disconnect();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    const collections = mongoose.connection.collections;
    for (const key of Object.keys(collections)) {
      await collections[key].deleteMany({});
    }

    const user = await UserModel.create({
      email: 'tx-test@elvora.io',
      passwordHash: 'hashed',
      name: 'TX Tester'
    });
    userId = user._id;

    const org = await OrganizationModel.create({
      name: 'TX Test Org',
      slug: 'tx-test-org',
      ownerId: user._id
    });
    orgId = org._id;

    await MembershipModel.create({
      userId: user._id,
      organizationId: org._id,
      role: 'OWNER'
    });

    const store = await StoreModel.create({
      organizationId: org._id,
      name: 'TX Store',
      slug: 'tx-store',
      currency: 'USD'
    });
    storeId = store._id;

    const warehouse = await WarehouseModel.create({
      organizationId: org._id,
      name: 'TX Warehouse',
      code: 'TX-WH-1',
      country: 'US',
      city: 'Austin',
      type: 'FULFILLMENT',
      status: 'ACTIVE'
    });
    warehouseId = warehouse._id;

    const item = await InventoryItemModel.create({
      organizationId: org._id,
      storeId: store._id,
      warehouseId: warehouse._id,
      sku: 'TX-SKU-001',
      availableQuantity: 10,
      sellableQuantity: 10,
      reservedQuantity: 0,
      damagedQuantity: 0,
      incomingQuantity: 0,
      inTransitQuantity: 0,
      missingQuantity: 0,
      reorderThreshold: 2,
      unitCost: 20,
      currency: 'USD',
      costBasisSource: 'WEIGHTED_AVERAGE',
      stockStatus: StockStatus.IN_STOCK,
      version: 1
    });
    itemId = item._id;

    authToken = jwt.sign(
      { userId: user._id.toString(), organizationId: org._id.toString(), role: 'OWNER' },
      config.sessionSecret,
      { expiresIn: '1h' }
    );
  });

  it('prevents overselling under concurrent reservation requests using MongoDB transactions', async () => {
    const requests = Array.from({ length: 5 }).map((_, idx) =>
      postJson('/api/v1/inventory/reservations', {
        inventoryItemId: itemId.toString(),
        orderReference: `ORD-CONC-${idx}`,
        reservationKey: `RESV-CONC-${idx}`,
        quantity: 4
      })
    );

    const responses = await Promise.all(requests);
    const successes = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    assert.equal(successes.length, 2); // 2 * 4 = 8 <= 10; 3rd would be 12 > 10
    assert.equal(conflicts.length, 3);

    const updatedItem = await InventoryItemModel.findById(itemId).lean();
    assert.equal(updatedItem?.availableQuantity, 2);
    assert.equal(updatedItem?.reservedQuantity, 8);
  });

  it('rejects duplicate reservationKey idempotently', async () => {
    const payload = {
      inventoryItemId: itemId.toString(),
      orderReference: 'ORD-DUP-1',
      reservationKey: 'RESV-DUP-KEY',
      quantity: 3
    };

    const res1 = await postJson('/api/v1/inventory/reservations', payload);
    assert.equal(res1.status, 201);

    const res2 = await postJson('/api/v1/inventory/reservations', payload);
    assert.equal(res2.status, 409);
    assert.equal(res2.body.error?.code, 'DUPLICATE_RESERVATION');

    const updatedItem = await InventoryItemModel.findById(itemId).lean();
    assert.equal(updatedItem?.availableQuantity, 7);
    assert.equal(updatedItem?.reservedQuantity, 3);
  });

  it('rolls back inventory and reservation changes if movement creation fails mid-transaction', async () => {
    const origCreate = InventoryMovementModel.create.bind(InventoryMovementModel);
    (InventoryMovementModel as any).create = async () => {
      throw new Error('Injected movement failure');
    };

    try {
      const res = await postJson('/api/v1/inventory/reservations', {
        inventoryItemId: itemId.toString(),
        orderReference: 'ORD-FAIL-1',
        reservationKey: 'RESV-FAIL-1',
        quantity: 5
      });

      assert.equal(res.status, 500);

      const itemAfter = await InventoryItemModel.findById(itemId).lean();
      assert.equal(itemAfter?.availableQuantity, 10);
      assert.equal(itemAfter?.reservedQuantity, 0);

      const resvCount = await StockReservationModel.countDocuments({ organizationId: orgId });
      assert.equal(resvCount, 0);
    } finally {
      (InventoryMovementModel as any).create = origCreate;
    }
  });

  it('supports partial fulfillment, full fulfillment, and release inside transactions', async () => {
    const createRes = await postJson('/api/v1/inventory/reservations', {
      inventoryItemId: itemId.toString(),
      orderReference: 'ORD-FLOW-1',
      reservationKey: 'RESV-FLOW-1',
      quantity: 6
    });
    assert.equal(createRes.status, 201);
    const reservationId = createRes.body.data.reservation._id;

    // Partial fulfill 2
    const fulfillRes = await postJson(`/api/v1/inventory/reservations/${reservationId}/fulfill`, {
      quantity: 2,
      fulfillmentKey: 'FULFILL-1'
    });
    assert.equal(fulfillRes.status, 200);
    assert.equal(fulfillRes.body.data.reservation.status, 'PARTIALLY_FULFILLED');

    // Release remaining 4
    const releaseRes = await postJson(`/api/v1/inventory/reservations/${reservationId}/release`, {
      actionKey: 'REL-1',
      reason: 'Customer reduced order'
    });
    assert.equal(releaseRes.status, 200);
    assert.equal(releaseRes.body.data.reservation.status, 'RELEASED');

    const finalItem = await InventoryItemModel.findById(itemId).lean();
    assert.equal(finalItem?.availableQuantity, 8); // 10 - 2 fulfilled
    assert.equal(finalItem?.reservedQuantity, 0);
  });

  it('calculates moving weighted-average cost accurately and handles zero/edge cases', () => {
    assert.equal(
      calculateWeightedAverageCost({
        existingQuantity: 10,
        existingUnitCost: 20,
        newReceiptQuantity: 10,
        newReceiptUnitCost: 30
      }),
      25
    );

    assert.equal(
      calculateWeightedAverageCost({
        existingQuantity: 0,
        existingUnitCost: 0,
        newReceiptQuantity: 5,
        newReceiptUnitCost: 12.5
      }),
      12.5
    );

    assert.equal(
      calculateWeightedAverageCost({
        existingQuantity: 10,
        existingUnitCost: 15,
        newReceiptQuantity: 0,
        newReceiptUnitCost: 99
      }),
      15
    );

    assert.throws(() =>
      calculateWeightedAverageCost({
        existingQuantity: -1,
        existingUnitCost: 10,
        newReceiptQuantity: 5,
        newReceiptUnitCost: 10
      })
    );
  });

  it('runs cost history migration idempotently with dry-run support', async () => {
    const legacyItem = await InventoryItemModel.create({
      organizationId: orgId,
      storeId,
      warehouseId,
      sku: 'LEGACY-SKU-1',
      availableQuantity: 5,
      sellableQuantity: 5,
      reservedQuantity: 0,
      damagedQuantity: 0,
      incomingQuantity: 0,
      inTransitQuantity: 0,
      missingQuantity: 0,
      reorderThreshold: 2,
      unitCost: 14,
      currency: 'USD',
      costBasisSource: 'UNKNOWN',
      stockStatus: StockStatus.IN_STOCK,
      version: 1
    });

    const dryRun = await migrateInventoryCostHistory({ organizationId: orgId.toString(), dryRun: true });
    assert.equal(dryRun.dryRun, true);
    assert.equal(dryRun.markedHistoricalCount, 1);

    const afterDry = await InventoryItemModel.findById(legacyItem._id).lean();
    assert.equal(afterDry?.costBasisSource, 'UNKNOWN');

    const realRun = await migrateInventoryCostHistory({ organizationId: orgId.toString(), dryRun: false });
    assert.equal(realRun.dryRun, false);
    assert.equal(realRun.markedHistoricalCount, 1);

    const afterReal = await InventoryItemModel.findById(legacyItem._id).lean();
    assert.equal(afterReal?.costBasisSource, 'MIGRATED_HISTORICAL');

    // Second run is idempotent
    const secondRun = await migrateInventoryCostHistory({ organizationId: orgId.toString(), dryRun: false });
    assert.equal(secondRun.markedHistoricalCount, 0);
    assert.equal(secondRun.skippedAlreadyMigratedCount, 2);
  });
});
