import { pool } from '../database/db.js';

const FREE_TIER_LIMIT_MB = 500; // 0.5 GB Supabase free tier plan limit

export async function checkDbSize() {
  const client = await pool.connect();
  try {
    const totalSizeQuery = `
      SELECT pg_database_size(current_database()) AS total_bytes;
    `;
    const { rows: totalRows } = await client.query<{ total_bytes: string }>(totalSizeQuery);
    const totalBytes = parseInt(totalRows[0].total_bytes, 10);
    const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
    const percentUsed = ((parseFloat(totalMb) / FREE_TIER_LIMIT_MB) * 100).toFixed(2);

    console.log('\n======================================================');
    console.log(' SMARAN DATABASE CAPACITY REPORT');
    console.log('======================================================');
    console.log(`Total Database Size: ${totalMb} MB / ${FREE_TIER_LIMIT_MB} MB limit (${percentUsed}% used)`);
    console.log('------------------------------------------------------');

    const tableSizesQuery = `
      SELECT
        relname AS table_name,
        pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
        pg_total_relation_size(relid) AS raw_bytes
      FROM pg_catalog.pg_statio_user_tables
      ORDER BY pg_total_relation_size(relid) DESC;
    `;
    const { rows: tableRows } = await client.query<{
      table_name: string;
      total_size: string;
      raw_bytes: string;
    }>(tableSizesQuery);

    console.log('Table Breakdown:');
    for (const row of tableRows) {
      console.log(` - ${row.table_name.padEnd(25)} : ${row.total_size}`);
    }
    console.log('======================================================\n');
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && process.argv[1].includes('db-size')) {
  checkDbSize()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[DB Size Error]', err);
      process.exit(1);
    });
}
