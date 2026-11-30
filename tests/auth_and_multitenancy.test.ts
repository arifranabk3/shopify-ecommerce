import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { 
  connectDatabase, 
  disconnectDatabase, 
  UserModel, 
  OrganizationModel, 
  MembershipModel, 
  StoreModel 
} from '@elvora/database';
import { 
  UserStatus, 
  OrganizationStatus, 
  MembershipRole, 
  MembershipStatus, 
  StorePlatform, 
  StoreStatus 
} from '@elvora/shared';
import { createApp } from '../apps/api/dist/app.js';
import { config } from '../apps/api/dist/config/env.js';

describe('Milestones 2 & 3: Security, Auth & Multi-Tenant Isolation Suite', () => {
  let mongod: MongoMemoryServer;
  let app: any;
  let server: any;
  let baseUrl: string;

  let tenantAUser: any;
  let tenantBUser: any;
  let tenantAOrg: any;
  let tenantBOrg: any;
  let tenantAStore: any;
  let tenantBStore: any;
  let tokenA: string;
  let tokenB: string;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await connectDatabase(uri);

    // Ensure indexes are built on fresh memory instance
    await Promise.all([
      UserModel.syncIndexes(),
      OrganizationModel.syncIndexes(),
      MembershipModel.syncIndexes(),
      StoreModel.syncIndexes()
    ]);

    app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const port = server.address().port;
        baseUrl = `http://localhost:${port}/api/v1`;
        resolve();
      });
    });

    // 1. Setup Tenant A
    const passHashA = await argon2.hash('SecurePassword123!', { type: argon2.argon2id });
    tenantAUser = await new UserModel({
      email: 'owner-a@test-elvora.ai',
      passwordHash: passHashA,
      name: 'Tenant A Owner',
      status: UserStatus.ACTIVE
    }).save();

    tenantAOrg = await new OrganizationModel({
      name: 'Organization Alpha',
      slug: 'test-org-alpha',
      ownerId: tenantAUser._id,
      status: OrganizationStatus.ACTIVE
    }).save();

    await new MembershipModel({
      organizationId: tenantAOrg._id,
      userId: tenantAUser._id,
      role: MembershipRole.OWNER,
      permissions: ['*'],
      status: MembershipStatus.ACTIVE
    }).save();

    tenantAStore = await new StoreModel({
      organizationId: tenantAOrg._id,
      name: 'Store Alpha US',
      slug: 'test-store-alpha',
      platform: StorePlatform.SHOPIFY,
      market: { countryCode: 'US', currency: 'USD', language: 'en', timezone: 'UTC' },
      status: StoreStatus.ACTIVE
    }).save();

    tokenA = jwt.sign({ userId: tenantAUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });

    // 2. Setup Tenant B
    const passHashB = await argon2.hash('SecurePassword456!', { type: argon2.argon2id });
    tenantBUser = await new UserModel({
      email: 'owner-b@test-elvora.ai',
      passwordHash: passHashB,
      name: 'Tenant B Owner',
      status: UserStatus.ACTIVE
    }).save();

    tenantBOrg = await new OrganizationModel({
      name: 'Organization Beta',
      slug: 'test-org-beta',
      ownerId: tenantBUser._id,
      status: OrganizationStatus.ACTIVE
    }).save();

    await new MembershipModel({
      organizationId: tenantBOrg._id,
      userId: tenantBUser._id,
      role: MembershipRole.OWNER,
      permissions: ['*'],
      status: MembershipStatus.ACTIVE
    }).save();

    tenantBStore = await new StoreModel({
      organizationId: tenantBOrg._id,
      name: 'Store Beta UK',
      slug: 'test-store-beta',
      platform: StorePlatform.SHOPIFY,
      market: { countryCode: 'GB', currency: 'GBP', language: 'en', timezone: 'UTC' },
      status: StoreStatus.ACTIVE
    }).save();

    tokenB = jwt.sign({ userId: tenantBUser._id.toString() }, config.sessionSecret, { expiresIn: '1h' });
  });

  after(async () => {
    if (server) server.close();
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  // --- 1. Authentication Tests ---
  it('Authentication: logs in successfully with valid Argon2id password', async () => {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner-a@test-elvora.ai', password: 'SecurePassword123!' })
    });
    const json = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(json.success, true);
    assert.ok(json.data.token);
    assert.strictEqual(json.data.user.email, 'owner-a@test-elvora.ai');
    assert.strictEqual(json.data.user.passwordHash, undefined, 'Never expose password hash');
  });

  it('Authentication: rejects login with incorrect password', async () => {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner-a@test-elvora.ai', password: 'WrongPassword!' })
    });
    const json = await res.json();
    assert.strictEqual(res.status, 401);
    assert.strictEqual(json.success, false);
    assert.strictEqual(json.error.code, 'INVALID_CREDENTIALS');
  });

  it('Authentication: rejects expired JWT session tokens', async () => {
    const expiredToken = jwt.sign(
      { userId: tenantAUser._id.toString() },
      config.sessionSecret,
      { expiresIn: '-10s' }
    );
    const res = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` }
    });
    const json = await res.json();
    assert.strictEqual(res.status, 401);
    assert.strictEqual(json.success, false);
  });

  // --- 2. Database Constraints & Uniqueness Tests ---
  it('Database Constraints: enforces unique constraint on email at DB level', async () => {
    const dupUser = new UserModel({
      email: 'owner-a@test-elvora.ai',
      passwordHash: 'dummy',
      name: 'Duplicate User',
      status: UserStatus.ACTIVE
    });
    await assert.rejects(async () => {
      await dupUser.save();
    }, /E11000.*dup key.*email/);
  });

  it('Database Constraints: enforces unique store slug per organization', async () => {
    const dupStore = new StoreModel({
      organizationId: tenantAOrg._id,
      name: 'Store Alpha Duplicate',
      slug: 'test-store-alpha',
      platform: StorePlatform.SHOPIFY,
      market: { countryCode: 'US', currency: 'USD', language: 'en', timezone: 'UTC' }
    });
    await assert.rejects(async () => {
      await dupStore.save();
    }, /E11000.*dup key.*slug/);
  });

  // --- 3. Multi-Tenant Organization Isolation Tests ---
  it('Tenant Isolation: blocks Tenant A from accessing Tenant B organization details', async () => {
    const res = await fetch(`${baseUrl}/organizations/${tenantBOrg._id}`, {
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'x-organization-id': tenantBOrg._id.toString() // Spoofed org header
      }
    });
    const json = await res.json();
    assert.strictEqual(res.status, 403, 'Cross-organization access must be forbidden');
    assert.strictEqual(json.success, false);
    assert.strictEqual(json.error.code, 'FORBIDDEN');
  });

  it('Tenant Isolation: requires active membership validation', async () => {
    const fakeOrgId = new Types.ObjectId().toString();
    const res = await fetch(`${baseUrl}/organizations/${fakeOrgId}`, {
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'x-organization-id': fakeOrgId
      }
    });
    const json = await res.json();
    assert.strictEqual(res.status, 403);
    assert.strictEqual(json.error.code, 'FORBIDDEN');
  });

  // --- 4. Multi-Store Isolation Tests ---
  it('Store Isolation: Tenant A cannot view stores belonging to Tenant B', async () => {
    const res = await fetch(`${baseUrl}/stores`, {
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'x-organization-id': tenantAOrg._id.toString()
      }
    });
    const json = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(json.data.length, 1);
    assert.strictEqual(json.data[0].id, tenantAStore._id.toString());
    const containsTenantBStore = json.data.some((s: any) => s.id === tenantBStore._id.toString());
    assert.strictEqual(containsTenantBStore, false, 'Tenant A must not see Tenant B store');
  });

  it('Store Isolation: Tenant A cannot operate on Tenant B store by ID', async () => {
    const res = await fetch(`${baseUrl}/stores/${tenantBStore._id}`, {
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'x-organization-id': tenantAOrg._id.toString()
      }
    });
    const json = await res.json();
    assert.strictEqual(res.status, 404, 'Store from different org must return 404 under store guard');
    assert.strictEqual(json.success, false);
  });

  // --- 5. Role Permissions (RBAC) Tests ---
  it('Role-Based Access Control: Viewer role is blocked from creating stores', async () => {
    // Add viewer user to Tenant A
    const viewer = await new UserModel({
      email: 'viewer@test-elvora.ai',
      passwordHash: await argon2.hash('ViewerPassword123!'),
      name: 'Tenant Viewer',
      status: UserStatus.ACTIVE
    }).save();

    await new MembershipModel({
      organizationId: tenantAOrg._id,
      userId: viewer._id,
      role: MembershipRole.VIEWER,
      permissions: ['stores:read'],
      status: MembershipStatus.ACTIVE
    }).save();

    const viewerToken = jwt.sign({ userId: viewer._id.toString() }, config.sessionSecret);

    const res = await fetch(`${baseUrl}/stores`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'x-organization-id': tenantAOrg._id.toString(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'Unauthorized Store',
        platform: 'SHOPIFY'
      })
    });
    const json = await res.json();
    assert.strictEqual(res.status, 403, 'Viewer cannot perform write operations');
    assert.strictEqual(json.error.code, 'FORBIDDEN');
  });
});
