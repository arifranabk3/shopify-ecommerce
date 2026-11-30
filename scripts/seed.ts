import dotenv from 'dotenv';
import path from 'node:path';
import argon2 from 'argon2';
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
  StoreStatus,
  ActorType,
  AuditResult
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function seed() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/elvora_os';
  console.log(`Connecting to ${uri}...`);
  await connectDatabase(uri);

  console.log('Seeding initial administrator user...');
  const adminEmail = 'admin@elvora.ai';
  let admin = await UserModel.findOne({ email: adminEmail });

  if (!admin) {
    const passwordHash = await argon2.hash('ElvoraAdmin2026!');
    admin = new UserModel({
      email: adminEmail,
      passwordHash,
      name: 'System Admin',
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date()
    });
    await admin.save();
    console.log('Admin user created.');
  }

  let org = await OrganizationModel.findOne({ slug: 'elvora-demo' });
  if (!org) {
    org = new OrganizationModel({
      name: 'Elvora Commerce Flagship',
      slug: 'elvora-demo',
      ownerId: admin._id,
      status: OrganizationStatus.ACTIVE,
      settings: {
        timezone: 'UTC',
        defaultCurrency: 'USD',
        defaultLanguage: 'en'
      }
    });
    await org.save();
    console.log('Flagship organization created.');
  }

  await MembershipModel.findOneAndUpdate(
    { organizationId: org._id, userId: admin._id },
    {
      organizationId: org._id,
      userId: admin._id,
      role: MembershipRole.OWNER,
      permissions: ['*'],
      status: MembershipStatus.ACTIVE
    },
    { upsert: true }
  );

  // Seed sample store
  let store = await StoreModel.findOne({ organizationId: org._id, slug: 'apparel-us' });
  if (!store) {
    store = new StoreModel({
      organizationId: org._id,
      name: 'Apex Apparel US',
      slug: 'apparel-us',
      platform: StorePlatform.SHOPIFY,
      domain: 'apex-apparel-us.myshopify.com',
      market: {
        countryCode: 'US',
        currency: 'USD',
        language: 'en',
        timezone: 'America/New_York'
      },
      status: StoreStatus.ACTIVE,
      settings: {
        approvalRequiredForPublishing: true,
        approvalRequiredForFinancialActions: true,
        automationMode: 'HYBRID',
        defaultProfitCurrency: 'USD'
      }
    });
    await store.save();
    console.log('Sample store created.');
  }

  await AuditEngine.record({
    organizationId: org._id,
    storeId: store._id,
    actorType: ActorType.SYSTEM,
    action: 'SYSTEM_SEED',
    resourceType: 'System',
    result: AuditResult.SUCCESS,
    metadata: { environment: 'development' }
  });

  console.log('Seed completed successfully!');
  await disconnectDatabase();
}

seed().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
