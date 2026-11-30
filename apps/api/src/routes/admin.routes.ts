import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { pool } from '../database/db.js';
import { requireAdminAuth } from '../middleware/adminAuth.middleware.js';
import { authLimiter, strictOtpLimiter } from '../middleware/auth.middleware.js';
import { verifyPassword, verifyTotp, verifyAndConsume2fa } from '../services/auth.service.js';
import { permanentlyDeleteUser } from '../services/userManagement.service.js';
import {
  getEmailLogoBase64DataUri,
  buildOtpEmailHtml,
  buildOtpEmailText,
  buildPasswordResetEmailHtml,
  buildPasswordResetEmailText,
  buildNewLoginAlertEmailHtml,
  buildNewLoginAlertEmailText,
} from '../services/email.service.js';

export const adminRouter = Router();

// In-memory store for pending admin 2FA verification
interface PendingAdmin2fa {
  userId: string;
  email: string;
  expiresAt: number;
}
const adminPending2faStore = new Map<string, PendingAdmin2fa>();

// Periodic cleanup of expired 2FA tokens
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of adminPending2faStore.entries()) {
    if (val.expiresAt < now) {
      adminPending2faStore.delete(key);
    }
  }
}, 60 * 1000).unref();

// ============================================================================
// ADMIN AUTHENTICATION (Screen N3a)
// ============================================================================

const adminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/**
 * POST /api/admin/auth/login
 * Step 1 of admin login. Requires 2FA setup.
 * Does NOT reveal whether the email exists upon wrong password.
 */
adminRouter.post('/auth/login', authLimiter, async (req: Request, res: Response) => {
  try {
    const parseResult = adminLoginSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }

    const { email, password } = parseResult.data;

    const userRes = await pool.query(
      `SELECT u.id, u.email, u.password_hash, u.role, u.is_disabled,
              t.enabled as two_factor_enabled
       FROM users u
       LEFT JOIN two_factor_auth t ON u.id = t.user_id
       WHERE lower(u.email) = lower($1)`,
      [email.trim()]
    );

    // Uniform timing and message to prevent user enumeration
    if (userRes.rows.length === 0 || !userRes.rows[0].password_hash) {
      // Fake verify to simulate work
      await verifyPassword(password, '$argon2id$v=19$m=65536,t=3,p=4$fakeSalt$fakeHash');
      res.status(401).json({ error: 'That password isn’t right. Try again or reset it.' });
      return;
    }

    const user = userRes.rows[0];

    const isPasswordValid = await verifyPassword(password, user.password_hash);
    if (!isPasswordValid) {
      res.status(401).json({ error: 'That password isn’t right. Try again or reset it.' });
      return;
    }

    if (user.is_disabled) {
      res.status(403).json({ error: 'This account has been disabled. Please contact support.' });
      return;
    }

    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required.' });
      return;
    }

    // Require 2FA for all admin accounts
    if (!user.two_factor_enabled) {
      res.status(403).json({
        error: 'Two-factor authentication is required for admin accounts. Please contact an administrator or run setup.',
        requires_2fa_setup: true,
      });
      return;
    }

    // Issue short-lived pending 2FA token
    const pendingToken = crypto.randomBytes(32).toString('hex');
    adminPending2faStore.set(pendingToken, {
      userId: user.id,
      email: user.email,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    res.json({
      requires_2fa: true,
      pending_token: pendingToken,
      message: 'Please enter the 6-digit code from your authenticator app.',
    });
  } catch (err: any) {
    console.error('[Admin Login Error]', err);
    res.status(500).json({ error: 'An unexpected error occurred during login.' });
  }
});

const admin2faVerifySchema = z.object({
  pending_token: z.string().min(1),
  code: z.string().min(1),
});

/**
 * POST /api/admin/auth/2fa/verify
 * Step 2 of admin login. Verifies TOTP or backup code.
 */
adminRouter.post('/auth/2fa/verify', strictOtpLimiter, async (req: Request, res: Response) => {
  try {
    const parseResult = admin2faVerifySchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Please provide both the verification code and pending token.' });
      return;
    }

    const { pending_token, code } = parseResult.data;
    const cleanCode = code.trim().replace(/[-\s]/g, '');

    const pending = adminPending2faStore.get(pending_token);
    if (!pending || pending.expiresAt < Date.now()) {
      adminPending2faStore.delete(pending_token);
      res.status(400).json({ error: 'Verification session expired. Please log in again.' });
      return;
    }

    const userRes = await pool.query(
      `SELECT u.id, u.email, u.role, u.is_disabled,
              p.first_name, p.last_name,
              t.totp_secret, t.backup_codes_hashes
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       JOIN two_factor_auth t ON u.id = t.user_id
       WHERE u.id = $1 AND t.enabled = true`,
      [pending.userId]
    );

    if (userRes.rows.length === 0) {
      adminPending2faStore.delete(pending_token);
      res.status(400).json({ error: 'Two-factor authentication not found. Please log in again.' });
      return;
    }

    const user = userRes.rows[0];

    // Use unified 2FA verification & single-use backup code consumption
    const result = await verifyAndConsume2fa({
      userId: user.id,
      code: code,
      totpSecret: user.totp_secret,
      backupCodesHashes: user.backup_codes_hashes || [],
      isBackup: (req.body as any).is_backup,
    });

    if (!result.isValid) {
      res.status(400).json({ error: 'That code isn’t right. Try the current code from your app.' });
      return;
    }

    adminPending2faStore.delete(pending_token);

    // Create session in sessions table (30-day lifetime)
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await pool.query(
      `INSERT INTO sessions (user_id, session_hash, expires_at, user_agent, ip, last_seen_at)
       VALUES ($1, $2, $3, $4, $5, now())`,
      [user.id, tokenHash, expiresAt, req.headers['user-agent'] || null, req.ip || null]
    );

    // Set dedicated admin session cookie (separate from student smaran_session)
    res.cookie('smaran_admin_session', sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    // Write audit log for login
    await pool.query(
      `INSERT INTO admin_audit_log (admin_id, action, target_user_id, timestamp)
       VALUES ($1, 'login', NULL, now())`,
      [user.id]
    );

    const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ') || 'Administrator';

    res.json({
      success: true,
      token: sessionToken,
      admin: {
        id: user.id,
        email: user.email,
        name: fullName,
        role: user.role,
      },
    });
  } catch (err: any) {
    console.error('[Admin 2FA Verify Error]', err);
    res.status(500).json({ error: 'An unexpected error occurred during verification.' });
  }
});

/**
 * GET /api/admin/auth/me
 * Returns current authenticated admin identity.
 */
adminRouter.get('/auth/me', requireAdminAuth, (req: Request, res: Response) => {
  res.json({
    id: req.adminUser!.id,
    email: req.adminUser!.email,
    role: req.adminUser!.role,
    name: req.adminUser!.full_name || 'Administrator',
  });
});

/**
 * POST /api/admin/auth/logout
 * Revokes admin session and clears cookies.
 */
adminRouter.post('/auth/logout', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    if (req.adminSessionId) {
      await pool.query(`UPDATE sessions SET revoked_at = now() WHERE id = $1`, [req.adminSessionId]);
    }
    res.clearCookie('smaran_admin_session');
    res.json({ success: true });
  } catch (err: any) {
    console.error('[Admin Logout Error]', err);
    res.status(500).json({ error: 'Failed to log out.' });
  }
});

// ============================================================================
// ADMIN OVERVIEW (Screen N3b)
// ============================================================================

/**
 * GET /api/admin/overview
 * Returns strictly aggregate counts for the 5 cards shown on Screen N3b.
 * No study data, no PII.
 */
adminRouter.get('/overview', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const statsRes = await pool.query(`
      SELECT
        COUNT(*)::int AS total_users,
        COUNT(CASE WHEN email_verified_at IS NOT NULL THEN 1 END)::int AS verified_users,
        COUNT(CASE WHEN created_at >= CURRENT_DATE THEN 1 END)::int AS new_today,
        COUNT(CASE WHEN created_at >= (NOW() - INTERVAL '7 days') THEN 1 END)::int AS new_this_week,
        COUNT(CASE WHEN created_at >= (NOW() - INTERVAL '30 days') THEN 1 END)::int AS new_this_month
      FROM users
      WHERE deleted_at IS NULL AND role = 'student'
    `);

    const row = statsRes.rows[0] || {
      total_users: 0,
      verified_users: 0,
      new_today: 0,
      new_this_week: 0,
      new_this_month: 0,
    };

    res.json({
      total_users: Number(row.total_users || 0),
      verified_users: Number(row.verified_users || 0),
      new_today: Number(row.new_today || 0),
      new_this_week: Number(row.new_this_week || 0),
      new_this_month: Number(row.new_this_month || 0),
    });
  } catch (err: any) {
    console.error('[Admin Overview Error]', err);
    res.status(500).json({ error: 'Failed to load user overview counts.' });
  }
});

// ============================================================================
// ADMIN USERS (Screen N3c) - PRIVACY BOUNDARY
// ============================================================================

/**
 * GET /api/admin/users
 * Returns sanitized list of users: id, name, email, signup_date, last_login, email_verified, exam, account_status.
 * STRICT PRIVACY BOUNDARY: NEVER returns notes, chats, files, password_hash, tokens, etc.
 */
