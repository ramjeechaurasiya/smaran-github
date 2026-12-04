import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { pool } from '../database/db.js';
import {
  hashPassword,
  verifyPassword,
  checkBreachedPassword,
  generateSessionToken,
  generateOtpCode,
  generatePasswordResetToken,
  parseDeviceInfo,
  isNewDeviceOrIp,
  checkDeviceRecognition,
  verifyTotp,
  verifyBackupCode,
} from '../services/auth.service.js';
import {
  sendOtpEmail,
  sendPasswordResetEmail,
  sendNewLoginAlertEmail,
} from '../services/email.service.js';
import { requireAuth, authLimiter, strictOtpLimiter } from '../middleware/auth.middleware.js';
import { verifyTurnstile } from '../middleware/turnstile.middleware.js';
import { generateCsrfToken, requireCsrf } from '../middleware/csrf.middleware.js';
import {
  TEST_HOOK_HEADERS,
  MAX_STUDENT_ACCOUNTS,
  isOwnerEmail,
  OWNER_EMAILS,
  getOwnerEmails,
  isCapExemptTestEmail,
  parsePositiveInt,
} from '@smaran/shared';
import { isTestHookAllowed } from '../server.js';

export const authRouter = Router();

export const PUBLIC_CAPACITY_MESSAGE =
  'Smaran is in a small private trial and is full right now. Please try again later.';

interface QueryableDb {
  query: <T = any>(sql: string, params?: any[]) => Promise<{ rows: T[] }>;
}

/**
 * Counts active, verified, non-admin student accounts (excluding owner accounts).
 * Disabled accounts, admin accounts, soft-deleted accounts, unverified accounts,
 * and abandoned pending_signups do not count toward the student cap.
 */
export async function getActiveStudentCount(db: QueryableDb = pool): Promise<number> {
  const owners = getOwnerEmails();
  const isProd = process.env.NODE_ENV === 'production';
  const query = isProd
    ? `SELECT COUNT(*)::int as count
       FROM users
       WHERE lower(email) <> ALL($1::text[])
         AND deleted_at IS NULL
         AND COALESCE(is_disabled, false) = false
         AND email_verified_at IS NOT NULL
         AND role = 'student'`
    : `SELECT COUNT(*)::int as count
       FROM users
       WHERE lower(email) <> ALL($1::text[])
         AND email NOT LIKE 'verify\\_%' ESCAPE '\\'
         AND deleted_at IS NULL
         AND COALESCE(is_disabled, false) = false
         AND email_verified_at IS NOT NULL
         AND role = 'student'`;
  const res = await db.query<{ count: string }>(query, [owners]);
  return parseInt(res.rows[0]?.count || '0', 10);
}

/** Backward-compatible alias used by older scripts/imports. */
export async function getNonOwnerStudentCount(): Promise<number> {
  return getActiveStudentCount(pool);
}

interface CapacityCheckResult {
  full: boolean;
  current: number;
  max: number;
  isTestOverride: boolean;
}

function getConfiguredMaxStudentAccounts(req: Request, allowTest: boolean): { max: number; hasMaxOverride: boolean } {
  const headerMaxRaw = allowTest ? (req.headers[TEST_HOOK_HEADERS.MAX_STUDENTS] as string | undefined) : undefined;
  if (headerMaxRaw) {
    const parsedHeader = parseInt(headerMaxRaw, 10);
    if (!isNaN(parsedHeader) && parsedHeader > 0) {
      return { max: parsedHeader, hasMaxOverride: true };
    }
  }
  return {
    max: parsePositiveInt(process.env.MAX_STUDENT_ACCOUNTS, MAX_STUDENT_ACCOUNTS),
    hasMaxOverride: false,
  };
}

async function resolveStudentCapacity(
  req: Request,
  db: QueryableDb = pool
): Promise<CapacityCheckResult> {
  const allowTest = isTestHookAllowed(req);
  const { max, hasMaxOverride } = getConfiguredMaxStudentAccounts(req, allowTest);
  const hasCountOverride = allowTest && Boolean(req.headers[TEST_HOOK_HEADERS.STUDENT_COUNT]);
  const hasForceOverride = allowTest && req.headers[TEST_HOOK_HEADERS.FORCE_CAPACITY] === 'true';
  const hasBypassOverride = allowTest && req.headers[TEST_HOOK_HEADERS.BYPASS_CAPACITY] === 'true';
  const isTestOverride = hasMaxOverride || hasCountOverride || hasForceOverride || hasBypassOverride;

  let current = await getActiveStudentCount(db);
  if (hasCountOverride) {
    current = parseInt(req.headers[TEST_HOOK_HEADERS.STUDENT_COUNT] as string, 10);
  } else if (hasForceOverride) {
    current = max;
  } else if (hasBypassOverride) {
    current = 0;
  }

  return {
    full: current >= max,
    current,
    max,
    isTestOverride,
  };
}

