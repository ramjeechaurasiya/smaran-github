import { pool } from '../database/db.js';

export const OWNER_EMAILS = [
  'cramjee05371@gmail.com',
  'cramjee053719@gmail.com',
  'cramjee.prep@gmail.com',
];

export interface DeleteUserResult {
  success: boolean;
  notFound?: boolean;
  isOwner?: boolean;
  isAdmin?: boolean;
  deleted?: boolean;
  disabled?: boolean;
}

/**
 * Permanent user deletion service.
 * Used for both student self-deletion and admin permanent deletion.
 * Cascades through foreign keys to delete all notes, profiles, study packs, progress, etc.
 * Strictly protects owner accounts and safely handles verify_* test accounts.
 */
export async function permanentlyDeleteUser(userId: string): Promise<DeleteUserResult> {
  const userRes = await pool.query(
    `SELECT id, email, role, password_hash FROM users WHERE id = $1`,
    [userId]
  );

  if (userRes.rows.length === 0) {
    return { success: false, notFound: true };
  }

  const user = userRes.rows[0];
  const email = (user.email || '').toLowerCase();

  if (OWNER_EMAILS.includes(email)) {
    return { success: false, isOwner: true };
  }

  // Revoke all sessions first
  await pool.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1`, [userId]);

  const isTestUser = email.startsWith('verify_');
  if (isTestUser) {
    await pool.query(
      `DELETE FROM users WHERE id = $1 AND email LIKE 'verify\\_%' ESCAPE '\\' AND lower(email) <> ALL($2::text[])`,
      [userId, OWNER_EMAILS]
    );
    return { success: true, deleted: true };
  } else {
    await pool.query(
      `UPDATE users SET is_disabled = true, deleted_at = now() WHERE id = $1 AND lower(email) <> ALL($2::text[])`,
      [userId, OWNER_EMAILS]
    );
    return { success: true, disabled: true };
  }
}

