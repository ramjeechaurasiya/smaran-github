import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import QRCode from 'qrcode';
import { authenticator } from 'otplib';
import { pool } from '../database/db.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { verifyPassword, parseDeviceInfo } from '../services/auth.service.js';
import { permanentlyDeleteUser, OWNER_EMAILS } from '../services/userManagement.service.js';

export const securityRouter = Router();

// ============================================================================
// SCREEN 19a: LOGIN ACTIVITY / DEVICES
// ============================================================================

/**
 * GET /api/settings/devices
 * Lists active sessions for current user with current device pinned.
 */
securityRouter.get('/settings/devices', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const currentSessionId = req.sessionId;

    const result = await pool.query(
      `SELECT id, device_name, approx_city, ip::text as ip, last_seen_at, created_at
       FROM sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
       ORDER BY last_seen_at DESC`,
      [userId]
    );

    const devices = result.rows.map((row) => ({
      id: row.id,
      device_name: row.device_name || 'Browser session',
      approx_city: row.approx_city || 'Location unavailable',
      ip: row.ip || '127.0.0.1',
      last_seen_at: row.last_seen_at,
      created_at: row.created_at,
      is_current: row.id === currentSessionId,
    }));

    res.json({
      current_device_id: currentSessionId,
      devices,
    });
  } catch (err: any) {
    console.error('[Devices] Failed to list devices:', err);
    res.status(500).json({ error: 'Failed to retrieve login activity.' });
  }
});

/**
 * DELETE /api/settings/devices/:id
 * Revokes a specific session.
 */
securityRouter.delete('/settings/devices/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const targetSessionId = req.params.id;
    const isCurrent = targetSessionId === req.sessionId;

    const result = await pool.query(
      `UPDATE sessions
       SET revoked_at = now()
       WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [targetSessionId, userId]
    );

    if (result.rowCount === 0) {
      res.status(404).json({ error: 'Session not found or already revoked.' });
      return;
    }

    // Insert security event
    const devInfo = parseDeviceInfo(req);
    await pool.query(
      `INSERT INTO security_events (user_id, event_type, description, ip, approx_city)
       VALUES ($1, 'device_revoked', 'Logged out a session from settings.', $2, $3)`,
      [userId, devInfo.ip, devInfo.approxCity]
    );

    if (isCurrent) {
      res.clearCookie('smaran_session');
      res.clearCookie('__Host-smaran_session');
      res.clearCookie('__Secure-smaran_session');
    }

    res.json({
      success: true,
      is_current: isCurrent,
      message: 'Device session logged out successfully.',
    });
  } catch (err: any) {
    console.error('[Devices] Failed to revoke session:', err);
    res.status(500).json({ error: 'Failed to revoke device session.' });
  }
});

/**
 * DELETE /api/settings/devices
 * Revokes all OTHER active sessions for current user.
 */
securityRouter.delete('/settings/devices', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const currentSessionId = req.sessionId;

    const result = await pool.query(
      `UPDATE sessions
       SET revoked_at = now()
       WHERE user_id = $1 AND id != $2 AND revoked_at IS NULL`,
      [userId, currentSessionId]
    );

    const devInfo = parseDeviceInfo(req);
    await pool.query(
      `INSERT INTO security_events (user_id, event_type, description, ip, approx_city)
       VALUES ($1, 'all_other_devices_revoked', 'Logged out of all other devices.', $2, $3)`,
      [userId, devInfo.ip, devInfo.approxCity]
    );

    res.json({
      success: true,
      revoked_count: result.rowCount,
      message: `Logged out ${result.rowCount} other session${result.rowCount === 1 ? '' : 's'}.`,
    });
  } catch (err: any) {
    console.error('[Devices] Failed to revoke all other sessions:', err);
    res.status(500).json({ error: 'Failed to log out all other devices.' });
  }
});

// ============================================================================
// SCREEN 19b: ACCOUNT SECURITY (AUDIT TRAIL)
// ============================================================================

/**
 * GET /api/settings/security-events
 * Lists plain-English security audit log events for current user.
 */
securityRouter.get('/settings/security-events', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;

    const result = await pool.query(
      `SELECT id, event_type, description, ip::text as ip, approx_city, created_at
       FROM security_events
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId]
    );

    let events = result.rows;
    if (events.length === 0) {
      const sessRes = await pool.query(
        `SELECT id, 'session_login' as event_type,
                concat('Login from ', COALESCE(device_name, 'Browser session'), ' (', COALESCE(approx_city, 'Location unavailable'), ')') as description,
                ip::text as ip, approx_city, created_at
         FROM sessions
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 20`,
        [userId]
      );
      events = sessRes.rows;
    }

    res.json({
      events,
    });
  } catch (err: any) {
    console.error('[SecurityEvents] Failed to list security events:', err);
    res.status(500).json({ error: 'Failed to retrieve account security events.' });
  }
});

