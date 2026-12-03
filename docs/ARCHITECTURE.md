# SMARAN SYSTEM ARCHITECTURE

## 1. System Overview

Smaran (स्मरण) is an AI-powered revision engine and connected study companion built specifically for Indian competitive exam aspirants (JEE Main & Advanced, NEET, CBSE/ICSE Boards, SSC, and Banking).

The platform is designed with five foundational architectural principles:
1. **Grounded AI Generation**: Generates study packs directly from student notes using line-unit mapping and remainder bands to prevent hallucinations.
2. **Quota & Rate-Limit Truth**: Centralized provider limits on Google Gemini free tier (12 RPM, 480 RPD soft cap) with real-time UI counters and zero silent fallback models.
3. **Connected Learning Loop**: Automatic state propagation from study activities and quizzes into mistake notebooks, spaced-repetition recall, and longitudinal heatmaps.
4. **Strict Isolation & Privacy**: Complete boundary isolation between student accounts, immutable owner account protection, and privacy-first administrative views.
5. **Production Hardening**: Additive database migrations, startup configuration validation, rolling custom-format backups, and bundle code-splitting.

---

## 2. Monorepo Structure

```
Smaran/
├── apps/
│   ├── web/           # Student web application (React 18, Vite, Tailwind CSS, Lucide)
│   ├── admin/         # Administrative management portal (React 18, Vite, 2FA, WCAG AA)
│   └── api/           # Core REST API server (Node.js, Express, PostgreSQL 16)
├── packages/
│   └── shared/        # Shared domain models, constants, syllabus seeds, rate limiters
├── docs/              # System architecture, build audits, integration matrix & runbooks
├── scripts/           # Test automation suites, static contract audits & backup tools
└── backups/           # Database snapshots (git-ignored, 7-file rolling retention)
```

---

## 3. Technology Stack & Workspace Responsibilities

### 3.1 Backend API (`apps/api`)
- **Runtime & Framework**: Node.js v20+, Express 4.19, TypeScript 5.5.
- **Database Layer**: PostgreSQL 16 with native connection pooling (`pg`). Additive migrations tracked via `schema_migrations`.
- **Security Middleware**: Native Helmet-equivalent headers (`X-Content-Type-Options`, `X-Frame-Options`, `Strict-Transport-Security`), CORS origin whitelisting, Argon2id password hashing with cryptographic pepper, HMAC CSRF token verification, and loopback-only internal test guards.
- **AI Integration**: Google Gemini multimodal API via `geminiProvider.ts`. Concurrency managed via `AI_MAX_PARALLEL=2` and sliding-window rate limiter `geminiRateLimiter.ts`.

### 3.2 Student Web Application (`apps/web`)
- **Framework & Build**: React 18.3, Vite 5.4, React Router v6.
- **Styling & Tokens**: Tailwind CSS 3.4 with unified 6-colour exam palette and WCAG 2.1 AA accessible light/dark theme tokens.
- **Performance Optimization**: Dynamic code-splitting via `React.lazy` and `<Suspense>`. Rollup `manualChunks` isolating framework, Lucide icons, KaTeX math typesetting, and PDF/image export toolchains. Initial shell bundle size: **27.6 kB**.

### 3.3 Administrative Portal (`apps/admin`)
- **Framework & Build**: React 18.2, Vite 5.4, React Router v6.
- **Authentication**: Mandatory Two-Factor Authentication (2FA TOTP via `otplib`) and dedicated `smaran_admin_session` cookie isolation.
- **Privacy Architecture**: Displays aggregate user statistics, account lifecycle controls (disable, re-enable, delete), and curriculum governance (**Syllabus Manager**). Zero student notes or private learning content are visible in the administrative portal.

### 3.4 Shared Domain Package (`packages/shared`)
- **Contracts**: Shared TypeScript interfaces for syllabus hierarchy, study pack JSON schemas, user roles, and quota limits.
- **Constants**: Official exam categories, default child level hierarchies, daily call quotas, and XP milestone bonuses.

---

## 4. Database Schema & Data Models

The database comprises 22 tables grouped into 6 logical domains:

```mermaid
erDiagram
    users ||--o{ user_profiles : has
    users ||--o{ sessions : authenticates
    users ||--o{ two_factor_auth : protects
    users ||--o{ user_nodes : customizes
    users ||--o{ notes : writes
    users ||--o{ study_packs : generates
    users ||--o{ chat_sessions : converses
    users ||--o{ mistakes : records
    users ||--o{ recall_state : reviews
    users ||--o{ study_events : logs
    users ||--o{ focus_sessions : tracks
    users ||--o{ user_stats : accumulates

    syllabus_nodes ||--o{ syllabus_nodes : parent_child
    syllabus_nodes ||--o{ catalog_chapter : syncs
    syllabus_nodes ||--o{ user_nodes : instantiates
```

