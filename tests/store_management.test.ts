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
  AuditLogModel 
} from '@elvora/database';
import { MembershipRole, MembershipStatus, UserStatus, StoreStatus, StorePlatform } from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import jwt from 'jsonwebtoken';
import { config } from '../apps/api/dist/config/env.js';

describe('Store Management Module: Multi-Store, Audit & Isolation Suite', () => {
  let mongod: MongoMemoryServer;
  let app: any;
  let server: any;
  let baseUrl: string;

  // Test Entities
  let ownerUser: any;
  let viewerUser: any;
  let orgA: any;
  let orgB: any;
  let ownerToken: string;
  let viewerToken: string;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());

    app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}/api/v1`;
        resolve();
      });
    });

    // Create Owner User & Org A
    ownerUser = new UserModel({
      email: 'owner@fleet.local',
      passwordHash: 'dummy-hash',
      name: 'Owner Fleet',
      status: UserStatus.ACTIVE
    });
    await ownerUser.save();

    orgA = new OrganizationModel({
      name: 'Org Fleet A',
      slug: 'org-fleet-a',
      ownerId: ownerUser._id
    });
    await orgA.save();

    await new MembershipModel({
      organizationId: orgA._id,
      userId: ownerUser._id,
      role: MembershipRole.OWNER,
      permissions: ['*'],
      status: MembershipStatus.ACTIVE
    }).save();

    // Create Viewer User in Org A
    viewerUser = new UserModel({
      email: 'viewer@fleet.local',
      passwordHash: 'dummy-hash',
      name: 'Viewer Fleet',
      status: UserStatus.ACTIVE
    });
    await viewerUser.save();

    await new MembershipModel({
      organizationId: orgA._id,
      userId: viewerUser._id,
      role: MembershipRole.VIEWER,
      permissions: ['read:stores'],
      status: MembershipStatus.ACTIVE
    }).save();

    // Create Org B (Another tenant)
    orgB = new OrganizationModel({
      name: 'Org Fleet B',
      slug: 'org-fleet-b',
      ownerId: ownerUser._id
    });
    await orgB.save();

    await new MembershipModel({
      organizationId: orgB._id,
      userId: ownerUser._id,
      role: MembershipRole.OWNER,
      permissions: ['*'],
      status: MembershipStatus.ACTIVE
    }).save();

    ownerToken = jwt.sign({ userId: ownerUser._id.toString() }, config.sessionSecret);
    viewerToken = jwt.sign({ userId: viewerUser._id.toString() }, config.sessionSecret);
  });

  after(async () => {
    if (server) server.close();
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  let createdStoreId: string;

  it('Store Creation: Owner can create stores across different countries & currencies with audit record', async () => {
    const res = await fetch(`${baseUrl}/stores`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Elvora UK Apparel',
        domain: 'elvora-uk.myshopify.com',
        platform: 'SHOPIFY',
        market: {
          countryCode: 'GB',
          currency: 'GBP',
          language: 'en',
          timezone: 'Europe/London'
        }
      })
    });

    assert.strictEqual(res.status, 201);
    const json = await res.json();
    assert.strictEqual(json.success, true);
    assert.strictEqual(json.data.name, 'Elvora UK Apparel');
    assert.strictEqual(json.data.market.countryCode, 'GB');
    assert.strictEqual(json.data.market.currency, 'GBP');
    assert.strictEqual(json.data.status, StoreStatus.ACTIVE);

    createdStoreId = json.data.id;

    // Verify audit log
    const log = await AuditLogModel.findOne({
      action: 'STORE_CREATE',
      resourceId: createdStoreId
    });
    assert.ok(log);
    assert.strictEqual(log.organizationId.toString(), orgA._id.toString());
  });

  it('Store Creation: Creates second store in different market (Germany / EUR)', async () => {
    const res = await fetch(`${baseUrl}/stores`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Elvora Germany Store',
        domain: 'elvora-de.myshopify.com',
        platform: 'SHOPIFY',
        market: {
          countryCode: 'DE',
          currency: 'EUR',
          language: 'de',
          timezone: 'Europe/Berlin'
        }
      })
    });

    assert.strictEqual(res.status, 201);
    const json = await res.json();
    assert.strictEqual(json.data.market.countryCode, 'DE');
    assert.strictEqual(json.data.market.currency, 'EUR');
  });

  it('RBAC Enforcement: Viewer cannot create a store', async () => {
    const res = await fetch(`${baseUrl}/stores`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'x-organization-id': orgA._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Hacked Store'
      })
    });

    assert.strictEqual(res.status, 403);
    const json = await res.json();
    assert.strictEqual(json.error.code, 'FORBIDDEN');
  });

  it('Store Filtering & Search: Supports searching and country filtering with pagination', async () => {
    // 1. Search by keyword
    const resSearch = await fetch(`${baseUrl}/stores?search=Germany`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(resSearch.status, 200);
    const jsonSearch = await resSearch.json();
    assert.strictEqual(jsonSearch.data.length, 1);
    assert.strictEqual(jsonSearch.data[0].name, 'Elvora Germany Store');

    // 2. Filter by countryCode DE
    const resCountry = await fetch(`${baseUrl}/stores?country=DE`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(resCountry.status, 200);
    const jsonCountry = await resCountry.json();
    assert.strictEqual(jsonCountry.data.length, 1);
    assert.strictEqual(jsonCountry.data[0].market.countryCode, 'DE');

    // 3. Pagination verification
    const resPage = await fetch(`${baseUrl}/stores?limit=1&page=1`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });
    assert.strictEqual(resPage.status, 200);
    const jsonPage = await resPage.json();
    assert.strictEqual(jsonPage.data.length, 1);
    assert.strictEqual(jsonPage.meta.total, 2);
    assert.strictEqual(jsonPage.meta.pages, 2);
  });

  it('Store Details: Retrieves store by ID and verifies tenant guard', async () => {
    const res = await fetch(`${baseUrl}/stores/${createdStoreId}`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString()
      }
    });

    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.data.id, createdStoreId);
    assert.strictEqual(json.data.name, 'Elvora UK Apparel');
  });

  it('Tenant Boundary: Org B cannot access Org A store by ID', async () => {
    const res = await fetch(`${baseUrl}/stores/${createdStoreId}`, {
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgB._id.toString()
      }
    });

    // Blocked by storeGuardMiddleware
    assert.strictEqual(res.status, 404);
    const json = await res.json();
    assert.strictEqual(json.error.code, 'STORE_NOT_FOUND');
  });

  it('Store Editing: Manager/Admin can update store domain and market attributes with audit', async () => {
    const res = await fetch(`${baseUrl}/stores/${createdStoreId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Elvora UK Flagship',
        domain: 'flagship.elvora.co.uk'
      })
    });

    assert.strictEqual(res.status, 200);
    const json = await res.json();
    assert.strictEqual(json.data.name, 'Elvora UK Flagship');
    assert.strictEqual(json.data.domain, 'flagship.elvora.co.uk');

    const updateAudit = await AuditLogModel.findOne({
      action: 'STORE_UPDATE',
      resourceId: createdStoreId
    });
    assert.ok(updateAudit);
  });

  it('Store Status Transitions: Can transition between ACTIVE, PAUSED and ARCHIVED with audit', async () => {
    // 1. Transition to PAUSED
    const resPause = await fetch(`${baseUrl}/stores/${createdStoreId}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: StoreStatus.PAUSED })
    });
    assert.strictEqual(resPause.status, 200);
    const jsonPause = await resPause.json();
    assert.strictEqual(jsonPause.data.status, StoreStatus.PAUSED);

    // 2. Transition to ARCHIVED
    const resArchive = await fetch(`${baseUrl}/stores/${createdStoreId}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'x-organization-id': orgA._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: StoreStatus.ARCHIVED })
    });
    assert.strictEqual(resArchive.status, 200);
    const jsonArchive = await resArchive.json();
    assert.strictEqual(jsonArchive.data.status, StoreStatus.ARCHIVED);

    // Verify status audit logs
    const statusAudits = await AuditLogModel.find({
      action: 'STORE_STATUS_CHANGE',
      resourceId: createdStoreId
    });
    assert.strictEqual(statusAudits.length, 2);
  });
});
