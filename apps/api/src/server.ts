import { createApp } from './app';
import { connectDatabase } from '@elvora/database';
import { config } from './config/env';

async function bootstrap() {
  try {
    await connectDatabase(config.mongodbUri);
    console.log(`[Database] Connected successfully to ${config.mongodbUri}`);

    const app = createApp();
    app.listen(config.port, config.host, () => {
      console.log(`[API] Elvora Commerce OS API server listening securely on http://${config.host}:${config.port}`);
      console.log(`[API] Ready for Cloudflare Tunnel / Local reverse proxy routing.`);
    });
  } catch (err) {
    console.error('[API] Failed to start server:', err);
    process.exit(1);
  }
}

bootstrap();
