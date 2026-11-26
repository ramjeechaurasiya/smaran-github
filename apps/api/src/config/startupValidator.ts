import { STUDENT_DAILY_CALLS, MAX_STUDENTS, GEMINI_RPD_SOFT } from '@smaran/shared';

export interface StartupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validates environment configuration at server startup.
 * Strictly respects security rules: NEVER prints or logs any part of any secret or API key.
 */
export function validateStartupConfig(): StartupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  const aiProvider = process.env.AI_PROVIDER || 'real';

  // 1. Production Fail-Fast Guards
  if (isProduction) {
    if (aiProvider === 'mock' && process.env.ALLOW_MOCK_IN_PROD !== '1') {
      errors.push('AI_PROVIDER=mock is strictly prohibited in production mode.');
    }

    if (!process.env.DATABASE_URL) {
      errors.push('DATABASE_URL is missing in production environment.');
    } else if (
      !process.env.DATABASE_URL.startsWith('postgres://') &&
      !process.env.DATABASE_URL.startsWith('postgresql://')
    ) {
      errors.push('DATABASE_URL must be a valid PostgreSQL connection string starting with postgres:// or postgresql://.');
    }

    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim().length < 8) {
      errors.push('GEMINI_API_KEY is missing or invalid in production environment.');
    }

    if (!process.env.PASSWORD_PEPPER || process.env.PASSWORD_PEPPER.length < 16) {
      warnings.push('PASSWORD_PEPPER is unset or shorter than 16 characters in production.');
    }

    if (!process.env.ALLOWED_ORIGIN) {
      warnings.push('ALLOWED_ORIGIN is not configured in production; defaulting to localhost.');
    }
  } else {
    // Development / Test mode checks
    if (!process.env.DATABASE_URL) {
      warnings.push('DATABASE_URL is unset; falling back to local default postgresql connection.');
    }
    if (aiProvider !== 'mock' && (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim() === '')) {
      warnings.push('GEMINI_API_KEY is unset while AI_PROVIDER is not "mock"; Gemini calls will fail without a key.');
    }
  }

  // 2. Quota & Limits Safety Checks
  const studentDailyCalls = parseInt(process.env.STUDENT_DAILY_CALLS || '', 10) || STUDENT_DAILY_CALLS;
  const configuredMaxStudents = parseInt(process.env.MAX_STUDENTS || '', 10) || MAX_STUDENTS;
  const rpdSoft = parseInt(process.env.GEMINI_RPD_SOFT || '', 10) || GEMINI_RPD_SOFT;

  if (studentDailyCalls * configuredMaxStudents > rpdSoft) {
    warnings.push(
      `STUDENT_DAILY_CALLS (${studentDailyCalls}) * MAX_STUDENTS (${configuredMaxStudents}) = ${
        studentDailyCalls * configuredMaxStudents
      } exceeds GEMINI_RPD_SOFT (${rpdSoft}). Consider lowering per-student daily limits or students count.`
    );
  }

  // 3. Fallback Model Guard
  if (process.env.GEMINI_FALLBACK_MODELS) {
    warnings.push(
      `GEMINI_FALLBACK_MODELS is configured (${process.env.GEMINI_FALLBACK_MODELS}). Project policy prefers explicit primary model without silent degradation.`
    );
  }

  const valid = errors.length === 0;

  if (!valid) {
    console.error('[Startup Config ERROR] Fatal configuration errors detected:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
  }

  if (warnings.length > 0) {
    console.warn('[Startup Config WARNING] Configuration warnings:');
    for (const warn of warnings) {
      console.warn(`  - ${warn}`);
    }
  }

  return { valid, errors, warnings };
}

/**
 * Asserts valid startup config or exits process immediately in production.
 */
export function assertValidStartupConfig(): void {
  const result = validateStartupConfig();
  if (!result.valid) {
    console.error('[Startup Config] Exiting process due to invalid configuration.');
    process.exit(1);
  }
}

