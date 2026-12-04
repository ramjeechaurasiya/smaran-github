import {
  AI_DAILY_LIMIT,
  CHAT_ALTERNATE_LIMIT,
  CHAT_DAILY_CALLS,
  CHAT_HISTORY_MESSAGES,
  CHAT_MAX_OUTPUT_TOKENS,
  CHAT_MAX_OUTPUT_TOKENS_EXPLAIN,
  CHAT_MAX_OUTPUT_TOKENS_NUMERICAL,
  CHAT_MAX_QUESTION_CHARS,
  GEMINI_RPM,
  GEMINI_RPD_SOFT,
  MAX_CHAT_CONTEXT_CHARS,
  MAX_STUDENT_ACCOUNTS,
  STUDENT_DAILY_CALLS,
  STUDY_DAILY_CALLS,
} from '@smaran/shared';

export interface StartupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

// Google free tier hard limits for gemini-3.5-flash-lite.
// The real limit is Google's; raising app limits above the provider's own quota only produces errors.
const GOOGLE_FREE_TIER_RPM = 15;
const GOOGLE_FREE_TIER_RPD = 500;

function parsePositiveIntEnv(name: string, fallback: number, errors: string[]): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    errors.push(`${name} must be a positive integer (received "${raw}").`);
    return fallback;
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    errors.push(`${name} must be a positive integer (received "${raw}").`);
    return fallback;
  }
  return parsed;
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
  // Validate every configurable limit as a strict positive integer when provided.
  const limitSpecs: Array<[string, number]> = [
    ['MAX_STUDENT_ACCOUNTS', MAX_STUDENT_ACCOUNTS],
    ['GEMINI_RPM', GEMINI_RPM],
    ['GEMINI_RPD_SOFT', GEMINI_RPD_SOFT],
    ['AI_MAX_PARALLEL', 2],
    ['STUDENT_DAILY_CALLS', STUDENT_DAILY_CALLS],
    ['STUDY_DAILY_CALLS', STUDY_DAILY_CALLS],
    ['CHAT_DAILY_CALLS', CHAT_DAILY_CALLS],
    ['AI_DAILY_LIMIT', AI_DAILY_LIMIT],
    ['MAX_CHAT_CONTEXT_CHARS', MAX_CHAT_CONTEXT_CHARS],
    ['CHAT_ALTERNATE_LIMIT', CHAT_ALTERNATE_LIMIT],
    ['CHAT_HISTORY_MESSAGES', CHAT_HISTORY_MESSAGES],
    ['CHAT_MAX_QUESTION_CHARS', CHAT_MAX_QUESTION_CHARS],
    ['CHAT_MAX_OUTPUT_TOKENS', CHAT_MAX_OUTPUT_TOKENS],
    ['CHAT_MAX_OUTPUT_TOKENS_EXPLAIN', CHAT_MAX_OUTPUT_TOKENS_EXPLAIN],
    ['CHAT_MAX_OUTPUT_TOKENS_NUMERICAL', CHAT_MAX_OUTPUT_TOKENS_NUMERICAL],
  ];

  const resolvedLimits = new Map<string, number>();
  for (const [envName, fallback] of limitSpecs) {
    resolvedLimits.set(envName, parsePositiveIntEnv(envName, fallback, errors));
  }

  // Validate legacy MAX_STUDENTS if explicitly set in env so invalid values fail fast.
  if (process.env.MAX_STUDENTS !== undefined && process.env.MAX_STUDENTS !== '') {
    parsePositiveIntEnv('MAX_STUDENTS', MAX_STUDENT_ACCOUNTS, errors);
  }

  const maxStudentAccounts = resolvedLimits.get('MAX_STUDENT_ACCOUNTS')!;
  const geminiRpm = resolvedLimits.get('GEMINI_RPM')!;
  const rpdSoft = resolvedLimits.get('GEMINI_RPD_SOFT')!;
  const studentDailyCalls = resolvedLimits.get('STUDENT_DAILY_CALLS')!;
  const studyDailyCalls = resolvedLimits.get('STUDY_DAILY_CALLS')!;
  const chatDailyCalls = resolvedLimits.get('CHAT_DAILY_CALLS')!;

  if (geminiRpm > GOOGLE_FREE_TIER_RPM) {
    warnings.push(
      `GEMINI_RPM (${geminiRpm}) exceeds Google's real free-tier quota (${GOOGLE_FREE_TIER_RPM} RPM). ` +
        `The real limit is Google's; raising this above the provider's own quota only produces 429 errors.`
    );
  }

  if (rpdSoft > GOOGLE_FREE_TIER_RPD) {
    warnings.push(
      `GEMINI_RPD_SOFT (${rpdSoft}) exceeds Google's real free-tier quota (${GOOGLE_FREE_TIER_RPD} RPD). ` +
        `The real limit is Google's; raising this above the provider's own quota only produces 429 errors.`
    );
  }

  if (studentDailyCalls * maxStudentAccounts > rpdSoft) {
    warnings.push(
      `STUDENT_DAILY_CALLS (${studentDailyCalls}) * MAX_STUDENT_ACCOUNTS (${maxStudentAccounts}) = ${
        studentDailyCalls * maxStudentAccounts
      } exceeds GEMINI_RPD_SOFT (${rpdSoft}). Consider lowering per-student daily limits or MAX_STUDENT_ACCOUNTS.`
    );
  }

  if (studyDailyCalls + chatDailyCalls > studentDailyCalls) {
    warnings.push(
      `STUDY_DAILY_CALLS (${studyDailyCalls}) + CHAT_DAILY_CALLS (${chatDailyCalls}) = ${
        studyDailyCalls + chatDailyCalls
      } exceeds STUDENT_DAILY_CALLS (${studentDailyCalls}). Combined calls remain capped at STUDENT_DAILY_CALLS.`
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