// ============================================================================
// SCREEN 19c: TWO-FACTOR AUTHENTICATION
// ============================================================================

/**
 * GET /api/auth/2fa/status
 * Returns current 2FA status.
 */
securityRouter.get('/auth/2fa/status', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;

    const result = await pool.query(
      `SELECT enabled, enabled_at
       FROM two_factor_auth
       WHERE user_id = $1`,
      [userId]
    );

    if (result.rows.length === 0 || !result.rows[0].enabled) {
      res.json({ enabled: false, enabled_at: null });
      return;
    }

    res.json({
      enabled: true,
      enabled_at: result.rows[0].enabled_at,
    });
  } catch (err: any) {
    console.error('[2FA] Failed to get 2FA status:', err);
    res.status(500).json({ error: 'Failed to check two-factor authentication status.' });
  }
});

/**
 * POST /api/auth/2fa/setup
 * Initiates 2FA setup by generating secret, QR code, and 8 backup codes.
 * Requires user's current password for verification.
 */
securityRouter.post('/auth/2fa/setup', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { password } = req.body;

    if (!password) {
      res.status(400).json({ error: 'Current password is required to set up two-factor authentication.' });
      return;
    }

    const userRes = await pool.query(`SELECT password_hash, email FROM users WHERE id = $1`, [userId]);
    if (userRes.rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const user = userRes.rows[0];
    if (user.password_hash) {
      const valid = await verifyPassword(password, user.password_hash);
      if (!valid) {
        res.status(400).json({ error: 'Incorrect password. Please try again.' });
        return;
      }
    }

    const secret = authenticator.generateSecret();
    const otpauth = authenticator.keyuri(user.email, 'Smaran', secret);
    const qr_code_url = await QRCode.toDataURL(otpauth);

    // Generate 8 backup codes (format: XXXX-XXXX)
    const backup_codes: string[] = [];
    const hashed_codes: string[] = [];
    for (let i = 0; i < 8; i++) {
      const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
      const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
      backup_codes.push(formatted);
      hashed_codes.push(crypto.createHash('sha256').update(raw).digest('hex'));
    }

    // Upsert into two_factor_auth (unconfirmed until enable step)
    await pool.query(
      `INSERT INTO two_factor_auth (user_id, totp_secret, backup_codes_hashes, enabled)
       VALUES ($1, $2, $3, false)
       ON CONFLICT (user_id) DO UPDATE
       SET totp_secret = $2, backup_codes_hashes = $3, enabled = false, enabled_at = null`,
      [userId, secret, hashed_codes]
    );

    res.json({
      secret,
      qr_code_url,
      backup_codes,
    });
  } catch (err: any) {
    console.error('[2FA] Setup failed:', err);
    res.status(500).json({ error: 'Failed to initialize two-factor setup.' });
  }
});

/**
 * POST /api/auth/2fa/enable
 * Confirms setup with a 6-digit TOTP code and turns 2FA on.
 */
securityRouter.post('/auth/2fa/enable', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { code } = req.body;

    if (!code || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
      res.status(400).json({ error: 'Please enter a valid 6-digit authenticator code.' });
      return;
    }

    const tfaRes = await pool.query(
      `SELECT totp_secret, enabled FROM two_factor_auth WHERE user_id = $1`,
      [userId]
    );

    if (tfaRes.rows.length === 0 || !tfaRes.rows[0].totp_secret) {
      res.status(400).json({ error: 'Two-factor setup has not been initiated. Please start setup first.' });
      return;
    }

    const secret = tfaRes.rows[0].totp_secret;
    const isValid = authenticator.check(code.trim(), secret);

    if (!isValid) {
      res.status(400).json({ error: 'Invalid authenticator code. Please check your authenticator app and try again.' });
      return;
    }

    await pool.query(
      `UPDATE two_factor_auth
       SET enabled = true, enabled_at = now()
       WHERE user_id = $1`,
      [userId]
    );

    const devInfo = parseDeviceInfo(req);
    await pool.query(
      `INSERT INTO security_events (user_id, event_type, description, ip, approx_city)
       VALUES ($1, '2fa_enabled', 'Two-factor authentication enabled.', $2, $3)`,
      [userId, devInfo.ip, devInfo.approxCity]
    );

    res.json({
      success: true,
      message: 'Two-factor authentication enabled successfully.',
    });
  } catch (err: any) {
    console.error('[2FA] Enable failed:', err);
    res.status(500).json({ error: 'Failed to enable two-factor authentication.' });
  }
});

