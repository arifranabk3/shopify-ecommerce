import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from '@elvora/database';
import { config } from './config/env';
import http from 'node:http';

const SHUTDOWN_TIMEOUT_MS = 10_000;

export function createShutdownHandler(
  server: http.Server,
  disconnect: () => Promise<void> = disconnectDatabase,
  exitFn: (code: number) => void = (code) => process.exit(code)
) {
  let isShuttingDown = false;

  return async function gracefulShutdown(signal: string) {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;
    console.log(`[API] Received ${signal}. Starting graceful shutdown...`);

    const forceTimer = setTimeout(() => {
      console.error('[API] Graceful shutdown timed out. Forcing exit.');
      exitFn(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceTimer.unref();

    try {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      await disconnect();
      clearTimeout(forceTimer);
      console.log('[API] Graceful shutdown complete.');
      exitFn(0);
    } catch (err: any) {
      clearTimeout(forceTimer);
      console.error('[API] Error during graceful shutdown:', err?.message || String(err));
      exitFn(1);
    }
  };
}

async function bootstrap() {
  try {
    await connectDatabase(config.mongodbUri);
    console.log('[Database] Connected successfully.');

    const app = createApp();
    const server = app.listen(config.port, config.host, () => {
      console.log(`[API] Elvora Commerce OS API server listening securely on http://${config.host}:${config.port}`);
      console.log('[API] Ready for reverse proxy routing.');
    });

    const shutdown = createShutdownHandler(server);
    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('SIGINT', () => void shutdown('SIGINT'));
  } catch (err: any) {
    console.error('[API] Failed to start server:', err?.message || String(err));
    process.exit(1);
  }
}

if (require.main === module) {
  void bootstrap();
}