adminRouter.get('/users', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const sort = req.query.sort === 'oldest' ? 'ASC' : 'DESC';
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
    const offset = (page - 1) * limit;

    let whereClause = `WHERE u.deleted_at IS NULL AND u.role = 'student'`;
    const params: any[] = [];

    if (search) {
      params.push(`%${search}%`);
      whereClause += ` AND (u.email ILIKE $${params.length} OR p.first_name ILIKE $${params.length} OR p.last_name ILIKE $${params.length} OR p.username ILIKE $${params.length})`;
    }

    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       ${whereClause}`,
      params
    );
    const total = Number(countRes.rows[0]?.total || 0);

    params.push(limit);
    const limitIdx = params.length;
    params.push(offset);
    const offsetIdx = params.length;

    const usersRes = await pool.query(
      `SELECT u.id, u.email, u.created_at, u.last_login_at,
              u.email_verified_at, u.is_disabled,
              p.first_name, p.last_name, p.username, p.exam_type
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       ${whereClause}
       ORDER BY u.created_at ${sort}
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params
    );

    const sanitizedUsers = usersRes.rows.map((row) => {
      const fullName = [row.first_name, row.last_name].filter(Boolean).join(' ') || row.username || '-';
      return {
        id: row.id,
        name: fullName,
        email: row.email,
        signup_date: row.created_at ? new Date(row.created_at).toISOString() : '-',
        last_login: row.last_login_at ? new Date(row.last_login_at).toISOString() : '-',
        email_verified: Boolean(row.email_verified_at),
        exam: row.exam_type || '-',
        account_status: row.is_disabled ? 'disabled' : 'active',
      };
    });

    res.json({
      users: sanitizedUsers,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    });
  } catch (err: any) {
    console.error('[Admin Users List Error]', err);
    res.status(500).json({ error: 'Failed to load user accounts.' });
  }
});

/**
 * Safe cell sanitizer for CSV export.
 * Mitigates CSV Formula Injection (CWE-1236):
 * If a cell begins with '=', '+', '-', '@', '\t', or '\r', it prefixes it with a single quote (').
 * If a cell contains quotes, commas, or newlines, it wraps the cell in quotes and doubles inner quotes.
 */
function sanitizeCsvCell(value: any): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reject non-GET requests on /users/export.csv with 405 Method Not Allowed and Allow: GET header.
 * Must be registered before /users/:id to prevent non-GET requests from hitting /users/:id.
 */
adminRouter.all('/users/export.csv', (req: Request, res: Response, next) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: `Method ${req.method} not allowed. This endpoint is read-only.` });
    return;
  }
  next();
});

/**
 * GET /api/admin/users/export.csv (P18 Item 6)
 * Admin-only CSV export of user accounts.
 *
 * STRICT PRIVACY BOUNDARY:
 * - Read-only (GET).
 * - Rejects non-admin sessions (401 / 403).
 * - Returns ONLY these columns: id, exam, class_or_stage, joined_at, last_active_at, streak_days
 * - ZERO PII: No name, email, phone, city, notes, chats, or passwords.
 * - Capped at 5,000 rows.
 * - Mitigates formula injection.
 * - Records action in admin_audit_log (zero PII).
 */
adminRouter.get('/users/export.csv', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const currentAdminId = (req as any).adminUser?.id || (req as any).user?.id;
    const examParam = typeof req.query.exam === 'string' ? req.query.exam.trim() : '';

    let whereClause = `WHERE u.deleted_at IS NULL AND u.role = 'student'`;
    const params: any[] = [];

    if (examParam) {
      params.push(examParam);
      whereClause += ` AND (LOWER(COALESCE(p.exam_type, ue.exam_id, '')) = LOWER($${params.length}))`;
    }

    const query = `
      SELECT u.id,
             COALESCE(p.exam_type, ue.exam_id, '-') AS exam,
             COALESCE(p.class_grade, array_to_string(ue.class_ids, ','), '-') AS class_or_stage,
             u.created_at AS joined_at,
             u.last_login_at AS last_active_at,
             COALESCE((
               SELECT streak_days FROM closed_days cd
               WHERE cd.user_id = u.id
               ORDER BY cd.day DESC
               LIMIT 1
             ), (
               SELECT COUNT(DISTINCT day)::int FROM streak_days sd
               WHERE sd.user_id = u.id AND sd.active = true
             ), 0) AS streak_days
      FROM users u
      LEFT JOIN user_profiles p ON u.id = p.user_id
      LEFT JOIN LATERAL (
        SELECT exam_id, class_ids FROM user_enrollments
        WHERE user_id = u.id AND is_active = true
        ORDER BY enrolled_at DESC LIMIT 1
      ) ue ON true
      ${whereClause}
      ORDER BY u.created_at DESC
      LIMIT 5000
    `;

    const result = await pool.query(query, params);

    // Build CSV with strictly only the allowed columns
    const header = 'id,exam,class_or_stage,joined_at,last_active_at,streak_days\n';
    const rows = result.rows.map((r) => {
      const id = sanitizeCsvCell(r.id);
      const exam = sanitizeCsvCell(r.exam || '-');
      const classOrStage = sanitizeCsvCell(r.class_or_stage || '-');
      const joinedAt = sanitizeCsvCell(r.joined_at ? new Date(r.joined_at).toISOString() : '-');
      const lastActiveAt = sanitizeCsvCell(r.last_active_at ? new Date(r.last_active_at).toISOString() : '-');
      const streakDays = sanitizeCsvCell(r.streak_days);

      return `${id},${exam},${classOrStage},${joinedAt},${lastActiveAt},${streakDays}`;
    });

    const csvContent = header + rows.join('\n');

    // Audit log (NO PII)
    if (currentAdminId) {
      try {
        await pool.query(
          `INSERT INTO admin_audit_log (admin_id, action, timestamp)
           VALUES ($1::uuid, 'users_export_csv', now())`,
          [currentAdminId]
        );
      } catch (auditErr: any) {
        if (auditErr.code === '23514') {
          await pool.query(
            `ALTER TABLE admin_audit_log DROP CONSTRAINT IF EXISTS admin_audit_log_action_check;
             ALTER TABLE admin_audit_log ADD CONSTRAINT admin_audit_log_action_check
               CHECK (action IN ('disable', 'enable', 'delete', 'login', 'syllabus_add', 'syllabus_edit_title', 'syllabus_verify', 'syllabus_unverify', 'users_export_csv'));`
          ).catch(() => {});
          await pool.query(
            `INSERT INTO admin_audit_log (admin_id, action, timestamp)
             VALUES ($1::uuid, 'users_export_csv', now())`,
            [currentAdminId]
          ).catch((e) => console.warn('[Audit Log Retry Warning]', e));
        } else {
          console.warn('[Admin Users Export Audit Log Warning]', auditErr);
        }
      }
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="smaran_users_export.csv"');
    res.status(200).send(csvContent);
  } catch (err: any) {
    console.error('[Admin Users Export Error]', err);
    res.status(500).json({ error: 'Failed to export user accounts.' });
  }
});

/**
 * GET /api/admin/users/:id
 * Detail endpoint for user sidepanel.
 * Fields: name, email, phone, city, class, exam, target_date, joined, last_login, verified, account_status.
 * STRICT PRIVACY BOUNDARY: NEVER returns study content, notes, chats, tokens, hashes.
 */
adminRouter.get('/users/:id', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid user ID format. Must be a valid UUID.' });
      return;
    }

    const userRes = await pool.query(
      `SELECT u.id, u.email, u.role, u.created_at, u.last_login_at,
              u.email_verified_at, u.is_disabled,
              p.first_name, p.last_name, p.username, p.phone, p.city,
              p.class_grade, p.exam_type, p.target_exam_date
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       WHERE u.id = $1 AND u.deleted_at IS NULL`,
      [id]
    );

    if (userRes.rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const row = userRes.rows[0];
    const fullName = [row.first_name, row.last_name].filter(Boolean).join(' ') || row.username || '-';

    res.json({
      id: row.id,
      name: fullName,
      email: row.email,
      phone: row.phone || '-',
      city: row.city || '-',
      class: row.class_grade || '-',
      exam: row.exam_type || '-',
      target_date: row.target_exam_date ? new Date(row.target_exam_date).toISOString().split('T')[0] : '-',
      joined: row.created_at ? new Date(row.created_at).toISOString() : '-',
      last_login: row.last_login_at ? new Date(row.last_login_at).toISOString() : '-',
      verified: row.email_verified_at ? 'Verified' : 'Unverified',
      account_status: row.is_disabled ? 'disabled' : 'active',
      role: row.role,
    });
  } catch (err: any) {
    console.error('[Admin User Detail Error]', err);
    res.status(500).json({ error: 'Failed to load user details.' });
  }
});

/**
 * POST /api/admin/users/:id/disable
 * Disables an account, immediately revokes all active sessions, and blocks future logins.
 * Safeguard: Admin cannot disable themselves or another admin.
 */
