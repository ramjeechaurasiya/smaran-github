import dotenv from 'dotenv';
import path from 'path';

// Load .env files
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'apps/api/.env') });
dotenv.config();

import { runDueJobs } from '../services/jobs.service.js';
import { pool } from '../database/db.js';

async function main() {
  console.log('[CLI] Running Smaran scheduled due jobs directly...');
  const res = await runDueJobs();
  console.log('[CLI] Due jobs finished:', res);
  await pool.end();
  process.exit(0);
}

main().catch(async (err) => {
  console.error('[CLI] Due jobs failed:', err);
  await pool.end();
  process.exit(1);
});
