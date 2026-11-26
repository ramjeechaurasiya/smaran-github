import crypto from 'crypto';
import argon2 from 'argon2';
import { authenticator } from 'otplib';
import { Request } from 'express';
import { pool } from '../database/db.js';

const PASSWORD_PEPPER = process.env.PASSWORD_PEPPER || 'smaran_super_secret_dev_pepper_min_32_chars';

/**
 * OWASP Argon2id password hashing parameters:
 * Memory: 64MB (65536 KB), Iterations: 3, Parallelism: 4
 */
export async function hashPassword(password: string): Promise<string> {
  const peppered = `${password}${PASSWORD_PEPPER}`;
  return argon2.hash(peppered, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    const peppered = `${password}${PASSWORD_PEPPER}`;
    return await argon2.verify(hash, peppered);
  } catch (err) {
    return false;
  }
}

/**
 * Breached password check using HaveIBeenPwned k-anonymity API:
 * Sends only the first 5 characters of SHA-1 hash.
 * If found, returns true (breached).
 */
export async function checkBreachedPassword(password: string): Promise<boolean> {
  try {
    const knownCommonBreached = [
      'password123',
      'Qwerty@12345',
      'Welcome@123',
      'password12345!',
      'Password@1234',
    ];
    if (knownCommonBreached.includes(password)) {
      return true;
    }

    const sha1 = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'User-Agent': 'Smaran-Study-Platform' },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      // If API returns non-200, gracefully fallback to not blocking user
      return false;
    }

    const text = await res.text();
    const lines = text.split('\n');
    for (const line of lines) {
      const [hashSuffix] = line.split(':');
      if (hashSuffix && hashSuffix.trim().toUpperCase() === suffix) {
        return true;
      }
    }
    return false;
  } catch (err) {
    // On network timeout or offline development mode, do not crash or block
    console.warn('[HIBP] Check skipped due to network/offline state:', err);
    return false;
  }
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  return { rawToken, tokenHash };
}

export function generateOtpCode(): { rawOtp: string; otpHash: string } {
  const rawOtp = crypto.randomInt(100000, 1000000).toString();
  const otpHash = crypto.createHash('sha256').update(rawOtp).digest('hex');
  return { rawOtp, otpHash };
}

export function generatePasswordResetToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  return { rawToken, tokenHash };
}

export interface DeviceInfo {
  userAgent: string;
  deviceName: string;
  browser: string;
  os: string;
  deviceType: 'Desktop' | 'Mobile' | 'Tablet';
  ip: string;
  approxCity: string;
  country: string;
}

export function parseDeviceInfo(req: Request): DeviceInfo {
  const ua = req.headers['user-agent'] || 'Unknown Browser';
  const ip =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    (req.headers['cf-connecting-ip'] as string) ||
    req.socket.remoteAddress ||
    '127.0.0.1';

  let os = 'Windows';
  if (/Mac OS|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Chrome';
  if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/Firefox/i.test(ua)) browser = 'Firefox';
  else if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';

  let deviceType: 'Desktop' | 'Mobile' | 'Tablet' = 'Desktop';
  if (/Tablet|iPad/i.test(ua)) deviceType = 'Tablet';
  else if (/Mobile|Android|iPhone/i.test(ua)) deviceType = 'Mobile';

  const deviceName = `${browser} on ${os}`;
  const approxCity = (req.headers['cf-ipcity'] as string) || 'Location unavailable';
  const country = (req.headers['cf-ipcountry'] as string) || '';

  return {
    userAgent: ua,
    deviceName,
    browser,
    os,
    deviceType,
    ip: ip === '::1' ? '127.0.0.1' : ip,
    approxCity,
    country,
  };
}

/**
 * Checks if the request comes from a recognized device using the HttpOnly device cookie.
 */
