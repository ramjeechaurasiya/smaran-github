import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { pool } from '../database/db.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  email_verified_at: string | null;
  onboarded_at: string | null;
  is_disabled: boolean;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  username?: string;
  exam_type?: string;
  avatar_type?: string | null;
  avatar_value?: string | null;
  avatar_bg?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      sessionId?: string;
    }
  }
}

export const authLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: process.env.NODE_ENV === 'production' ? 10 : 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this IP. Please wait a few seconds before trying again.',
  },
});

export const strictOtpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 5 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many verification attempts. Please wait a minute or request a new code.',
  },
});

export function extractSessionToken(req: Request): string | undefined {
  return (
    req.cookies?.['__Host-smaran_session'] ||
    req.cookies?.['__Secure-smaran_session'] ||
    req.cookies?.smaran_session
  );
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sessionToken = extractSessionToken(req);
    if (!sessionToken) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }

    const tokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');

    const result = await pool.query(
      `SELECT s.id as session_id, s.expires_at, s.revoked_at, s.last_seen_at,
              u.id, u.email, u.role, u.email_verified_at, u.onboarded_at, u.is_disabled,
              p.first_name, p.last_name, p.username, p.exam_type,
              p.avatar_type, p.avatar_value, p.avatar_bg
       FROM sessions s
       JOIN users u ON s.user_id = u.id
       LEFT JOIN user_profiles p ON u.id = p.user_id
       WHERE s.session_hash = $1`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      res.clearCookie('smaran_session');
      res.status(401).json({ error: 'Session invalid or expired. Please log in again.' });
      return;
    }

    const row = result.rows[0];

    if (row.revoked_at) {
      res.clearCookie('smaran_session');
      res.status(401).json({ error: 'This session has been revoked. Please log in again.' });
      return;
    }

    if (new Date(row.expires_at) < new Date()) {
      res.clearCookie('smaran_session');
      res.status(401).json({ error: 'Session expired after 30 days of inactivity. Please log in again.' });
      return;
    }

    if (row.is_disabled) {
      res.clearCookie('smaran_session');
      res.status(403).json({ error: 'Your account has been temporarily disabled. Please contact support.' });
      return;
    }

    if (!row.email_verified_at) {
      res.clearCookie('smaran_session');
      res.clearCookie('__Host-smaran_session');
      res.clearCookie('__Secure-smaran_session');
      res.status(403).json({
        error: 'Email verification required. Please verify your email.',
        requires_verification: true,
      });
      return;
    }

    // Rolling 30-day expiry update (throttled to at most once every 5 minutes)
    const SESSION_TOUCH_INTERVAL_MS = 5 * 60 * 1000;
    const lastSeenMs = row.last_seen_at ? new Date(row.last_seen_at).getTime() : NaN;
    if (!row.last_seen_at || Number.isNaN(lastSeenMs) || Date.now() - lastSeenMs > SESSION_TOUCH_INTERVAL_MS) {
      const newExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await pool.query(
        `UPDATE sessions 
         SET last_seen_at = now(), expires_at = $1 
         WHERE id = $2`,
        [newExpiresAt, row.session_id]
      );
    }

    const fullName = [row.first_name, row.last_name].filter(Boolean).join(' ') || undefined;

    req.sessionId = row.session_id;
    req.user = {
      id: row.id,
      email: row.email,
      role: row.role,
      email_verified_at: row.email_verified_at,
      onboarded_at: row.onboarded_at,
      is_disabled: row.is_disabled,
      first_name: row.first_name || undefined,
      last_name: row.last_name || undefined,
      full_name: fullName,
      username: row.username || undefined,
      exam_type: row.exam_type || undefined,
      avatar_type: row.avatar_type || null,
      avatar_value: row.avatar_value || null,
      avatar_bg: row.avatar_bg || null,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const sessionToken = extractSessionToken(req);
  if (!sessionToken) {
    next();
    return;
  }
  await requireAuth(req, res, () => next());
}