/**
 * POST /api/auth/2fa/disable
 * Turns 2FA off. Requires password confirmation.
 */
securityRouter.post('/auth/2fa/disable', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { password } = req.body;

    if (!password) {
      res.status(400).json({ error: 'Password is required to disable two-factor authentication.' });
      return;
    }

    const userRes = await pool.query(`SELECT password_hash FROM users WHERE id = $1`, [userId]);
    if (userRes.rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (userRes.rows[0].password_hash) {
      const valid = await verifyPassword(password, userRes.rows[0].password_hash);
      if (!valid) {
        res.status(400).json({ error: 'Incorrect password.' });
        return;
      }
    }

    await pool.query(
      `UPDATE two_factor_auth
       SET enabled = false, enabled_at = null
       WHERE user_id = $1`,
      [userId]
    );

    const devInfo = parseDeviceInfo(req);
    await pool.query(
      `INSERT INTO security_events (user_id, event_type, description, ip, approx_city)
       VALUES ($1, '2fa_disabled', 'Two-factor authentication disabled.', $2, $3)`,
      [userId, devInfo.ip, devInfo.approxCity]
    );

    res.json({
      success: true,
      message: 'Two-factor authentication has been turned off.',
    });
  } catch (err: any) {
    console.error('[2FA] Disable failed:', err);
    res.status(500).json({ error: 'Failed to disable two-factor authentication.' });
  }
});

// ============================================================================
// SCREEN 19d: PRIVACY & DATA (EXPORT & DELETION)
// ============================================================================

/**
 * GET /api/settings/data-export/status
 * Returns current export readiness.
 */
