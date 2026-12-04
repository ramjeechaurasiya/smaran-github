import dotenv from 'dotenv';
import path from 'path';

// Save explicit CLI environment overrides before dotenv loads
const cliNodeEnv = process.env.NODE_ENV;
const cliAiProvider = process.env.AI_PROVIDER;
const cliAllowMockInProd = process.env.ALLOW_MOCK_IN_PROD;

// Load .env from root and apps/api
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), 'apps/api/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

// Restore explicit CLI environment overrides if they were provided
if (cliNodeEnv !== undefined) process.env.NODE_ENV = cliNodeEnv;
if (cliAiProvider !== undefined) process.env.AI_PROVIDER = cliAiProvider;
if (cliAllowMockInProd !== undefined) process.env.ALLOW_MOCK_IN_PROD = cliAllowMockInProd;

import { createServer } from './server.js';
import { assertValidStartupConfig } from './config/startupValidator.js';
import { assertMockAllowed } from './services/ai/geminiProvider.js';
import { assertTurnstileConfigAllowed } from './middleware/turnstile.middleware.js';
import { checkPendingMigrations } from './database/migrate.js';
import { cleanStaleOcrJobs } from './services/ocr.service.js';
import { startDueJobsScheduler, cleanStaleRuns } from './services/jobs.service.js';
import {
  GEMINI_RPD_SOFT,
  MAX_STUDENT_ACCOUNTS,
  STUDENT_DAILY_CALLS,
  parsePositiveInt,
} from '@smaran/shared';

// Startup configuration validation (fails fast on invalid production env, checks limits & secrets)
assertValidStartupConfig();

// Guard against mock AI provider in production
assertMockAllowed();

// Guard against Cloudflare Turnstile test secret in production
assertTurnstileConfigAllowed();

// Log warning if per-student call shares can exceed soft RPD limit
const studentDailyCalls = parsePositiveInt(process.env.STUDENT_DAILY_CALLS, STUDENT_DAILY_CALLS);
const maxStudentAccounts = parsePositiveInt(process.env.MAX_STUDENT_ACCOUNTS, MAX_STUDENT_ACCOUNTS);
const rpdSoft = parsePositiveInt(process.env.GEMINI_RPD_SOFT, GEMINI_RPD_SOFT);
if (studentDailyCalls * maxStudentAccounts > rpdSoft) {
  console.warn(
    `[Quota Warning] STUDENT_DAILY_CALLS (${studentDailyCalls}) * MAX_STUDENT_ACCOUNTS (${maxStudentAccounts}) = ${studentDailyCalls * maxStudentAccounts} exceeds GEMINI_RPD_SOFT (${rpdSoft})!`
  );
}

// Log warning if CHAT_MODEL is configured in env
const configuredChatModel = process.env.CHAT_MODEL?.trim();
if (configuredChatModel) {
  console.warn(
    `CHAT_MODEL=${configuredChatModel} has its own free limits; make sure they cover MAX_STUDENT_ACCOUNTS x CHAT_DAILY_CALLS`
  );
}

// Remap legacy/retired models (gemini-1.5-*) to canonical GEMINI_MODEL
const canonicalModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
if (process.env.AI_MODEL_GENERATE && process.env.AI_MODEL_GENERATE.includes('1.5')) {
  process.env.AI_MODEL_GENERATE = canonicalModel;
}
if (process.env.AI_MODEL_LIGHT && process.env.AI_MODEL_LIGHT.includes('1.5')) {
  process.env.AI_MODEL_LIGHT = canonicalModel;
}

// Log warning if third-party fallback is explicitly allowed
if (process.env.AI_ALLOW_THIRD_PARTY_FALLBACK === '1') {
  console.warn(
    '[AI Privacy Warning] AI_ALLOW_THIRD_PARTY_FALLBACK=1 is set. Student notes may fall back to non-Gemini providers if configured.'
  );
}

const port = process.env.PORT || 4000;
const app = createServer();

// Ensure all migrations are applied before accepting requests
await checkPendingMigrations();

// Clean any stale OCR jobs or stuck runs with no progress
await cleanStaleOcrJobs();
await cleanStaleRuns();

app.listen(port, () => {
  const envName = process.env.NODE_ENV || 'development';
  const activeAiProvider = process.env.AI_PROVIDER || 'real';
  const internalMounted = envName !== 'production' ? 'yes' : 'no';
  console.log(activeAiProvider === 'mock' ? 'AI provider: MOCK (answers are fake)' : 'AI provider: real');
  console.log(`[Server Startup] env=${envName}, ai_provider=${activeAiProvider}, internal_routes_mounted=${internalMounted}`);

  // Start in-process scheduled due jobs if enabled
  if (process.env.ENABLE_IN_PROCESS_JOBS !== 'false') {
    startDueJobsScheduler();
  }

  console.log(`\n======================================================`);
  console.log(` SMARAN API SERVER RUNNING ON PORT ${port}`);
  console.log(` Health check: http://localhost:${port}/healthz`);
  console.log(` Deep health:  http://localhost:${port}/api/health`);
  console.log(` Mode:         ${envName}`);
  console.log(`======================================================\n`);
});
// tsx-reload-trigger 1792771144491
