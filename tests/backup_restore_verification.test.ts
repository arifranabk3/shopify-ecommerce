import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import {
  connectDatabase,
  disconnectDatabase,
  OrganizationModel,
  StoreModel,
  InventoryItemModel,
  StockReservationModel
} from '@elvora/database';
import { StockStatus } from '@elvora/shared';

describe('Phase 3.3 — Isolated Backup & Restore Verification Drill', () => {
  let replSet: MongoMemoryReplSet;

  before(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await connectDatabase(replSet.getUri('elvora_source_test'));
  });

  after(async () => {
    await disconnectDatabase();
    if (replSet) {
      await replSet.stop();
    }
  });

  it('exports collections + indexes from source DB, restores to separate DB, and verifies tenant data & transactions', async () => {
    // 1. Seed two isolated tenants in source test DB
    const ownerA = new Types.ObjectId();
    const ownerB = new Types.ObjectId();

    const [orgA, orgB] = await OrganizationModel.create([
      { name: 'Tenant A', slug: 'tenant-a-dr', ownerId: ownerA },
      { name: 'Tenant B', slug: 'tenant-b-dr', ownerId: ownerB }
    ]);

    const [storeA, storeB] = await StoreModel.create([
      { organizationId: orgA._id, name: 'Store A', slug: 'store-a-dr', currency: 'USD' },
      { organizationId: orgB._id, name: 'Store B', slug: 'store-b-dr', currency: 'EUR' }
    ]);

    await InventoryItemModel.create([
      {
        organizationId: orgA._id,
        storeId: storeA._id,
        sku: 'DR-SKU-A',
        availableQuantity: 25,
        sellableQuantity: 25,
        reservedQuantity: 0,
        damagedQuantity: 0,
        incomingQuantity: 0,
        inTransitQuantity: 0,
        missingQuantity: 0,
        reorderThreshold: 5,
        unitCost: 15,
        currency: 'USD',
        costBasisSource: 'WEIGHTED_AVERAGE',
        stockStatus: StockStatus.IN_STOCK,
        version: 1
      },
      {
        organizationId: orgB._id,
        storeId: storeB._id,
        sku: 'DR-SKU-B',
        availableQuantity: 10,
        sellableQuantity: 10,
        reservedQuantity: 0,
        damagedQuantity: 0,
        incomingQuantity: 0,
        inTransitQuantity: 0,
        missingQuantity: 0,
        reorderThreshold: 2,
        unitCost: 30,
        currency: 'EUR',
        costBasisSource: 'WEIGHTED_AVERAGE',
        stockStatus: StockStatus.IN_STOCK,
        version: 1
      }
    ]);

    // Ensure indexes are built on source collections
    await Promise.all([
      OrganizationModel.syncIndexes(),
      StoreModel.syncIndexes(),
      InventoryItemModel.syncIndexes(),
      StockReservationModel.syncIndexes()
    ]);

    // 2. Logical in-memory backup (no backup files left on disk)
    const sourceDb = mongoose.connection.db!;
    const sourceCollections = await sourceDb.listCollections().toArray();
    const snapshot: Array<{
      name: string;
      docs: any[];
      indexes: any[];
    }> = [];

    for (const col of sourceCollections) {
      const collection = sourceDb.collection(col.name);
      const docs = await collection.find({}).toArray();
      const indexes = await collection.indexes();
      snapshot.push({ name: col.name, docs, indexes });
    }

    assert.ok(snapshot.length >= 3, 'Expected seeded collections in logical backup');

    // 3. Restore into a completely separate database on the replica set
    const restoreDb = mongoose.connection.useDb('elvora_restore_verify', { useCache: false }).db!;
    await restoreDb.dropDatabase();

    for (const entry of snapshot) {
      const targetCol = restoreDb.collection(entry.name);
      if (entry.docs.length > 0) {
        await targetCol.insertMany(entry.docs);
      }
      for (const idx of entry.indexes) {
        if (idx.name === '_id_') continue;
        const { key, name, unique, sparse, expireAfterSeconds, partialFilterExpression } = idx;
        const opts: Record<string, any> = { name };
        if (unique) opts.unique = true;
        if (sparse) opts.sparse = true;
        if (typeof expireAfterSeconds === 'number') opts.expireAfterSeconds = expireAfterSeconds;
        if (partialFilterExpression) opts.partialFilterExpression = partialFilterExpression;
        await targetCol.createIndex(key, opts);
      }
    }

    // 4. Verify collections, document counts, indexes, and tenant isolation
    const restoredCols = await restoreDb.listCollections().toArray();
    assert.equal(restoredCols.length, snapshot.length);

    const restoredItemsCol = restoreDb.collection(InventoryItemModel.collection.name);
    const tenantAItems = await restoredItemsCol.find({ organizationId: orgA._id }).toArray();
    const tenantBItems = await restoredItemsCol.find({ organizationId: orgB._id }).toArray();
    assert.equal(tenantAItems.length, 1);
    assert.equal(tenantAItems[0].sku, 'DR-SKU-A');
    assert.equal(tenantBItems.length, 1);
    assert.equal(tenantBItems[0].sku, 'DR-SKU-B');

    const restoredIndexes = await restoredItemsCol.indexes();
    assert.ok(restoredIndexes.length >= 2, 'Restored collection must preserve secondary indexes');

    // 5. Verify multi-document transaction integrity on restored database
    const session = await mongoose.startSession();
    try {
      await assert.rejects(async () => {
        await session.withTransaction(async () => {
          await restoredItemsCol.updateOne(
            { _id: tenantAItems[0]._id },
            { $inc: { availableQuantity: -5, reservedQuantity: 5 } },
            { session }
          );
          throw new Error('Simulated post-restore transaction abort');
        });
      }, /Simulated post-restore transaction abort/);
    } finally {
      await session.endSession();
    }

    const afterRollback = await restoredItemsCol.findOne({ _id: tenantAItems[0]._id });
    assert.equal(afterRollback?.availableQuantity, 25, 'Transaction rollback must preserve restored stock');
    assert.equal(afterRollback?.reservedQuantity, 0);
  });
});
