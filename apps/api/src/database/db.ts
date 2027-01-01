import pg from 'pg';
import dotenv from 'dotenv';
import path from 'path';

// Load root .env
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const { Pool } = pg;

const rawDbUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const dbUrl = rawDbUrl ? rawDbUrl.replace('@127.0.0.1:', '@localhost:') : undefined;

export const pool = new Pool({
  connectionString: dbUrl,
  ssl: process.env.DATABASE_URL?.includes('sslmode=require')
    ? { rejectUnauthorized: false }
    : undefined,
  max: 10,
  idleTimeoutMillis: 300000,
});

pool.on('error', (err) => {
  console.warn('[DB Pool] Idle client error:', err.message);
});

export async function query<T extends pg.QueryResultRow = any>(
  text: string,
  params?: any[]
): Promise<pg.QueryResult<T>> {
  return pool.query<T>(text, params);
}
