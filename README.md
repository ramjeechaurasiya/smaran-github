# Smaran

A study companion web app for Indian students preparing for school boards and competitive exams. Students organise their syllabus, capture notes (typed or from PDFs), plan their days, revise on a schedule, and get help from an AI assistant. A separate admin app manages the syllabus catalog and users.

**Live demo:** https://smaran-web-6og2.onrender.com

> The demo runs on free hosting. The server sleeps after ~15 minutes of inactivity, so the first request can take up to ~50 seconds. Uploaded note files are not guaranteed to persist between restarts. Signups are capped, so new accounts may be unavailable.

## Features

**Student app**
- Email OTP signup, password login, Google sign-in option, password reset by email link
- Optional two-factor authentication (authenticator app / TOTP)
- Onboarding to pick exam, class and subjects from a syllabus catalog
- Notes: typed notes and PDF upload with OCR
- AI chat and study help powered by Google Gemini
- Planner, daily "Today" view and study timer
- Revision scheduling, recall practice and a mistakes log
- Progress tracking, reports and a leaderboard
- Reminders and notifications

**Admin app**
- Admin login with mandatory two-factor authentication
- Syllabus Manager: browse the exam, class, stream, subject and chapter tree; edit titles and mark chapters verified
- User management, feature usage overview, "who is studying what"
- Email template management

## Tech stack

| Layer | Technology |
|---|---|
| Frontend (student and admin) | React, Vite, TypeScript |
| Backend | Node.js, Express (ESM), TypeScript |
| Database | PostgreSQL (41 SQL migrations) |
| Shared code | `packages/shared` (types and constants), npm workspaces monorepo |
| AI / OCR | Google Gemini API |
| Email | SMTP (Brevo) |
| Bot protection | Cloudflare Turnstile |
| Hosting | Render (API web service and two static sites), Neon PostgreSQL |

## Security notes

- Passwords are hashed with a server-side pepper
- Cookie sessions with CSRF protection
- Rate limiting on authentication routes
- Cloudflare Turnstile on signup, login and password reset
- Admin accounts require two-factor authentication

## Repository layout

```
apps/
  web/      Student web app (React + Vite)
  admin/    Admin web app (React + Vite)
  api/      Express API, SQL migrations, CLI tools
packages/
  shared/   Types and constants shared by all apps
docs/       Architecture notes
scripts/    Utility and test scripts
```

## Running locally

Requirements: Node.js, npm and a PostgreSQL database.

```bash
npm install
cp .env.example .env        # then fill in the values
npm run db:migrate --workspace=apps/api
```

Then start the API and the apps from their workspaces (see the `scripts` section of each `package.json`). In development the web app proxies `/api` to `http://localhost:4000`.

Never commit your `.env` file. Production requires a real database URL, a Gemini API key and a Turnstile secret (see `.env.example` for all variables).

## Deployment notes

- The web and admin apps are static sites. A rewrite rule proxies `/api/*` to the API so cookies stay same-origin.
- Some hosts block outbound SMTP on common ports. This project uses Brevo on port 2525.
- The Gemini API rejects requests from some server regions, so the API is hosted in a supported region.

## Status

This is a personal project. It is deployed as a small test instance on free tiers and is not intended for large-scale use as is.

<!--
Add screenshots here once you have them, for example:

## Screenshots
![Dashboard](docs/screenshots/dashboard.png)
![Notes](docs/screenshots/notes.png)
![Admin syllabus](docs/screenshots/admin-syllabus.png)
-->
