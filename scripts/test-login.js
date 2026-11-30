const http = require('http');

const data = JSON.stringify({
  email: 'admin@elvora.ai',
  password: 'Password123!'
});

const req = http.request({
  hostname: '127.0.0.1',
  port: 4000,
  path: '/api/v1/auth/login',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': data.length
  }
}, res => {
  let body = '';
  res.on('data', d => body += d);
  res.on('end', () => {
    console.log('STATUS:', res.statusCode);
    console.log('BODY:', body);
  });
});

req.on('error', e => console.error('ERR:', e));
req.write(data);
req.end();
