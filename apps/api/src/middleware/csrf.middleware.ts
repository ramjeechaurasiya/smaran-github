import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

const CSRF_SECRET = process.env.CSRF_SECRET || 'dev_csrf_secret_for_token_signing_at_least_32_chars_long';

/**
 * Generates an HMAC-signed CSRF token bound to a timestamp.
 */
export function generateCsrfToken(): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const timestamp = Date.now().toString();
  const payload = `${nonce}:${timestamp}`;
  const hmac = crypto.createHmac('sha256', CSRF_SECRET).update(payload).digest('hex');
  return `${payload}:${hmac}`;
}

/**
 * Validates the HMAC signature and expiration (max 24h) of a CSRF token.
 */
export function validateCsrfToken(token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split(':');
  if (parts.length !== 3) return false;

  const [nonce, timestampStr, signature] = parts;
  const timestamp = parseInt(timestampStr, 10);
  if (isNaN(timestamp)) return false;

  // Max 24 hour validity
  if (Date.now() - timestamp > 24 * 60 * 60 * 1000) return false;

  const payload = `${nonce}:${timestampStr}`;
  const expectedHmac = crypto.createHmac('sha256', CSRF_SECRET).update(payload).digest('hex');

  try {
    return crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expectedHmac, 'hex'));
  } catch {
    return false;
  }
}

/**
 * CSRF Protection Middleware
 * Requires state-changing requests (POST, PUT, PATCH, DELETE) to present a valid X-CSRF-Token header.
 */
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  // Safe HTTP methods do not mutate state
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const tokenHeader = req.headers['x-csrf-token'] as string | undefined;
  if (!tokenHeader || !validateCsrfToken(tokenHeader)) {
    res.status(403).json({
      error: 'Invalid or missing CSRF token. Please refresh and try again.',
      csrf_error: 'INVALID_OR_MISSING_TOKEN',
    });
    return;
  }

  next();
}
