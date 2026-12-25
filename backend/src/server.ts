import { env } from './config/env.js';
import { db } from './db/database.js';
import { bootstrapDatabase } from './db/seed.js';
import { startIngestionQueue, stopIngestionQueue } from './queues/ingestionQueue.js';
import { createApp } from './app.js';
import { logger } from './utils/logger.js';

async function main() {
  await db.connect();
  await bootstrapDatabase();
  await startIngestionQueue();

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info(`JobPilot AI backend listening on http://localhost:${env.port}`, {
      env: env.nodeEnv,
      dbMode: db.mode,
    });
  });

  const shutdown = async () => {
    logger.info('Shutting down JobPilot AI backend...');
    await stopIngestionQueue();
    server.close(async () => {
      await db.disconnect();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error('Fatal startup error', { err: err instanceof Error ? err.stack : String(err) });
  process.exit(1);
});
