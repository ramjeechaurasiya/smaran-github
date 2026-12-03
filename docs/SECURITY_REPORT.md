# Smaran (स्मरण) — Phase 1 Security Architecture & Audit Report

This report confirms the implementation, configuration, and automated test verification of all security controls and data invariants required for Phase 1.

---

## 1. Pending Sign-Up Architecture & Invariants (Stage 1)

- **Temporary Table**: `pending_signups`
  - Columns: `id`, `email`, `first_name`, `last_name`, `password_hash`, `otp_hash`, `otp_expires_at`, `attempts`, `last_otp_sent_at`, `phone`, `class_grade`, `exam_type`, `created_at`.
- **Zero Premature Accounts**: Sign-up submits form data exclusively to `pending_signups`. It does **NOT** insert into `users`, does **NOT** create a profile or settings row, does **NOT** issue a session token or cookie, and does **NOT** count against the 20-user beta cap.
- **20-User Cap Enforcement**: When the user submits the correct OTP code on Screen 3, the database checks `SELECT count(*) FROM users WHERE deleted_at IS NULL < MAX_USERS`. If the 20-user cap is reached, the transaction aborts and returns HTTP 403 (`CAP_REACHED`).
- **Account Creation**: Upon valid OTP submission, the permanent user record is created in a transaction (`users`, `user_profiles`, `user_settings`), marked `email_verified_at = now()`, a session is issued, and the temporary record is deleted from `pending_signups`.
- **Anti-Enumeration Login Behavior**: Attempting to log in with an email that only exists in `pending_signups` fails with the generic error `"Invalid email or password. Please try again."` plus a `"New here? Sign up"` link. It never generates OTPs or creates sessions.
- **Lifecycle & Automated Cleanup**:
  - Pending records expire after 60 minutes.
  - Expired records are cleaned up by `POST /internal/run-due-jobs` (authenticated with `INTERNAL_CRON_SECRET`).
  - Lazy cleanup occurs on re-sign-up: submitting registration again with an unverified email updates the pending record with the new data and sends a fresh OTP (enforcing 30s resend cooldown).
- **Verified Duplicate Protection**: Submitting sign-up with an email already belonging to a verified user returns HTTP 409 with field-level error directly under the email field: `"This email is already linked to a Smaran account."` with a clickable `"Log in ->"` link.

---

## 2. Password Hashing & Key Derivation

- **Algorithm**: Argon2id (OWASP recommended standard)
- **Parameters**:
  - Memory Cost: `65536 KB` (64 MB)
  - Time Cost (Iterations): `3`
  - Parallelism: `4`
