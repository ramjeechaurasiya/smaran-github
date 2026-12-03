# SMARAN OPERATIONS & DEPLOYMENT RUNBOOK

## 1. Database Backup & Restore Procedures

Smaran databases store student syllabus progress, notes, study packs, and authentication sessions. Backups are created in custom compressed format (`-Fc`) and kept on a rolling 7-snapshot retention schedule.

### 1.1 Snapshot Creation & Automated Rotation
To generate an immediate database snapshot:
```bash
node scripts/backup_db.mjs
```
- **Custom Format**: Uses `pg_dump -Fc --no-owner --no-privileges` to produce compact, restorable archives (`smaran_backup_YYYY-MM-DDTHH-mm-ss.dump`).
- **Toolchain Auto-Detection**: Detects whether local `pg_dump` or `docker exec smaran-postgres` is available.
- **7-File Retention Rotation**: After each backup, older snapshots beyond the 7 most recent are pruned automatically.
- **Inventory Inspection**: Run `node scripts/backup_db.mjs --list` to view all snapshots with timestamps and file sizes.

### 1.2 Snapshot Restoration
To restore a snapshot to the database:
```bash
node scripts/backup_db.mjs --restore backups/smaran_backup_YYYY-MM-DDTHH-mm-ss.dump
```
Direct `pg_restore` command if running directly in terminal:
```bash
pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backups/<filename>.dump
```

---

## 2. Scratch Database Verification Drill

Before major migrations or version upgrades, verify disaster recovery on an isolated scratch database:

1. **Spin up a temporary PostgreSQL instance**:
   ```bash
   docker run --name smaran-scratch -e POSTGRES_PASSWORD=scratchpass -e POSTGRES_DB=smaran_scratch -p 5433:5432 -d postgres:16-alpine
   ```
2. **Restore current snapshot to the scratch instance**:
   ```bash
   pg_restore --clean --if-exists --no-owner -h localhost -p 5433 -U postgres -d smaran_scratch backups/latest.dump
   ```
3. **Verify core tables and record counts**:
   ```sql
   SELECT count(*) FROM users;
   SELECT count(*) FROM syllabus_nodes;
   SELECT count(*) FROM notes;
   SELECT count(*) FROM study_packs;
   ```
4. **Tear down scratch instance**:
   ```bash
   docker stop smaran-scratch && docker rm smaran-scratch
   ```

---

## 3. Secret & Credential Rotation Runbook

### 3.1 Google Gemini API Key
1. Generate new API key in Google AI Studio.
2. Update `GEMINI_API_KEY` in production environment / hosting platform dashboard (e.g. Render/Vercel/Docker).
3. Trigger service reload without downtime.
4. Verify AI quota and connectivity:
   ```bash
   npm run ai:check --workspace=apps/api
   ```
5. Revoke the retired key in Google AI Studio.

### 3.2 Session & CSRF Secrets (`CSRF_SECRET`, `INTERNAL_CRON_SECRET`)
1. Generate fresh 64-character cryptographic hex strings:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Update the environment variable and restart the API server. Existing active sessions will seamlessly refresh their CSRF tokens upon their next GET request to `/api/auth/csrf-token`.

### 3.3 Argon2id Password Pepper (`PASSWORD_PEPPER`)
- Changing `PASSWORD_PEPPER` requires a dual-hash verification migration or gradual password rehash on user login. Keep existing pepper versioned if rotating.

---

## 4. Admin Account Lifecycle & Security

### 4.1 Creating an Administrator
Admin accounts have dedicated login routes (`/api/admin/auth/login`) and require mandatory Two-Factor Authentication (2FA TOTP).

To create a new administrator account:
```bash
npm run admin:create --workspace=apps/api
# Follow prompts to enter Email, Password, First Name, Last Name
```
The CLI generates a secure TOTP secret and terminal QR code for Google Authenticator / 1Password.

### 4.2 Disabling or Terminating Admin Access
To deactivate an administrative or student user from CLI:
```bash
npm run user:disable --workspace=apps/api <user_id_or_email>
```
To re-enable:
```bash
npm run user:enable --workspace=apps/api <user_id_or_email>
```

---

## 5. Database Migrations Workflow

In accordance with permanent project rules (`AGENTS.md`):
- **Additive Only**: Migrations must never drop existing user-facing columns or execute unscoped destructive operations.
- **Migration Location**: `apps/api/src/database/migrations/`.
- **Applying Pending Migrations**:
  ```bash
  npm run db:migrate --workspace=apps/api
  ```
- **Checking Migration State**:
  The migration runner records applied files in `schema_migrations` and verifies that no migrations were skipped or tampered with.

---

## 6. Ten-Line Launch Day Checklist

1. [ ] **PostgreSQL 16 Connection**: Verify `DATABASE_URL` connects and `npm run db:migrate` confirms 0 pending migrations.
2. [ ] **Seed Official Syllabus**: Confirm official syllabus hierarchy is seeded (`SELECT COUNT(*) FROM syllabus_nodes` > 1900).
3. [ ] **AI Provider Production Mode**: Ensure `AI_PROVIDER=real` (verify startup validator rejects `mock`).
4. [ ] **Gemini Quota Headroom**: Confirm `GEMINI_RPM=12`, `GEMINI_RPD_SOFT=480`, and verify student caps (`STUDENT_DAILY_CALLS=45`).
5. [ ] **Security Secrets Populated**: Ensure `PASSWORD_PEPPER`, `CSRF_SECRET`, and `INTERNAL_CRON_SECRET` are high-entropy production secrets.
6. [ ] **CORS & Cookies**: Verify `ALLOWED_ORIGIN` matches production web and admin domains; confirm `Secure`, `HttpOnly`, and `SameSite=Lax`.
7. [ ] **Initial Admin Provisioned**: Run `npm run admin:create` and confirm 2FA TOTP scans into authenticator app.
8. [ ] **Automated Backup Verified**: Run `node scripts/backup_db.mjs --verify` and verify test snapshot creation.
9. [ ] **Health Endpoint Online**: Confirm `GET /healthz` returns 200 OK and `GET /api/health` reports `{ "database": "connected" }`.
10. [ ] **Verify Test Isolation**: Confirm `scripts/test_cleanup_scope.mjs` passes 88/88 checks ensuring real accounts are untouched.