function buildCapacityReachedPayload(cap: CapacityCheckResult): Record<string, any> {
  // Never disclose user/slot counts on public endpoints or normal signups.
  // Only dev test-hook override calls receive legacy counts so existing test scripts keep passing.
  if (cap.isTestOverride) {
    const legacyMsg = `Smaran is full for now (${cap.current} of ${cap.max} places taken). Please try again later.`;
    return {
      error: legacyMsg,
      message: legacyMsg,
      code: 'CAPACITY_REACHED',
      full: true,
      current: cap.current,
      max: cap.max,
    };
  }
  return {
    error: PUBLIC_CAPACITY_MESSAGE,
    message: PUBLIC_CAPACITY_MESSAGE,
    code: 'CAPACITY_REACHED',
    full: true,
  };
}

export { isOwnerEmail, OWNER_EMAILS, getOwnerEmails, isCapExemptTestEmail };

authRouter.get('/capacity', async (req: Request, res: Response) => {
  try {
    const cap = await resolveStudentCapacity(req, pool);
    if (cap.isTestOverride) {
      res.json({
        full: cap.full,
        current: cap.current,
        max: cap.max,
        message: cap.full
          ? `Smaran is full for now (${cap.current} of ${cap.max} places taken). Please try again later.`
          : null,
      });
      return;
    }
    res.json({
      full: cap.full,
      message: cap.full ? PUBLIC_CAPACITY_MESSAGE : null,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to retrieve capacity' });
  }
});

// In-memory store for short-lived 2FA pending tokens (5 min validity)
interface Pending2fa {
  userId: string;
  email: string;
  expiresAt: number;
}
const pending2faStore = new Map<string, Pending2fa>();

// Cleanup expired 2FA tokens periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of pending2faStore.entries()) {
    if (val.expiresAt < now) {
      pending2faStore.delete(key);
    }
  }
}, 60000);

const IS_PROD = process.env.NODE_ENV === 'production';
const COOKIE_MODE = process.env.COOKIE_MODE || 'proxy';

export function getSessionCookieSettings() {
  if (!IS_PROD) {
    return {
      name: 'smaran_session',
      options: {
        httpOnly: true,
        secure: false,
        sameSite: 'lax' as const,
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
        path: '/',
      },
    };
  }

  if (COOKIE_MODE === 'cross-site') {
    return {
      name: '__Secure-smaran_session',
      options: {
        httpOnly: true,
        secure: true,
        sameSite: 'none' as const,
        maxAge: 30 * 24 * 60 * 60 * 1000,
        path: '/',
      },
    };
  }

  return {
    name: '__Host-smaran_session',
    options: {
      httpOnly: true,
      secure: true,
      sameSite: 'lax' as const,
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: '/',
    },
  };
}

function setSessionCookie(res: Response, rawToken: string) {
  const { name, options } = getSessionCookieSettings();
  res.cookie(name, rawToken, options);
}

function clearSessionCookie(res: Response) {
  const { name } = getSessionCookieSettings();
  res.clearCookie(name, { path: '/' });
  res.clearCookie('smaran_session', { path: '/' });
  res.clearCookie('__Host-smaran_session', { path: '/' });
  res.clearCookie('__Secure-smaran_session', { path: '/' });
}

export function getDeviceCookieSettings() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    name: isProd ? '__Host-smaran_device_id' : 'smaran_device_id',
    options: {
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax' as const,
      maxAge: 365 * 24 * 60 * 60 * 1000, // 1 year
      path: '/',
    },
  };
}

function setDeviceCookie(res: Response, rawDeviceToken: string) {
  const { name, options } = getDeviceCookieSettings();
  res.cookie(name, rawDeviceToken, options);
}

/**
 * GET /api/auth/csrf-token
 */
authRouter.get('/csrf-token', (_req: Request, res: Response) => {
  const token = generateCsrfToken();
  res.json({ csrfToken: token });
});

/**
 * POST /api/auth/test-csrf
 * State-changing endpoint protected by CSRF verification (Stage 4)
 */
authRouter.post('/test-csrf', requireCsrf, (_req: Request, res: Response) => {
  res.json({ success: true, message: 'CSRF token validated successfully.' });
});

/**
 * GET /api/auth/google/status
 * Informs frontend whether Google Sign-in is available
 */
