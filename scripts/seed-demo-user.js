const mongoose = require('mongoose');
const argon2 = require('argon2');

async function seed() {
  await mongoose.connect('mongodb://127.0.0.1:27017/elvora_os');
  const db = mongoose.connection;
  
  const hash = await argon2.hash('CorrectHorseBatteryStaple123!');
  
  // Upsert Operator User
  let user = await db.collection('users').findOne({ email: 'operator@elvora.ai' });
  if (!user) {
    const res = await db.collection('users').insertOne({
      name: 'Elena Rostova',
      email: 'operator@elvora.ai',
      passwordHash: hash,
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date()
    });
    user = { _id: res.insertedId, name: 'Elena Rostova', email: 'operator@elvora.ai' };
    console.log('Created user operator@elvora.ai');
  } else {
    await db.collection('users').updateOne(
      { _id: user._id },
      { $set: { passwordHash: hash } }
    );
    console.log('Updated password for operator@elvora.ai');
  }

  // Ensure Organization exists
  let org = await db.collection('organizations').findOne({ slug: 'elvora-global' });
  if (!org) {
    const res = await db.collection('organizations').insertOne({
      name: 'Elvora Global Fleet',
      slug: 'elvora-global',
      settings: {
        timezone: 'UTC',
        defaultCurrency: 'USD'
      },
      createdAt: new Date(),
      updatedAt: new Date()
    });
    org = { _id: res.insertedId, name: 'Elvora Global Fleet', slug: 'elvora-global' };
    console.log('Created org elvora-global');
  }

  // Ensure Membership
  let mem = await db.collection('memberships').findOne({
    userId: user._id,
    organizationId: org._id
  });
  if (!mem) {
    await db.collection('memberships').insertOne({
      userId: user._id,
      organizationId: org._id,
      role: 'OWNER',
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date()
    });
    console.log('Created membership as OWNER');
  }

  // Ensure Demo Store exists for visual testing
  let store = await db.collection('stores').findOne({ organizationId: org._id });
  if (!store) {
    await db.collection('stores').insertOne({
      organizationId: org._id,
      name: 'Elvora Nordic Flagship',
      slug: 'elvora-nordic-flagship',
      platform: 'SHOPIFY',
      country: 'SE',
      currency: 'EUR',
      status: 'ACTIVE',
      market: {
        countryCode: 'SE',
        currency: 'EUR',
        primaryLanguage: 'en',
        supportedLanguages: ['en', 'sv']
      },
      settings: {
        domain: 'nordic.elvora.store',
        autoSyncInventory: true,
        strictApprovalRequired: true,
        priceRoundingRule: 'ROUND_99'
      },
      createdAt: new Date(),
      updatedAt: new Date()
    });
    console.log('Created demo store');
  }

  await mongoose.disconnect();
  console.log('Seeding completed successfully!');
}

seed().catch(console.error);
