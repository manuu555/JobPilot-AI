import { db } from '../db/database.js';
import { bootstrapDatabase } from '../db/seed.js';
import { logger } from '../utils/logger.js';

async function run() {
  await db.connect();
  await bootstrapDatabase({ forceDemoCandidate: true });
  logger.info('Seed completed.');
  await db.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