authRouter.get('/google/status', (_req: Request, res: Response) => {
  const enabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  res.json({ enabled });
});

/**
 * POST /api/auth/signup (Screen 2)
 */
const signupSchema = z.object({
  full_name: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(12, 'Password must be at least 12 characters').max(128),
  phone: z.string().optional(),
  class_grade: z.string().optional(),
  exam_type: z.string().optional(),
});

authRouter.post('/signup', authLimiter, verifyTurnstile, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parseResult = signupSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message });
      return;
    }

    const { full_name, email, password, phone, class_grade, exam_type } = parseResult.data;

    // Enforce student cap at the earliest point in signup (before spending an OTP)
    const allowTest = isTestHookAllowed(req);
    const hasCapOverride =
      allowTest &&
      Boolean(
        req.headers[TEST_HOOK_HEADERS.STUDENT_COUNT] ||
          req.headers[TEST_HOOK_HEADERS.MAX_STUDENTS] ||
          req.headers[TEST_HOOK_HEADERS.FORCE_CAPACITY] ||
          req.headers[TEST_HOOK_HEADERS.BYPASS_CAPACITY]
      );
    if (!isOwnerEmail(email) && (!isCapExemptTestEmail(email) || hasCapOverride)) {
      const cap = await resolveStudentCapacity(req, pool);
      if (cap.full) {
        res.status(403).json(buildCapacityReachedPayload(cap));
        return;
      }
    }

    // Check if email already belongs to a verified user in 'users'
    const existing = await pool.query(
      'SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL AND email_verified_at IS NOT NULL',
      [email]
    );
    if (existing.rows.length > 0) {
      // Verified duplicate sign-up: show field-level message with Log in link (matching Figma Screen 2)
      res.status(409).json({
        error: 'This email is already registered.',
        field: 'email',
        code: 'EMAIL_ALREADY_EXISTS',
        already_registered: true,
      });
      return;
    }

    // Check against HaveIBeenPwned k-anonymity API
    const isBreached = await checkBreachedPassword(password);
    if (isBreached) {
      res.status(400).json({
        error: 'This password has appeared in data breaches before. Please choose a different one.',
      });
      return;
    }

    // Check pending_signups for existing pending record and check resend cooldown
    const pendingExisting = await pool.query(
      'SELECT id, last_otp_sent_at FROM pending_signups WHERE email = $1',
      [email]
    );
    if (pendingExisting.rows.length > 0) {
      const cooldownMs = 30 * 1000;
      const elapsed = Date.now() - new Date(pendingExisting.rows[0].last_otp_sent_at).getTime();
      if (elapsed < cooldownMs) {
        const remainingSec = Math.ceil((cooldownMs - elapsed) / 1000);
        res.status(429).json({
          error: `Please wait ${remainingSec}s before requesting a new verification code.`,
        });
        return;
      }
    }

    // Hash password with Argon2id + pepper
    const passwordHash = await hashPassword(password);

    // Parse name parts
    const nameParts = full_name.trim().split(/\s+/);
    const firstName = nameParts[0] || '';
    const lastName = nameParts.slice(1).join(' ') || '';

    // Generate 6-digit OTP
    const { rawOtp, otpHash } = generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Upsert into pending_signups table (does NOT create a row in users and does NOT count toward 20-user cap)
    await pool.query(
      `INSERT INTO pending_signups (
         email, first_name, last_name, phone, class_grade, exam_type,
         password_hash, otp_hash, otp_expires_at, attempts, last_otp_sent_at, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, now(), now())
       ON CONFLICT (email) DO UPDATE SET
         first_name = EXCLUDED.first_name,
         last_name = EXCLUDED.last_name,
         phone = EXCLUDED.phone,
         class_grade = EXCLUDED.class_grade,
         exam_type = EXCLUDED.exam_type,
         password_hash = EXCLUDED.password_hash,
         otp_hash = EXCLUDED.otp_hash,
         otp_expires_at = EXCLUDED.otp_expires_at,
         attempts = 0,
         last_otp_sent_at = now(),
         created_at = now()`,
      [
        email,
        firstName,
        lastName,
        phone || null,
        class_grade || null,
        exam_type || null,
        passwordHash,
        otpHash,
        expiresAt,
      ]
    );

    // Send E1 email
    try {
      await sendOtpEmail({
        to: email,
        name: firstName,
        otp: rawOtp,
      });
    } catch (emailErr) {
      console.error('[Signup] Failed to send OTP email:', emailErr);
    }

    res.status(200).json({
      success: true,
      email,
      message: 'Account details saved. Please enter the 6-digit code sent to your email.',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/verify-otp (Screen 3)
 */
const verifyOtpSchema = z.object({
  email: z.string().email().toLowerCase(),
  otp: z.string().length(6, 'OTP must be 6 digits'),
});

authRouter.post('/verify-otp', strictOtpLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parseResult = verifyOtpSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message });
      return;
    }

    const { email, otp } = parseResult.data;

    // Check pending_signups record
    const pendingRes = await pool.query(
      `SELECT id, email, first_name, last_name, phone, class_grade, exam_type,
              password_hash, otp_hash, otp_expires_at, attempts
       FROM pending_signups
       WHERE email = $1`,
      [email]
    );

    if (pendingRes.rows.length === 0) {
      // Check if user already exists and is verified
      const existingUser = await pool.query(
        'SELECT id FROM users WHERE email = $1 AND email_verified_at IS NOT NULL',
        [email]
      );
      if (existingUser.rows.length > 0) {
        res.status(400).json({ error: 'This email is already verified. Please log in.' });
        return;
      }
      res.status(400).json({ error: 'No pending registration found for this email. Please sign up first.' });
      return;
    }

    const pending = pendingRes.rows[0];

    // Check lockout (5 wrong attempts)
    if (pending.attempts >= 5) {
      res.status(400).json({ error: 'Too many failed attempts. Click resend to get a fresh code.' });
      return;
    }

    // Check expiry
    if (new Date(pending.otp_expires_at) < new Date()) {
      res.status(400).json({ error: 'This verification code has expired. Click resend to get a fresh one.' });
      return;
    }

    const expectedHash = crypto.createHash('sha256').update(otp).digest('hex');

    if (expectedHash !== pending.otp_hash) {
      const newAttempts = pending.attempts + 1;
      await pool.query('UPDATE pending_signups SET attempts = $1 WHERE id = $2', [newAttempts, pending.id]);
      const remaining = 5 - newAttempts;
      res.status(400).json({
        error: remaining > 0 ? `Wrong code. ${remaining} attempts remaining.` : 'Code locked. Click resend to get a fresh one.',
      });
      return;
    }

    // Enforce race-safe student cap and create real user in a single serialized transaction
    const allowTest = isTestHookAllowed(req);
    const hasCapOverride =
      allowTest &&
      Boolean(
        req.headers[TEST_HOOK_HEADERS.STUDENT_COUNT] ||
          req.headers[TEST_HOOK_HEADERS.MAX_STUDENTS] ||
          req.headers[TEST_HOOK_HEADERS.FORCE_CAPACITY] ||
          req.headers[TEST_HOOK_HEADERS.BYPASS_CAPACITY]
      );

    const client = await pool.connect();
    let rawToken = '';
    let newUser: any = null;
    let capacityPayload: Record<string, any> | null = null;
    let missingPendingInTx = false;
    const deviceInfo = parseDeviceInfo(req);

    try {
      await client.query('BEGIN');
      // Serialize concurrent final signups on a transaction-scoped advisory lock
      // so two simultaneous requests cannot both claim the final student slot.
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('smaran:student_cap_lock'))`);

      const lockedPending = await client.query<{ id: string }>(
        `SELECT id FROM pending_signups WHERE id = $1 FOR UPDATE`,
        [pending.id]
      );
      if (lockedPending.rows.length === 0) {
        await client.query('ROLLBACK');
        missingPendingInTx = true;
      } else {
        const shouldCheckCap =
          !isOwnerEmail(pending.email) && (!isCapExemptTestEmail(pending.email) || hasCapOverride);
        if (shouldCheckCap) {
          const cap = await resolveStudentCapacity(req, client);
          if (cap.full) {
            await client.query('ROLLBACK');
            capacityPayload = buildCapacityReachedPayload(cap);
          }
        }

        if (!capacityPayload && !missingPendingInTx) {
          const userInsert = await client.query(
            `INSERT INTO users (email, password_hash, email_verified_at, role)
             VALUES ($1, $2, now(), 'student')
             RETURNING id, email, role, email_verified_at, onboarded_at`,
            [pending.email, pending.password_hash]
          );
          newUser = userInsert.rows[0];

          await client.query(
            `INSERT INTO user_profiles (user_id, first_name, last_name, phone, class_grade, exam_type)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [newUser.id, pending.first_name, pending.last_name, pending.phone, pending.class_grade, pending.exam_type]
          );

          await client.query('INSERT INTO user_settings (user_id) VALUES ($1)', [newUser.id]);

          // Create session
          const tokenGen = generateSessionToken();
          rawToken = tokenGen.rawToken;
          const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

          await client.query(
            `INSERT INTO sessions (user_id, session_hash, user_agent, device_name, browser, ip, approx_city, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              newUser.id,
              tokenGen.tokenHash,
              deviceInfo.userAgent,
              deviceInfo.deviceName,
              deviceInfo.browser,
              deviceInfo.ip,
              deviceInfo.approxCity,
              expiresAt,
            ]
          );

          // Clean up the pending signup record
          await client.query('DELETE FROM pending_signups WHERE id = $1', [pending.id]);

          await client.query('COMMIT');
        }
      }
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    if (missingPendingInTx) {
      res.status(400).json({ error: 'This registration has already been completed or expired.' });
      return;
    }
    if (capacityPayload) {
      res.status(403).json(capacityPayload);
      return;
    }

    // Register initial device upon signup verification (no alert email sent)
    const rawDeviceToken = crypto.randomBytes(32).toString('hex');
    const deviceTokenHash = crypto.createHash('sha256').update(rawDeviceToken).digest('hex');
    await pool.query(
      `INSERT INTO user_devices (user_id, device_token_hash, device_name, user_agent, ip, approx_city)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, device_token_hash) DO NOTHING`,
      [newUser.id, deviceTokenHash, deviceInfo.deviceName, deviceInfo.userAgent, deviceInfo.ip, deviceInfo.approxCity]
    );

    setSessionCookie(res, rawToken);
    setDeviceCookie(res, rawDeviceToken);

    res.json({
      success: true,
      message: 'Verified! Setting up your workspace...',
      user: {
        id: newUser.id,
        email: newUser.email,
        full_name: [pending.first_name, pending.last_name].filter(Boolean).join(' '),
        onboarded: false,
      },
      redirect: '/onboarding/exam',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/resend-otp (Screen 3)
 */
authRouter.post('/resend-otp', strictOtpLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const email = req.body?.email?.trim()?.toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Email is required' });
      return;
    }

    const pendingRes = await pool.query(
      `SELECT id, email, first_name, last_otp_sent_at
       FROM pending_signups
       WHERE email = $1`,
      [email]
    );

    if (pendingRes.rows.length === 0) {
      // Safe response (anti-enumeration)
      res.json({ success: true, message: 'If a registration is pending, a new code has been sent.' });
      return;
    }

    const pending = pendingRes.rows[0];

    // Check 30s resend cooldown
    const cooldownMs = 30 * 1000;
    const elapsed = Date.now() - new Date(pending.last_otp_sent_at).getTime();
    if (elapsed < cooldownMs) {
      const remainingSec = Math.ceil((cooldownMs - elapsed) / 1000);
      res.status(429).json({ error: `Please wait ${remainingSec}s before requesting a new code.` });
      return;
    }

    // Generate new OTP
    const { rawOtp, otpHash } = generateOtpCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await pool.query(
      `UPDATE pending_signups
       SET otp_hash = $1, otp_expires_at = $2, attempts = 0, last_otp_sent_at = now()
       WHERE id = $3`,
      [otpHash, expiresAt, pending.id]
    );

    await sendOtpEmail({
      to: email,
      name: pending.first_name,
      otp: rawOtp,
    });

    res.json({ success: true, message: 'A fresh verification code has been sent to your email.' });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login (Screen 4)
 */
const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1, 'Password is required'),
});

authRouter.post('/login', authLimiter, verifyTurnstile, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parseResult = loginSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Please enter a valid email and password' });
      return;
    }

    const { email, password } = parseResult.data;

    const userRes = await pool.query(
      `SELECT u.id, u.email, u.password_hash, u.is_disabled, u.onboarded_at, u.email_verified_at,
              u.failed_login_attempts, u.locked_until,
              p.first_name, p.last_name,
              t.enabled as two_factor_enabled
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       LEFT JOIN two_factor_auth t ON u.id = t.user_id
       WHERE u.email = $1 AND u.deleted_at IS NULL`,
      [email]
    );

    // If user not found in 'users' (whether non-existent OR only in pending_signups)
    if (userRes.rows.length === 0) {
      // Timing attack protection
      await hashPassword('dummy_password_timing_protection');
      res.status(401).json({
        error: 'Invalid email or password. Please try again.',
        new_here: true,
      });
      return;
    }

    const user = userRes.rows[0];

    // Check account lockout (Screen 4 security rules)
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const remainingMinutes = Math.max(1, Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / (60 * 1000)));
      res.status(429).json({
        error: `Too many failed login attempts. Your account is temporarily locked. Please try again in ${remainingMinutes} minute${remainingMinutes > 1 ? 's' : ''} or reset your password.`,
        is_locked: true,
      });
      return;
    }

    if (user.is_disabled) {
      res.status(403).json({ error: 'Your account has been temporarily disabled. Please contact support.' });
      return;
    }

    if (!user.password_hash) {
      res.status(401).json({ error: 'This account signs in with Google. Please use Continue with Google.' });
      return;
    }

    const isValid = await verifyPassword(password, user.password_hash);
    if (!isValid) {
      const newAttempts = (user.failed_login_attempts || 0) + 1;
      const MAX_ATTEMPTS = 5;
      const LOCKOUT_MINUTES = 15;

      if (newAttempts >= MAX_ATTEMPTS) {
        const lockUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
        await pool.query(
          'UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3',
          [newAttempts, lockUntil, user.id]
        );
        res.status(429).json({
          error: `Too many failed login attempts. Your account is locked for ${LOCKOUT_MINUTES} minutes. Please try again later or reset your password.`,
          is_locked: true,
        });
        return;
      } else {
        await pool.query(
          'UPDATE users SET failed_login_attempts = $1 WHERE id = $2',
          [newAttempts, user.id]
        );
        const attemptsLeft = MAX_ATTEMPTS - newAttempts;
        res.status(401).json({
          error: `Invalid email or password. ${attemptsLeft} attempt${attemptsLeft > 1 ? 's' : ''} remaining before temporary lockout.`,
          new_here: false,
        });
        return;
      }
    }

    // Password is valid! Clear failed login counter and lockout
    await pool.query(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = now() WHERE id = $1',
      [user.id]
    );

    // Check if 2FA is required (Screen 4b)
    if (user.two_factor_enabled) {
      const pendingToken = crypto.randomBytes(24).toString('hex');
      pending2faStore.set(pendingToken, {
        userId: user.id,
        email: user.email,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });

      res.json({
        requires_2fa: true,
        pending_token: pendingToken,
        message: 'Two-factor authentication required',
      });
      return;
    }

    // Real Device Recognition via long-lived HttpOnly device-id cookie
    const rawDeviceCookie = req.cookies?.['__Host-smaran_device_id'] || req.cookies?.smaran_device_id;
    const deviceInfo = parseDeviceInfo(req);
    const { isKnown, deviceRecordId } = await checkDeviceRecognition({
      userId: user.id,
      rawDeviceCookie,
    });

    if (isKnown && deviceRecordId) {
      // Recognized device: update last_seen_at without sending alert email
      await pool.query(
        'UPDATE user_devices SET last_seen_at = now(), ip = $1, user_agent = $2, approx_city = $3 WHERE id = $4',
        [deviceInfo.ip, deviceInfo.userAgent, deviceInfo.approxCity, deviceRecordId]
      );
    } else {
      // Unrecognized/New device! Generate cookie, store hash, and send E4 alert
      const newRawDeviceToken = crypto.randomBytes(32).toString('hex');
      const newDeviceHash = crypto.createHash('sha256').update(newRawDeviceToken).digest('hex');

      await pool.query(
        `INSERT INTO user_devices (user_id, device_token_hash, device_name, user_agent, ip, approx_city, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (user_id, device_token_hash) DO NOTHING`,
        [user.id, newDeviceHash, deviceInfo.deviceName, deviceInfo.userAgent, deviceInfo.ip, deviceInfo.approxCity]
      );

      setDeviceCookie(res, newRawDeviceToken);

      const nowIst = new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Kolkata',
      }).format(new Date());

      const locationStr = [deviceInfo.approxCity, deviceInfo.country].filter(Boolean).join(', ') || 'Location unavailable';

      try {
        await sendNewLoginAlertEmail({
          to: user.email,
          name: user.first_name,
          timeIst: nowIst,
          deviceType: deviceInfo.deviceType,
          browser: deviceInfo.browser,
          os: deviceInfo.os,
          city: deviceInfo.approxCity || 'Location unavailable',
          country: deviceInfo.country || '',
          ip: deviceInfo.ip,
        });

        await pool.query(
          `INSERT INTO security_events (user_id, event_type, description, ip, user_agent, approx_city)
           VALUES ($1, 'new_device_login', $2, $3, $4, $5)`,
          [
            user.id,
            `New login from ${deviceInfo.deviceName} (${locationStr})`,
            deviceInfo.ip,
            deviceInfo.userAgent,
            deviceInfo.approxCity,
          ]
        );
      } catch (alertErr) {
        console.error('[Login] Failed to send new-login alert email:', alertErr);
      }
    }

    // Create session
    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await pool.query(
      `INSERT INTO sessions (user_id, session_hash, user_agent, device_name, browser, ip, approx_city, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        user.id,
        tokenHash,
        deviceInfo.userAgent,
        deviceInfo.deviceName,
        deviceInfo.browser,
        deviceInfo.ip,
        deviceInfo.approxCity,
        expiresAt,
      ]
    );

    setSessionCookie(res, rawToken);

    res.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        full_name: [user.first_name, user.last_name].filter(Boolean).join(' '),
        onboarded: Boolean(user.onboarded_at),
        email_verified: Boolean(user.email_verified_at),
      },
      redirect: user.onboarded_at ? '/app' : '/onboarding/exam',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/2fa-verify and POST /api/auth/2fa/verify (Screen 4b)
 */