securityRouter.get('/settings/data-export/status', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;

    const result = await pool.query(
      `SELECT status, download_token, expires_at
       FROM data_exports
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId]
    );

    if (result.rows.length === 0) {
      res.json({ status: 'idle', download_token: null, expires_at: null });
      return;
    }

    const row = result.rows[0];
    const isExpired = row.expires_at && new Date(row.expires_at) < new Date();

    res.json({
      status: isExpired ? 'idle' : row.status,
      download_token: isExpired ? null : row.download_token,
      expires_at: isExpired ? null : row.expires_at,
    });
  } catch (err: any) {
    console.error('[DataExport] Status check failed:', err);
    res.status(500).json({ error: 'Failed to retrieve data export status.' });
  }
});

/**
 * POST /api/settings/data-export/request
 * Creates a data export bundle ready for immediate download.
 */
securityRouter.post('/settings/data-export/request', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const downloadToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    const result = await pool.query(
      `INSERT INTO data_exports (user_id, status, download_token, expires_at)
       VALUES ($1, 'ready', $2, $3)
       RETURNING id, status, download_token, expires_at`,
      [userId, downloadToken, expiresAt]
    );

    const row = result.rows[0];

    const devInfo = parseDeviceInfo(req);
    await pool.query(
      `INSERT INTO security_events (user_id, event_type, description, ip, approx_city)
       VALUES ($1, 'data_export_requested', 'Data export package requested.', $2, $3)`,
      [userId, devInfo.ip, devInfo.approxCity]
    );

    res.json({
      status: row.status,
      download_token: row.download_token,
      expires_at: row.expires_at,
      message: 'Your data export is ready to download.',
    });
  } catch (err: any) {
    console.error('[DataExport] Request failed:', err);
    res.status(500).json({ error: 'Failed to generate data export.' });
  }
});

/**
 * GET /api/settings/data-export/download
 * Downloads the student's data package as JSON attachment.
 */
securityRouter.get('/settings/data-export/download', requireAuth, async (req: Request, res: Response) => {
  try {
    const token = req.query.token as string;
    if (!token) {
      res.status(400).json({ error: 'Download token is required.' });
      return;
    }

    const exportRes = await pool.query(
      `SELECT user_id, expires_at FROM data_exports
       WHERE download_token = $1 AND expires_at > now()`,
      [token]
    );

    if (exportRes.rows.length === 0) {
      res.status(404).json({ error: 'Export package expired or token invalid. Please request a new export.' });
      return;
    }

    const exportUserId = exportRes.rows[0].user_id;
    if (exportUserId !== req.user!.id) {
      res.status(403).json({ error: 'Unauthorized to download this data export.' });
      return;
    }

    const userId = exportUserId;

    // Compile student's data package
    const [userRes, profileRes, notesRes, packsRes, streakRes, xpRes, mistakesRes, photoRes] = await Promise.all([
      pool.query(`SELECT id, email, role, created_at, onboarded_at FROM users WHERE id = $1`, [userId]),
      pool.query(`SELECT * FROM user_profiles WHERE user_id = $1`, [userId]),
      pool.query(`SELECT id, kind, body, file_original_name, created_at FROM notes WHERE user_id = $1`, [userId]),
      pool.query(`SELECT id, kind, status, created_at FROM study_packs WHERE user_id = $1`, [userId]),
      pool.query(`SELECT day, active FROM streak_days WHERE user_id = $1 ORDER BY day DESC LIMIT 30`, [userId]),
      pool.query(`SELECT points, reason, created_at FROM xp_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`, [userId]),
      pool.query(`SELECT id, question, wrong_answer, right_answer, tag, created_at FROM mistakes WHERE user_id = $1`, [userId]),
      pool.query(`SELECT mime_type, file_size_bytes, photo_bytes, updated_at FROM profile_avatar_photos WHERE user_id = $1`, [userId]),
    ]);

    const photoRow = photoRes.rows[0];
    const exportBundle = {
      export_version: '1.0',
      exported_at: new Date().toISOString(),
      user: userRes.rows[0] || null,
      profile: profileRes.rows[0] || null,
      avatar: {
        avatar_type: profileRes.rows[0]?.avatar_type || null,
        avatar_value: profileRes.rows[0]?.avatar_value || null,
        avatar_bg: profileRes.rows[0]?.avatar_bg || null,
        has_photo: Boolean(photoRow),
        photo_mime: photoRow?.mime_type || null,
        photo_size: photoRow?.file_size_bytes || 0,
        photo_base64: photoRow?.photo_bytes ? photoRow.photo_bytes.toString('base64') : null,
      },
      notes_count: notesRes.rows.length,
      notes: notesRes.rows,
      study_packs_count: packsRes.rows.length,
      study_packs: packsRes.rows,
      streak: streakRes.rows[0] || null,
      xp_events_count: xpRes.rows.length,
      xp_events: xpRes.rows,
      mistakes_count: mistakesRes.rows.length,
      mistakes: mistakesRes.rows,
    };

    const filename = `smaran_export_${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(exportBundle, null, 2));
  } catch (err: any) {
    console.error('[DataExport] Download failed:', err);
    res.status(500).json({ error: 'Failed to download data export package.' });
  }
});

/**
 * POST /api/settings/account/delete
 * Permanently deletes the student account and all related data.
 */
securityRouter.post('/settings/account/delete', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const { password, confirmation } = req.body;

    if (confirmation !== 'DELETE') {
      res.status(400).json({ error: 'Please type DELETE exactly to confirm account deletion.' });
      return;
    }

    if (!password) {
      res.status(400).json({ error: 'Your password is required to delete your account.' });
      return;
    }

    const userRes = await pool.query(`SELECT email, password_hash FROM users WHERE id = $1`, [userId]);
    if (userRes.rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const user = userRes.rows[0];
    if (OWNER_EMAILS.includes((user.email || '').toLowerCase())) {
      res.status(403).json({ error: 'Owner accounts cannot be deleted.' });
      return;
    }

    if (user.password_hash) {
      const valid = await verifyPassword(password, user.password_hash);
      if (!valid) {
        res.status(400).json({ error: 'Incorrect password. Account deletion cancelled.' });
        return;
      }
    }

    // Cascaded delete removes user and all foreign-key linked data via shared deletion service.
    const result = await permanentlyDeleteUser(userId);
    if (!result.success) {
      if (result.notFound) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (result.isOwner) {
        res.status(403).json({ error: 'Owner accounts cannot be deleted.' });
        return;
      }
      res.status(500).json({ error: 'Failed to delete account.' });
      return;
    }

    res.clearCookie('smaran_session');
    res.clearCookie('__Host-smaran_session');
    res.clearCookie('__Secure-smaran_session');

    res.json({
      success: true,
      message: 'Your account and all associated data have been permanently deleted.',
    });
  } catch (err: any) {
    console.error('[AccountDelete] Failed:', err);
    res.status(500).json({ error: 'Failed to delete account. Please try again or contact support.' });
  }
});