adminRouter.post('/users/:id/disable', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid user ID format. Must be a valid UUID.' });
      return;
    }
    const currentAdminId = req.adminUser!.id;

    if (id === currentAdminId) {
      res.status(403).json({ error: 'You cannot disable your own administrator account.' });
      return;
    }

    const targetRes = await pool.query(
      `SELECT id, role, is_disabled FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [id]
    );

    if (targetRes.rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const target = targetRes.rows[0];
    if (target.role === 'admin') {
      res.status(403).json({ error: 'Cannot disable another administrator.' });
      return;
    }

    // Disable user and revoke all sessions immediately
    await pool.query(`UPDATE users SET is_disabled = true WHERE id = $1`, [id]);
    await pool.query(`UPDATE sessions SET revoked_at = now() WHERE user_id = $1`, [id]);

    // Record audit log
    await pool.query(
      `INSERT INTO admin_audit_log (admin_id, action, target_user_id, timestamp)
       VALUES ($1, 'disable', $2, now())`,
      [currentAdminId, id]
    );

    res.json({
      success: true,
      message: 'Account disabled successfully. All active sessions have been revoked.',
    });
  } catch (err: any) {
    console.error('[Admin User Disable Error]', err);
    res.status(500).json({ error: 'Failed to disable user account.' });
  }
});

/**
 * POST /api/admin/users/:id/enable
 * Re-enables a disabled account so the student can sign in again.
 */
adminRouter.post('/users/:id/enable', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid user ID format. Must be a valid UUID.' });
      return;
    }
    const currentAdminId = req.adminUser!.id;

    const targetRes = await pool.query(
      `SELECT id, role, is_disabled FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [id]
    );

    if (targetRes.rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await pool.query(`UPDATE users SET is_disabled = false WHERE id = $1`, [id]);

    // Record audit log
    await pool.query(
      `INSERT INTO admin_audit_log (admin_id, action, target_user_id, timestamp)
       VALUES ($1, 'enable', $2, now())`,
      [currentAdminId, id]
    );

    res.json({
      success: true,
      message: 'Account re-enabled successfully.',
    });
  } catch (err: any) {
    console.error('[Admin User Enable Error]', err);
    res.status(500).json({ error: 'Failed to re-enable user account.' });
  }
});

/**
 * DELETE /api/admin/users/:id
 * Permanently deletes user account reusing student self-deletion code path.
 * Safeguards: Admin cannot delete themselves or another admin. Non-existent returns 404.
 */
adminRouter.delete('/users/:id', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid user ID format. Must be a valid UUID.' });
      return;
    }
    const currentAdminId = req.adminUser!.id;

    if (id === currentAdminId) {
      res.status(403).json({ error: 'You cannot delete your own administrator account.' });
      return;
    }

    const targetRes = await pool.query(
      `SELECT id, role FROM users WHERE id = $1 AND deleted_at IS NULL`,
      [id]
    );

    if (targetRes.rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const target = targetRes.rows[0];
    if (target.role === 'admin') {
      res.status(403).json({ error: 'Cannot delete another administrator.' });
      return;
    }

    // Record audit log before or during permanent deletion
    await pool.query(
      `INSERT INTO admin_audit_log (admin_id, action, target_user_id, timestamp)
       VALUES ($1, 'delete', $2, now())`,
      [currentAdminId, id]
    );

    // Reuse shared deletion service (same code path as student self-deletion)
    const result = await permanentlyDeleteUser(id);

    if (!result.success) {
      if (result.notFound) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (result.isOwner) {
        res.status(403).json({ error: 'Owner accounts cannot be deleted.' });
        return;
      }
      res.status(500).json({ error: 'Failed to permanently delete user account.' });
      return;
    }

    res.json({
      success: true,
      message: 'User account and all associated data have been permanently deleted.',
    });
  } catch (err: any) {
    console.error('[Admin User Delete Error]', err);
    res.status(500).json({ error: 'Failed to delete user account.' });
  }
});

// ============================================================================
// ADMIN SYLLABUS MANAGER (Screen N3d)
// ============================================================================

const ALLOWED_SYLLABUS_LEVELS = [
  'exam',
  'board_or_stage',
  'class_or_level',
  'stream',
  'subject',
  'section',
  'chapter',
  'subsection',
  'subtopic',
] as const;
type SyllabusHierarchyLevel = (typeof ALLOWED_SYLLABUS_LEVELS)[number];

const ALLOWED_CHILD_LEVELS: Record<SyllabusHierarchyLevel, SyllabusHierarchyLevel[]> = {
  exam: ['board_or_stage', 'class_or_level', 'stream', 'subject'],
  board_or_stage: ['class_or_level', 'stream', 'subject'],
  class_or_level: ['stream', 'subject'],
  stream: ['subject'],
  subject: ['section', 'chapter'],
  section: ['chapter'],
  chapter: ['subsection'],
  subsection: ['subtopic'],
  subtopic: [],
};

function stripHtmlTags(input: string): string {
  return input.replace(/<[^>]*>/g, '').trim();
}

function slugifyName(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * P18 Item 4: Dispatches idempotent in-app notification to affected enrolled students
 * when an admin creates, updates, or verifies syllabus nodes.
 * Exact notification text: "Syllabus updated. Review changes"
 * Links to: /study (Subjects)
 * Strict zero-PII boundary.
 */
async function notifyEnrolledStudentsOfSyllabusUpdate(
  client: any,
  nodeId: string,
  batchKey?: string
): Promise<number> {
  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const effectiveBatchId = batchKey || `syllabus_${nodeId}_${todayStr}`;

    const pathRes = await client.query(
      `WITH RECURSIVE node_path AS (
         SELECT id, parent_id, level, name, catalog_id, version_id
         FROM syllabus_nodes
         WHERE id = $1::uuid
         UNION ALL
         SELECT s.id, s.parent_id, s.level, s.name, s.catalog_id, s.version_id
         FROM syllabus_nodes s
         JOIN node_path np ON s.id = np.parent_id
       )
       SELECT np.id, np.parent_id, np.level, np.catalog_id, np.name, np.version_id, sv.exam_group
       FROM node_path np
       LEFT JOIN syllabus_versions sv ON np.version_id = sv.id`,
      [nodeId]
    );

    let examCatalogId: string | null = null;
    let examFamilyId: string | null = null;

    // 1. Try to find an exam-level ancestor node
    const examNode = pathRes.rows.find((r: any) => r.level === 'exam');
    if (examNode) {
      const examLookup = await client.query(
        `SELECT id, exam_family_id FROM catalog_exam
         WHERE lower(id) = lower($1::text)
            OR lower(id) = lower($2::text)
            OR lower(name) = lower($2::text)
            OR lower(display_label) = lower($2::text)
            OR lower($2::text) LIKE '%' || lower(id) || '%'
         LIMIT 1`,
        [examNode.catalog_id || '', examNode.name || '']
      );
      if (examLookup.rows.length > 0) {
        examCatalogId = examLookup.rows[0].id;
        examFamilyId = examLookup.rows[0].exam_family_id;
      }
    }

    // 2. If not found via level='exam', try via catalog_id linkage (catalog_chapter -> catalog_offering -> catalog_exam)
    if (!examCatalogId) {
      const catIds = pathRes.rows.map((r: any) => r.catalog_id).filter(Boolean);
      if (catIds.length > 0) {
        const catLookup = await client.query(
          `SELECT ce.id, ce.exam_family_id
           FROM catalog_chapter cc
           JOIN catalog_offering co ON cc.offering_id = co.id
           JOIN catalog_exam ce ON co.exam_id = ce.id
           WHERE cc.id = ANY($1::text[])
           LIMIT 1`,
          [catIds]
        );
        if (catLookup.rows.length > 0) {
          examCatalogId = catLookup.rows[0].id;
          examFamilyId = catLookup.rows[0].exam_family_id;
        } else {
          // Also check direct catalog_exam match on catalog_id
          const directExamLookup = await client.query(
            `SELECT id, exam_family_id FROM catalog_exam WHERE id = ANY($1::text[]) LIMIT 1`,
            [catIds]
          );
          if (directExamLookup.rows.length > 0) {
            examCatalogId = directExamLookup.rows[0].id;
            examFamilyId = directExamLookup.rows[0].exam_family_id;
          }
        }
      }
    }

    // 3. If not found, try via syllabus_versions.exam_group
    if (!examCatalogId) {
      const examGroup = pathRes.rows.map((r: any) => r.exam_group).find(Boolean);
      if (examGroup) {
        const groupLookup = await client.query(
          `SELECT id, exam_family_id FROM catalog_exam
           WHERE lower(id) = lower($1::text)
              OR lower(exam_family_id) = lower($1::text)
              OR lower(name) LIKE '%' || lower($1::text) || '%'
           ORDER BY sort_order ASC
           LIMIT 1`,
          [examGroup]
        );
        if (groupLookup.rows.length > 0) {
          examCatalogId = groupLookup.rows[0].id;
          examFamilyId = groupLookup.rows[0].exam_family_id;
        }
      }
    }

    // 4. Fallback heuristics on node names (e.g. JEE or NEET in any ancestor name)
    if (!examCatalogId) {
      const allNames = pathRes.rows.map((r: any) => (r.name || '') + ' ' + (r.catalog_id || '')).join(' ').toLowerCase();
      if (allNames.includes('neet')) {
        examCatalogId = 'neet';
        examFamilyId = 'neet';
      } else if (allNames.includes('jee')) {
        examCatalogId = 'jee-main';
        examFamilyId = 'jee';
      }
    }

    // STRICT BOUNDARY: If root exam cannot be determined, do NOT broadcast to all students
    if (!examCatalogId) {
      console.warn(`[Syllabus Notification] Could not determine root exam for node ${nodeId}. Suppressing notifications.`);
      return 0;
    }

    const isJeeExam = examCatalogId.toLowerCase().includes('jee') || (examFamilyId ? examFamilyId.toLowerCase().includes('jee') : false);

    const payload = JSON.stringify({
      title: 'Syllabus updated',
      message: 'Syllabus updated. Review changes',
      link: '/study',
      batch_id: effectiveBatchId,
    });

    const insertRes = await client.query(
      `INSERT INTO notifications (user_id, kind, payload, channel, sent_at)
       SELECT DISTINCT target.user_id, 'syllabus_updated', $1::jsonb, 'in_app', now()
       FROM (
         -- Students actively enrolled in this specific exam
         SELECT ue.user_id
         FROM user_enrollments ue
         WHERE ue.is_active = true
           AND (
             LOWER(ue.exam_id) = LOWER($2::text)
             OR ($4::text IS NOT NULL AND LOWER(COALESCE(ue.exam_family, '')) = LOWER($4::text))
           )
         UNION
         -- Legacy students: no active enrollment and NULL exam_type, only when edited exam is JEE
         SELECT u.id AS user_id
         FROM users u
         LEFT JOIN user_profiles up ON u.id = up.user_id
         WHERE u.role = 'student'
           AND u.deleted_at IS NULL
           AND $3::boolean = true
           AND up.exam_type IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM user_enrollments ue WHERE ue.user_id = u.id AND ue.is_active = true
           )
       ) target
       WHERE NOT EXISTS (
         SELECT 1 FROM notifications n
         WHERE n.user_id = target.user_id
           AND n.kind = 'syllabus_updated'
           AND (n.payload->>'batch_id') = $5::text
       )`,
      [payload, examCatalogId, isJeeExam, examFamilyId, effectiveBatchId]
    );

    return insertRes.rowCount || 0;
  } catch (err) {
    console.warn('[Syllabus Notification Warning]', err);
    return 0;
  }
}

