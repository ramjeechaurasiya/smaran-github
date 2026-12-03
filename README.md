Smaran (स्मरण)

A study and revision companion for Indian exam students. JEE, NEET, CBSE / ICSE / UP Board, SSC and Banking.

Smaran (Hindi for remembrance) started from a simple problem I kept noticing: students already have their own notes, but most study apps ignore them and hand out generic answers. Smaran works the other way round. A student uploads their own notebook pages, and the app turns them into things you can actually revise from, then brings the weak spots back at the right time.

Why I built it
Revision is where most students lose marks, not first-time learning.
A generic chatbot does not know what your teacher covered or what you got wrong.
Spaced revision works, but nobody sets it up by hand.

So the idea is one loop: notes -> study material -> practice -> mistakes -> spaced revision -> back to notes.

What it does
1. Study packs from your own notes

Upload a page (photo or PDF). The text is read with OCR and turned into:

a mind map
a flowchart for processes
a formula sheet
a cheat sheet
flashcards
a quiz

Every line of the note is tracked as a small unit. If a line does not fit any card, it is kept in a remainder section, so nothing in the student's notes is silently dropped.

2. AI tutor with three modes
From my notes: answers grounded in the student's own notes, with the source shown.
Explain simply: plain explanation in English, Hindi or Hinglish, with a quick comprehension check.
Numerical help ladder: hint first, then strategy, then steps, then the full solution, so the student is not handed the answer straight away.
3. The learning loop
Wrong answers go into a Mistake Notebook, tagged by type (concept, calculation, silly mistake).
Mistakes feed Quick Recall, a Leitner-box spaced repetition review. Cards you get right move to a box with a longer gap, cards you get wrong go back to the start.
A daily plan and a close the day card tie the loop to what the student actually studied.
4. Habits and motivation

Focus timer (Pomodoro, countdown, stopwatch) with calm alarm sounds, streak and XP, an activity heatmap, a weekly report, reminders, and an opt-in nickname leaderboard (nobody is on it unless they choose to be).

5. Exam-aware

The student picks an active exam (for example JEE or NEET). Home, mistakes, progress and reports follow that exam, and switching exams updates every screen without a reload. Older accounts with no exam set are treated as JEE.

6. Admin app

A separate app with mandatory two-factor authentication (TOTP). Admins can manage accounts (disable, enable, delete), edit the syllabus, and see usage analytics. They can only see counts and account metadata, never a student's notes, chats or answers.

Tech stack
Layer	Choice
Student and admin apps	React 18, Vite, TypeScript, Tailwind CSS
API	Node.js, Express, TypeScript
Database	PostgreSQL 16 (41 SQL migrations)
AI	Google Gemini (gemini-3.5-flash-lite)
Repo layout	npm workspaces monorepo
apps/web          student app
apps/admin        admin app
apps/api          REST API
packages/shared   types and constants used by all three
Running it locally

You need Node.js 20+, Docker, and your own Gemini API key from Google AI Studio.

bash
git clone https://github.com/ramjeechaurasiya/smaran-github.git
cd smaran-github
npm install

cp .env.example .env          # then fill in your own values
docker compose up -d          # PostgreSQL and Mailpit (a local test inbox for OTP emails)

npm run db:migrate --workspace=apps/api

npm run dev --workspace=apps/api       # API
npm run dev --workspace=apps/web       # student app
npm run dev --workspace=apps/admin     # admin app

To create an admin account: npm run admin:create --workspace=apps/api.

Production builds:

bash
npm run build --workspace=apps/api
npm run build --workspace=apps/web
npm run build --workspace=apps/admin
npm run check:dist

Database backup: node scripts/backup_db.mjs (use --list to see snapshots, --verify to check that pg_dump is available).

Decisions I made on purpose

Privacy. Admin analytics hide any count below 5 (shown as <5), so a single student can never be picked out. The user CSV export has no names or emails, and every admin action is written to an audit log.

Security. The API refuses to start if required settings are missing. It sets security headers and a strict content policy, uses CSRF protection, validates redirects, stores only hashed sessions, and escapes spreadsheet formulas in CSV exports.

Safe database changes. Migrations only add to the schema. They never drop or delete existing data.

AI cost control. There is one AI provider and one central rate limiter (12 requests per minute, 480 per day as a soft cap), so the free quota is shared fairly. Tests use a mock provider, so they never call the real API.

Accessibility. Light and dark themes, readable contrast, 44px touch targets and reduced-motion support.

What is not built yet

I would rather list these than hide them:

A parental consent flow for students under 18 (needs proper legal advice first).
Google sign-in.
Daily and weekly revision emails (reminders are in-app only for now).
Hindi interface and voice questions.

More detail in docs/KNOWN_GAPS.md.

More documentation

Architecture · Features · Operations · Security report · Deploy CSP

How it was built

Built with AI assistance from Claude and Gemini. I designed the product, directed the work and tested it.