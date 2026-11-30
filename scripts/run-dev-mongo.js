const { MongoMemoryServer } = require('mongodb-memory-server');
const fs = require('fs');

async function run() {
  const mongod = await MongoMemoryServer.create({
    instance: {
      port: 27017,
      dbName: 'elvora_os'
    }
  });
  const uri = mongod.getUri();
  console.log('[Dev Mongo] Running on', uri);
  fs.writeFileSync('.dev-mongo.json', JSON.stringify({ uri }));
}

run().catch(console.error);
