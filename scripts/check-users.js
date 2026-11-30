const mongoose = require('mongoose');

async function check() {
  await mongoose.connect('mongodb://127.0.0.1:27017/elvora_os');
  const users = await mongoose.connection.collection('users').find({}).toArray();
  console.log('USERS IN DB:', users.map(u => ({ id: u._id, email: u.email, name: u.name })));
  await mongoose.disconnect();
}

check().catch(console.error);