/**
 * GET /api/admin/syllabus
 * Returns flat list with parent ids and levels for client tree construction.
 * Supports filter=to_verify to return only unverified nodes (and their ancestor path).
 */
adminRouter.get('/syllabus', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const filter = req.query.filter === 'to_verify' ? 'to_verify' : 'all';

    let query = `
      SELECT id, parent_id, level, name, sort_order, textbook,
             source_name, source_type, source_year, verified, verified_on,
             verified_at, verified_by, note, catalog_id, updated_at
      FROM syllabus_nodes
    `;

    if (filter === 'to_verify') {
      query += ` WHERE verified IS NOT TRUE`;
    }

    query += ` ORDER BY sort_order ASC, id ASC`;

    const result = await pool.query(query);

    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS count FROM syllabus_nodes WHERE verified IS NOT TRUE`
    );
    const toVerifyCount = Number(countRes.rows[0]?.count || 0);

    const rows = result.rows.map((r) => ({
      ...r,
      is_context_ancestor: false,
    }));

    // If to_verify filter requested, ensure all ancestor parent nodes are also included
    // so the client tree view can render the hierarchy properly
    if (filter === 'to_verify' && rows.length > 0) {
      const returnedNodeIds = new Set(rows.map((r) => r.id));
      const missingParentIds = new Set<string>();

      for (const row of rows) {
        let pId = row.parent_id;
        while (pId && !returnedNodeIds.has(pId)) {
          missingParentIds.add(pId);
          break; // will resolve ancestors below
        }
      }

      if (missingParentIds.size > 0) {
        const ancestorsRes = await pool.query(
          `WITH RECURSIVE ancestors AS (
             SELECT id, parent_id, level, name, sort_order, textbook,
                    source_name, source_type, source_year, verified, verified_on,
                    verified_at, verified_by, note, catalog_id, updated_at
             FROM syllabus_nodes
             WHERE id = ANY($1::uuid[])
             UNION ALL
             SELECT s.id, s.parent_id, s.level, s.name, s.sort_order, s.textbook,
                    s.source_name, s.source_type, s.source_year, s.verified, s.verified_on,
                    s.verified_at, s.verified_by, s.note, s.catalog_id, s.updated_at
             FROM syllabus_nodes s
             JOIN ancestors a ON s.id = a.parent_id
           )
           SELECT DISTINCT * FROM ancestors`,
          [Array.from(missingParentIds)]
        );

        for (const ancestor of ancestorsRes.rows) {
          if (!returnedNodeIds.has(ancestor.id)) {
            rows.push({
              ...ancestor,
              is_context_ancestor: true,
            });
            returnedNodeIds.add(ancestor.id);
          }
        }
      }
    }

    res.json({
      nodes: rows,
      to_verify_count: toVerifyCount,
    });
  } catch (err: any) {
    console.error('[Admin Syllabus Get Error]', err);
    res.status(500).json({ error: 'Failed to retrieve syllabus nodes.' });
  }
});

/**
 * POST /api/admin/syllabus/nodes
 * Adds a new syllabus node. Validates parent, allowed level, title length, no duplicate siblings, no HTML.
 * New nodes start UNVERIFIED (verified = false). Audited.
 */
adminRouter.post('/syllabus/nodes', requireAdminAuth, authLimiter, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const currentAdminId = req.adminUser!.id;
    const { parent_id, level, name, source_name, source_year, note, reason, source, year } = req.body || {};

    // 1. Title validation
    if (!name || typeof name !== 'string') {
      res.status(400).json({ error: 'Enter a name before adding this node', field: 'name' });
      return;
    }

    const cleanName = stripHtmlTags(name).replace(/\s+/g, ' ').trim();
    if (cleanName.length === 0) {
      res.status(400).json({ error: 'Enter a name before adding this node', field: 'name' });
      return;
    }

    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Node name must be at least 2 characters.', field: 'name' });
      return;
    }

    if (cleanName.length > 120) {
      res.status(400).json({ error: 'Node name must not exceed 120 characters.', field: 'name' });
      return;
    }

    // 2. Level validation
    if (!level || !ALLOWED_SYLLABUS_LEVELS.includes(level as SyllabusHierarchyLevel)) {
      res.status(400).json({
        error: `Invalid hierarchy level. Must be one of: ${ALLOWED_SYLLABUS_LEVELS.join(', ')}`,
        field: 'level',
      });
      return;
    }
    const targetLevel = level as SyllabusHierarchyLevel;

    // 3. Parent validation & allowed hierarchy check
    let parentNode: { id: string; level: string; name: string; catalog_id: string | null; parent_id: string | null } | null = null;
    if (parent_id) {
      const parentRes = await client.query(
        `SELECT id, level, name, catalog_id, parent_id FROM syllabus_nodes WHERE id = $1::uuid`,
        [parent_id]
      );
      if (parentRes.rows.length === 0) {
        res.status(404).json({ error: 'Parent node not found.', field: 'parent_id' });
        return;
      }
      parentNode = parentRes.rows[0];
      const parentLevel = parentNode!.level as SyllabusHierarchyLevel;

      const allowedChildren = ALLOWED_CHILD_LEVELS[parentLevel];
      if (!allowedChildren || !allowedChildren.includes(targetLevel)) {
        res.status(400).json({
          error: `Level "${targetLevel}" is not permitted under parent level "${parentLevel}". Allowed: ${allowedChildren?.join(', ') || 'none'}`,
          field: 'level',
        });
        return;
      }
    } else {
      if (targetLevel !== 'exam') {
        res.status(400).json({
          error: 'Only root exam nodes may be created without a parent.',
          field: 'parent_id',
        });
        return;
      }
    }

    // 4. Begin atomic transaction
    await client.query('BEGIN');

      // Duplicate title check among siblings (case-insensitive)
      const dupRes = await client.query(
        parent_id
          ? `SELECT id FROM syllabus_nodes
             WHERE parent_id = $1::uuid
               AND lower(trim(name)) = lower(trim($2::text))`
          : `SELECT id FROM syllabus_nodes
             WHERE parent_id IS NULL
               AND lower(trim(name)) = lower(trim($1::text))`,
        parent_id ? [parent_id, cleanName] : [cleanName]
      );

      if (dupRes.rows.length > 0) {
        await client.query('ROLLBACK');
        res.status(400).json({
          error: 'A node with this name already exists at this level.',
          field: 'name',
        });
        return;
      }

      // 5. Next sort order among siblings
      const sortRes = await client.query(
        parent_id
          ? `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order
             FROM syllabus_nodes
             WHERE parent_id = $1::uuid`
          : `SELECT COALESCE(MAX(sort_order), 0) + 1 AS next_order
             FROM syllabus_nodes
             WHERE parent_id IS NULL`,
        parent_id ? [parent_id] : []
      );
      const nextOrder = parseInt(String(sortRes.rows[0]?.next_order || 1), 10);

      const effectiveSource = source_name !== undefined ? source_name : source;
      const cleanSource = typeof effectiveSource === 'string' ? stripHtmlTags(effectiveSource) : null;

      const effectiveYear = source_year !== undefined ? source_year : year;
      const cleanYear = typeof effectiveYear === 'number'
        ? Math.floor(effectiveYear)
        : parseInt(String(effectiveYear || ''), 10) || null;

      const effectiveNote = note !== undefined ? note : reason;
      const cleanNote = typeof effectiveNote === 'string' ? stripHtmlTags(effectiveNote) : null;

      // Generated slug for catalog linkage
      const generatedCatalogId = `${slugifyName(targetLevel)}-${slugifyName(cleanName)}-${Date.now().toString(36)}`;

      // 6. Insert node (starts UNVERIFIED)
      const insertRes = await client.query(
        `INSERT INTO syllabus_nodes (
           parent_id, level, name, sort_order, source_name, source_year, note,
           verified, verified_at, verified_by, catalog_id, updated_at
         )
         VALUES ($1::uuid, $2::text, $3::text, $4::int, $5::text, $6::int, $7::text, false, NULL, NULL, $8::text, now())
         RETURNING id, parent_id, level, name, sort_order, source_name, source_year, note, verified, verified_at, verified_by, catalog_id, updated_at`,
        [parent_id || null, targetLevel, cleanName, nextOrder, cleanSource, cleanYear, cleanNote, generatedCatalogId]
      );
      const newNode = insertRes.rows[0];

      // 7. If node is a chapter, connect to catalog_chapter and student user_nodes
      if (targetLevel === 'chapter') {
        // Resolve the syllabus node path up to the root exam
        const pathRes = await client.query(
          `WITH RECURSIVE node_path AS (
             SELECT id, parent_id, level, name, catalog_id
             FROM syllabus_nodes
             WHERE id = $1::uuid
             UNION ALL
             SELECT s.id, s.parent_id, s.level, s.name, s.catalog_id
             FROM syllabus_nodes s
             JOIN node_path np ON s.id = np.parent_id
           )
           SELECT id, parent_id, level, name, catalog_id FROM node_path`,
          [parent_id]
        );

        const pathRows = pathRes.rows;
        const subNodeInPath = pathRows.find((r) => r.level === 'subject');
        const examNodeInPath = pathRows.find((r) => r.level === 'exam');
        const classNodeInPath = pathRows.find((r) => r.level === 'class_or_level');

        const subjectCatalogId = subNodeInPath?.catalog_id || (parentNode?.level === 'subject' ? parentNode.catalog_id : null) || 'physics';
        const subjectName = subNodeInPath?.name || (parentNode?.level === 'subject' ? parentNode.name : 'Physics');

        // Resolve exam_id from catalog_exam using root exam node
        let resolvedExamId = 'jee-main';
        if (examNodeInPath) {
          const examCatalogLookup = await client.query(
            `SELECT id FROM catalog_exam
             WHERE id = $1::text
                OR lower(name) = lower($2::text)
                OR lower(display_label) = lower($2::text)
                OR lower($2::text) LIKE '%' || lower(id) || '%'
                OR id LIKE '%' || lower(split_part($2::text, ' ', 1)) || '%'
             ORDER BY CASE WHEN id = $1::text THEN 0 WHEN lower(name) = lower($2::text) THEN 1 ELSE 2 END
             LIMIT 1`,
            [examNodeInPath.catalog_id || '', examNodeInPath.name]
          );
          if (examCatalogLookup.rows.length > 0) {
            resolvedExamId = examCatalogLookup.rows[0].id;
          }
        }

        // Resolve class_id from class_or_level node in syllabus path or active student enrollments
        let resolvedClassId: string | null = null;
        if (classNodeInPath?.name) {
          const match = classNodeInPath.name.match(/\d+/);
          if (match) {
            resolvedClassId = match[0];
          }
        }
        if (!resolvedClassId) {
          const enrCls = await client.query(
            `SELECT unnest(ue.class_ids) AS class_id
             FROM user_enrollments ue
             WHERE ue.exam_id = $1::text AND ue.is_active = true AND ue.class_ids IS NOT NULL
             LIMIT 1`,
            [resolvedExamId]
          );
          if (enrCls.rows.length > 0) {
            resolvedClassId = enrCls.rows[0].class_id;
          } else {
            resolvedClassId = '12';
          }
        }

        // Find matching catalog_offering for this exam, subject and class
        let effectiveClassId = resolvedClassId || '12';
        let offeringId = `${resolvedExamId}-${effectiveClassId}-${subjectCatalogId}`;
        const offRes = await client.query(
          `SELECT co.id, co.exam_id, co.subject_id, co.class_id
           FROM catalog_offering co
           WHERE co.subject_id = $1::text
             AND co.exam_id = $2::text
             AND co.status = 'active'
           ORDER BY
             CASE
               WHEN $3::text IS NOT NULL AND co.class_id = $3::text THEN 0
               WHEN co.class_id = '12' THEN 1
               WHEN co.class_id = '11' THEN 2
               ELSE 3
             END,
             co.sort_order ASC
           LIMIT 1`,
          [subjectCatalogId, resolvedExamId, resolvedClassId]
        );
        if (offRes.rows.length > 0) {
          offeringId = offRes.rows[0].id;
          resolvedExamId = offRes.rows[0].exam_id;
          effectiveClassId = offRes.rows[0].class_id || effectiveClassId;
        } else {
          // Ensure offering exists in catalog_offering so foreign key and subqueries succeed
          await client.query(
            `INSERT INTO catalog_offering (id, exam_id, class_id, subject_id, sort_order, status)
             VALUES ($1::text, $2::text, $3::text, $4::text, 1, 'active')
             ON CONFLICT (id) DO NOTHING`,
            [offeringId, resolvedExamId, effectiveClassId, subjectCatalogId]
          );
        }

        await client.query(
          `INSERT INTO catalog_chapter (
             id, offering_id, name, display_label, chapter_no, sort_order, status, admin_edited, verified, verified_at, verified_by
           )
           VALUES ($1::text, $2::text, $3::text, $3::text, $4::int, $5::int, 'active', true, false, NULL, NULL)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             display_label = EXCLUDED.display_label,
             offering_id = EXCLUDED.offering_id`,
          [generatedCatalogId, offeringId, cleanName, nextOrder, nextOrder]
        );

        // Connect to student app: provision this chapter ONLY to students whose active
        // enrollment matches the exam, and ONLY under their matching subject user_nodes row.
        // If a student lacks a matching subject row, they are skipped (never fall back to another subject).
        await client.query(
          `INSERT INTO user_nodes (
             user_id,
             enrollment_id,
             parent_id,
             level,
             catalog_id,
             sort_order,
             status,
             is_custom,
             class_id
           )
           SELECT DISTINCT ON (ue.user_id)
             ue.user_id,
             ue.id AS enrollment_id,
             un_sub.id AS parent_id,
             'chapter',
             $1::text AS catalog_id,
             $2::int AS sort_order,
             'untouched',
             false,
             $5::text AS class_id
           FROM user_enrollments ue
           JOIN user_nodes un_sub
             ON un_sub.user_id = ue.user_id
            AND un_sub.level = 'subject'
            AND un_sub.catalog_id = $3::text
            AND un_sub.deleted_at IS NULL
           WHERE ue.is_active = true
             AND ue.exam_id = $4::text
             AND (ue.class_ids IS NULL OR cardinality(ue.class_ids) = 0 OR $5::text = ANY(ue.class_ids))
             AND NOT EXISTS (
               SELECT 1 FROM user_nodes existing
               WHERE existing.user_id = ue.user_id
                 AND existing.catalog_id = $1::text
                 AND existing.deleted_at IS NULL
             )
           ORDER BY ue.user_id, un_sub.sort_order ASC, un_sub.created_at ASC
           ON CONFLICT (user_id, catalog_id) WHERE catalog_id IS NOT NULL AND deleted_at IS NULL DO NOTHING`,
          [generatedCatalogId, nextOrder, subjectCatalogId, resolvedExamId, effectiveClassId]
        );
      }

      // 8. Audit log (NO PII, NO title text)
      await client.query(
        `INSERT INTO admin_audit_log (admin_id, action, target_node_id, timestamp)
         VALUES ($1, 'syllabus_add', $2, now())`,
        [currentAdminId, newNode.id]
      );

      // P18 Item 4: Notify affected enrolled students
      await notifyEnrolledStudentsOfSyllabusUpdate(client, newNode.id);

      await client.query('COMMIT');

      res.status(201).json({
        success: true,
        node: newNode,
        message: 'Syllabus node created successfully.',
      });
    } catch (err: any) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[Admin Syllabus Add Error]', err);
      res.status(500).json({ error: 'Failed to add syllabus node.' });
    } finally {
      client.release();
    }
});

/**
 * PATCH /api/admin/syllabus/nodes/:id/title
 * Edits node title. Validates 2-120 chars, no HTML, no duplicate siblings.
 * Stale edit check returns 409 Conflict.
 * Audited (NO title text, NO PII). Connected to catalog.
 */
adminRouter.patch('/syllabus/nodes/:id/title', requireAdminAuth, authLimiter, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const currentAdminId = req.adminUser!.id;
    const { name, current_title, expected_title } = req.body || {};

    await client.query('BEGIN');

    const nodeRes = await client.query(
      `SELECT id, parent_id, level, name, catalog_id FROM syllabus_nodes WHERE id = $1 FOR UPDATE`,
      [id]
    );

    if (nodeRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Syllabus node not found.' });
      return;
    }

    const existingNode = nodeRes.rows[0];

    // Stale edit conflict detection
    const expected = expected_title || current_title;
    if (expected && typeof expected === 'string' && expected.trim() !== existingNode.name.trim()) {
      await client.query('ROLLBACK');
      res.status(409).json({
        error: 'Conflict: This title has been modified by another administrator. Please refresh.',
      });
      return;
    }

    // Title validation
    if (!name || typeof name !== 'string') {
      await client.query('ROLLBACK');
      res.status(400).json({ error: 'Enter a name before saving this node.', field: 'name' });
      return;
    }

    const cleanName = stripHtmlTags(name).replace(/\s+/g, ' ').trim();
    if (cleanName.length === 0) {
      await client.query('ROLLBACK');
      res.status(400).json({ error: 'Enter a name before saving this node.', field: 'name' });
      return;
    }

    if (cleanName.length < 2) {
      await client.query('ROLLBACK');
      res.status(400).json({ error: 'Node name must be at least 2 characters.', field: 'name' });
      return;
    }

    if (cleanName.length > 120) {
      await client.query('ROLLBACK');
      res.status(400).json({ error: 'Node name must not exceed 120 characters.', field: 'name' });
      return;
    }

    // Duplicate check among siblings (excluding itself)
    const dupRes = await client.query(
      existingNode.parent_id
        ? `SELECT id FROM syllabus_nodes
           WHERE parent_id = $1::uuid
             AND id != $2::uuid
             AND lower(trim(name)) = lower(trim($3::text))`
        : `SELECT id FROM syllabus_nodes
           WHERE parent_id IS NULL
             AND id != $1::uuid
             AND lower(trim(name)) = lower(trim($2::text))`,
      existingNode.parent_id ? [existingNode.parent_id, id, cleanName] : [id, cleanName]
    );

    if (dupRes.rows.length > 0) {
      await client.query('ROLLBACK');
      res.status(400).json({
        error: 'A node with this name already exists at this level.',
        field: 'name',
      });
      return;
    }

    const previousName = existingNode.name;

    // Update syllabus_nodes
    const updateRes = await client.query(
      `UPDATE syllabus_nodes
       SET name = $1, updated_at = now()
       WHERE id = $2
       RETURNING id, parent_id, level, name, sort_order, source_name, source_year, note, verified, verified_at, verified_by, catalog_id, updated_at`,
      [cleanName, id]
    );
    const updatedNode = updateRes.rows[0];

    // Connected: update catalog_chapter if this is a chapter
    if (existingNode.level === 'chapter') {
      await client.query(
        `UPDATE catalog_chapter
         SET display_label = $1::text, name = $1::text, admin_edited = true, updated_at = now()
         WHERE id = $2::text OR lower(name) = lower($3::text) OR lower(display_label) = lower($3::text)`,
        [cleanName, existingNode.catalog_id || id, previousName]
      );
    } else if (existingNode.level === 'subject') {
      await client.query(
        `UPDATE catalog_subject
         SET display_label = $1::text, name = $1::text
         WHERE id = $2::text OR lower(name) = lower($3::text)`,
        [cleanName, existingNode.catalog_id || id, previousName]
      );
    } else if (existingNode.level === 'exam') {
      await client.query(
        `UPDATE catalog_exam
         SET display_label = $1::text, name = $1::text
         WHERE id = $2::text OR lower(name) = lower($3::text)`,
        [cleanName, existingNode.catalog_id || id, previousName]
      );
    }

    // Update user_nodes copies where title equals the old catalog title (preserving student-customised titles)
    let updatedStudentRows = 0;
    const catId = existingNode.catalog_id || id;
    if (catId) {
      const unUpdateRes = await client.query(
        `UPDATE user_nodes
         SET name = $1::text, updated_at = now()
         WHERE catalog_id = $2::text
           AND deleted_at IS NULL
           AND name = $3::text`,
        [cleanName, catId, previousName]
      );
      updatedStudentRows = unUpdateRes.rowCount || 0;
    }

    // Audit log (NO PII, NO title text)
    await client.query(
      `INSERT INTO admin_audit_log (admin_id, action, target_node_id, timestamp)
       VALUES ($1::uuid, 'syllabus_edit_title', $2::uuid, now())`,
      [currentAdminId, id]
    );

    // P18 Item 4: Notify affected enrolled students
    await notifyEnrolledStudentsOfSyllabusUpdate(client, id);

    await client.query('COMMIT');

    res.json({
      success: true,
      node: updatedNode,
      updated_student_rows: updatedStudentRows,
      message: 'Title updated successfully.',
    });
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Admin Syllabus Edit Title Error]', err);
    res.status(500).json({ error: 'Failed to update title.' });
  } finally {
    client.release();
  }
});

/**
 * PATCH /api/admin/syllabus/nodes/:id/verify
 * Toggles verified status. Persists verified, verified_at, verified_by.
 * Unchecking clears it. Audited.
 */
adminRouter.patch('/syllabus/nodes/:id/verify', requireAdminAuth, authLimiter, async (req: Request, res: Response) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    const currentAdminId = req.adminUser!.id;
    const { verified } = req.body || {};

    if (typeof verified !== 'boolean') {
      res.status(400).json({ error: 'The verified property must be a boolean.' });
      return;
    }

    await client.query('BEGIN');

    const nodeRes = await client.query(
      `SELECT id, level, name, catalog_id FROM syllabus_nodes WHERE id = $1 FOR UPDATE`,
      [id]
    );

    if (nodeRes.rows.length === 0) {
      await client.query('ROLLBACK');
      res.status(404).json({ error: 'Syllabus node not found.' });
      return;
    }

    const existingNode = nodeRes.rows[0];

    let updateRes;
    const auditAction = verified ? 'syllabus_verify' : 'syllabus_unverify';

    if (verified) {
      updateRes = await client.query(
        `UPDATE syllabus_nodes
         SET verified = true, verified_at = now(), verified_by = $1, updated_at = now()
         WHERE id = $2
         RETURNING id, parent_id, level, name, sort_order, source_name, source_year, note, verified, verified_at, verified_by, catalog_id, updated_at`,
        [currentAdminId, id]
      );

      if (existingNode.level === 'chapter') {
        await client.query(
          `UPDATE catalog_chapter
           SET verified = true, verified_at = now(), verified_by = $1, updated_at = now()
           WHERE id = $2 OR lower(name) = lower($3)`,
          [currentAdminId, existingNode.catalog_id || id, existingNode.name]
        );
      }
    } else {
      updateRes = await client.query(
        `UPDATE syllabus_nodes
         SET verified = false, verified_at = NULL, verified_by = NULL, updated_at = now()
         WHERE id = $1
         RETURNING id, parent_id, level, name, sort_order, source_name, source_year, note, verified, verified_at, verified_by, catalog_id, updated_at`,
        [id]
      );

      if (existingNode.level === 'chapter') {
        await client.query(
          `UPDATE catalog_chapter
           SET verified = false, verified_at = NULL, verified_by = NULL, updated_at = now()
           WHERE id = $1 OR lower(name) = lower($2)`,
          [existingNode.catalog_id || id, existingNode.name]
        );
      }
    }

    // Audit log (NO PII)
    await client.query(
      `INSERT INTO admin_audit_log (admin_id, action, target_node_id, timestamp)
       VALUES ($1, $2, $3, now())`,
      [currentAdminId, auditAction, id]
    );

    // P18 Item 4: Notify affected enrolled students
    await notifyEnrolledStudentsOfSyllabusUpdate(client, id);

    await client.query('COMMIT');

    res.json({
      success: true,
      node: updateRes.rows[0],
      message: verified ? 'Node marked as verified.' : 'Node marked as unverified.',
    });
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[Admin Syllabus Verify Error]', err);
    res.status(500).json({ error: 'Failed to update verification status.' });
  } finally {
    client.release();
  }
});

/**
 * GET /api/admin/syllabus/nodes/:id/detail
 * Read-only detail for a syllabus node: active student count and recent admin audit log entries.
 * Admin-only guard, no study content or student identity returned.
 */
adminRouter.get('/syllabus/nodes/:id/detail', requireAdminAuth, authLimiter, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const nodeRes = await pool.query(
      `SELECT id, parent_id, level, name, catalog_id FROM syllabus_nodes WHERE id = $1`,
      [id]
    );

    if (nodeRes.rows.length === 0) {
      res.status(404).json({ error: 'Syllabus node not found.' });
      return;
    }

    const node = nodeRes.rows[0];
    const catId = node.catalog_id;

    // Student count (number of active students whose user_nodes has this catalog_id; count only)
    const countRes = await pool.query(
      `SELECT COUNT(DISTINCT un.user_id)::int AS count
       FROM user_nodes un
       JOIN user_enrollments ue ON un.user_id = ue.user_id AND ue.is_active = true
       WHERE un.deleted_at IS NULL
         AND (
           ($1::text IS NOT NULL AND un.catalog_id = $1::text)
           OR un.catalog_id = $2::text
         )`,
      [catId || null, id]
    );
    const studentCount = countRes.rows[0]?.count || 0;

    // Recent changes: last 5 rows from admin_audit_log for this node (action, admin email, created_at)
    const changesRes = await pool.query(
      `SELECT a.action, u.email as admin_email, COALESCE(a.created_at, a.timestamp) as created_at
       FROM admin_audit_log a
       LEFT JOIN users u ON a.admin_id = u.id
       WHERE a.target_node_id = $1::text
       ORDER BY COALESCE(a.created_at, a.timestamp) DESC
       LIMIT 5`,
      [id]
    );

    res.json({
      student_count: studentCount,
      recent_changes: changesRes.rows || [],
    });
  } catch (err: any) {
    console.error('[Admin Syllabus Node Detail Error]', err);
    res.status(500).json({ error: 'Failed to fetch node details.' });
  }
});

/**
 * DELETE /api/admin/syllabus/*
 * Explicitly disallowed by DATA RULE 2: No delete in design.
 */
adminRouter.delete('/syllabus*', requireAdminAuth, (_req: Request, res: Response) => {
  res.status(405).json({ error: 'Method not allowed. Syllabus nodes cannot be deleted.' });
});

// ============================================================================
// ADMIN FEATURE USAGE & DEMOGRAPHICS ANALYTICS (F-92, F-93)
// ADMIN EMAIL TEMPLATES (F-101)
// STRICT PRIVACY BOUNDARY:
// - Count & aggregate metadata ONLY
// - ZERO note text, chat text, mistake text, flashcard text, or per-user study content
// - Buckets with 1 to 4 users or events suppressed to "<5"
// - Read-only (GET only)
// ============================================================================

function suppressCount(count: number): number | string {
  if (count === 0) return 0;
  if (count < 5) return '<5';
  return count;
}

/**
 * Reject non-GET requests on analytics and email-templates
 */
adminRouter.all(['/analytics*', '/email-templates*'], requireAdminAuth, (req: Request, res: Response, next) => {
  if (req.method !== 'GET') {
    res.status(405).json({ error: `Method ${req.method} not allowed. This endpoint is read-only.` });
    return;
  }
  next();
});

/**
 * GET /api/admin/analytics/feature-usage
 * Returns aggregate counts of platform feature activity over 7, 30, or 90 days.
 * Suppresses <5 counts.
 */
adminRouter.get('/analytics/feature-usage', requireAdminAuth, async (req: Request, res: Response) => {
  try {
    const rawDays = req.query.days ? String(req.query.days).trim() : '30';
    const days = parseInt(rawDays, 10);
    if (![7, 30, 90].includes(days)) {
      res.status(400).json({ error: 'Invalid date range: days must be 7, 30, or 90' });
      return;
    }

    // Helper to generate the continuous daily date list (YYYY-MM-DD) in Asia/Kolkata
    const dates: string[] = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const str = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      if (!dates.includes(str)) {
        dates.push(str);
      }
    }

    // Query 8 real countable sources
    const [
      notesRes, notesDaily,
      packsRes, packsDaily,
      chatsRes, chatsDaily,
      quizzesRes, quizzesDaily,
      flashcardsRes, flashcardsDaily,
      focusRes, focusDaily,
      mistakesRes, mistakesDaily,
      reportsRes, reportsDaily,
    ] = await Promise.all([
      // 1. Notes created (notes table)
      pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users
        FROM notes
        WHERE deleted_at IS NULL AND created_at >= (NOW() - ($1 || ' days')::interval)
      `, [days]),
      pool.query(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS cnt
        FROM notes
        WHERE deleted_at IS NULL AND created_at >= (NOW() - ($1 || ' days')::interval)
        GROUP BY 1
      `, [days]),

      // 2. Study packs generated (study_packs table)
      pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users
        FROM study_packs
        WHERE status != 'NO_PROCESS' AND created_at >= (NOW() - ($1 || ' days')::interval)
      `, [days]),
      pool.query(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS cnt
        FROM study_packs
        WHERE status != 'NO_PROCESS' AND created_at >= (NOW() - ($1 || ' days')::interval)
        GROUP BY 1
      `, [days]),

      // 3. AI Tutor chats (chat_messages_v2 table)
      pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users
        FROM chat_messages_v2
        WHERE created_at >= (NOW() - ($1 || ' days')::interval)
      `, [days]),
      pool.query(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS cnt
        FROM chat_messages_v2
        WHERE created_at >= (NOW() - ($1 || ' days')::interval)
        GROUP BY 1
      `, [days]),

      // 4. Quizzes taken (study_events table)
      pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users
        FROM study_events
        WHERE type = 'quiz_answered' AND occurred_at >= (NOW() - ($1 || ' days')::interval)
      `, [days]),
      pool.query(`
        SELECT TO_CHAR(occurred_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS cnt
        FROM study_events
        WHERE type = 'quiz_answered' AND occurred_at >= (NOW() - ($1 || ' days')::interval)
        GROUP BY 1
      `, [days]),

      // 5. Flashcard reviews (study_events table)
      pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users
        FROM study_events
        WHERE type IN ('flashcard_reviewed', 'recall_reviewed') AND occurred_at >= (NOW() - ($1 || ' days')::interval)
      `, [days]),
      pool.query(`
        SELECT TO_CHAR(occurred_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS cnt
        FROM study_events
        WHERE type IN ('flashcard_reviewed', 'recall_reviewed') AND occurred_at >= (NOW() - ($1 || ' days')::interval)
        GROUP BY 1
      `, [days]),

      // 6. Focus sessions (focus_sessions table)
      pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users
        FROM focus_sessions
        WHERE started_at >= (NOW() - ($1 || ' days')::interval)
      `, [days]),
      pool.query(`
        SELECT TO_CHAR(started_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS cnt
        FROM focus_sessions
        WHERE started_at >= (NOW() - ($1 || ' days')::interval)
        GROUP BY 1
      `, [days]),

      // 7. Mistakes logged (mistakes table)
      pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users
        FROM mistakes
        WHERE created_at >= (NOW() - ($1 || ' days')::interval)
      `, [days]),
      pool.query(`
        SELECT TO_CHAR(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS cnt
        FROM mistakes
        WHERE created_at >= (NOW() - ($1 || ' days')::interval)
        GROUP BY 1
      `, [days]),

      // 8. Weekly reports (weekly_reports table)
      pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users
        FROM weekly_reports
        WHERE generated_at >= (NOW() - ($1 || ' days')::interval)
      `, [days]),
      pool.query(`
        SELECT TO_CHAR(generated_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, COUNT(*)::int AS cnt
        FROM weekly_reports
        WHERE generated_at >= (NOW() - ($1 || ' days')::interval)
        GROUP BY 1
      `, [days]),
    ]);

    function buildDaily(dailyRows: { day: string; cnt: number }[]) {
      const map = new Map<string, number>();
      for (const r of dailyRows) {
        map.set(r.day, Number(r.cnt || 0));
      }
      return dates.map((date) => {
        const raw = map.get(date) || 0;
        return {
          date,
          count: suppressCount(raw),
          raw_count: raw,
        };
      });
    }

    const featureDefinitions = [
      {
        key: 'notes_created',
        name: 'Notes created',
        description: 'Study notes uploaded or authored by students',
        source_table: 'notes',
        source_column: 'created_at',
        total: Number(notesRes.rows[0]?.total || 0),
        users: Number(notesRes.rows[0]?.users || 0),
        daily: buildDaily(notesDaily.rows),
      },
      {
        key: 'study_packs_generated',
        name: 'Study packs generated',
        description: 'AI-grounded mind maps, flashcards, formula sheets',
        source_table: 'study_packs',
        source_column: 'created_at',
        total: Number(packsRes.rows[0]?.total || 0),
        users: Number(packsRes.rows[0]?.users || 0),
        daily: buildDaily(packsDaily.rows),
      },
      {
        key: 'tutor_chats',
        name: 'AI Tutor chats',
        description: 'Socratic Q&A and numerical step-by-step problem solver',
        source_table: 'chat_messages_v2',
        source_column: 'created_at',
        total: Number(chatsRes.rows[0]?.total || 0),
        users: Number(chatsRes.rows[0]?.users || 0),
        daily: buildDaily(chatsDaily.rows),
      },
      {
        key: 'quizzes_taken',
        name: 'Quizzes taken',
        description: 'Daily recall and chapter-end mastery quizzes completed',
        source_table: 'study_events',
        source_column: 'occurred_at (type=quiz_answered)',
        total: Number(quizzesRes.rows[0]?.total || 0),
        users: Number(quizzesRes.rows[0]?.users || 0),
        daily: buildDaily(quizzesDaily.rows),
      },
      {
        key: 'flashcard_reviews',
        name: 'Flashcard reviews',
        description: 'Leitner spaced-repetition cards reviewed',
        source_table: 'study_events',
        source_column: 'occurred_at (type=flashcard_reviewed|recall_reviewed)',
        total: Number(flashcardsRes.rows[0]?.total || 0),
        users: Number(flashcardsRes.rows[0]?.users || 0),
        daily: buildDaily(flashcardsDaily.rows),
      },
      {
        key: 'focus_sessions',
        name: 'Focus sessions',
        description: 'Pomodoro and deep focus timer blocks logged',
        source_table: 'focus_sessions',
        source_column: 'started_at',
        total: Number(focusRes.rows[0]?.total || 0),
        users: Number(focusRes.rows[0]?.users || 0),
        daily: buildDaily(focusDaily.rows),
      },
      {
        key: 'mistakes_logged',
        name: 'Mistakes logged',
        description: 'Items tagged in Mistake Notebook for re-attempt',
        source_table: 'mistakes',
        source_column: 'created_at',
        total: Number(mistakesRes.rows[0]?.total || 0),
        users: Number(mistakesRes.rows[0]?.users || 0),
        daily: buildDaily(mistakesDaily.rows),
      },
      {
        key: 'weekly_reports',
        name: 'Weekly reports generated',
        description: 'Automated sunday summary performance reports',
        source_table: 'weekly_reports',
        source_column: 'generated_at',
        total: Number(reportsRes.rows[0]?.total || 0),
        users: Number(reportsRes.rows[0]?.users || 0),
        daily: buildDaily(reportsDaily.rows),
      },
    ];

    // Compute platform overall total
    const totalAllRaw = featureDefinitions.reduce((acc, f) => acc + f.total, 0);

    // Sort features by total descending
    featureDefinitions.sort((a, b) => b.total - a.total);

    // Format output with privacy suppression
    const features = featureDefinitions.map((f) => ({
      key: f.key,
      name: f.name,
      description: f.description,
      source_table: f.source_table,
      source_column: f.source_column,
      total_events: suppressCount(f.total),
      distinct_users: suppressCount(f.users),
      daily: f.daily.map(({ date, count }) => ({ date, count })),
      raw_total: f.total,
    }));

    res.json({
      days,
      total_all_events: suppressCount(totalAllRaw),
      raw_total_all_events: totalAllRaw,
      features,
    });
  } catch (err: any) {
    console.error('[Admin Feature Analytics Error]', err);
    res.status(500).json({ error: 'Failed to load feature usage analytics.' });
  }
});

