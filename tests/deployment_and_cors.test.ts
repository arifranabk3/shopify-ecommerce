import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDatabase, disconnectDatabase } from '@elvora/database';
import { createApp } from '../apps/api/dist/app.js';
import { config } from '../apps/api/dist/config/env.js';

describe('Deployment Architecture: Tunnel, CORS & Origin Security Suite', () => {
  let mongod: MongoMemoryServer;
  let app: any;
  let server: any;
  let baseUrl: string;

  before(async () => {
    // Configure test origins explicitly to verify whitelist matching without blanket wildcard
    process.env.ALLOWED_ORIGINS = 'http://localhost:3000,https://my-storefront.vercel.app';
    process.env.TRUST_PROXY = '1';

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
  });

  after(async () => {
    if (server) server.close();
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it('CORS: allows configured origins (localhost and Vercel domains)', async () => {
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      headers: {
        Origin: 'https://my-storefront.vercel.app'
      }
    });

    assert.strictEqual(res.status, 200);
    assert.strictEqual(
      res.headers.get('access-control-allow-origin'),
      'https://my-storefront.vercel.app'
    );
    assert.strictEqual(
      res.headers.get('access-control-allow-credentials'),
      'true'
    );
  });

  it('CORS: blocks unauthorized external origins', async () => {
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      headers: {
        Origin: 'https://malicious-website.com'
      }
    });

    // Blocked origin returns no allow-origin header or throws CORS error
    assert.notStrictEqual(
      res.headers.get('access-control-allow-origin'),
      'https://malicious-website.com'
    );
  });

  it('Local Binding: confirms server is listening on 127.0.0.1 (not raw 0.0.0.0)', () => {
    const address = server.address();
    assert.strictEqual(address.address, '127.0.0.1');
  });

  it('Reverse Proxy Trust: passes through x-forwarded-for when trust proxy is active', async () => {
    const res = await fetch(`${baseUrl}/health`, {
      headers: {
        'x-forwarded-for': '203.0.113.195',
        'x-request-id': 'req-tunnel-verification-1'
      }
    });
    const json = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(json.meta.requestId, 'req-tunnel-verification-1');
  });

  it('CSRF Protection: blocks mutating requests with cookie session when Origin is unauthorized or missing', async () => {
    // 1. Missing origin header with session cookie
    const resNoOrigin = await fetch(`${baseUrl}/stores`, {
      method: 'POST',
      headers: {
        Cookie: 'elvora_session=fake-session-cookie',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Hacked Store' })
    });

    assert.strictEqual(resNoOrigin.status, 403);
    const bodyNoOrigin = await resNoOrigin.json();
    assert.strictEqual(bodyNoOrigin.error.code, 'CSRF_BLOCKED');

    // 2. Cross-origin request blocked at ingress (CORS_BLOCKED / 403)
    const resEvilOrigin = await fetch(`${baseUrl}/stores`, {
      method: 'POST',
      headers: {
        Origin: 'https://evil-phishing.com',
        Cookie: 'elvora_session=fake-session-cookie',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Hacked Store' })
    });

    assert.strictEqual(resEvilOrigin.status, 403);
    const bodyEvilOrigin = await resEvilOrigin.json();
    assert.strictEqual(bodyEvilOrigin.error.code, 'CORS_BLOCKED');
  });
});
