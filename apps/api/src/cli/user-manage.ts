import { pool } from '../database/db.js';

export async function manageUser() {
  const args = process.argv.slice(2);
  const command = args[0];
  const email = args[1]?.toLowerCase().trim();

  const client = await pool.connect();
  try {
    if (command === 'count') {
      const { rows } = await client.query<{ count: string; verified_count: string }>(`
        SELECT 
          COUNT(*)::text as count,
          COUNT(*) FILTER (WHERE email_verified_at IS NOT NULL)::text as verified_count
        FROM users
        WHERE deleted_at IS NULL;
      `);
      console.log(`[User Count] Total active students: ${rows[0].count} (${rows[0].verified_count} verified)`);
      return;
    }

    if (!email) {
      console.error('Error: Please provide an email address. Example: npm run user:disable -- user@example.com');
      process.exit(1);
    }

    if (command === 'disable') {
      const res = await client.query(
        `UPDATE users SET is_disabled = true WHERE email = $1 AND deleted_at IS NULL RETURNING id;`,
        [email]
      );
      if (res.rowCount === 0) {
        console.error(`User with email "${email}" not found.`);
      } else {
        // Instantly revoke all active sessions for this user
        await client.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1;`, [res.rows[0].id]);
        console.log(`✓ User "${email}" has been disabled and all active sessions revoked.`);
      }
    } else if (command === 'enable') {
      const res = await client.query(
        `UPDATE users SET is_disabled = false WHERE email = $1 AND deleted_at IS NULL RETURNING id;`,
        [email]
      );
      if (res.rowCount === 0) {
        console.error(`User with email "${email}" not found.`);
      } else {
        console.log(`✓ User "${email}" has been enabled.`);
      }
    } else {
      console.error(`Unknown command "${command}". Available commands: count, disable, enable`);
    }
  } finally {
    client.release();
    await pool.end();
  }
}

manageUser()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[User Manage Error]', err);
    process.exit(1);
  });