/**
 * GET /api/admin/analytics/exam-split
 * Returns breakdown of active students grouped by Exam, Board, and Class/Stage.
 * Applies <5 suppression. Legacy rows with NULL exam default to JEE.
 */
adminRouter.get('/analytics/exam-split', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const totalRes = await pool.query(`
      SELECT COUNT(*)::int AS total
      FROM users
      WHERE deleted_at IS NULL AND role = 'student'
    `);
    const totalRaw = Number(totalRes.rows[0]?.total || 0);

    const [examRes, boardRes, classRes] = await Promise.all([
      // 1. Exam split
      pool.query(`
        SELECT 
          CASE
            WHEN LOWER(COALESCE(ue.exam_family, ue.exam_id, up.exam_type, '')) LIKE '%neet%' THEN 'NEET'
            WHEN LOWER(COALESCE(ue.exam_family, ue.exam_id, up.exam_type, '')) LIKE '%board%' 
                 OR LOWER(COALESCE(ue.exam_id, '')) IN ('cbse', 'icse', 'up-board', 'up_board') THEN 'Other / Boards'
            ELSE 'JEE'
          END AS name,
          COUNT(*)::int AS count
        FROM users u
        LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
        LEFT JOIN user_profiles up ON u.id = up.user_id
        WHERE u.deleted_at IS NULL AND u.role = 'student'
        GROUP BY 1
        ORDER BY count DESC
      `),

      // 2. Board split
      pool.query(`
        SELECT 
          CASE
            WHEN LOWER(COALESCE(ue.exam_id, '')) LIKE '%cbse%' OR LOWER(COALESCE(up.exam_type, '')) LIKE '%cbse%' THEN 'CBSE'
            WHEN LOWER(COALESCE(ue.exam_id, '')) LIKE '%icse%' OR LOWER(COALESCE(up.exam_type, '')) LIKE '%icse%' THEN 'ICSE'
            WHEN LOWER(COALESCE(ue.exam_id, '')) LIKE '%up%' OR LOWER(COALESCE(up.exam_type, '')) LIKE '%up%' THEN 'State Board / UP Board'
            ELSE 'Other / Unspecified'
          END AS name,
          COUNT(*)::int AS count
        FROM users u
        LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
        LEFT JOIN user_profiles up ON u.id = up.user_id
        WHERE u.deleted_at IS NULL AND u.role = 'student'
        GROUP BY 1
        ORDER BY count DESC
      `),

      // 3. Class / Stage split
      pool.query(`
        SELECT 
          CASE
            WHEN LOWER(COALESCE(ue.student_type, up.student_type, up.class_grade, '')) LIKE '%11%' THEN 'Class 11'
            WHEN LOWER(COALESCE(ue.student_type, up.student_type, up.class_grade, '')) LIKE '%12%' THEN 'Class 12'
            WHEN LOWER(COALESCE(ue.student_type, up.student_type, up.class_grade, '')) LIKE '%10%' THEN 'Class 10'
            WHEN LOWER(COALESCE(ue.student_type, up.student_type, up.class_grade, '')) LIKE '%dropper%' 
                 OR LOWER(COALESCE(ue.student_type, up.student_type, up.class_grade, '')) LIKE '%repeat%' THEN 'Dropper / Repeater'
            ELSE 'Other / Not Set'
          END AS name,
          COUNT(*)::int AS count
        FROM users u
        LEFT JOIN user_enrollments ue ON u.id = ue.user_id AND ue.is_active = true
        LEFT JOIN user_profiles up ON u.id = up.user_id
        WHERE u.deleted_at IS NULL AND u.role = 'student'
        GROUP BY 1
        ORDER BY count DESC
      `),
    ]);

    function formatBreakdown(rows: { name: string; count: number }[]) {
      return rows.map((r) => {
        const raw = Number(r.count || 0);
        const percentage = totalRaw > 0 ? Math.round((raw / totalRaw) * 100) : 0;
        return {
          name: r.name,
          count: suppressCount(raw),
          raw_count: raw,
          percentage,
        };
      });
    }

    res.json({
      total_active_students: suppressCount(totalRaw),
      raw_total_active_students: totalRaw,
      exam_split: formatBreakdown(examRes.rows),
      board_split: formatBreakdown(boardRes.rows),
      class_split: formatBreakdown(classRes.rows),
      note: 'Legacy student accounts with unspecified exam default to JEE per documented architecture assumption.',
    });
  } catch (err: any) {
    console.error('[Admin Exam Split Error]', err);
    res.status(500).json({ error: 'Failed to load student demographics.' });
  }
});