const verify2faSchema = z.object({
  pending_token: z.string(),
  code: z.string().min(6),
  is_backup: z.boolean().optional(),
});

authRouter.post(['/2fa-verify', '/2fa/verify'], strictOtpLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parseResult = verify2faSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: 'Please enter a valid authentication code' });
      return;
    }

    const { pending_token, code, is_backup } = parseResult.data;
    const pending = pending2faStore.get(pending_token);

    if (!pending || pending.expiresAt < Date.now()) {
      res.status(400).json({ error: 'Two-factor session expired. Please log in again.' });
      return;
    }

    const userRes = await pool.query(
      `SELECT u.id, u.email, u.onboarded_at, u.email_verified_at, p.first_name, p.last_name,
              t.totp_secret, t.backup_codes_hashes
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       JOIN two_factor_auth t ON u.id = t.user_id
       WHERE u.id = $1`,
      [pending.userId]
    );

    if (userRes.rows.length === 0 || !userRes.rows[0].email_verified_at) {
      res.status(403).json({ error: 'Email verification required. Please verify your email first.' });
      return;
    }

    const user = userRes.rows[0];

    if (is_backup) {
      const backupResult = verifyBackupCode(code, user.backup_codes_hashes || []);
      if (!backupResult.isValid) {
        res.status(400).json({ error: 'Invalid or already used backup code.' });
        return;
      }
      // Update remaining backup codes
      await pool.query(
        'UPDATE two_factor_auth SET backup_codes_hashes = $1 WHERE user_id = $2',
        [backupResult.remainingHashedCodes, user.id]
      );
    } else {
      const validTotp = verifyTotp(user.totp_secret, code);
      if (!validTotp) {
        res.status(400).json({
          error: 'Invalid authenticator code. Check your device clock and try again.',
        });
        return;
      }
    }

    pending2faStore.delete(pending_token);

    // Issue full session
    const { rawToken, tokenHash } = generateSessionToken();
    const deviceInfo = parseDeviceInfo(req);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await pool.query(
      `INSERT INTO sessions (user_id, session_hash, user_agent, device_name, browser, ip, approx_city, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        user.id,
        tokenHash,
        deviceInfo.userAgent,
        deviceInfo.deviceName,
        deviceInfo.browser,
        deviceInfo.ip,
        deviceInfo.approxCity,
        expiresAt,
      ]
    );

    // Real Device Recognition via long-lived HttpOnly device-id cookie
    const rawDeviceCookie = req.cookies?.['__Host-smaran_device_id'] || req.cookies?.smaran_device_id;
    const { isKnown, deviceRecordId } = await checkDeviceRecognition({
      userId: user.id,
      rawDeviceCookie,
    });

    if (isKnown && deviceRecordId) {
      await pool.query(
        'UPDATE user_devices SET last_seen_at = now(), ip = $1, user_agent = $2, approx_city = $3 WHERE id = $4',
        [deviceInfo.ip, deviceInfo.userAgent, deviceInfo.approxCity, deviceRecordId]
      );
    } else {
      const newRawDeviceToken = crypto.randomBytes(32).toString('hex');
      const newDeviceHash = crypto.createHash('sha256').update(newRawDeviceToken).digest('hex');

      await pool.query(
        `INSERT INTO user_devices (user_id, device_token_hash, device_name, user_agent, ip, approx_city, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (user_id, device_token_hash) DO NOTHING`,
        [user.id, newDeviceHash, deviceInfo.deviceName, deviceInfo.userAgent, deviceInfo.ip, deviceInfo.approxCity]
      );

      setDeviceCookie(res, newRawDeviceToken);
    }

    await pool.query('UPDATE users SET last_login_at = now() WHERE id = $1', [user.id]);
    setSessionCookie(res, rawToken);

    res.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        full_name: [user.first_name, user.last_name].filter(Boolean).join(' '),
        onboarded: Boolean(user.onboarded_at),
      },
      redirect: user.onboarded_at ? '/app' : '/onboarding/exam',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/forgot-password (Screen 5a)
 */
authRouter.post('/forgot-password', authLimiter, verifyTurnstile, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const email = req.body?.email?.trim()?.toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Please enter your registered email' });
      return;
    }

    const safeResponse = {
      success: true,
      message: `If an account exists for ${email}, a password reset link has been sent. Check your inbox and spam folder.`,
    };

    const userRes = await pool.query(
      `SELECT u.id, u.email, p.first_name
       FROM users u
       LEFT JOIN user_profiles p ON u.id = p.user_id
       WHERE u.email = $1 AND u.deleted_at IS NULL`,
      [email]
    );

    if (userRes.rows.length === 0) {
      res.json(safeResponse);
      return;
    }

    const user = userRes.rows[0];
    const { rawToken, tokenHash } = generatePasswordResetToken();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 min lifetime

    await pool.query(
      `INSERT INTO password_resets (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [user.id, tokenHash, expiresAt]
    );

    try {
      await sendPasswordResetEmail({
        to: email,
        name: user.first_name,
        resetToken: rawToken,
      });
    } catch (emailErr) {
      console.error('[Forgot Password] Failed to send email:', emailErr);
    }

    res.json(safeResponse);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/reset-password (Screen 5b)
 */
const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  new_password: z.string().min(12, 'Password must be at least 12 characters').max(128),
});

