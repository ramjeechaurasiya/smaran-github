import { Request, Response, NextFunction } from 'express';

export const CLOUDFLARE_TEST_SECRETS = [
  '1x0000000000000000000000000000000AA',
  '2x0000000000000000000000000000000AA',
  '3x0000000000000000000000000000000AA',
];

export function isTurnstileTestSecret(secret?: string): boolean {
  if (!secret) return false;
  return CLOUDFLARE_TEST_SECRETS.includes(secret.trim());
}

/**
 * Startup assertion: Refuse to boot in production if Cloudflare test secret is configured
 * unless explicitly allowed via ALLOW_TURNSTILE_TEST_KEY=1.
 */
export function assertTurnstileConfigAllowed(): void {
  const isProd = process.env.NODE_ENV === 'production';
  const secretKey = process.env.TURNSTILE_SECRET_KEY;
  if (isProd && isTurnstileTestSecret(secretKey) && process.env.ALLOW_TURNSTILE_TEST_KEY !== '1') {
    console.error('FATAL: Cloudflare Turnstile test secret is not allowed in production without ALLOW_TURNSTILE_TEST_KEY=1.');
    process.exit(1);
  }
}

/**
 * Cloudflare Turnstile Verification Middleware
 * In production (NODE_ENV=production):
 * - Refuses requests with 500 if TURNSTILE_SECRET_KEY is empty.
 * - Refuses requests with 500 if TURNSTILE_SECRET_KEY is a test key and ALLOW_TURNSTILE_TEST_KEY != 1.
 * - Dev bypass is STRICTLY impossible to enable in production.
 * In development:
 * - If TURNSTILE_SECRET_KEY is empty, allows requests for seamless automated testing.
 * - If set, verifies against Cloudflare Turnstile API.
 */
export async function verifyTurnstile(req: Request, res: Response, next: NextFunction): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  const secretKey = process.env.TURNSTILE_SECRET_KEY;

  if (isProd && (!secretKey || secretKey.trim() === '')) {
    res.status(500).json({
      error: 'Security misconfiguration: Cloudflare Turnstile bot verification (TURNSTILE_SECRET_KEY) must be configured in production.',
      turnstile_error: 'MISSING_SECRET_KEY_PRODUCTION',
    });
    return;
  }

  // Refuse test secret in production unless ALLOW_TURNSTILE_TEST_KEY=1 is explicitly set
  if (isProd && isTurnstileTestSecret(secretKey) && process.env.ALLOW_TURNSTILE_TEST_KEY !== '1') {
    res.status(500).json({
      error: 'Security misconfiguration: Cloudflare Turnstile test secret is not allowed in production without ALLOW_TURNSTILE_TEST_KEY=1.',
      turnstile_error: 'TEST_SECRET_FORBIDDEN_IN_PROD',
    });
    return;
  }

  // Dev bypass ONLY allowed if not in production AND secretKey is explicitly not provided
  if (!isProd && (!secretKey || secretKey.trim() === '')) {
    return next();
  }

  const token = req.body?.['cf-turnstile-response'] || req.headers['cf-turnstile-response'];

  // Test secret always-pass bypass: ONLY allowed when secretKey is the Cloudflare test secret AND (not prod OR ALLOW_TURNSTILE_TEST_KEY === '1')
  if (isTurnstileTestSecret(secretKey) && (!isProd || process.env.ALLOW_TURNSTILE_TEST_KEY === '1')) {
    if (secretKey === '1x0000000000000000000000000000000AA' || token === 'XXXX.DUMMY.TOKEN') {
      return next();
    }
  }

  // Explicitly reject dummy token (XXXX.DUMMY.TOKEN) if not using an allowed test secret
  if (token === 'XXXX.DUMMY.TOKEN') {
    res.status(400).json({
      error: 'Dummy bot verification token (XXXX.DUMMY.TOKEN) is not allowed with production secret keys.',
      turnstile_error: 'INVALID_DUMMY_TOKEN',
    });
    return;
  }


  if (!token) {
    res.status(400).json({
      error: 'Bot verification token (cf-turnstile-response) is required.',
      turnstile_error: 'TOKEN_REQUIRED',
    });
    return;
  }

  try {
    const formData = new URLSearchParams();
    formData.append('secret', secretKey!);
    formData.append('response', String(token));
    formData.append('remoteip', req.ip || '');

    const outcome = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: formData,
    });
    const result = (await outcome.json()) as any;

    if (!result.success) {
      res.status(403).json({
        error: 'Bot verification failed. Please refresh and try again.',
        turnstile_error: 'VERIFICATION_FAILED',
      });
      return;
    }

    next();
  } catch (err: any) {
    res.status(500).json({
      error: 'Turnstile verification service error.',
      turnstile_error: 'SERVICE_ERROR',
    });
  }
}
