import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { pool } from '../database/db.js';

export interface AuthenticatedAdminUser {
  id: string;
  email: string;
  role: string;
  full_name?: string;
  is_disabled: boolean;
}

declare global {
  namespace Express {
    interface Request {
      adminUser?: AuthenticatedAdminUser;
      adminSessionId?: string;
    }
  }
}

/**
 * Server-side Admin Authentication Guard
 * Checked on every request to /api/admin/*.
 * - If no token or invalid session: 401 Unauthorized
 * - If user is not role = 'admin' (e.g. a student): 403 Forbidden
 * - If admin account is disabled: 403 Forbidden
 */
export async function requireAdminAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    let sessionToken: string | undefined;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      sessionToken = authHeader.substring(7).trim();
    } else {
      sessionToken =
        req.cookies?.['smaran_admin_session'] ||
        req.cookies?.['__Host-smaran_admin_session'] ||
        req.cookies?.['smaran_session'];
    }

    if (!sessionToken) {
      res.status(401).json({ error: 'Admin authentication required. Please log in.' });
      return;
    }

    const tokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');

    const result = await pool.query(
      `SELECT s.id as session_id, s.expires_at, s.revoked_at,
              u.id, u.email, u.role, u.is_disabled,
              p.first_name, p.last_name
       FROM sessions s
       JOIN users u ON s.user_id = u.id
       LEFT JOIN user_profiles p ON u.id = p.user_id
       WHERE s.session_hash = $1`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      res.clearCookie('smaran_admin_session');
      res.status(401).json({ error: 'Admin session invalid or expired. Please log in again.' });
      return;
    }

    const row = result.rows[0];

    if (row.revoked_at) {
      res.clearCookie('smaran_admin_session');
      res.status(401).json({ error: 'This admin session has been revoked. Please log in again.' });
      return;
    }

    if (new Date(row.expires_at) < new Date()) {
      res.clearCookie('smaran_admin_session');
      res.status(401).json({ error: 'Admin session has expired. Please log in again.' });
      return;
    }

    if (row.is_disabled) {
      res.clearCookie('smaran_admin_session');
      res.status(403).json({ error: 'This administrator account has been disabled.' });
      return;
    }

    // Role verification: strictly require 'admin'
    if (row.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden: Admin access required.' });
      return;
    }

    // Touch rolling expiration (30 days)
    const newExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await pool.query(
      `UPDATE sessions SET last_seen_at = now(), expires_at = $1 WHERE id = $2`,
      [newExpiresAt, row.session_id]
    );

    const fullName = [row.first_name, row.last_name].filter(Boolean).join(' ') || undefined;

    req.adminSessionId = row.session_id;
    req.adminUser = {
      id: row.id,
      email: row.email,
      role: row.role,
      full_name: fullName,
      is_disabled: row.is_disabled,
    };

    next();
  } catch (err) {
    next(err);
  }
}