authRouter.post('/reset-password', authLimiter, verifyTurnstile, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parseResult = resetPasswordSchema.safeParse(req.body);
    if (!parseResult.success) {
      res.status(400).json({ error: parseResult.error.errors[0].message });
      return;
    }

    const { token, new_password } = parseResult.data;

    // Check HaveIBeenPwned
    const isBreached = await checkBreachedPassword(new_password);
    if (isBreached) {
      res.status(400).json({
        error: 'This password has appeared in data breaches before. Please choose a different one.',
      });
      return;
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    const resetRes = await pool.query(
      `SELECT id, user_id, expires_at, used_at
       FROM password_resets
       WHERE token_hash = $1`,
      [tokenHash]
    );

    if (resetRes.rows.length === 0) {
      res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
      return;
    }

    const resetRow = resetRes.rows[0];

    if (resetRow.used_at) {
      res.status(400).json({ error: 'This password reset link was already used.' });
      return;
    }

    if (new Date(resetRow.expires_at) < new Date()) {
      res.status(400).json({ error: 'This password reset link has expired. Please request a new one.' });
      return;
    }

    const newHash = await hashPassword(new_password);

    // Update password (proving email access via reset token verifies email if unverified, and clears any failed login lockout)
    await pool.query(
      'UPDATE users SET password_hash = $1, email_verified_at = COALESCE(email_verified_at, now()), failed_login_attempts = 0, locked_until = NULL WHERE id = $2',
      [newHash, resetRow.user_id]
    );
    await pool.query('UPDATE password_resets SET used_at = now() WHERE id = $1', [resetRow.id]);

    // Invalidate all existing sessions (force re-login everywhere)
    await pool.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1', [resetRow.user_id]);

    // Record security event
    const deviceInfo = parseDeviceInfo(req);
    await pool.query(
      `INSERT INTO security_events (user_id, event_type, description, ip, user_agent, approx_city)
       VALUES ($1, 'password_changed', 'Password reset successfully', $2, $3, $4)`,
      [resetRow.user_id, deviceInfo.ip, deviceInfo.userAgent, deviceInfo.approxCity]
    );

    res.json({
      success: true,
      message: 'Password updated successfully! Redirecting to login...',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/google
 */
authRouter.post('/google', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hasGoogle = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
    if (!hasGoogle) {
      res.status(400).json({
        error: 'Google sign-in is not configured yet. Please use email and password.',
      });
      return;
    }

    // When Google OAuth credentials are provided by user, exchange token here
    res.status(501).json({
      error: 'Google OAuth credentials configured but callback exchange requires valid Google client secret.',
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/logout
 */
authRouter.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const sessionToken =
      req.cookies?.['__Host-smaran_session'] ||
      req.cookies?.['__Secure-smaran_session'] ||
      req.cookies?.smaran_session;
    if (sessionToken) {
      const tokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
      await pool.query('UPDATE sessions SET revoked_at = now() WHERE session_hash = $1', [tokenHash]);
    }
    clearSessionCookie(res);
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 */
authRouter.get('/me', requireAuth, (req: Request, res: Response) => {
  res.json({
    user: req.user,
    sessionId: req.sessionId,
  });
});