- **Application Pepper**: Constant 32+ byte cryptographic secret loaded via `PASSWORD_PEPPER` from `.env`, concatenated to all passwords before hashing to protect against offline dictionary attacks even if the database is leaked.
- **Source File**: [`apps/api/src/services/auth.service.ts`](file:///d:/Smaran/apps/api/src/services/auth.service.ts)
- **Verification**: Verified in [`scripts/test_phase1_security.mjs`](file:///d:/Smaran/scripts/test_phase1_security.mjs) Test 1.

---

## 3. Session Management & Rotation

- **Table**: `sessions` table in PostgreSQL
  - Columns: `id`, `user_id`, `session_hash` (SHA-256), `user_agent`, `device_name`, `browser`, `ip`, `approx_city`, `created_at`, `expires_at`, `revoked_at`.
- **Token Security**: Tokens are generated using 32 random bytes (`crypto.randomBytes(32)`), returned to the client as HttpOnly cookies, and stored in the database **strictly as SHA-256 hashes**.
- **Session Rotation**: A fresh session token and hash are created on every login.
- **Session Invalidation**: All active sessions for a user are immediately revoked (`revoked_at = now()`) upon executing a password reset.
- **Source Files**: [`apps/api/src/routes/auth.routes.ts`](file:///d:/Smaran/apps/api/src/routes/auth.routes.ts), [`apps/api/src/middleware/auth.middleware.ts`](file:///d:/Smaran/apps/api/src/middleware/auth.middleware.ts)
- **Verification**: Verified in [`scripts/test_phase1_security.mjs`](file:///d:/Smaran/scripts/test_phase1_security.mjs) Tests 4 & 5.

---

## 4. Bot Protection: Cloudflare Turnstile Enforcement (Stage 4)

- **Production Mode Invariant (`NODE_ENV=production`)**:
  - If `TURNSTILE_SECRET_KEY` is empty, requests to `/signup`, `/login`, and `/reset-password` are **strictly refused with HTTP 500** (`MISSING_SECRET_KEY_PRODUCTION`).
  - Development bypass is **strictly impossible to enable** in production mode.
  - When configured, calls Cloudflare Turnstile verification API (`https://challenges.cloudflare.com/turnstile/v0/siteverify`).
- **Development Mode (`NODE_ENV=development`)**:
  - Allows empty `TURNSTILE_SECRET_KEY` for seamless automated local testing and browser test execution.
- **Source File**: [`apps/api/src/middleware/turnstile.middleware.ts`](file:///d:/Smaran/apps/api/src/middleware/turnstile.middleware.ts)
- **Verification**: Verified in [`scripts/test_stage4_security.mjs`](file:///d:/Smaran/scripts/test_stage4_security.mjs) Test 1.

---

## 5. CSRF Protection (Stage 4)

- **Implementation**: State-changing endpoints require an `X-CSRF-Token` header validated against HMAC secret (`CSRF_SECRET`).
- **Enforcement**: Requests lacking a valid token are rejected with HTTP 403 Forbidden.
- **Source File**: [`apps/api/src/middleware/csrf.middleware.ts`](file:///d:/Smaran/apps/api/src/middleware/csrf.middleware.ts)
- **Verification**: Verified in [`scripts/test_stage4_security.mjs`](file:///d:/Smaran/scripts/test_stage4_security.mjs) Test 2.

---

## 6. Rate Limiting & Abuse Protections

- **Rate Limiters**:
  - `authLimiter`: Limits authentication requests (10 req/min in prod).
  - `strictOtpLimiter`: Strict limiter for OTP and 2FA endpoints (5 req/min in prod).
  - `30s Cooldown`: Strict 30-second cooldown enforced between OTP generation and resend requests.
- **OTP Lockout**: After 5 incorrect OTP attempts, the OTP code is permanently locked, requiring the user to request a fresh code.
- **OTP Replay Protection**: Single-use consumption prevents replay attacks.
- **HaveIBeenPwned (HIBP) K-Anonymity**: Pre-registration check against HaveIBeenPwned API (sending only 5-character SHA-1 prefix) prevents use of compromised passwords with zero plaintext leak. In the UI, a breached password caps the strength meter at Weak and displays an alert that clears immediately once the password is changed.
- **Verification**: Verified in [`scripts/test_phase1_final_closing.mjs`](file:///d:/Smaran/scripts/test_phase1_final_closing.mjs).

---

## 7. Device Anomaly Detection (Screen E4 Email Alert)

- **Logic**: Inspects user's past sessions. If a login originates from a new device name or IP address, an E4 security alert is immediately sent. Logins from recognized devices do not trigger alert emails.
- **GeoIP Fallback**: If Cloudflare GeoIP headers (`cf-ipcity`, `cf-ipcountry`) are missing, location strictly displays `"Location unavailable"` (never invents a city).
- **Source Files**: [`apps/api/src/services/auth.service.ts`](file:///d:/Smaran/apps/api/src/services/auth.service.ts), [`apps/api/src/services/email.service.ts`](file:///d:/Smaran/apps/api/src/services/email.service.ts)
- **Verification**: Verified in [`scripts/test_stage4_security.mjs`](file:///d:/Smaran/scripts/test_stage4_security.mjs) Test 4.

---

## 8. Two-Factor Authentication (2FA) & Single-Use Backup Codes

- **TOTP**: Standard RFC 6238 time-based one-time passwords via authenticator apps (Google Authenticator, Microsoft Authenticator).
- **Single-Use Backup Codes**: Cryptographically generated backup codes stored as SHA-256 hashes. Codes are consumed and permanently deleted from the database upon single use.
- **Source Files**: [`apps/api/src/routes/auth.routes.ts`](file:///d:/Smaran/apps/api/src/routes/auth.routes.ts), [`apps/web/src/pages/auth/TwoFactorPage.tsx`](file:///d:/Smaran/apps/web/src/pages/auth/TwoFactorPage.tsx)
- **Verification**: Verified in [`scripts/test_phase1_final_closing.mjs`](file:///d:/Smaran/scripts/test_phase1_final_closing.mjs) Step 10 and [`scripts/test_phase1_security.mjs`](file:///d:/Smaran/scripts/test_phase1_security.mjs) Test 7.