/**
 * GET /api/admin/email-templates
 * Returns real system email templates with placeholder preview data.
 * Safe preview rendered in sandboxed iframe or formatted text.
 */
adminRouter.get('/email-templates', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const previewLogoSrc = getEmailLogoBase64DataUri() || '';

    const templates = [
      {
        id: 'otp_verification',
        name: 'OTP Verification Email',
        when_sent: 'Sent immediately upon user signup or request for a new verification code.',
        subject: 'Your Smaran verification code is 123456',
        from: 'Smaran <no-reply@smaran.app>',
        preview_values: {
          name: 'Student Name',
          email: 'student@example.com',
          otp: '123456',
        },
        html: buildOtpEmailHtml({
          name: 'Student Name',
          otp: '123456',
          logoSrc: previewLogoSrc,
        }),
        text: buildOtpEmailText({ otp: '123456' }),
      },
      {
        id: 'password_reset',
        name: 'Password Reset Email',
        when_sent: 'Sent when a user requests a password reset from the forgot password page.',
        subject: 'Reset your Smaran password',
        from: 'Smaran Security <security@smaran.app>',
        preview_values: {
          name: 'Student Name',
          email: 'student@example.com',
          resetLink: 'https://smaran.app/auth/reset-password?token=example-reset-token-xyz',
        },
        html: buildPasswordResetEmailHtml({
          name: 'Student Name',
          to: 'student@example.com',
          resetLink: 'https://smaran.app/auth/reset-password?token=example-reset-token-xyz',
          logoSrc: previewLogoSrc,
        }),
        text: buildPasswordResetEmailText({
          resetLink: 'https://smaran.app/auth/reset-password?token=example-reset-token-xyz',
        }),
      },
      {
        id: 'new_login_alert',
        name: 'New-Login Alert Email',
        when_sent: 'Sent when an account login occurs from an unrecognized device, IP, or location.',
        subject: 'New login to your Smaran account',
        from: 'Smaran Security <security@smaran.app>',
        preview_values: {
          name: 'Student Name',
          email: 'student@example.com',
          timeIst: '13 Nov 2026, 08:30 AM IST',
          deviceType: 'Desktop',
          browser: 'Chrome 122',
          os: 'Windows 11',
          city: 'Mumbai',
          country: 'India',
          ip: '203.0.113.42',
        },
        html: buildNewLoginAlertEmailHtml({
          name: 'Student Name',
          to: 'student@example.com',
          timeIst: '13 Nov 2026, 08:30 AM IST',
          deviceType: 'Desktop',
          browser: 'Chrome 122',
          os: 'Windows 11',
          locationDisplay: 'Mumbai, India',
          ip: '203.0.113.42',
          secureLink: 'https://smaran.app/auth/forgot-password',
          logoSrc: previewLogoSrc,
        }),
        text: buildNewLoginAlertEmailText({
          deviceType: 'Desktop',
          browser: 'Chrome 122',
          city: 'Mumbai, India',
          timeIst: '13 Nov 2026, 08:30 AM IST',
          secureLink: 'https://smaran.app/auth/forgot-password',
        }),
      },
    ];

    res.json({ templates });
  } catch (err: any) {
    console.error('[Admin Email Templates Error]', err);
    res.status(500).json({ error: 'Failed to load email templates.' });
  }
});



