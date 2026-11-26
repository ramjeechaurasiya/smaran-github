import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations() {
  const client = await pool.connect();
  try {
    console.log('[Migration] Checking database connection...');
    await client.query('SELECT 1');

    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id serial PRIMARY KEY,
        filename text UNIQUE NOT NULL,
        executed_at timestamptz DEFAULT now()
      );
    `);

    let migrationsDir = path.join(__dirname, 'migrations');
    if (!fs.existsSync(migrationsDir)) {
      migrationsDir = path.join(__dirname, '../../src/database/migrations');
    }
    if (!fs.existsSync(migrationsDir)) {
      console.log('[Migration] No migrations directory found.');
      return;
    }

    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const { rows: executedRows } = await client.query<{ filename: string }>(
      'SELECT filename FROM _migrations'
    );
    const executedSet = new Set(executedRows.map((r) => r.filename));

    for (const file of files) {
      if (!executedSet.has(file)) {
        console.log(`[Migration] Running ${file}...`);
        const filePath = path.join(migrationsDir, file);
        const sql = fs.readFileSync(filePath, 'utf-8');

        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query('INSERT INTO _migrations (filename) VALUES ($1)', [file]);
          await client.query('COMMIT');
          console.log(`[Migration] ✓ Executed ${file}`);
        } catch (err) {
          await client.query('ROLLBACK');
          console.error(`[Migration] ✗ Failed to execute ${file}:`, err);
          throw err;
        }
      } else {
        console.log(`[Migration] • Already applied: ${file}`);
      }
    }

    console.log('[Migration] All migrations completed successfully.');
  } finally {
    client.release();
  }
}

/**
 * Check for pending migrations at startup.
 * - In development: auto-applies pending migrations.
 * - In production: stops with a clear error listing pending files.
 */
export async function checkPendingMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations (
        id serial PRIMARY KEY,
        filename text UNIQUE NOT NULL,
        executed_at timestamptz DEFAULT now()
      );
    `);

    const migrationsDir = path.join(__dirname, 'migrations');
    if (!fs.existsSync(migrationsDir)) return;

    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const { rows: executedRows } = await client.query<{ filename: string }>(
      'SELECT filename FROM _migrations'
    );
    const executedSet = new Set(executedRows.map((r) => r.filename));
    const pending = files.filter((f) => !executedSet.has(f));

    if (pending.length === 0) {
      console.log('[Migration] All migrations are applied.');
      return;
    }

    const isDev = !process.env.NODE_ENV || process.env.NODE_ENV === 'development';

    if (isDev) {
      console.log(`[Migration] ${pending.length} pending migration(s) detected in development — auto-applying...`);
      client.release();
      await runMigrations();
      return;
    }

    client.release();
    // Production: stop with a clear message
    const names = pending.join(', ');
    console.error(`\n[Migration] FATAL: ${pending.length} pending migration(s): ${names}`);
    console.error(`[Migration] Run:  npm run db:migrate\n`);
    process.exit(1);
  } catch (err) {
    client.release();
    throw err;
  }
}

// Run directly if invoked from CLI
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Migration Error]', err);
      process.exit(1);
    });
}