export async function checkDeviceRecognition({
  userId,
  rawDeviceCookie,
}: {
  userId: string;
  rawDeviceCookie?: string;
}): Promise<{ isKnown: boolean; deviceRecordId?: string }> {
  if (!rawDeviceCookie) {
    return { isKnown: false };
  }

  const deviceHash = crypto.createHash('sha256').update(rawDeviceCookie).digest('hex');
  const result = await pool.query(
    'SELECT id FROM user_devices WHERE user_id = $1 AND device_token_hash = $2',
    [userId, deviceHash]
  );

  if (result.rows.length > 0) {
    return { isKnown: true, deviceRecordId: result.rows[0].id };
  }

  return { isKnown: false };
}

/**
 * Legacy check kept for compatibility
 */
export async function isNewDeviceOrIp(
  userId: string,
  currentDeviceName: string,
  currentIp: string
): Promise<boolean> {
  const result = await pool.query(
    `SELECT device_name, ip::text as ip FROM sessions 
     WHERE user_id = $1 
     ORDER BY created_at DESC 
     LIMIT 5`,
    [userId]
  );

  if (result.rows.length === 0) {
    return false;
  }

  const match = result.rows.some(
    (row) => row.device_name === currentDeviceName && row.ip === currentIp
  );

  return !match;
}

export function verifyTotp(secret: string, token: string): boolean {
  return authenticator.check(token, secret);
}

export function verifyBackupCode(
  inputCode: string,
  hashedBackupCodes: string[]
): { isValid: boolean; remainingHashedCodes: string[] } {
  const normalized = inputCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const inputHash = crypto.createHash('sha256').update(normalized).digest('hex');

  const idx = hashedBackupCodes.indexOf(inputHash);
  if (idx !== -1) {
    const updated = [...hashedBackupCodes];
    updated.splice(idx, 1);
    return { isValid: true, remainingHashedCodes: updated };
  }

  return { isValid: false, remainingHashedCodes: hashedBackupCodes };
}

/**
 * Generates 8 backup codes in XXXX-XXXX format and their SHA-256 hashes
 */
export function generateBackupCodes(): { plainCodes: string[]; hashedCodes: string[] } {
  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plainCodes.push(formatted);
    hashedCodes.push(crypto.createHash('sha256').update(raw).digest('hex'));
  }
  return { plainCodes, hashedCodes };
}

/**
 * Unified 2FA verification and single-use consumption.
 * Shared between student login (auth.routes.ts) and admin login (admin.routes.ts).
 */
export async function verifyAndConsume2fa({
  userId,
  code,
  totpSecret,
  backupCodesHashes,
  isBackup,
}: {
  userId: string;
  code: string;
  totpSecret: string;
  backupCodesHashes: string[];
  isBackup?: boolean;
}): Promise<{ isValid: boolean; isBackupUsed: boolean; error?: string }> {
  const trimmed = code.trim();
  const normalized = trimmed.replace(/[-\s]/g, '').toUpperCase();

  const couldBeBackup = isBackup === true || (isBackup === undefined && normalized.length !== 6);
  const couldBeTotp = isBackup === false || (isBackup === undefined && normalized.length === 6 && /^\d{6}$/.test(normalized));

  if (couldBeTotp) {
    const validTotp = verifyTotp(totpSecret, normalized);
    if (validTotp) {
      return { isValid: true, isBackupUsed: false };
    }
    if (isBackup === false) {
      return {
        isValid: false,
        isBackupUsed: false,
        error: 'Invalid authenticator code. Check your device clock and try again.',
      };
    }
  }

  if (couldBeBackup || (!couldBeTotp && isBackup === undefined)) {
    const backupResult = verifyBackupCode(trimmed, backupCodesHashes || []);
    if (backupResult.isValid) {
      // Consume the backup code in database
      await pool.query(
        'UPDATE two_factor_auth SET backup_codes_hashes = $1 WHERE user_id = $2',
        [backupResult.remainingHashedCodes, userId]
      );
      return { isValid: true, isBackupUsed: true };
    }
    return {
      isValid: false,
      isBackupUsed: false,
      error: 'Invalid or already used backup code.',
    };
  }

  return { isValid: false, isBackupUsed: false, error: 'Invalid verification code.' };
}
