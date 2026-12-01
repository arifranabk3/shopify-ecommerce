import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import appPkg from '../apps/api/dist/app.js';
import serverPkg from '../apps/api/dist/server.js';

const { createApp } = appPkg;
const { createShutdownHandler } = serverPkg;

describe('Phase 3.2.1 — Runtime Hardening Regression Tests', () => {
  it('executes graceful shutdown once, closes HTTP server and disconnects DB cleanly', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end('ok');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

    let disconnectCalls = 0;
    const exitCodes: number[] = [];

    const shutdown = createShutdownHandler(
      server,
      async () => {
        disconnectCalls += 1;
      },
      (code: number) => {
        exitCodes.push(code);
      }
    );

    // Trigger duplicate signals concurrently
    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);

    assert.equal(disconnectCalls, 1);
    assert.deepEqual(exitCodes, [0]);
    assert.equal(server.listening, false);
  });

  it('returns 503 on /api/v1/health/ready when database is not connected', async () => {
    const server = http.createServer(createApp());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };

    try {
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/v1/health/ready`);
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.success, false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('does not log raw mongodbUri in API or Worker startup files', () => {
    const apiServerSrc = fs.readFileSync(path.resolve('apps/api/src/server.ts'), 'utf8');
    const workerSrc = fs.readFileSync(path.resolve('apps/worker/src/worker.ts'), 'utf8');

    assert.ok(!apiServerSrc.includes('${config.mongodbUri}'), 'API server must not log config.mongodbUri');
    assert.ok(!workerSrc.includes('mongodbUri,'), 'Worker must not include mongodbUri in structured logs');
  });
});