### 4.1 Authentication & User Accounts
- `users`: Core credentials, email, password hash (Argon2id), account status (`active`, `disabled`), role (`student`, `admin`), created timestamp.
- `user_profiles`: Full name, phone, class/grade, enrolled exam type (`jee`, `neet`, `cbse`), target exam date, avatar preset/emoji/URL, leaderboard opt-in toggle, and nickname.
- `sessions`: Session token hashes, expiration timestamp, user-agent, IP, revocation status.
- `two_factor_auth`: TOTP secret, backup code hashes, enabled status, setup timestamp.
- `security_events`: Audit log for logins, logouts, 2FA status changes, and device revocations.

### 4.2 Syllabus & Curriculum Hierarchy
- `syllabus_nodes`: 9-level official curriculum tree (`exam`, `board_or_stage`, `class_or_level`, `stream`, `subject`, `section`, `chapter`, `subsection`, `subtopic`). Columns: `id`, `parent_id`, `level`, `name`, `source_name`, `source_year`, `verified`, `verified_at`, `verified_by`.
- `catalog_chapter`: Denormalized lookup table mapping official exam chapters and display labels for zero-latency student syllabus reads.
- `user_nodes`: Cloned editable copy of syllabus nodes per student account allowing custom additions and personal renaming.

### 4.3 Notes & Multimodal OCR
- `notes`: Student notes linked to `topic_id`. Columns: `content`, `extracted_text`, `source_type` (`typed`, `photo`, `pdf`), `file_url`, `line_count`, `created_at`.
- `note_settings`: Student preferences per chapter (e.g., "Use my own complete notes for this chapter").

### 4.4 Study Packs & AI Generation
- `study_packs`: Generated revision artifacts. Columns: `topic_id`, `kind` (`mind_map`, `flowchart`, `formula_sheet`, `cheat_sheet`, `flashcards`, `quiz`), `payload` (JSONB structured output), `status` (`draft`, `saved`), `coverage_ratio`, `remainder_items` (JSONB).
- `ai_daily_usage`: Daily call counts per student and system-wide counters reset at midnight Pacific Time.

### 4.5 Connected Learning Loop & Spaced Repetition
- `mistakes`: Wrong answers logged from quizzes and recall. Columns: `question_text`, `user_answer`, `correct_answer`, `error_tag` (`concept`, `calculation`, `silly`), `times_wrong`, `status` (`open`, `mastered`).
- `recall_state`: Leitner 5-box spaced repetition tracking for active recall cards. Columns: `item_id`, `box` (1 to 5), `streak_correct`, `due_at`, `last_reviewed_at`.
- `study_events`: Event log for points aggregation (`quiz_answered`, `recall_reviewed`, `note_saved`).
- `focus_sessions`: Pomodoro and timer duration logs.
- `user_stats`: Aggregated streak days, total XP, and level.

### 4.6 Administrative Governance
- `admin_audit_log`: Audit trail recording administrative actions (`login`, `syllabus_verify`, `user_disable`, `user_delete`). Strictly excludes PII and student note contents.
- `schema_migrations`: Additive migration tracking table.

---

## 5. Security Architecture & Boundary Controls

### 5.1 Owner Account Protection (`AGENTS.md`)
- Production owner accounts (`cramjee05371@gmail.com`, `cramjee053719@gmail.com`, `cramjee.prep@gmail.com`) are protected by permanent read-only code guards in both API routes and automated testing harnesses.
- Automated tests run strictly against `verify_*` test accounts. Any destructive SQL (`DELETE FROM users`) requires explicit scoping:
  ```sql
  DELETE FROM users
  WHERE email LIKE 'verify\_%' ESCAPE '\'
    AND lower(email) <> ALL($1::text[])
  ```
  Verified by `scripts/test_cleanup_scope.mjs` (88/88 checks passing).

### 5.2 Additive Database Migrations
- Schema modifications are strictly additive. Column drops, destructive table renames, or unscoped mutations are rejected by automated static audits.

### 5.3 Administrative Privacy Isolation
- The administrative portal enforces zero-visibility into private student notes, chats, or study pack payloads. Overview and Users screens display strictly aggregate numbers and account status toggles.

---

## 6. Performance & Optimization Architecture

- **Bundle Code-Splitting**: Top-level routes are loaded lazily via `React.lazy`. Framework libraries (`react`, `react-dom`, `react-router`), math rendering (`katex`), and export tooling (`pdf-lib`, `html-to-image`) reside in distinct vendor chunks, loaded only when their corresponding views are visited.
- **Tree Rendering & Branch Progress**: In `SyllabusPage`, expansive multi-thousand-node trees compute branch progress percentages using `Math.floor` arithmetic cached in `useMemo` map lookups to ensure sub-millisecond tree re-renders.
- **Single-Source AI Quota Telemetry**: All screens displaying AI call counts or limits query `GET /api/ai/usage` directly. No client hard-codes quota numbers.
