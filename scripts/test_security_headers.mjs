#!/usr/bin/env node

/**
 * Test Suite: Security Headers & CORS Policy
 * Tests real built API (apps/api/dist/server.js) on port 4191.
 *
 * Checks:
 * 1. X-Content-Type-Options: nosniff
 * 2. Framing protection (X-Frame-Options: DENY)
 * 3. Referrer-Policy: strict-origin-when-cross-origin
 * 4. No X-Powered-By header present
 * 5. Strict-Transport-Security absent in non-production (development mode)
 * 6. Strict-Transport-Security present in production mode (max-age=31536000; includeSubDomains)
 * 7. 404 responses maintain all security headers
 * 8. CORS rejects unauthorized origins without reflection or credentials
 * 9. CORS allows configured allowed origins (http://localhost:5173) with credentials
 *
 * Tag: NOT RUN (user can execute: node scripts/test_security_headers.mjs)
 */

import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const TEST_PORT = 4191;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

process.env.NODE_ENV = 'development';
process.env.AI_PROVIDER = 'mock';
process.env.ALLOW_MOCK_IN_PROD = '0';
process.env.ALLOWED_ORIGIN = 'http://localhost:5173,http://localhost:5174';

const serverDistPath = path.resolve(ROOT_DIR, 'apps/api/dist/server.js');
const serverModuleUrl = pathToFileURL(serverDistPath).href;

const results = [];
function record(name, passed, detail) {
  results.push({ name, status: passed ? 'PASS' : 'FAIL', detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${name}: ${detail}`);
}

let server;

try {
  console.log(`=== Starting Security Headers Verification on 127.0.0.1:${TEST_PORT} ===\n`);

  // Import the real createServer from the built API
  const { createServer } = await import(serverModuleUrl);
  const app = createServer();

  server = await new Promise((resolve, reject) => {
    const s = app.listen(TEST_PORT, '127.0.0.1', (err) => {
      if (err) reject(err);
      else resolve(s);
    });
  });

  // 1. Request public route in development: GET /
  const publicRes = await fetch(`${BASE_URL}/`);
  const pubHeaders = publicRes.headers;

  console.log('Public route response headers (Development):');
  pubHeaders.forEach((val, key) => console.log(`  ${key}: ${val}`));

  record(
    'public_x_content_type_options',
    pubHeaders.get('x-content-type-options') === 'nosniff',
    `Value: "${pubHeaders.get('x-content-type-options')}" (expected "nosniff")`
  );

  record(
    'public_x_frame_options',
    pubHeaders.get('x-frame-options') === 'DENY',
    `Value: "${pubHeaders.get('x-frame-options')}" (expected "DENY")`
  );

  record(
    'public_referrer_policy',
    pubHeaders.get('referrer-policy') === 'strict-origin-when-cross-origin',
    `Value: "${pubHeaders.get('referrer-policy')}" (expected "strict-origin-when-cross-origin")`
  );

  record(
    'public_content_security_policy',
    pubHeaders.get('content-security-policy') === "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    `Value: "${pubHeaders.get('content-security-policy')}" (expected strict JSON API CSP)`
  );

  record(
    'public_no_x_powered_by',
    pubHeaders.get('x-powered-by') === null,
    `Value: "${pubHeaders.get('x-powered-by')}" (expected null/absent)`
  );

  record(
    'public_hsts_absent_in_dev',
    pubHeaders.get('strict-transport-security') === null,
    `Value: "${pubHeaders.get('strict-transport-security')}" (expected absent in development)`
  );

  // 2. Test Production HSTS
  process.env.NODE_ENV = 'production';
  const prodRes = await fetch(`${BASE_URL}/`);
  const prodHeaders = prodRes.headers;
  process.env.NODE_ENV = 'development';

  record(
    'public_hsts_present_in_prod',
    prodHeaders.get('strict-transport-security') === 'max-age=31536000; includeSubDomains',
    `Value: "${prodHeaders.get('strict-transport-security')}" (expected "max-age=31536000; includeSubDomains")`
  );

  // 3. Request 404 route: GET /nonexistent_route_404
  const notFoundRes = await fetch(`${BASE_URL}/nonexistent_route_404`);
  const notFoundHeaders = notFoundRes.headers;

  record(
    '404_x_content_type_options',
    notFoundHeaders.get('x-content-type-options') === 'nosniff',
    `Value: "${notFoundHeaders.get('x-content-type-options')}"`
  );

  record(
    '404_x_frame_options',
    notFoundHeaders.get('x-frame-options') === 'DENY',
    `Value: "${notFoundHeaders.get('x-frame-options')}"`
  );

  record(
    '404_no_x_powered_by',
    notFoundHeaders.get('x-powered-by') === null,
    `Value: "${notFoundHeaders.get('x-powered-by')}"`
  );

  record(
    '404_content_security_policy',
    notFoundHeaders.get('content-security-policy') === "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    `Value: "${notFoundHeaders.get('content-security-policy')}"`
  );

  // 4. Test CORS unauthorized origin
  const corsBlockedRes = await fetch(`${BASE_URL}/`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://malicious-attacker.com',
      'Access-Control-Request-Method': 'GET',
    },
  });

  const blockedAllowOrigin = corsBlockedRes.headers.get('access-control-allow-origin');
  const blockedAllowCreds = corsBlockedRes.headers.get('access-control-allow-credentials');

  const corsSafe = blockedAllowOrigin !== 'https://malicious-attacker.com' || blockedAllowCreds !== 'true';
  record(
    'cors_no_arbitrary_reflection_with_creds',
    corsSafe,
    `Origin reflected: "${blockedAllowOrigin}", Allow-Credentials: "${blockedAllowCreds}"`
  );

  // 5. Test CORS allowed origin
  const corsAllowedRes = await fetch(`${BASE_URL}/`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'http://localhost:5173',
      'Access-Control-Request-Method': 'GET',
    },
  });

  const allowedOriginHeader = corsAllowedRes.headers.get('access-control-allow-origin');
  const allowedCredsHeader = corsAllowedRes.headers.get('access-control-allow-credentials');

  record(
    'cors_allowed_origin_supported',
    allowedOriginHeader === 'http://localhost:5173' && allowedCredsHeader === 'true',
    `Origin: "${allowedOriginHeader}", Allow-Credentials: "${allowedCredsHeader}"`
  );

  console.log('\n=== Summary ===');
  console.table(results);

  const totalFailed = results.filter((r) => r.status === 'FAIL').length;
  if (totalFailed > 0) {
    console.error(`\n[FAIL] ${totalFailed} security header checks failed.`);
    process.exit(1);
  } else {
    console.log(`\nALL PASS (${results.length}/${results.length})`);
    process.exit(0);
  }
} catch (err) {
  console.error('[FATAL] Error running test_security_headers:', err);
  process.exit(1);
} finally {
  try {
    server?.closeAllConnections?.();
    server?.close();
  } catch (_) {}
}
