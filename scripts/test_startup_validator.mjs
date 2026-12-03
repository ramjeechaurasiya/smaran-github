#!/usr/bin/env node

/**
 * Test Suite: Startup Configuration Validator
 * Validates production and development startup guards from apps/api/dist/config/startupValidator.js
 *
 * Rules enforced by apps/api/src/config/startupValidator.ts:
 * 1. Line 23: AI_PROVIDER=mock is strictly prohibited in production mode.
 * 2. Line 27-34: DATABASE_URL is missing or does not start with postgres:// or postgresql:// in production.
 * 3. Line 36-38: GEMINI_API_KEY is missing or < 8 chars in production.
 * 4. Line 40-42: PASSWORD_PEPPER warning if unset or < 16 chars in production.
 * 5. Line 44-46: ALLOWED_ORIGIN warning if unset in production.
 * 6. Line 58-68: Limit calculation warning if studentDailyCalls * maxStudents > rpdSoft.
 * 7. Line 70-74: GEMINI_FALLBACK_MODELS warning if set.
 *
 * Checks in this test:
 * 1. production + missing DATABASE_URL -> fails (exit 1)
 * 2. production + invalid/short GEMINI_API_KEY -> fails (exit 1)
 * 3. production + AI_PROVIDER=mock -> fails (exit 1)
 * 4. production with valid settings -> passes (exit 0)
 * 5. development with mock -> passes (exit 0)
 */

import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const VALIDATOR_PATH = path.resolve(ROOT_DIR, 'apps/api/dist/config/startupValidator.js');
const VALIDATOR_FILE_URL = pathToFileURL(VALIDATOR_PATH).href;

const results = [];
function record(name, passed, detail) {
  results.push({ name, status: passed ? 'PASS' : 'FAIL', detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${name}: ${detail}`);
}

function runCase(envOverrides, callAssert = true) {
  const code = `
    import { validateStartupConfig, assertValidStartupConfig } from ${JSON.stringify(VALIDATOR_FILE_URL)};
    ${callAssert ? 'assertValidStartupConfig();' : 'const r = validateStartupConfig(); if (!r.valid) process.exit(1);'}
  `;
  const cleanEnv = {
    PATH: process.env.PATH || '',
    SYSTEMROOT: process.env.SYSTEMROOT || '',
    SystemRoot: process.env.SystemRoot || '',
    ...envOverrides,
  };
  return spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    env: cleanEnv,
    encoding: 'utf-8',
    timeout: 5000,
  });
}

console.log('=== Running Startup Configuration Validator Tests ===\n');

// Case 1: production + missing DATABASE_URL fails
{
  const res = runCase({
    NODE_ENV: 'production',
    AI_PROVIDER: 'real',
    GEMINI_API_KEY: 'valid_test_key_12345',
    DATABASE_URL: '',
  });
  const passed = res.status === 1 && res.stderr.includes('DATABASE_URL is missing');
  record(
    'production_missing_database_url',
    passed,
    passed ? 'Exited with 1 and reported missing DATABASE_URL' : `Status ${res.status}, stderr: ${res.stderr.trim()}`
  );
}

// Case 2: production + invalid/short GEMINI_API_KEY fails
{
  const res = runCase({
    NODE_ENV: 'production',
    AI_PROVIDER: 'real',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/smaran',
    GEMINI_API_KEY: 'short',
  });
  const passed = res.status === 1 && res.stderr.includes('GEMINI_API_KEY is missing or invalid');
  record(
    'production_invalid_gemini_key',
    passed,
    passed ? 'Exited with 1 and rejected short GEMINI_API_KEY' : `Status ${res.status}, stderr: ${res.stderr.trim()}`
  );
}

// Case 3: production + AI_PROVIDER=mock fails
{
  const res = runCase({
    NODE_ENV: 'production',
    AI_PROVIDER: 'mock',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/smaran',
    GEMINI_API_KEY: 'valid_test_key_12345',
  });
  const passed = res.status === 1 && res.stderr.includes('AI_PROVIDER=mock is strictly prohibited');
  record(
    'production_mock_provider_blocked',
    passed,
    passed ? 'Exited with 1 and prohibited mock provider in production' : `Status ${res.status}, stderr: ${res.stderr.trim()}`
  );
}

// Case 4: production with all valid settings passes (offline rules only)
{
  const res = runCase({
    NODE_ENV: 'production',
    AI_PROVIDER: 'real',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/smaran',
    GEMINI_API_KEY: 'valid_test_key_12345',
    PASSWORD_PEPPER: 'super_secret_pepper_longer_than_16',
    ALLOWED_ORIGIN: 'http://localhost:5173',
  });
  const passed = res.status === 0;
  record(
    'production_valid_settings_pass',
    passed,
    passed ? 'Exited with 0 cleanly without network calls (offline rule verification)' : `Status ${res.status}, stderr: ${res.stderr.trim()}`
  );
}

// Case 5: development with mock passes
{
  const res = runCase({
    NODE_ENV: 'development',
    AI_PROVIDER: 'mock',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/smaran',
  });
  const passed = res.status === 0;
  record(
    'development_mock_pass',
    passed,
    passed ? 'Exited with 0; mock allowed in development mode' : `Status ${res.status}, stderr: ${res.stderr.trim()}`
  );
}

console.log('\n=== Summary ===');
console.table(results);

const totalFailed = results.filter((r) => r.status === 'FAIL').length;
if (totalFailed > 0) {
  console.error(`\n[FAIL] ${totalFailed} validator test cases failed.`);
  process.exit(1);
} else {
  console.log(`\nALL PASS (${results.length}/${results.length})`);
  process.exit(0);
}
