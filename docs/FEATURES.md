# Smaran Features Log

A plain English log of student-facing features built in Smaran, designed for clear explanation to non-technical readers and interviewers. Every entry details what students experience, the problem solved, underlying technical stack, file locations, verification test IDs, and known constraints.

---

## 1. Student Signup and Login

- **Feature name**: Student Authentication (Signup, Login, and Session Management)
- **What the student sees**: A clean authentication screen where they can sign up with their name, email, and password, or log in. Once logged in, their session is maintained securely with an authentication cookie. If they try to access study tools without logging in, they are redirected to login.
- **Why it exists**: Every student's notes, progress, and study packs are personal and private. Secure authentication ensures students only access their own data and keeps academic content isolated between accounts.
- **Where the code lives (files)**:
  - `apps/api/src/routes/auth.ts`
  - `apps/api/src/services/auth.service.ts`
  - `apps/api/src/middleware/auth.ts`
  - `apps/web/src/pages/LoginPage.tsx`
  - `apps/web/src/pages/SignupPage.tsx`
- **Technology used**: Node.js, Express, PostgreSQL, bcrypt password hashing, HTTP-only secure session cookies, CSRF protection headers, React, TypeScript.
- **How to demo it in 3 steps**:
  1. Open `/signup`, enter an email and password, and click "Create account".
  2. See the app redirect automatically to the student dashboard.
  3. Log out and log back in from `/login` using the same credentials.
- **Test IDs**: `test_auth.mjs`, `test_task_s3a.mjs` (session & auth token tests).
- **Known limits**: Owner accounts are protected and untouched during testing. Rate-limiting is applied to password attempts. Social OAuth is unverified / pending owner decision.

---

## 2. Official Syllabus Tree

- **Feature name**: Hierarchical Exam Syllabus and Topic Explorer
- **What the student sees**: A structured syllabus tree of their enrolled course (e.g. JEE Physics / Chemistry / Maths) broken down into subjects, chapters, and granular subtopics. Students can click any chapter to view its subtopics, progress status (Not started, In progress, Done), and access associated study tools.
- **Why it exists**: Competitive exam preparation requires covering vast curriculums methodically. Having an official, hierarchical syllabus keeps students organized and lets them track mastery topic by topic.
- **Where the code lives (files)**:
  - `apps/api/src/routes/syllabus.ts`
  - `apps/api/src/services/syllabus.service.ts`
  - `apps/web/src/components/syllabus/SyllabusTree.tsx`
  - `apps/web/src/pages/SyllabusPage.tsx`
  - `packages/shared/src/constants/syllabus.ts`
- **Technology used**: PostgreSQL hierarchical node queries, React nested tree components, Tailwind CSS.
- **How to demo it in 3 steps**:
  1. Open the Syllabus page to view enrolled subjects and chapters.
  2. Expand a chapter (e.g., "Laws of Motion") to view all constituent subtopics.
  3. Click a chapter or subtopic to inspect notes, study packs, or AI chat scoped directly to that syllabus node.
- **Test IDs**: `test_syllabus.mjs`, `test_task_s3a.mjs`.
- **Known limits**: Syllabus structure is defined per exam enrollment; editing official node names or tree structure requires administrative seeds.

---

## 3. Notes Management with OCR Text Extraction

- **Feature name**: Quick Notes, File Uploads, and Scanned Notes OCR
- **What the student sees**: A dedicated notes panel for each chapter and subtopic. Students can type quick notes directly or upload photos/PDFs of handwritten or printed notes. The server automatically scans and extracts typed and handwritten text so students can generate study materials from their physical notebooks. Chapter panels also show a live "Collected from subtopics" list with an option to "Use my own complete notes for this chapter".
- **Why it exists**: Students take notes in different ways—some type quick summaries, while most write in physical notebooks. OCR bridges physical paper notes and digital AI learning tools without manual retyping.
- **Where the code lives (files)**:
  - `apps/api/src/routes/notes.ts`
  - `apps/api/src/services/notes.service.ts`
  - `apps/api/src/services/ocr.service.ts`
  - `apps/web/src/components/notes/NotesBlock.tsx`
  - `apps/web/src/components/notes/NotesManager.tsx`
- **Technology used**: Node.js, Express multipart file handling, Google Gemini multimodal OCR (no Tesseract), SHA-256 deduplication, PostgreSQL `notes` and `note_settings` tables, React.
- **How to demo it in 3 steps**:
  1. Navigate to any chapter and type a quick note in the "Write a quick note..." box, then click "Save note".
  2. Click "Upload notes", select an image or PDF of handwritten study notes up to 5 MB, and watch the note upload.
  3. View the recognized text appear in the notes list ready for study pack generation.
- **Test IDs**: `test_notes.mjs`, `test_task_p4a.mjs` (K1-K7), `test_task_p4a_browser.mjs`.
- **Known limits**: Maximum 5 MB per file upload; 200 MB total note storage quota per student; scanned PDFs max 6 pages per upload, typed PDFs max 60 pages; OCR daily page cap of 60 pages; Gemini OCR only.

---

## 4. Study Pack Kinds (Mind Map, Flowchart, Cheat Sheet, Formula Sheet, Flashcards, Daily Quiz)

- **Feature name**: Multi-Format AI Study Pack Engine
- **What the student sees**: In the Study Pack tab of any chapter or subtopic, students can choose between six specialized study tools:
  - **Mind Map**: Interactive visual concept hierarchy.
  - **Flowchart**: Step-by-step procedural workflows and algorithmic problem-solving processes.
  - **Cheat Sheet**: High-density revision poster organizing every key concept into colorful, numbered thematic cards.
  - **Formula Sheet**: Compact equation sheet with KaTeX mathematical formatting, variable lists, and usage context.
  - **Flashcards**: Active recall question-and-answer cards.
  - **Daily Quiz**: Self-assessment quizzes with feedback.
- **Why it exists**: Different topics require different cognitive approaches: complex concepts need mind maps, derivations and procedures need flowcharts, and quick pre-exam review requires dense cheat sheets and formula sheets.
- **Where the code lives (files)**:
  - `apps/api/src/routes/studyPack.ts`
  - `apps/api/src/services/studyPack.service.ts`
  - `apps/api/src/services/cheatSheet.service.ts`
  - `apps/api/src/services/formulaSheet.service.ts`
  - `apps/web/src/components/studyPack/StudyPackView.tsx`
  - `packages/shared/src/constants/studyPack.ts`
- **Technology used**: Node.js, PostgreSQL `study_packs` table with JSONB payloads, Google Gemini structured outputs, React, Tailwind CSS.
- **How to demo it in 3 steps**:
  1. Open a chapter with saved notes and click "Study Pack".
  2. Select one of the study pack formats (e.g. "Cheat sheet" or "Formula sheet").
  3. Click "Generate" to see the AI generate structured study material from the student's actual notes.
- **Test IDs**: `test_task_p4a.mjs`, `test_task_p4b.mjs`, `test_task_p4d.mjs`, `test_task_s3f_browser.mjs`.
- **Known limits**: Generation requires at least one saved note; Flashcards and Daily Quiz integration with Revise screen is unverified / pending owner decision.

---

## 5. Ask-AI Chat Modes (From My Notes, Explain Simply, Numerical Help Ladder)

- **Feature name**: Grounded AI Tutor with Specialized Question Modes
- **What the student sees**: A conversational study assistant with three distinct modes:
  - **From my notes**: Answers questions strictly using the student's own notes, citing source lines; honest "not found" card if notes lack the answer.
  - **Explain simply**: Conceptual explanations in English, Hindi, or Hinglish with simple analogies, formula callouts, and an "Understood?" feedback flow.
  - **Numerical help ladder**: A progressive 4-rung scaffold for physics/math problems (1. Hint -> 2. Steps -> 3. Full solution; plus Solved example). The student must enter their own attempt before unlocking hints.
- **Why it exists**: Unconstrained AI chatbots hallucinate or provide instant answers that ruin learning. Smaran's chat modes enforce pedagogical rigor: notes-grounded accuracy, progressive problem-solving hints, and clear language comprehension.
- **Where the code lives (files)**:
  - `apps/api/src/routes/ai.ts`
  - `apps/api/src/services/chat.service.ts`
  - `apps/api/src/services/gemini.service.ts`
  - `apps/web/src/components/chat/AskAiDrawer.tsx`
  - `apps/web/src/components/chat/ChatAnswerCard.tsx`
  - `apps/web/src/components/chat/NumericalLadder.tsx`
- **Technology used**: PostgreSQL `chat_threads` and `chat_messages_v2`, Google Gemini with strict prompt constraints, React, Lucide icons, KaTeX.
- **How to demo it in 3 steps**:
  1. Open "Ask AI", select "From my notes", and ask a question about your notes to see a cited answer.
  2. Switch to "Explain simply" (choose English or Hinglish) to get an intuitive analogy without touching your notes.
  3. Switch to "Numerical help", enter a problem with numbers, type a student attempt in the box, and unlock the Hint and Step-by-step ladder.
- **Test IDs**: `test_task_chat.mjs`, `test_task_s3a.mjs`, `test_task_s3b.mjs`, `test_task_s3c.mjs`, `test_task_s3c_browser.mjs`.
- **Known limits**: Chat call limit is 10 calls per student per day; max 2 alternate explanations per chain; numerical ladder requires numbers in question or redirects to example request.

---

## 6. Daily AI Limits & Honest Quota Display

- **Feature name**: Transparent Real-Time AI Usage & Limit Enforcement
- **What the student sees**: Every screen that triggers AI work features a live quota badge (e.g. "Uses left today: 18 / 20" or "Chat messages left: 8 / 10"). If a student reaches their daily limit, action buttons are disabled with honest explanations indicating when limits reset (midnight America/Los_Angeles).
- **Why it exists**: Free AI tier limits must be respected without deceptive UI states. Students always know exactly how many generations or chat messages remain without surprises or silent failures.
- **Where the code lives (files)**:
  - `apps/api/src/routes/aiUsage.ts`
  - `apps/api/src/services/aiUsage.service.ts`
  - `apps/api/src/services/geminiRateLimiter.ts`
  - `apps/web/src/components/common/AiUsageBadge.tsx`
  - `apps/web/src/stores/useAiUsageStore.ts`
  - `packages/shared/src/constants/quota.ts`
- **Technology used**: PostgreSQL `ai_usage` table with date-bucketed counters, rate limiter sliding window, Zustand / shared live store, React.
- **How to demo it in 3 steps**:
  1. Check the usage counter in the top bar or study pack panel.
  2. Generate a study pack or send a chat message; observe the counter decrement immediately by 1 without full page reload.
  3. Reopening an already generated study pack or unlocking ladder steps displays 0 cost and does not decrement the counter.
- **Test IDs**: `test_task_s3a.mjs`, `test_task_p4a.mjs`, `test_task_p4b.mjs`.
- **Known limits**: Student daily calls capped at 45 (study pack & OCR: 35, chat: 10); provider rate limited to 12 RPM default; day resets at midnight America/Los_Angeles.

---

## 7. Cheat Sheet View (Cards Masonry & Comparison Grid)

- **Feature name**: Colorful High-Density Revision Cheat Sheet & Comparison Grid
- **What the student sees**:
  - **Cards Layout**: A vibrant multi-column masonry cheat sheet that synthesizes notes into numbered thematic sections with cycling header colors (#6DB8FF, #A8E08A, #FFC66B, #B79CFF, #FF9DC0, #5FD6C8), clear typography with dark text meeting WCAG contrast >= 4.5:1, concise bullet points, and source chips.
  - **Comparison Grid Layout**: For topics containing multiple comparable items sharing conditions (e.g. Electric Field, Force, Potential, Potential Energy across point charges vs parallel plates), a single-page poster grid is rendered. Features a title box with accent pill, header row with grouped column labels (e.g. VECTORS, SCALARS), columns with round number badges (1, 2, 3...) and small illustration figures from the shared library, definition blocks, soft tinted row bands with underlined small-caps font, cells with bullets and typeset KaTeX formulas (`<ChatFormula />`), quiet dashes (`—`) for empty cells, and a full-width bottom relations strip for cross-column equations.
  - **Mobile Phone (390px)**: The comparison grid dynamically transforms into one sequential card per column with zero horizontal scroll, placing the relations strip last followed by remainder notes.
- **Why it exists**: Dense comparative topics (like electromagnetism, organic chemistry reactions, or mechanics) are best revised via side-by-side matrices where columns represent quantities and rows represent boundary conditions. Students get an immediate single-page mental map without getting overwhelmed.
- **Where the code lives (files)**:
  - `apps/api/src/services/cheatSheet.service.ts`
  - `apps/web/src/components/studyPack/CheatSheetView.tsx`
  - `apps/web/src/components/figures/`
  - `packages/shared/src/types/index.ts`
- **Technology used**: Google Gemini structured JSON generation, chunking & gap-fill algorithms, React, KaTeX mathematics typesetter, ZoomPanSurface, PDF export via `pdf-lib`, image export via `html-to-image`.
- **How to demo it in 3 steps**:
  1. Open a chapter with comparative physics or chemistry notes (e.g. Electric Field & Potential), select "Cheat sheet", and click "Generate".
  2. Inspect the colorful comparison grid with group labels, column number badges, illustration figures, and typeset formulas.
  3. Shrink the browser window to phone width (390px) to see it seamlessly collapse into single-column cards with zero horizontal scroll.
- **Test IDs**: `test_task_p4a.mjs` (K1-K7), `test_task_p4a_browser.mjs` (B1-B14), `test_task_p4c.mjs` (G1-G10, Z0), `test_task_p4c_browser.mjs` (GB1-GB15, Z0).
- **Known limits**: Grid layout requires 2-5 columns and 1-5 rows; if model generates an invalid grid, the server automatically downgrades the output to card sections (`downgradedToCards: true`) without failing the generation.

---

## 8. Formula Sheet View

- **Feature name**: KaTeX Typeset Scientific Formula Sheet Poster
- **What the student sees**: A dense, colourful 4-column reference poster (BMH style) where formulas from the student's notes are organized into numbered sections with round badges (`1, 2, 3...`), cycling header colors with high-contrast `#1A1A1A` text, and hand-crafted inline SVG figures. Each formula card includes the formula name in bold, source chip (`L...`), scalable KaTeX equation with zero scrollbars, physical meaning, inline variables (`where x = distance (m), t = time (s)`) with typeset symbols, and italic `Use when: ...`. Long sections (> 8 formulas) split automatically into consecutive cards with `(contd.)`. Verbatim remainder lines sit in a full-width 4-column band below the poster in plain text (0 KaTeX).
- **Why it exists**: Physics, mathematics, and chemistry formulas require exact notation, variable definitions, and unit awareness. Plain text degrades equations like fractions and square roots; KaTeX provides textbook-grade readability. Dense poster multi-column layout allows students to view entire chapter formulas in a single glance without wasting canvas space.
- **Where the code lives (files)**:
  - `apps/api/src/services/formulaSheet.service.ts`
  - `apps/web/src/components/studyPack/FormulaSheetView.tsx`
  - `apps/web/src/components/ui/FormulaBlock.tsx`
  - `packages/shared/src/utils/coverage.ts`
  - `packages/shared/src/constants/figures.ts`
- **Technology used**: KaTeX math rendering engine, React, Tailwind CSS multi-column (`columns-1 sm:columns-2 lg:columns-4`), SVG figure library, PDF export via `pdf-lib`, image export via `html-to-image`.
- **How to demo it in 3 steps**:
  1. Open a chapter with equations (e.g. Kinematics), select "Formula sheet", and generate.
  2. Inspect the 4-column poster with numbered round badges, cycling colored headers, and inline SVG figures.
  3. Verify inline "where ..." variables with typeset symbols and the full-width remainder band at the bottom.
- **Test IDs**: `test_task_p4b.mjs` (FS1-FS8), `test_task_p4b_browser.mjs` (FB1-FB12), `test_task_p4g.mjs` (Q1-Q2, Z0), `test_task_p4g_browser.mjs` (R1-R8, Q3-Q8, Z0).
- **Known limits**: Only lines containing scientific or math expressions are extracted; non-formula lines appear in the plain-text remainder band; max 8 variables per formula; max 8 formulas per section card before splitting with `(contd.)`.

---

## 9. Full-Content Guarantee (Server-Side Remainder)

- **Feature name**: 100% Note Line Coverage Guarantee (Zero Silent Dropping)
- **What the student sees**: In both Cheat Sheet and Formula Sheet, the top bar displays honest, uncompromised metrics: `"Shown X of Y lines · Organised by AI: A of Y"`. Shown is always 100%. If the AI omits or fails to place any meaningful note line, the server automatically appends a final card titled **"More from your notes"** displaying those remaining lines verbatim with source chips.
- **Why it exists**: AI models can drop lines due to prompt truncation or hallucination. Students studying for competitive exams cannot afford missing definitions or equations. The server-side remainder guarantees that every single line of the student's notes is preserved.
- **Where the code lives (files)**:
  - `apps/api/src/services/cheatSheet.service.ts` (`computeRemainderLines`)
  - `apps/api/src/services/formulaSheet.service.ts` (`computeFormulaRemainderLines`)
  - `apps/web/src/components/studyPack/CheatSheetView.tsx` (`card-more-from-notes`)
  - `apps/web/src/components/studyPack/FormulaSheetView.tsx` (`card-more-from-notes`)
  - `packages/shared/src/utils/coverage.ts`
- **Technology used**: Pure algorithmic server-side set difference, TypeScript, zero additional AI calls (0 quota use).
- **How to demo it in 3 steps**:
  1. Generate a cheat sheet or formula sheet from notes containing multiple lines.
  2. Observe the top bar counter: `"Shown X of X lines · Organised by AI: A of X"`.
  3. Scroll to the bottom to see the "More from your notes" card containing any lines not placed in thematic cards.
- **Test IDs**: `test_task_p4d.mjs` (R1-R5), `test_task_p4d_browser.mjs` (RB1-RB6).
- **Known limits**: Remainder lines are added verbatim in original note order without AI rewriting.

---

## 10. Study Pack Zoom and Export (PNG & PDF)

- **Feature name**: Infinite Canvas Pan/Zoom and High-Resolution Export
- **What the student sees**: A smooth zoom and pan workspace for large study packs. Controls include Zoom In (+), Zoom Out (-), and a "Fit" button that scales the poster to fit the screen. Students can click "Save as image" to download a sharp PNG or "Save as PDF" to download a printable vector-like PDF document.
- **Why it exists**: Study posters are large and detailed. Students need to zoom in on mobile or desktop to inspect details, and export clean, unzoomed, full-resolution files for offline studying or printing.
- **Where the code lives (files)**:
  - `apps/web/src/components/studyPack/ZoomPanSurface.tsx`
  - `apps/web/src/components/studyPack/CheatSheetView.tsx`
  - `apps/web/src/components/studyPack/FormulaSheetView.tsx`
- **Technology used**: `html-to-image` (client-side DOM-to-canvas rendering), `pdf-lib` (client-side PDF generation), CSS matrix transforms, mouse wheel / touch pinch handlers.
- **How to demo it in 3 steps**:
  1. Open a cheat sheet or formula sheet; observe automatic "Fit on mount" scaling.
  2. Use the `+` and `-` zoom buttons or Ctrl+wheel to zoom from 10% to 300%; click "Fit" to reset.
  3. Zoom to 200%, click "Save as image" or "Save as PDF", and verify the downloaded file renders at standard 100% dimensions without zoom clipping.
- **Test IDs**: `test_task_p4a_browser.mjs` (B5, B6), `test_task_p4b_browser.mjs` (FB5, FB6).
- **Known limits**: Export runs purely in the client browser (0 server/AI calls); fonts are skipped during DOM capture to prevent cross-origin stylesheet CORS blocks.

---

## 11. Shared Illustration Figure Library

- **Feature name**: Hand-Crafted Science & Math SVG Illustration Figure Library
- **What the student sees**: A shared library of 26 clean, hand-crafted line art illustration figures across Physics, Mathematics, Chemistry, and Biology. In development mode, a gallery at `/__figures` displays all figures on a responsive grid with instant light/dark theme toggle. When incorporated into study packs, figures provide immediate visual reinforcement with accessible labels.
- **Why it exists**: AI image generation is unpredictable, slow, expensive, and often generates unscientific diagrams or gibberish text. A fixed library of deterministic, clean SVG illustrations guarantees scientific accuracy, zero AI quota usage, lightning-fast rendering, and consistent visual styling.
- **Where the code lives (files)**:
  - `packages/shared/src/constants/figures.ts` (`FIGURE_IDS`, `isFigureId`)
  - `apps/web/src/components/figures/physics.tsx` (15 physics figures)
  - `apps/web/src/components/figures/maths.tsx` (6 maths figures)
  - `apps/web/src/components/figures/chemBio.tsx` (5 chem/bio figures)
  - `apps/web/src/components/figures/registry.ts` (`FIGURES` registry)
  - `apps/web/src/components/figures/Figure.tsx` (`<Figure />` component)
  - `apps/web/src/pages/dev/FiguresGalleryPage.tsx` (Dev gallery route `/__figures`)
- **Technology used**: Pure inline SVG React components (`viewBox="0 0 120 90"`), CSS `currentColor` + accent color props, WCAG contrast >= 3.0:1 in light and dark mode, Vite dev route tree-shaking.
- **How to demo it in 3 steps**:
  1. In dev mode (`npm run dev:web`), navigate to `http://localhost:5173/__figures`.
  2. Browse the 26 illustration figures grouped across Physics, Mathematics, Chemistry, and Biology.
  3. Click the theme toggle to verify all figures render cleanly with strong stroke contrast in both light and dark modes.
- **Test IDs**: `test_task_p4e.mjs` (FG1, FG2, Z0), `test_task_p4e_browser.mjs` (FB1-FB7).
- **Known limits**: Figures are generic scientific illustrations chosen strictly from the fixed 26-figure list; never AI-drawn; the dev route `/__figures` is completely stripped from production builds.

## TASK P4-G Part 3: Formula Sheet Poster Layout (BMH Reference)
- **Status**: Complete
- **What was built**: Redesigned formula sheet into a 4-column poster layout on desktop (~1500px content width) matching the BMH "Physics Formulas Sheet" reference. Features round numbered badges (1, 2, 3...) on section headers, cycling header background colors with dark `#1A1A1A` text, inline SVG figures from the shared `FIGURE_IDS` library (`<Figure size={36} accent="#1A1A1A" />`), compact formula rows with inline "where ..." variable definitions typeset via KaTeX, automatic splitting of sections with >8 formulas into consecutive cards with `(contd.)`, and full-width 4-column plain-text remainder band.
- **Key files**:
  - `apps/api/src/services/formulaSheet.service.ts` (sanitization with `isFigureId`, >8 splitting)
  - `apps/web/src/components/studyPack/FormulaSheetView.tsx` (4-col desktop layout, badges, cycling headers)
  - `apps/web/src/components/studyPack/FormulaBlock.tsx` (compact inline variables, symbol typesetting)
  - `scripts/test_task_p4g.mjs` (Q1, Q2, Z0)
  - `scripts/test_task_p4g_browser.mjs` (Q3-Q8, R1-R8)
- **Technology used**: Tailwind CSS multi-column flow (`columns-1 sm:columns-2 lg:columns-4 gap-4`), KaTeX inline math typesetting, shared SVG figure library.
- **How to demo in 3 steps**:
  1. Open a Chapter with physics formulas in Study Pack and select "Formula Sheet".
  2. Notice the 4-column dense poster layout on desktop with numbered badges and section figures.
  3. Verify variables are typeset inline with "where ..." and formulas wrap without scrollbars.
- **Test IDs**: `test_task_p4g.mjs` (Q1, Q2, Z0), `test_task_p4g_browser.mjs` (Q3-Q8, R1-R8).

## TASK P4-G Part 4: Multi-Page Comparison-Grid Cheat Sheet for Long Notes
- **Status**: Complete
- **What was built**: Extended cheat sheet generation to support multi-page comparison grids for long notes (>80 lines). Long notes are split into cohesive chunks; comparable chunks yield individual complete comparison grid pages while non-comparable chunks yield cards pages. Individual pages contain only their own body structure; all uncited meaningful lines are aggregated into a single unified plain-text remainder band at the bottom. A page switcher (`#cheat-sheet-page-switcher`) displays "Sheet 1 of N" with buttons `[ 1 ] [ 2 ] ...` and `[ < ] [ > ]`, allowing instant client-side switching (<100ms) with zero network calls. Old saved single-page sets render without regression.
- **Key files**:
  - `packages/shared/src/types/index.ts` (`CheatSheetPage`, `CheatSheetData.pages`)
  - `apps/api/src/services/cheatSheet.service.ts` (multi-page chunk generation, unified remainder aggregation)
  - `apps/web/src/components/studyPack/CheatSheetView.tsx` (sheet switcher, active page state, responsive grid rendering)
  - `scripts/test_task_p4g.mjs` (M1, M2, M3, M4, Z0)
  - `scripts/test_task_p4g_browser.mjs` (M4, M5, M6, M7, M8, Z0)
- **Technology used**: React client-side page state, shared TypeScript types, full-content guarantee aggregation.
- **How to demo in 3 steps**:
  1. Select notes with >80 lines covering comparable topics and generate a Cheat Sheet.
  2. Notice the page switcher at the top showing "Sheet 1 of N" with sheet buttons.
  3. Click "2" or ">" to instantly switch to Sheet 2 and observe its complete comparison grid with independent title, columns, and relations.
- **Test IDs**: `test_task_p4g.mjs` (M1-M4, Z0), `test_task_p4g_browser.mjs` (M4-M8, Z0).

## TASK P4-H: Real-Provider Layout Diagnosis, Comparison Grid Repair Pass, and Unified Remainder Band for All Layouts
- **Status**: Complete
- **What was built**: 
  1. **Real-Provider Layout Diagnosis**: Investigated why real Gemini runs on OCR notes (e.g. 665-line Class 11 Chapter 1 PDF) produced a single narrow column of boxed lines in cards layout instead of multi-page comparison grids. Identified missing JSON schema example in the prompt, lack of guidance on broken OCR text fragments, absence of a grid repair pass, and improper nesting of the remainder container inside masonry CSS columns.
  2. **Comparison Grid Targeted Prompt & One Repair Attempt**: Updated `buildChunkPrompt` with an exact JSON comparison grid shape, 1 complete example, strict rules (2-5 columns, max 3 definition points, 1-5 rows, max 4 bullets & 2 formulas per cell, source_lines required, allowed figure list), layout selection rule ("if chunk has at least 2 comparable topics return a grid page, otherwise return a cards page; never return an empty or half grid"), and an OCR broken fragments grouping rule. Implemented `buildGridRepairPrompt` and a single targeted repair attempt if grid validation fails, budgeting within the 15-call hard cap.
  3. **Stored `layout_reason` & Server Log**: Added `layout_reason` to `CheatSheetData` and `CheatSheetPage`, and added structured logging: `[CheatSheet] layout=<grid|cards|multi> pages=<n> downgraded=<true|false> reason=<...> organised=<A>/<Y> calls=<n>`.
  4. **One Remainder Band for All Layouts**: Unified remainder line display across all 5 presentations (grid, cards/masonry, legacy with no layout field, multi-page, and fullscreen zoom view). Replaced fragmented boxed cards with ONE full-width container at the canvas bottom with a cycling header band, compact plain rows with line chips (L14), zero KaTeX, no per-line boxes, no repeated "Tap to view source", and CSS columns (4 desktop, 2 tablet, 1 mobile).
  5. **Fullscreen Zoom View Parity**: Fixed fullscreen "Fit" mode in `ZoomPanSurface` so the cheat sheet canvas scales to fill available screen width (>= 85% width ratio), eliminating excessive empty black margins.
  6. **Safe Measurement Script**: Added `scripts/measure_real_cheat.mjs` with strict `MEASURE_REAL=1` refusal guard to benchmark real Gemini runs safely without touching the database.
- **Key files**:
  - `packages/shared/src/types/index.ts` (`layout_reason`, `downgradedToCards`)
  - `apps/api/src/services/cheatSheet.service.ts` (chunk prompt, repair prompt, repair attempt, logging)
  - `apps/web/src/components/studyPack/CheatSheetView.tsx` (single full-width remainder band, dynamic masonry columns, mobile views)
  - `apps/web/src/components/studyPack/ZoomPanSurface.tsx` (fit-to-width scaling up to 300%)
  - `scripts/measure_real_cheat.mjs` (measurement script with refusal guard)
  - `scripts/test_task_p4h.mjs` (server test for H1-H5)
  - `scripts/test_task_p4h_browser.mjs` (browser test for seeded remainder bands & fullscreen Fit)
- **Technology used**: TypeScript, React, Tailwind CSS multi-column layout, KaTeX, Playwright, PostgreSQL JSONB.
- **How to demo in 3 steps**:
  1. Generate or open any Cheat Sheet (grid, cards, multi-page, or legacy).
  2. Scroll to the bottom to see "More from your notes" rendered as a clean, full-width 4-column band with line number pills.
  3. Enter Fullscreen view and click "Fit": notice the sheet canvas expands to fill at least 85% of the screen width with no empty margins.
- **Test IDs**: `test_task_p4h.mjs` (H1, H2, H3, H4, H5), `test_task_p4h_browser.mjs` (CARDS_REMAINDER, LEGACY_REMAINDER, MULTI_PAGE_REMAINDER).

## TASK P4-I: Line Units for Broken OCR Notes, Adaptive Call Plan, Gap-Fill Page, and Fixed Measure Script
- **Status**: Complete
- **What was built**:
  1. **Line Unit Builder (`packages/shared/src/utils/lineUnits.ts`)**: Server-side deterministic preprocessor converting broken OCR text fragments (3-6 words per line) into semantic, cohesive units (max 60 words, 1-6 consecutive lines) before AI prompting. Merges subsequent lines if previous line lacks terminal punctuation (`. ? ! : ;`) and next line starts lowercase or previous line has < 12 words (with strict recognition of acronyms like "S.F.", "e.g.", "i.e."). Never merges across headings, blank lines, formula lines, bullets, or question prompts ("Q."). Units are labelled `U1, U2, ...`.
  2. **Range Chips & Verbatim Popover Inspection**: Source citations for multi-line units display as compact range chips (e.g. `L168-171`) via `formatSourceRangeCompact`. Clicking opens a popover showing each original line in order verbatim with uniform numbering: `Line 168: least S.F.`. The remainder band renders 1 row per uncovered unit with its range chip and preserved `line_numbers`.
  3. **Adaptive Call Plan & Long Note Banner**: Chunks notes by ~40 units rather than raw lines. Reserves 3 calls (for grid repairs and gap-fill) under the 15-call hard cap. If chunks exceed 12 calls, dynamically grows chunk size up to 60 units. If still exceeding 12 chunks, processes the first 12 chunks and places remaining units into the remainder band with an honest amber banner: `"This is a long note. The first part is organised; the rest is under More from your notes."`. Logs: `[CheatSheet] plan units=<n> chunks=<n> chunk_size=<n> reserve=3`.
  4. **Gap-Fill Cards Page**: Dedicates 1 reserved call to organize leftover units (when >= 6 uncovered units remain) into 2-4 cards appended as a distinct page: `kind: 'cards'`, `title: 'More key points'`.
  5. **Safe Measurement Tooling**: Fixed `scripts/measure_real_cheat.mjs` to import from compiled `apps/api/dist/`, added a `--dry-run` flag performing zero network calls while reporting planned calls and prompt bytes, and created `scripts/export_real_chunk.mjs` to extract 120 lines from owner notes into `%TEMP%\real_chunk_120.txt` in 0.11s.
- **Key files**:
  - `packages/shared/src/utils/lineUnits.ts` (`buildNoteLineUnits`, `mapUnitIdsToLineNumbers`, `formatSourceRangeCompact`)
  - `packages/shared/src/types/index.ts` (`is_long_note`, `long_note_message`, `unused_units`, `RemainderLine.line_numbers`)
  - `apps/api/src/services/cheatSheet.service.ts` (adaptive call plan, gap-fill page, unit mapping, unit remainder generation)
  - `apps/api/src/services/ai/mockProvider.ts` (unit prompt extraction and gap-fill response)
  - `apps/api/src/routes/studyPack.routes.ts` (`checkIfZeroItems` updated for multi-page cheat sheets)
  - `apps/web/src/components/studyPack/CheatSheetView.tsx` (long note banner, range chips, popover line details, remainder unit rows)
  - `scripts/measure_real_cheat.mjs` (fixed imports, `--dry-run` mode, refusal guard)
  - `scripts/export_real_chunk.mjs` (read-only DB export of 120 lines)
  - `scripts/test_task_p4i.mjs` (server verification suite I1-I7)
  - `scripts/test_task_p4i_browser.mjs` (browser verification suite B-I1-B-I4)
- **Technology used**: TypeScript, React, Tailwind CSS, Playwright, PostgreSQL, Node.js.
- **How to demo in 3 steps**:
  1. Open a Cheat Sheet with broken OCR notes or range citations (e.g. `L168-171`).
  2. Click the `L168-171` chip to open the popover; verify all original lines appear verbatim in order with "Line 168: least S.F.".
  3. View the remainder band at the bottom; verify each uncovered line unit is rendered on 1 row with its range chip.
- **Test IDs**: `test_task_p4i.mjs` (I1, I2, I3, I4, I5, I6, I7), `test_task_p4i_browser.mjs` (B-I1, B-I2, B-I3, B-I4).




## TASK P4-J: Cheat Sheet Chunk Prompt Rebuild, Single Source of Truth, Tolerant Unit Parsing, and Never-Zero Fallback
- **Status**: Complete
- **What was built**:
  1. **Chunk Prompt Rebuild**: Replaced the ambiguous comparison grid prompt with a cards-working-style chunk prompt containing 2 complete, filled card examples and strict unused_units tracking. If a chunk of >= 20 units yields fewer than 5 valid cards, the engine triggers a single targeted re-ask within the reserved call budget.
  2. **Single Source of Truth**: Evaluated meaningful_covered, allSections, finalValidGrid, and pack status strictly from final assembled pages. If notes have readable text, generation never fails (status: 'draft' or 'completed'), eliminating false zero-item rejections when gap-fill successfully creates cards.
  3. **Never-Zero Fallback**: When chunk calls and gap-fill yield 0 cards, the engine places 100% of units into the full-width remainder band with an honest amber banner and status: 'draft', making "Nothing could be made" impossible when notes contain text.
  4. **Tolerant Unit Parsing (`parseUnitRef`)**: Implemented robust parser accepting 19 unit shapes (`U12`, `u12`, `U 12`, `12`, 12, ranges `U3-U5`, `3-5`, `U3 to U5`, comma lists `U3,U4`, arrays `["U3", "U4"]`, ignoring line references `L168-171`, and cleanly dropping invalid numbers and garbage).
  5. **Accurate Call Counting & Structured Run Logs**: Fixed call accounting in `studyPack.routes.ts` so `ai_usage` and run logs honestly reflect total Gemini calls used (e.g. 13 calls instead of 1). Logged per-chunk metrics (`units_sent`, `raw_cards`, `valid_cards`, `status=<ok|empty|parse_error|503>`), and a summary line reporting `chunks_failed` and `cap_hit`.
  6. **Dev-Only Raw Response Capture**: Added zero-leak capture tool (`DEBUG_AI_RAW=1` in development only) writing up to 2000 characters of model output to `%TEMP%\smaran_raw\cheat_<run>_chunk<i>.txt`. Extended `scripts/measure_real_cheat.mjs` with `--show-raw` exporting to `%TEMP%\measure_raw_chunk1.txt`.
- **Key files**:
  - `packages/shared/src/utils/lineUnits.ts` (`parseUnitRef`, `mapUnitIdsToLineNumbers`)
  - `packages/shared/src/index.ts`
  - `apps/api/src/services/ai/geminiProvider.ts` (raw response capture on parsed candidate and errors)
  - `apps/api/src/services/ai/mockProvider.ts` (tolerant modes, bad-chunk modes, simulation flags)
  - `apps/api/src/services/cheatSheet.service.ts` (rebuilt chunk prompt, single source of truth, never-zero fallback, re-ask pass)
  - `apps/api/src/routes/studyPack.routes.ts` (call accounting, zero-item remainder check)
  - `apps/web/src/components/studyPack/CheatSheetView.tsx` (suppressed empty state when remainder exists)
  - `scripts/measure_real_cheat.mjs` (`--show-raw` flag)
  - `scripts/test_task_p4j.mjs` (unit and integration tests J1-J9)
  - `scripts/test_task_p4j_browser.mjs` (browser tests BJ1-BJ3)
- **Technology used**: TypeScript, React, Tailwind CSS, Playwright, PostgreSQL, Node.js.
- **How to demo in 3 steps**:
  1. Generate a Cheat Sheet with tricky notes or bad chunk responses.
  2. Observe that even if 0 cards are created by chunk passes, 100% of note units appear in the clean remainder band with `Shown = 100%` and status `draft`.
  3. Verify run logs show accurate total Gemini calls and per-chunk metrics.
- **Test IDs**: `test_task_p4j.mjs` (J1, J2, J3, J4, J5, J6, J7, J8, J9), `test_task_p4j_browser.mjs` (BJ1, BJ2, BJ3).

---

### TASK P4-L: Cards-First Chunk Prompt, Structured Output, Sticky Re-Ask Style, Call Budget, Honest Measurement Script & No Click-to-Open Details (Cheat Sheet)

- **Feature Name**: Structured Output Cheat Sheet Engine with Sticky Re-Ask, Strict 15-Call Budget, and Zero Popups / Distractions
- **What the student sees**:
  1. **Clean, Focused Cards Revision**: Revision cards organise notes into clear topic cards with small static source badges (e.g., `L12`, `L13`).
  2. **No Popups or Distractions**: By design, clicking points, chips, or remainder items opens no popovers, modals, drawers, or accordions. The source line labels remain static text indicators, keeping revision fast and uninterrupted.
  3. **Guaranteed 100% Coverage & Long-Note Banner**: Every note line is shown (either in an organised card or in the full-width remainder band "More from your notes"). For large notes exceeding the 15-call cap, a clean explanatory banner appears without breaking generation.
- **Why it exists**:
  1. **Elimination of Empty Chunk Returns**: Previously, chunk prompts permitted Gemini to return `{ layout: 'cards', unused_units: [...] }` with 0 cards because `unused_units` was treated as an equal alternative. Rebuilding the chunk prompt with JSON placing `cards` first, requiring `cards` to be non-empty, requiring points to cite `source_units`, and enforcing structured output (`responseSchema`) ensures Gemini consistently creates cards.
  2. **Sticky Re-Ask Style (Budget Conservation)**: If an initial chunk requires re-ask to rescue empty cards, subsequent chunks immediately adopt the re-ask format, preventing wasted primary calls (limiting wasted calls to at most 1 per entire run).
  3. **Distraction-Free Revision**: Interactive popovers on source chips distracted students during rapid revision; removing click-to-open details creates a streamlined reading flow while preserving source attribution.
- **Where the code lives**:
  - `apps/api/src/services/cheatSheet.service.ts` (`CHEAT_SHEET_CARDS_SCHEMA`, `buildChunkPrompt`, `buildGapFillCardsPrompt`, sticky re-ask style, call cap, logging)
  - `apps/api/src/services/ai/geminiProvider.ts` (structured output schema configuration and token extraction)
  - `apps/api/src/services/ai/mockProvider.ts` (`AI_MOCK_CHUNK_MODE` with `only_unused` and `only_unused_always`, real token counting in `attachUsage`)
  - `apps/web/src/components/studyPack/CheatSheetView.tsx` (removed click-to-open source reveals, popovers, and drawer accordions; made chips static `<span>` elements)
  - `scripts/measure_real_cheat.mjs` (honest `--show-raw` dumping to `%TEMP%\measure_raw_chunk_1.txt`, real call logging, `--dry-run` zero network calls)
  - `scripts/test_task_p4l.mjs` (server checks L1-L9)
  - `scripts/test_task_p4l_browser.mjs` (browser checks NP1-NP4)
- **Technology used**: TypeScript, React, Tailwind CSS, Playwright, Node.js, PostgreSQL, Google Gemini REST API.
- **How to demo in 3 steps**:
  1. Open any cheat sheet study pack in the web application.
  2. Click on card text, bullet points, or source chips: notice that chips are static badges and no popup/modal/accordion opens.
  3. Check the server run logs or measurement script to observe `style=<primary|reask>`, real positive `out_tokens`, and zero wasted calls after sticky re-ask activation.
- **Test IDs**: `test_task_p4l.mjs` (L1, L2, L3, L4, L5, L6, L7, L8, L9), `test_task_p4l_browser.mjs` (NP1, NP2, NP3, NP4).
- **Known limits**: Cheat sheet only; formula sheet and other study packs retain their dedicated inspector drawers where formulas require step-by-step breakdowns.

---

### TASK P5-F: Colourful FLIP Flashcards on Line Units with Cards-First Schema, Remainder Cloze Cards & Never-Fail Fallback

- **Feature Name**: Colourful 3D Flip Flashcards with Cloze Remainder Cards and Full Note Coverage Guarantee
- **What the student sees**:
  1. **3D Interactive Flip Flashcards**: Cards flip smoothly along the Y-axis (450ms) when clicked or triggered via keyboard (`Space` or `Enter`), revealing the back with the answer, formula, explanation, and static source attribution.
  2. **Vibrant Cycling Color Themes**: Cards cycle through 6 soft, distinct header colors (`#6DB8FF #A8E08A #FFC66B #B79CFF #FF9DC0 #5FD6C8`) paired with high-contrast `#1A1A1A` text.
  3. **Deck & Grid Modes**: A full-sized Deck view with rating actions ("Again", "Hard", "Good", "Easy", "Flip") and progress count ("1 / 20"), alongside an overview Grid view allowing students to jump directly to any card.
  4. **Full-Content Guarantee (Cloze Remainder Cards)**: Every note line is preserved. Any note units not turned into primary AI cards are automatically converted by the server into fill-in-the-blank Cloze cards ("From your notes" with dashed pink tag), blanking numbers, symbols, or key terminology.
  5. **Clean & Distraction-Free**: Source chips (e.g., `L12`, `L168-171`) are strictly non-clickable static indicators with no distracting popups.
- **Why it exists**:
  - Active recall through flashcards is one of the most effective revision techniques for competitive exams (JEE/NEET).
  - Traditional flashcard generators often hallucinate or omit lines from broken OCR inputs. By anchoring flashcards to semantic line units, enforcing structured Gemini output, and generating deterministic cloze remainder cards for any uncovered unit, Smaran guarantees 100% of the student's notes are covered without dropping content.
- **Where the code lives**:
  - `packages/shared/src/utils/lineUnits.ts` (`extractClozeToken`, `buildClozeFlashcard`, `calculateAdaptiveCallPlan`)
  - `packages/shared/src/types/index.ts` (`FlashcardItem`, `FlashcardType`, `FlashcardData`)
  - `apps/api/src/services/flashcards.service.ts` (`FLASHCARDS_SCHEMA`, `generateFlashcards`, `validateAndSanitizeCards`, `buildRemainderCards`)
  - `apps/api/src/routes/studyPack.routes.ts` (flashcard generation, call accounting, retry-failed-parts)
  - `apps/web/src/components/studyPack/FlashcardsView.tsx` (3D flip deck, cycling colors, KaTeX back rendering, Cloze cards, grid view)
  - `apps/web/src/components/studyPack/StudyPackView.tsx` (flashcard tab routing)
  - `scripts/measure_real_flashcards.mjs` (honest measurement script with `--dry-run` and refusal guard)
  - `scripts/test_task_p5f.mjs` (server checks F1-F13, Z0)
  - `scripts/test_task_p5f_browser.mjs` (browser checks FB1-FB16, Z0)
- **Technology used**: React, TypeScript, Tailwind CSS 3D transforms, KaTeX LaTeX rendering, Playwright, Node.js, PostgreSQL, Google Gemini REST API.
- **How to demo in 3 steps**:
  1. Open a study pack and click on the "Flashcards" tab.
  2. Click on the active flashcard or press `Space`/`Enter` to watch the card flip in 3D and reveal the back formula and explanation.
  3. Switch to "Grid mode" to view all cards at a glance; click any card to jump right back into Deck mode at that card.
- **Test IDs**: `test_task_p5f.mjs` (F1-F13, Z0), `test_task_p5f_browser.mjs` (FB1-FB16, Z0).
- **Known limits**: Max 15 calls per run hard budget; notes exceeding the chunk limit cleanly delegate remaining units to server cloze cards with `Shown 100%`.

---

### TASK P5-Q: Colourful Quiz on Line Units with Questions-First Schema, Server-Built Questions & Never-Fail Fallback

- **Feature Name**: Colourful Daily Quiz on Line Units with Seeded Shuffle, Server-Built Questions and Revise List
- **What the student sees**:
  1. **Colourful Multiple-Choice Questions**: Each question card features a top band cycling through 6 vibrant colours (`#6DB8FF #A8E08A #FFC66B #B79CFF #FF9DC0 #5FD6C8`) with dark `#1A1A1A` text, question count badge, and concept chip.
  2. **Option Badges & Instant Answer Feedback**: 4 big option buttons with coloured letter badges A to D. Selecting an option provides immediate visual feedback: green with check icon and "Correct!" for correct choices, red outline with "Not quite" and the correct option highlighted for wrong choices. An explanation panel tinted with the card color displays reasoning.
  3. **Length Selector**: A clean selector "5 · 10 · 20 · All" allowing students to choose quick 5-question sessions or deep revision across all questions in the bank.
  4. **Results Screen & Uncollapsed Revise List**: Displays score ring percentage, motivating feedback, and an uncollapsed revise list ("Not covered by questions · revise these lines") with static line chips for full content recall.
  5. **Keyboard & Accessibility**: Keys 1 to 4 pick options A to D, Enter/ArrowRight advances to the next question. Tap targets >= 44px, no page-level horizontal scroll at 390px, and static source chips without popups.
- **Why it exists**:
  - Quizzes test recall and identify knowledge gaps. Previous quizzes lacked structured line unit coverage, suffered from position bias on correct answers, and lacked automated question generation for units not covered by AI.
  - The P5-Q engine guarantees 100% content accountability: all note units are covered by AI questions, server-built fill-in-the-blank questions (cloze token + 3 distractors mined from other note units), or the visible revise list.
- **Where the code lives**:
  - `packages/shared/src/utils/lineUnits.ts` (`shuffleOptionsDeterministically`, `buildServerQuizQuestionsAndReviseList`, `selectSessionQuestions`)
  - `packages/shared/src/types/index.ts` (`QuizQuestionItem`, `QuizData`)
  - `apps/api/src/services/quiz.service.ts` (`QUIZ_SCHEMA`, `buildQuizPrompt`, `validateAndSanitizeQuestions`, `generateQuiz`, `saveRawQuizResponse`)
  - `apps/api/src/routes/studyPack.routes.ts` (wire quiz generation, attempt recording, quiz session integration)
  - `apps/web/src/components/studyPack/QuizView.tsx` (cycling color bands, option letter badges, instant answer feedback, length selector, results screen with score ring and uncollapsed revise list)
  - `apps/web/src/components/studyPack/StudyPackView.tsx` (daily_quiz tab routing)
  - `scripts/measure_real_quiz.mjs` (measurement script with `--dry-run` and refusal guard)
  - `scripts/test_task_p5q.mjs` (server checks Q1-Q15, Z0)
  - `scripts/test_task_p5q_browser.mjs` (browser checks QB1-QB16, Z0)
- **Technology used**: React, TypeScript, Tailwind CSS, Playwright, Node.js, PostgreSQL, Google Gemini REST API.
- **How to demo in 3 steps**:
  1. Open a study pack and select the "Daily quiz" tab.
  2. Answer question 1 by clicking an option or pressing key '1'; observe the instant green or red feedback and tinted explanation panel.
  3. Progress through the session to reach the Results screen; observe the circular score ring, score message, and uncollapsed revise lines list.
- **Test IDs**: `test_task_p5q.mjs` (Q1-Q15, Z0), `test_task_p5q_browser.mjs` (QB1-QB16, Z0).
- **Known limits**: Max 15 calls per run hard budget; units lacking at least 3 distinct distractors cleanly default to the visible revise list rather than forcing broken 4-option questions.

---

### TASK P5-G: LaTeX Control-Char Repair, Real Token Tracking & Stored Usage, Honest Raw Capture, Adaptive Quiz Call Cap, Legacy Sets in Colourful Views, and Grid Cards In-Place Flip

- **Feature Name**: LaTeX Control-Char Repair, Real Token Tracking & Stored Usage, Honest Raw Capture, Adaptive Quiz Call Cap, Legacy Sets in Colourful Views, and Grid Cards In-Place Flip
- **What the student sees**:
  1. **Grid Mode Flips in Place**: In Flashcards Grid mode, tapping or clicking any card flips it in place (front to back) with independent flip state per card, smooth 3D CSS animation, dynamic badge "Front (Prompt)" / "Back (Answer)", and full KaTeX formula rendering. Focused cards can also be flipped with `Space` or `Enter`. An explicit "Open in Deck" button (`data-testid="btn-grid-open-deck-<n>"`) allows entering Deck mode at that exact card index.
  2. **Clean LaTeX Typesetting without Corruption**: LaTeX formulas with commands starting with control characters (such as `\theta`, `\frac`, `\tau`, `\times`, `\beta`, `\rho`, `\nu`, `\text`, etc.) no longer suffer from control character parsing corruption (TAB, Form Feed, Backspace, Carriage Return, Line Feed).
  3. **Seamless Legacy Sets**: Earlier saved flashcard sets and quiz sets (simple array formats) load smoothly into the vibrant colourful views without console errors or layout crashes.
  4. **Accurate AI Usage & Honest Token Logging**: The study pack view and AI usage store reflect real Gemini prompt tokens and output tokens.
- **Why it exists**:
  - Real Gemini runs revealed that Gemini occasionally returned single-backslash LaTeX inside JSON strings where `\t` and `\f` were decoded by `JSON.parse` as TAB and FORM FEED, corrupting LaTeX commands.
  - Quiz and flashcards chunk log lines previously reported `out_tokens=0` because token counters were not piped through to the summaries or the `ai_usage` table.
  - `--show-raw` in measure scripts previously inspected the server-processed stored object rather than the model's raw text at the provider boundary.
  - In Grid mode, users wanted to flip flashcards directly in place rather than forcibly jumping to Deck mode on every click.
- **Where the code lives**:
  - `packages/shared/src/utils/latex.ts` (`repairLatexControlChars`, `escapeInvalidJsonBackslashes`, `parseJsonTolerant`)
  - `packages/shared/src/utils/lineUnits.ts` (`calculateAdaptiveCallPlan`, `buildServerQuizQuestionsAndReviseList`)
  - `packages/shared/src/types/index.ts` (`QuizData.prompt_tokens`, `QuizData.output_tokens`)
  - `apps/api/src/services/ai/geminiProvider.ts` (tolerant JSON parsing)
  - `apps/api/src/services/flashcards.service.ts` (LaTeX repair, real prompt/output token logging)
  - `apps/api/src/services/quiz.service.ts` (LaTeX repair, real prompt/output token logging, call plan cap)
  - `apps/api/src/services/formulaSheet.service.ts` & `apps/api/src/services/cheatSheet.service.ts` (LaTeX repair)
  - `apps/api/src/routes/studyPack.routes.ts` (recording real tokens into `ai_usage`)
  - `apps/web/src/components/studyPack/FlashcardsView.tsx` (Grid mode in-place 3D flip, dynamic face labels, "Open in Deck" action button)
  - `apps/web/src/components/studyPack/QuizView.tsx` (legacy set array tolerance)
  - `scripts/measure_real_flashcards.mjs`, `scripts/measure_real_quiz.mjs`, `scripts/measure_real_cheat.mjs` (honest raw capture, refusal guards)
  - `scripts/test_task_p5g.mjs` (server checks G1-G8)
  - `scripts/test_task_p5g_browser.mjs` (browser checks GF1-GF9)
- **Technology used**: TypeScript, React, Tailwind CSS 3D transforms, KaTeX, Node.js, PostgreSQL, Google Gemini API.
- **How to demo in 3 steps**:
  1. Open a study pack and switch to the "Flashcards" tab, then toggle to "Grid" mode (`#btn-mode-grid`).
  2. Click on card 1 to flip it in place to reveal its answer and formula; observe that card 2 remains on its front prompt.
  3. Click "Open in Deck" on card 1 to jump directly into Deck mode focused on card 1.
- **Test IDs**: `test_task_p5g.mjs` (G1-G8), `test_task_p5g_browser.mjs` (GF1-GF9).
- **Known limits**: Max 15 calls per run hard budget; call plan limits chunk calls to 12 max to guarantee 3 reserve calls for recovery.

---

### TASK P6-A: Connected Learning Loop — Mistake Notebook and Quick Recall

- **Feature Name**: Mistake Notebook and Quick Recall (Connected Learning Loop Part 1)
- **What the student sees**:
  1. **Mistake Notebook (`/mistakes` / Screen N1)**: A dedicated central hub collecting every wrong question from quizzes, failed flashcard recalls ("Again"), and manual additions. Shows status filters (All, Open, Revising, Mastered) with live counts, subject filter, and colourful cards cycling through the 6-colour palette (#6DB8FF #A8E08A #FFC66B #B79CFF #FF9DC0 #5FD6C8) with dark text (#1A1A1A). Each mistake card clearly presents the question, the student's wrong answer, the correct answer, detailed explanation, source chip, times wrong counter, and last wrong timestamp. Actions include "Practice now" (instantly loads into Quick Recall), "Mark mastered", and "Delete" with confirmation modal.
  2. **Manual Mistake Addition**: An inline form with validation for question, correct answer, optional student answer, explanation, and subject assignment.
  3. **Quick Recall (`/recall` / Screen 14)**: A high-speed spaced repetition session based on Leitner 5-box intervals (1, 2, 4, 8, 16 days). Supports session lengths of 5, 10, or 20 cards. Features vibrant flip cards with full KaTeX mathematical rendering, instant feedback, keyboard controls (`Space` to flip, `K` for Known, `A` for Again), and an animated circular SVG score ring finish screen celebrating mastery and outlining upcoming review dates.
  4. **Connected Learning Feed on Home Dashboard**: The student dashboard displays dynamic, real-time cards: "Mistakes to fix: N" linking to `/mistakes` and "Quick Recall: N due" linking to `/recall`. Cards are automatically hidden when counts are zero.
- **Why it exists**:
  - Mistakes are the highest-leverage learning opportunity. Automatically capturing errors from quizzes and flashcards into Leitner spaced repetition closes the loop between active testing and long-term memory retention without requiring any student effort to log mistakes.
- **Where the code lives**:
  - `packages/shared/src/constants/leitner.ts` (Leitner 1, 2, 4, 8, 16 day intervals, box progression logic)
  - `apps/api/src/database/migrations/033_p6_mistakes_and_recall.sql` (tables `study_events`, `recall_state`, and additive `mistakes` schema)
  - `apps/api/src/services/studyEvent.service.ts` (`recordStudyEvent` with idempotency)
  - `apps/api/src/routes/mistakes.routes.ts` (`GET /api/mistakes`, `POST /api/mistakes`, `POST /api/mistakes/:id/master`, `DELETE /api/mistakes/:id`)
  - `apps/api/src/routes/recall.routes.ts` (`GET /api/recall/due`, `POST /api/recall/review`, `GET /api/recall/count`)
  - `apps/api/src/routes/studyPack.routes.ts` (hooks linking quiz wrong answers and flashcard "Again" to mistakes and recall queues)
  - `apps/api/src/routes/dashboard.routes.ts` (`mistakes_to_fix` and `recall_due` counts)
  - `apps/web/src/pages/study/MistakeNotebookPage.tsx` (Mistake Notebook page, filters, cycling palette, manual add form, empty/error/loading states)
  - `apps/web/src/pages/study/QuickRecallPage.tsx` (Quick Recall session, Leitner transitions, keyboard flips, SVG finish screen)
  - `apps/web/src/pages/app/HomePage.tsx` (Home dashboard cards `card-mistakes-to-fix` and `card-quick-recall-due`)
  - `scripts/test_task_p6a.mjs` (server integration tests M1-M8)
  - `scripts/test_task_p6a_browser.mjs` (browser integration tests B1-B13)
- **Technology used**: React, TypeScript, Tailwind CSS, Leitner Box Spaced Repetition algorithms, PostgreSQL, Node.js, Express. Zero AI calls used (pure algorithmic spaced repetition).
- **How to demo in 3 steps**:
  1. Take a daily quiz in any study pack and answer a question incorrectly.
  2. Visit `/mistakes` (Mistake Notebook); observe the question automatically present with "Wrong 1x" badge, your wrong answer, and the correct answer.
  3. Click "Practice now" or navigate to `/recall` to review it in Quick Recall; press `Space` to flip and `K` (Known) to advance its Leitner box.
- **Test IDs**: `test_task_p6a.mjs` (M1-M8), `test_task_p6a_browser.mjs` (B1-B13).
- **Known limits**: Spaced repetition is strictly deterministic and requires zero AI token usage; intervals follow 1, 2, 4, 8, and 16 days.

---

### TASK P6-B: Connected Learning Loop — Progress Heatmap, Weekly Report, Profile Completion, and AI Usage in Settings

- **Feature Name**: Progress Heatmap, Weekly Report, Profile Completion, and AI Usage in Settings (Connected Learning Loop Part 2)
- **What the student sees**:
  1. **Full 12-Month Progress Heatmap (`/progress/heatmap` / Screen 17)**: A full 365-day calendar grid of activity cells color-coded into 5 intensity tiers based on study points (1 point per focus minute, 5 per quiz attempt, 3 per recall review, 10 per mastery). Keyboard navigable (arrows to navigate, Enter/Space to select), with an inline details bar showing exact date, study minutes, quiz attempts, and points earned. Home also features a mini-heatmap preview that clicks directly to the full page.
  2. **Weekly Learning Report (`/reports/weekly` / Screen N2)**: A comprehensive Monday-to-Sunday performance debrief. Features an ISO week selector (e.g. 2026-W44), 6 stat cards (Study Minutes, Active Days, Quiz Accuracy, Flashcards Reviewed, Mistakes Added, Mistakes Fixed), week-over-week comparison diffs (+/- percentages), subject study time distribution using the 6-color palette (#6DB8FF #A8E08A #FFC66B #B79CFF #FF9DC0 #5FD6C8), deterministic AI-free personalized study tips, and a 1-click client-side Canvas "Save as image" export button. Generates an idempotent weekly notification on first open.
  3. **Profile Completion Checklist & XP Award (`/settings?tab=profile` / Screen 18)**: A circular SVG completion ring (0-100%) tracking 8 profile milestones (Display Name, Avatar, Grade/Class, Stream, Target Exam, Target Exam Date, Daily Study Goal, First Note Added). When 100% is reached, displays a celebration confetti banner and awards a one-time, idempotent 50 XP bonus. Home dashboard shows a compact completion nudge card until 100% is reached.
  4. **Live AI Usage Dashboard (`/settings?section=ai` / Screen AI-11)**: A transparent usage monitor in Settings displaying the student's daily call allowance (out of 45), global pool quota (out of 480 soft / 500 hard daily calls), rate limiter status (15 calls/min), countdown timer to midnight Pacific reset, 7-day daily call history bar chart, feature breakdown, and an honest explanation of free-tier resource management.
- **Why it exists**:
  - Sustained study requires visible progress, closure, and honesty. The heatmap and weekly report give students proof of their consistency and highlight subjects needing focus; the profile checklist guides onboarding completion; and the live AI usage screen demystifies quota limits so students trust the platform.
- **Where the code lives**:
  - `packages/shared/src/constants/heatmap.ts` (points system, percentile bands, activity calculations)
  - `apps/api/src/database/migrations/034_p6_progress_and_reports.sql` (`weekly_reports` cache, `user_profiles` daily goal and avatar)
  - `apps/api/src/routes/progress.routes.ts` (`GET /api/progress/heatmap` 365-day aggregation)
  - `apps/api/src/routes/reports.routes.ts` (`GET /api/reports/weekly` stats, diffs, palette split, tips, notification)
  - `apps/api/src/routes/profile.routes.ts` (`GET /api/user/profile-completion`, `PUT /api/user/profile`, 50 XP award)
  - `apps/api/src/routes/ai.routes.ts` (`GET /api/ai/usage` 7-day history, countdown, breakdown)
  - `apps/web/src/pages/progress/ProgressHeatmapPage.tsx` (Screen 17 365-day calendar grid, keyboard navigation, inline details)
  - `apps/web/src/pages/reports/WeeklyReportPage.tsx` (Screen N2 weekly report, stat cards, Canvas export)
  - `apps/web/src/components/profile/ProfileCompletionCard.tsx` (Screen 18 SVG ring, 8 items, 50 XP celebration)
  - `apps/web/src/components/settings/AiUsageView.tsx` (Screen AI-11 usage monitor, countdown, 7-day chart)
  - `apps/web/src/pages/settings/SettingsPage.tsx` (integrated Profile tab and AI Usage tab)
  - `apps/web/src/pages/app/HomePage.tsx` (mini-heatmap, target exam countdown banner, profile completion nudge)
  - `scripts/test_task_p6b.mjs` (server verification suite H1-H5)
  - `scripts/test_task_p6b_browser.mjs` (browser verification suite B1-B12)
- **Technology used**: React, TypeScript, Tailwind CSS, HTML5 Canvas API, PostgreSQL window queries & aggregations, Express, Node.js. Zero external AI calls used.
- **How to demo in 3 steps**:
  1. Open `/progress/heatmap` to explore the 365-day grid; use arrow keys to navigate and view daily focus minutes and points.
  2. Visit `/reports/weekly` to view weekly study minutes, quiz accuracy, subject breakdown, and click "Save as image" to download a summary card.
  3. Go to `/settings?tab=profile` to complete your profile to 100% and receive 50 bonus XP, then switch to the "AI settings & usage" tab to inspect real-time quota counters.
- **Test IDs**: `test_task_p6b.mjs` (H1-H5), `test_task_p6b_browser.mjs` (B1-B12).
- **Known limits**: Heatmap spans up to 365 days; weekly reports group Monday through Sunday ISO weeks; AI usage counters reset at midnight Pacific Time.

---

### TASK P7-A: Community Leaderboard & Privacy Controls (Screen 16)

- **Feature Name**: Student Leaderboard & Privacy Settings (Screen 16)
- **What the student sees**:
  1. **Community Leaderboard (`/progress?tab=leaderboard` / Screen 16)**: A healthy, encouragement-focused student board displaying top 20 rankings. Shows period tabs ("This week" Monday-Sunday IST, and "All time"), exam target filter dropdown (All exams, Boards, JEE Main & Adv, NEET, SSC, Banking), and responsive table. Each entry shows rank badge with cycling palette (#6DB8FF #A8E08A #FFC66B #B79CFF #FF9DC0 #5FD6C8), avatar initial, student nickname, trend indicator (up/down/same vs previous day), streak flame counter, and total XP. If the signed-in user is outside top 20 or private, a pinned row at the bottom displays their personal rank and progress ("You are #N of M").
  2. **Opt-in & Zero PII Privacy**: Leaderboard participation is strictly opt-in (default OFF). Students choose a display nickname (3 to 20 chars, alphanumeric + spaces/underscores/hyphens, empty falls back to `Student_####`). Real legal names, phone numbers, and email addresses are never stored in public leaderboard structures or returned by endpoints.
  3. **Privacy Settings (`/settings?section=leaderboard`)**: A dedicated settings section with an opt-in toggle switch, nickname input, clear minor-safety notice, and instant opt-out.
  4. **Home Card (`#card-home-leaderboard`)**: Displays "This week: you are #N" with points earned this week and direct link to the Leaderboard.
  5. **Idempotent Rank-Up Notification**: When a student climbs in rank, generates an in-app encouragement notification at most once per day.
- **Why it exists**:
  - Positive social accountability and healthy encouragement boost motivation and daily study habits without creating high-pressure competition. Minor privacy is paramount: zero PII is ever visible.
- **Where the code lives**:
  - `apps/api/src/database/migrations/035_p7_leaderboard_and_security.sql` (`leaderboard_opt_in`, `leaderboard_name`, `leaderboard_daily_ranks`)
  - `apps/api/src/routes/leaderboard.routes.ts` (`GET /api/leaderboard`, `GET /api/leaderboard/settings`, `PUT /api/leaderboard/settings`)
  - `apps/api/src/routes/dashboard.routes.ts` (`leaderboard_rank`, `weekly_points` for Home card)
  - `apps/web/src/components/leaderboard/LeaderboardView.tsx` (Screen 16 view, top 20 table, pinned row, skeleton, error, empty)
  - `apps/web/src/components/settings/LeaderboardSettingsView.tsx` (Settings section, opt-in switch, nickname validation)
  - `apps/web/src/pages/progress/ProgressPage.tsx` (Leaderboard tab integration)
  - `apps/web/src/pages/app/HomePage.tsx` (`#card-home-leaderboard` link card)
  - `scripts/test_task_p7a.mjs` (server verification suite L1-L8)
  - `scripts/test_task_p7a_browser.mjs` (browser verification suite B1-B12)
- **Technology used**: React, TypeScript, Tailwind CSS, PostgreSQL window functions, Express, Node.js. Zero AI tokens used.
- **How to demo in 3 steps**:
  1. Open `/settings?section=leaderboard` to opt in and pick a study nickname.
  2. Visit `/progress?tab=leaderboard` to view weekly rankings, filter by target exam (e.g. JEE), and inspect your rank badge.
  3. Go to Home (`/app`) to see your weekly rank card, click it to navigate directly back to the leaderboard.
- **Test IDs**: `test_task_p7a.mjs` (L1-L8), `test_task_p7a_browser.mjs` (B1-B12).
- **Known limits**: Ties broken deterministically by points, active days, first point time, and user ID; top 20 public entries returned; opt-in required for public listing.

---

### TASK P7-B: Account Security, Login Activity, 2FA, and Privacy Controls (Screens 19a, 19b, 19c, 19d)

- **Feature Name**: Account Security, Login Activity, 2FA Setup, and Privacy & Data Control (Screens 19a, 19b, 19c, 19d)
- **What the student sees**:
  1. **Login Activity & Device Management (`/settings?section=devices` / Screen 19a)**: Displays all active login sessions with device icon, browser/platform, approximate city location, and last active timestamp in IST. The student's current active device is clearly identified with a green "Current device" badge. Students can revoke individual sessions with a single click or click "Sign out of all other devices" (`#btn-logout-all-other`) with immediate visual feedback.
  2. **Account Security Audit Log (`/settings?section=security` / Screen 19b)**: A plain-English chronological audit trail of all security-relevant account events (logins, password changes, device revocations, 2FA toggles). Shows event icon, plain human description, IP, approximate city, and human-readable IST timestamp.
  3. **Two-Factor Authentication Setup (`/settings?section=2fa` / Screen 19c)**: An accessible 3-step setup modal/flow for standard TOTP (Google Authenticator, Microsoft Authenticator):
     - Step 1: Password confirmation to protect against unauthorized 2FA tampering.
     - Step 2: High-contrast QR code display, manual base32 secret key with one-click copy button, and 8 one-time alphanumeric backup recovery codes (with 1-click "Copy all codes" button).
     - Step 3: Verification of a 6-digit TOTP code to confirm time synchronization before activating 2FA. Once enabled, shows green status badge and allows disabling 2FA requiring password re-entry.
  4. **Privacy, Data Export & Account Deletion (`/settings?section=privacy` / Screen 19d)**: A comprehensive data sovereignty center:
     - Prominent transparency statement emphasizing zero sale or sharing of student data.
     - 1-click instant data archive generation (`#btn-export-data`) packaging notes, study packs, quizzes, mistakes, and learning statistics into a downloadable JSON file (`#btn-download-export`).
     - Safe self-serve account deletion (`#btn-delete-account`) requiring typed "DELETE" confirmation and account password, with strict database cascades and safeguards that isolate test users and permanently protect owner accounts.
- **Why it exists**:
  - Educational platforms must protect student data and privacy with transparency and standard account safeguards. Allowing students to audit active sessions, inspect login history, configure 2FA, download a complete archive of their notes and study data, and manage account lifecycle builds trust and satisfies modern privacy standards.
- **Where the code lives**:
  - `apps/api/src/routes/security.routes.ts` (`GET/DELETE /api/settings/devices`, `GET /api/settings/security-events`, `POST /api/auth/2fa/*`, `POST/GET /api/settings/data-export/*`, `POST /api/settings/account/delete`)
  - `apps/web/src/components/settings/LoginActivityView.tsx` (Screen 19a session list and revocation)
  - `apps/web/src/components/settings/AccountSecurityView.tsx` (Screen 19b audit events log)
  - `apps/web/src/components/settings/TwoFactorSetupView.tsx` (Screen 19c TOTP setup, QR, backup codes, disable)
  - `apps/web/src/components/settings/PrivacyDataView.tsx` (Screen 19d data export and safe account deletion)
  - `apps/web/src/pages/settings/SettingsPage.tsx` (sidebar navigation tabs `#sidebar-devices`, `#sidebar-security`, `#sidebar-2fa`, `#sidebar-privacy`)
  - `apps/web/src/lib/api.ts` (typed client API endpoints for devices, security, twoFactor, and privacy)
  - `scripts/test_task_p7b.mjs` (server verification suite S1-S8)
  - `scripts/test_task_p7b_browser.mjs` (browser verification suite B1-B12)
- **Technology used**: React, TypeScript, Tailwind CSS, otplib TOTP generator & validator, qrcode SVG/DataURL generator, crypto SHA-256 for backup codes, PostgreSQL transactions & audit logging, Express. Zero AI calls used.
- **How to demo in 3 steps**:
  1. Open `/settings?section=devices` to review active login sessions, locate your "Current device", and click "Sign out of all other devices".
  2. Open `/settings?section=2fa` to begin 2FA setup; confirm password, copy backup codes, and verify a 6-digit TOTP code.
  3. Open `/settings?section=privacy` to trigger a data export; download the JSON archive containing all notes and study statistics.
- **Test IDs**: `test_task_p7b.mjs` (S1-S8), `test_task_p7b_browser.mjs` (B1-B12).
- **Known limits**: Session geolocation uses IP city hints; TOTP utilizes standard 30-second RFC 6238 windows (+/- 1 step drift); account deletion requires strict password and confirmation text match.

---

### TASK P7-C Part 1: Exam-Scoped Learning Data (Mistakes, Quick Recall, Weekly Reports) and Exam Change in Settings Only

- **Feature Name**: Exam-Scoped Learning Data and Centralized Exam Target Switching in Settings
- **What the student sees**:
  1. **Exam-Partitioned Learning Queue**: Mistake Notebook and Quick Recall items strictly belong to the student's active exam target (e.g. JEE Main vs NEET). Switching targets creates a clean slate for the new syllabus, while prior notes, mistakes, and spaced repetition items remain saved and instantly reappear if the student returns to their prior exam.
  2. **Read-Only Profile Target Display**: The Profile page displays the active exam target in read-only mode (`Exam: JEE (change in Settings)`), cleanly directing students to Settings to prevent accidental target flips.
  3. **Protected Exam Switching in Settings**: The Settings page "Change exam" panel is the single source of truth for study track changes. Selecting a new exam displays an explicit confirmation dialog: `"Switch to NEET? Your JEE notes, mistakes, and recall queue stay saved under JEE. You'll start a fresh queue for NEET."`.
  4. **Instant Update Without Page Reload**: Confirming an exam change updates active enrollments, refreshes the student's study queue, and updates Home card indicators ("Mistakes to fix: N", "Quick Recall: N due") instantly without requiring a full page refresh.
- **Why it exists**:
  - Different competitive exams (JEE vs NEET vs Boards) have distinct syllabi and problem sets. Mixing physics/chemistry mistakes across exams causes confusion. Partitioning learning items by active exam ensures students focus exclusively on relevant curriculum, while preserving all historical work.
- **Where the code lives**:
  - `apps/api/src/database/migrations/037_p7_exam_scoping.sql` (additive `exam_type` column and `(user_id, exam_type)` indexes on `mistakes`, `recall_state`, `study_events`, `weekly_reports`)
  - `apps/api/src/services/examScope.service.ts` (`getActiveExamForUser`, `getExamScopeSql`)
  - `apps/api/src/routes/mistakes.routes.ts` (exam-scoped list, count, and creation)
  - `apps/api/src/routes/recall.routes.ts` (exam-scoped due items and due count)
  - `apps/api/src/routes/dashboard.routes.ts` (exam-scoped summary counts and enrollment switcher)
  - `apps/api/src/routes/reports.routes.ts` (exam-scoped weekly report caching)
  - `apps/web/src/pages/settings/SettingsPage.tsx` (read-only Profile label, Settings confirmation modal, instant reactive refresh)
  - `apps/web/src/pages/study/MistakeNotebookPage.tsx` (exam-aware empty state "No NEET mistakes yet")
  - `docs/phase7/EXAM-SCOPING.md` (complete schema audit and scoping specification)
  - `scripts/test_task_p7c.mjs` (server checks X1-X8)
  - `scripts/test_task_p7c_browser.mjs` (browser checks Y1-Y5)
- **Technology used**: TypeScript, React, Express, PostgreSQL indexes, SQL CASE backfills, Playwright. Zero AI calls used.
- **How to demo in 3 steps**:
  1. Open `/profile` to observe the read-only exam indicator `Exam: JEE (change in Settings)` and click the link to open Settings.
  2. In Settings, select NEET; observe the confirmation modal explaining data isolation, and confirm the switch.
  3. Navigate to `/revise?tab=mistakes` to see the empty state "No NEET mistakes yet"; switch back to JEE in Settings and observe that all JEE mistakes instantly reappear.
- **Test IDs**: `test_task_p7c.mjs` (X1-X8), `test_task_p7c_browser.mjs` (Y1-Y5).
- **Known limits**: Switching targets isolates mistakes and recall cards by exam; account-level data (streaks, points, sessions) remains unified.

---

### TASK P7-C Part 2: Profile Avatar (Photo, Emoji, Presets), Completion Fix, and Centered Ring Layout

- **Feature Name**: Profile Avatar (Photo, Emoji, Presets), Completion Checklist Fix, and Centered Ring Layout
- **What the student sees**:
  1. **Inline Avatar Picker (`/settings?tab=profile` / Screen 18)**: "Change avatar" button opens an inline studio panel with 3 distinct tabs:
     - **Photo Tab**: Client-side canvas cropping to 256×256 square, strips EXIF metadata, re-encodes to optimized WebP/PNG under 100 KB with instant preview. Clear privacy notice explaining photos are private to the student and never leaked to public boards.
     - **Emoji Tab**: 48 neutral study emojis (books, science, focus, achievement, nature) paired with 6 palette background color swatches (`#6DB8FF #A8E08A #FFC66B #B79CFF #FF9DC0 #5FD6C8`).
     - **Illustrated Tab**: 12 original preset SVG student personas (Wise Owl, Clever Fox, Brave Lion, Zen Panda, Dynamic Tiger, Swift Dolphin, Quantum Atom, Study Rocket, Active Mind, True Compass, Bright Star, Growing Sprout) paired with the 6 palette backgrounds.
  2. **Seamless Propagation & Minor Privacy**: Once chosen, the avatar updates immediately across Profile, Topbar, Sidebar, and Home Greeting without page reloads. In public leaderboards, minor privacy is strictly preserved: photo users display an initial on palette background; photo bytes/URLs are never exposed to other users.
  3. **Completion Checklist Fix**: The Profile Completion checklist item `photo_avatar` starts incomplete (`false`) for new users. Choosing an avatar (photo, emoji, or preset) marks it done and increments the completion meter. Removing an avatar resets the item to incomplete.
  4. **Centered Meter Ring Layout**: The circular percentage ring layout is strictly centered inside the SVG stroke container with ample clearance (`dx >= 19px`, `dy >= 33px`) at both 390px mobile and desktop viewports, guaranteeing zero stroke overlap.
  5. **Data Export & Deletion Lifecycle**: The account data export package includes chosen avatar metadata and base64 photo bytes; self-serve account deletion removes the photo and profile data permanently.
- **Why it exists**:
  - Student identity boosts ownership and motivation. Allowing students to customize their study persona through photos, emojis, or illustrated study animal mascots creates an engaging experience, while strict privacy guarantees ensure minor safety and prevent photo leakage.
- **Where the code lives**:
  - `apps/api/src/database/migrations/038_p7_profile_avatar.sql` (`avatar_type`, `avatar_value`, `avatar_bg` columns and `profile_avatar_photos` table)
  - `apps/api/src/routes/profile.routes.ts` (`GET /api/profile/avatar`, `POST /api/profile/avatar`, `POST /api/profile/avatar/photo`, `DELETE /api/profile/avatar`, rate limiting, magic byte detection)
  - `apps/api/src/routes/leaderboard.routes.ts` (privacy enforcement: photos masked to initial letters)
  - `apps/api/src/routes/security.routes.ts` (avatar export and cascade deletion)
  - `apps/web/src/components/profile/presetAvatars.tsx` (6 palette colors, 48 neutral emojis, 12 original illustrated SVG components)
  - `apps/web/src/components/profile/UserAvatar.tsx` (universal avatar component supporting photo, emoji, preset, or fallback initial)
  - `apps/web/src/components/profile/AvatarPickerPanel.tsx` (Screen 18 inline editor with photo crop, emoji, preset tabs)
  - `apps/web/src/components/profile/ProfileCompletionCard.tsx` (fixed ring radius, centered percentage container, avatar-updated listener)
  - `apps/web/src/pages/settings/SettingsPage.tsx` (Change avatar button, header preview, inline picker toggle)
  - `apps/web/src/components/layout/AppShell.tsx` (sidebar/topbar avatar with live update listener)
  - `apps/web/src/lib/api.ts` (avatar API bindings and multipart form-data handling)
  - `scripts/test_task_p7d.mjs` (server verification suite A1-A6)
  - `scripts/test_task_p7d_browser.mjs` (browser verification suite B1-B7)
- **Technology used**: React, TypeScript, Tailwind CSS, HTML5 Canvas 2D image processing, WebP/PNG encoding, SVG illustrations, Node.js busboy multipart parser, PostgreSQL bytea storage. Zero AI calls used.
- **How to demo in 3 steps**:
  1. Open `/profile` or `/settings?tab=profile` and click "Change avatar".
  2. Select the Emoji or Illustrated tab, pick an icon (e.g. 'Wise Owl') and a palette background (e.g. Sage Green), and click "Set Illustrated Avatar".
  3. Observe the chosen avatar instantly display in the Profile header, Sidebar/Topbar, and Home greeting, and verify the Profile completion ring updates.
- **Test IDs**: `test_task_p7d.mjs` (A1-A6), `test_task_p7d_browser.mjs` (B1-B7).
- **Known limits**: Photo upload size capped at 100 KB (client crops and compresses to 256x256 WebP); max 10 avatar uploads per minute per user.








---

## 25. Public Landing Page (Figma Frame 1)

- **Feature name**: Public Landing Page (Visitor Gateway & Onboarding Portal)
- **What the student sees**: A calm, high-contrast, colourful public landing page at `/` for visitors who are not logged in. It introduces Smaran's connected study loop through honest copy with zero fake testimonials, press logos, or fabricated metrics. Visitors see:
  1. **Sticky Header**: Smaran logo, navigation anchor links (Features, How it works, Syllabus), theme switch (persisting light/dark mode), Log in link, and a bold Sign up button.
  2. **Hero Section**: Headline ("What you studied today, you still remember tonight and next week."), subtitle, Hindi tagline ("आज पढ़ें · रात को दोहराएँ · समय पर याद करें"), primary "Start free" CTA, secondary "See how it works" anchor, and an authentic visual illustration of student notes transforming into a mind map with connected topic nodes.
  3. **Note Transformation Strip**: A drifting chip rail showcasing the 6 note transformations (Mind map, Flowchart, Formula sheet, Cheat sheet, Flashcards, Daily quiz) rendered in Smaran's signature 6-colour palette (#6DB8FF, #A8E08A, #FFC66B, #B79CFF, #FF9DC0, #5FD6C8) with dark `#1A1A1A` text.
  4. **Problems & Solutions**: Five practical cards mapping study struggles directly to live features (`/revise`, `/study`, `/recall`).
  5. **Daily Loop**: Step-by-step 5-stage sequential study loop (Plan, Study, Revise at night, Play a short quiz, Remember) with a realistic "82% Today's loop" functional progress cue.
  6. **Syllabus Explorer**: Editable exam syllabus tiles for JEE, NEET, Board, and Other (SSC, Banking) alongside customisable revision intervals (1, 3, 7, 15, 30 days).
  7. **Trust & Free Plan Details**: Explains source anchoring ("Made only from your own notes"), human-in-the-loop verification ("Review before saving", "This looks wrong"), and transparent free-tier quota (45 daily AI calls for study packs, OCR, and chat resetting every midnight America/Los_Angeles with note verbatim preservation).
  8. **Night Revision Mode**: A low-glare preview on warm plum surfaces for evening study sessions.
  9. **Study Rhythm & Play**: Encouraging previews for habit streaks, recall quizzes, and private friend leaderboards without public counts.
  10. **Closing CTA & Comprehensive Footer**: Direct action to start free, accompanied by a clean footer linking to every active study hub and account setting with zero dead or '#' links.
  - Logged-in students visiting `/` are immediately redirected to `/app` with zero flash of the landing page.
- **Why it exists**: Prospective students and visitors need a clear, distraction-free understanding of what Smaran does, grounded in genuine app capabilities rather than promotional hype or deceptive promises.
- **Where the code lives (files)**:
  - `apps/web/src/pages/landing/LandingPage.tsx` (Complete landing page component, responsive layouts, theme toggle, accessible navigation)
  - `apps/web/src/App.tsx` (Root route mapping at `/`)
  - `scripts/lib/contrast.mjs` (Shared WCAG 2.1 AA contrast audit helper)
  - `scripts/test_task_p8a.mjs` (Server integration test suite)
  - `scripts/test_task_p8a_browser.mjs` (Browser verification suite for checks L1–L12 and screenshots)
- **Technology used**: React, TypeScript, Tailwind CSS, Lucide React icons, WCAG 2.1 AA contrast compliance, CSS media queries (`prefers-reduced-motion`), Playwright, Express, Node.js. Zero Gemini calls used.
- **How to demo it in 3 steps**:
  1. In a private/incognito browser window, navigate to `/`.
  2. Scroll through the page or click navigation anchors (Features, How it works, Syllabus) to observe smooth keyboard-accessible scrolling and toggle between light and dark themes using the theme switch.
  3. Click "Start free" to proceed directly to the signup screen, or log in with an existing account to observe automatic redirect to `/app` without any landing page flash.
- **Test IDs**: `test_task_p8a.mjs` (S1–S6), `test_task_p8a_browser.mjs` (L1–L12).
- **Known limits**: Fully static visitor portal with instant client-side transitions; requires browser session for redirect.

---

## 26. Tablet Responsive Pass & Unified Brand Logo

- **Feature name**: Tablet (768px & 1024px) Responsive Layouts and Unified Brand Logo
- **What the student sees**: A consistent, responsive visual layout across all Smaran screens on tablets (768px portrait and 1024px landscape) in both light and dark themes. Interactive controls, buttons, and form inputs maintain comfortable touch targets ($\ge 44 \times 44\text{px}$) with zero horizontal scroll (`scrollWidth <= innerWidth`). The official Smaran blossom logo and wordmark (2.6 aspect ratio `520x200`, `140x140` blossom symbol) is shared consistently across Landing, Login, Signup, App Topbar, Sidebar, Admin, favicon, and Apple Touch Icon.
- **Why it exists**: Tablets are the primary study device for many students reading textbooks, notes, and diagrams. Ensuring comfortable touch ergonomics, lack of horizontal jitter, and unified brand visuals provides a focused study environment.
- **Where the code lives (files)**:
  - `apps/web/src/components/ui/Logo.tsx` (Shared SVG logo component with auto theme observer)
  - `apps/web/src/components/layout/AppShell.tsx` (88px tablet rail, accessible logout target)
  - `apps/web/src/components/panels/FocusTimerPanel.tsx` (Slideover controls >=44px)
  - `apps/web/src/components/panels/PanelDrawer.tsx` (Close button >=44px)
  - `apps/web/src/components/auth/AuthLayout.tsx` (Centered card and touch-friendly footer links)
  - `scripts/test_task_p8b_a_browser.mjs` (Group A: Landing, Login, Signup, Home)
  - `scripts/test_task_p8b_b_browser.mjs` (Group B: Notes, Study Pack Hub, Chat)
  - `scripts/test_task_p8b_c_browser.mjs` (Group C: Revise, Progress, Leaderboard)
  - `scripts/test_task_p8b_d_browser.mjs` (Group D: Profile, Settings Tabs, Focus Timer, Syllabus)
- **Technology used**: React, TypeScript, Tailwind CSS, Playwright, WCAG 2.5.5 / 2.5.8 touch target compliance. Zero Gemini calls used.
- **How to demo in 3 steps**:
  1. Open browser developer tools and set viewport to 768x1024 (iPad Portrait) or 1024x768 (iPad Landscape).
  2. Navigate through `/`, `/auth/login`, `/app`, `/study`, `/revise`, `/progress`, and `/settings`.
  3. Verify zero horizontal overflow, comfortable $\ge 44 \times 44\text{px}$ touch targets, and the identical logo rendered across all headers and footers.
- **Test IDs**: `test_task_p8b_a_browser.mjs`, `test_task_p8b_b_browser.mjs`, `test_task_p8b_c_browser.mjs`, `test_task_p8b_d_browser.mjs`.
- **Known limits**: Focused on tablet touch ergonomics; native mobile app wrapper is unverified / pending owner decision.

---

## 27. Admin Portal (Screens N3a–N3c: Login, Overview & Users Management)

- **Feature name**: Admin Portal (N3a Admin Login with 2FA, N3b Operational Overview, N3c Users Management & Sidepanel)
- **What the administrator sees**:
  1. **N3a Admin Login**: A dedicated login portal isolated from the student app. Entering email and password transitions to mandatory two-factor authentication (6-digit TOTP or backup code). Rate-limited (5 attempts per 15 min), generic error messages preventing user enumeration, and loading states disabling submit buttons.
  2. **N3b Overview Dashboard**: High-level system vitals showing 5 aggregate summary cards: Total Users, New This Week, Active Now, Total Study Minutes, and Scanned Notes. Supports loading skeletons, network error with retry button, and a dedicated Zero-Users banner when no users are registered.
  3. **N3c Users Management**: A searchable, sortable table of registered students showing name, email, exam, joined date, last login, and account status (Active / Disabled). Clicking a row opens a details sidepanel drawer displaying extended student profile information (phone, city, class, target date, verification status). Includes interactive modals for Disable, Re-enable, and Permanent Deletion with clear safeguards (cannot disable/delete self or other admins). Actions show loading feedback, trigger animated success toasts, and automatically refresh the table.
  4. **N3d Syllabus Manager**: Visible in navigation sidebar routed to a clean placeholder clearly marked "Coming next (not built yet)".
- **Why it exists**: School and platform administrators require secure operational oversight to view user growth, monitor activity, assist students, and enforce security policies (disabling compromised accounts or fulfilling permanent deletion requests) without compromising student privacy.
- **Privacy boundary**: The admin API strictly never returns student notes, AI chat transcripts, uploaded note files, study packs, password hashes, 2FA secret seeds, tokens, or session IDs. Responses contain only account metadata and directory information.
- **Where the code lives (files)**:
  - `apps/api/src/database/migrations/039_admin_role.sql`
  - `apps/api/src/database/migrations/040_admin_audit_log.sql`
  - `apps/api/src/middleware/adminAuth.middleware.ts`
  - `apps/api/src/routes/admin.routes.ts`
  - `apps/api/src/services/userManagement.service.ts`
  - `scripts/create_admin.mjs`
  - `apps/admin/src/context/AdminAuthContext.tsx`
  - `apps/admin/src/lib/api.ts`
  - `apps/admin/src/components/layout/AdminLayout.tsx`
  - `apps/admin/src/components/ui/Logo.tsx`
  - `apps/admin/src/pages/LoginPage.tsx`
  - `apps/admin/src/pages/OverviewPage.tsx`
  - `apps/admin/src/pages/UsersPage.tsx`
  - `apps/admin/src/pages/SyllabusPage.tsx`
- **Technology used**: Node.js, Express, PostgreSQL, Argon2id/bcrypt, TOTP 2FA, React 18, TypeScript, Tailwind CSS, Vite.
- **How to demo in 3 steps**:
  1. Create an admin using `node scripts/create_admin.mjs <email> <password>` and copy the TOTP secret or backup code.
  2. In the browser, navigate to the admin portal (`http://localhost:5255`), enter credentials, enter the 2FA code, and view the Overview dashboard.
  3. Click "Users" in the sidebar, search for a student, open their sidepanel, click "Disable account" to revoke their active sessions, and confirm the disable modal.
- **Test IDs**: `test_task_p9a_server.mjs`, `test_task_p9a_browser_a.mjs`, `test_task_p9a_browser_b.mjs`, `test_task_p9a_browser_c.mjs`, `test_task_p9a_browser.mjs`, `test_cleanup_scope.mjs`.
- **Known limits**: Admin accounts can only be created via the command-line script; public self-signup is forbidden.

---

## 28. Admin Syllabus Manager (Screen N3d)

- **Feature name**: Admin Syllabus Catalog Manager (Screen N3d: Tree Navigation, Node Addition, Title Editing & Verification)
- **What the administrator sees**:
  1. **Tree Hierarchy View**: An interactive syllabus tree showing 9 levels of hierarchy (`exam`, `board_or_stage`, `class_or_level`, `stream`, `subject`, `section`, `chapter`, `subsection`, `subtopic`). Each row displays node name, level, guidance/note, reference source to check, year, and verification status. Rows can be collapsed or expanded with accessible chevron buttons.
  2. **Add Node Modal**: Administrators can add child nodes under any parent node with level hierarchy validation, 2 to 120 character limits, and duplicate sibling rejection.
  3. **Edit Title Modal**: Administrators can rename existing catalog nodes. Duplicate sibling titles are rejected, and stale edits return a 409 Conflict error with a clear warning instead of overwriting.
  4. **Manual Verification Toggle**: A checkbox allowing admins to attest whether a syllabus node has been verified against official exam notifications. Unchecking clears the attestation.
  5. **"To verify" Filter Tab**: A tab displaying only unverified nodes so administrators can quickly find entries needing official confirmation.
  6. **Honesty and Disclaimer Note**: Explicitly informs admins and students that no automated or unverified data has been invented, source columns are references to check, and state boards are independent.
- **Why it exists**: Curriculums evolve across academic years. Administrators need the ability to maintain the syllabus catalog, add missing chapters, update naming, and verify official curriculum sources without altering student progress or breaking existing notes.
- **Where the code lives (files)**:
  - `apps/api/src/database/migrations/041_syllabus_admin.sql`
  - `apps/api/src/routes/admin.routes.ts`
  - `apps/admin/src/pages/SyllabusPage.tsx`
  - `scripts/lib/p9b_seed.mjs`
  - `scripts/test_task_p9b_server.mjs`
  - `scripts/test_task_p9b_browser_a.mjs`
  - `scripts/test_task_p9b_browser_b.mjs`
  - `scripts/check_p9b_static.mjs`
- **Technology used**: Node.js, Express, PostgreSQL, React 18, TypeScript, Tailwind CSS, Playwright. Zero Gemini calls used.
- **How to demo in 3 steps**:
  1. In the admin portal, click "Syllabus" in the navigation sidebar.
  2. Click "Add node", select parent "Physics", choose level "chapter", type "Wave Optics", and submit.
  3. Verify that the new chapter appears in the tree and is immediately visible to enrolled students on their `/api/dashboard/study` view.
- **Test IDs**: `test_task_p9b_server.mjs`, `test_task_p9b_browser_a.mjs`, `test_task_p9b_browser_b.mjs`, `check_p9b_static.mjs`.
- **Visual & Interaction Upgrade (Tasks P9-D, P9-E, P9-F, P9-I & P9-J)**:
  - Responsive layout wrapper prevents horizontal scrolling across viewports (1280px, 1024px, 768px, 390px).
  - Overview stat cards have standardized inner padding (`p-5 sm:p-6`), distinct top accent lines, proper SVG donut verification ring, sign-up momentum metrics with CSS sparklines, and quick action cards with gradient icon tiles.
  - Overview verification ring root cause diagnosed and resolved: SVG donut sized with explicit 160px desktop / 128px mobile wrappers (`w-32 h-32 sm:w-40 sm:h-40`), explicit `width="100%" height="100%" viewBox="0 0 100 100"`, `role="img"`, `strokeWidth="8"`, inner hole diameter 68 viewBox units ($108.8$px desktop, $87$px mobile), guaranteeing >= 12px clearance on all sides around center text; handles 0% (track only, no round cap dot or NaN when `total_users === 0`) and 100% (clean full arc with butt caps). Zero non-standard fractional Tailwind classes.
  - Universal URL query parameter synchronization & navigation: `/users?q=<search>&sort=<sort>&user=<id>` and `/syllabus?q=<search>&filter=<all|to_verify|verified>&node=<id>`. Search typing and filter changes use replace, while opening panels pushes state to history, making browser Back/Forward restore views smoothly. Automatically expands tree ancestors when node is selected from URL.
  - Universal breadcrumbs ("Admin / Overview", "Admin / Users / <student>", "Admin / Syllabus / <hierarchy>") and visible 44px hit-target back buttons (`#btn-back-nav`, `aria-label="Go back"`).
  - Panels, drawers, and modal accessibility: visible "‹ Back to list" and 44px close buttons on Users sidepanel (`#btn-sidepanel-back-to-list`, `#btn-close-sidepanel`), desktop Syllabus detail panel (`#btn-syllabus-back-to-list`, `#btn-close-syllabus-detail`), and mobile inline expansion (`#btn-mobile-detail-back`); Escape closes all panels and modals, returning focus to opening row; all modals feature top-right close X buttons (44px target) and cancel buttons.
  - Title edit student impact notice (`#edit-title-impact-note`) showing live active student count from `GET /api/admin/syllabus/nodes/:id/detail`, clear explanation of student impact ("The new title will show in every student's account. Students who renamed this chapter themselves keep their own name."), live preview (`old → new`), and toast: `"Title updated. Students will see the new name."`. Add Chapter modal features `#add-chapter-impact-note` ("Chapter will be added to every enrolled student of this exam and class.").
  - Syllabus Manager features a sticky search and filter toolbar, 6-track fixed grid alignment, human-readable level badges, left accent bars per level, branch verification progress meters (`Math.floor` capped at 99%), 44px icon-only pencil edit buttons with matching chapter row spacers, top-of-page summary cards, and a slide-out node inspector panel with live active student enrollment counts and recent audit log changes (`GET /api/admin/syllabus/nodes/:id/detail`).
  - Default syllabus tree view overhaul: by default only top levels (`exam`, `board_or_stage`, `class_or_level`) are expanded (~8-15 rows), avoiding DOM overload (~1300 rows down to ~8-15). Ancestors are auto-expanded only when selected via URL (`?node=`), matching search queries, or when a new node is added. Expanded state is persisted per session (`sessionStorage`).
  - New node reveal UX: adding or editing a node scrolls the row into view (smooth / instant under reduced motion), triggers a temporary 2s ring highlight, and shifts focus to the row / edit button.
  - Add-node modal hierarchy & level rules (Task P9-J): `#select-node-level` ("What are you adding?") defaults to `chapter` and exposes all API-valid levels in priority order. `#select-node-parent` dynamically filters candidate parents strictly to valid parent hierarchy levels for the selected level, grouped by ancestor path (`<optgroup label="JEE Main / Class 12">`), eliminating duplicate text and "(Exam)" noise. When level is `exam`, only `"None (Root Node)"` is displayed. For non-exam levels, the placeholder `"Choose a parent"` is disabled and selected by default. Search filter `#input-parent-filter` narrows parent candidates by path. Modal opens with zero premature validation errors; parent validation occurs upon submission, focusing the parent select with `aria-describedby`.
  - Reconciled verification metrics: Summary To-verify card count (`#card-to-verify-number`) matches `#badge-to-verify-count` (19 unverified nodes), with subline detailing chapter and total unverified counts (`"5 chapters · 19 nodes in total"`).
  - Users sidepanel action buttons: `#btn-disable-user` and `#btn-enable-user` render synchronously with `#user-sidepanel` via `effectiveUserDetail` state seeding, eliminating race conditions on slow network fetches.
  - Student chapter title synchronization: when an administrator edits a chapter title, matching `user_nodes` rows with the old catalog title are updated in the same transaction, while student-customized titles are strictly preserved.
  - Users Management page features deterministic avatar circles with initials and palette colors, single-line student info, colored exam pills, green/amber verification pills, compact tabular dates, relative login timestamps, and responsive card layouts on mobile.
  - Login & 2FA screens cleaned of internal design-state labels (`Two-factor Empty`, etc.), and 2FA "Back to login" button cleanly clears pending token. Dedicated 404 Page Not Found with "Go to Overview" button.
- **Known limits**: Syllabus deletions are forbidden by design (no DELETE endpoint exists); editing titles is non-destructive and never modifies student progress or user node IDs. Official syllabus verification is an administrative attestation, not an automated guarantee. Session expiry in the admin app returns to the login screen.
- **Known gaps**:
  - Adding a chapter provisions it only for students actively enrolled in the same exam and class having the matching subject; their completion percentages change; no notice is shown to the admin yet.
  - P9B_ADD_11.1 resolved: diagnosed that Check 10.2 deleted test markers during mid-transaction abort testing, wiping the baseline row from the DB while the in-memory variable remained truthy; Check 11 now verifies DB presence before running duplicate assertion. Duplicate rejection in API confirmed 100% functional.
  - Onboarding of a NEW student does not have a test that it receives admin-added chapters from catalog_chapter. Manual check planned.
  - The admin app cannot create a new exam or course (needs catalog_exam and catalog_offering rows via import scripts or migrations).
  - Tests share the dev database with real accounts; test rows are removed by marker-scoped cleanup.

---

## 29. Launch-1 Readiness & Verification Summary (Cross-Domain Audit)

- **Comprehensive Feature Audit**: Complete status cataloged in [docs/BUILD_STATUS_AUDIT.md](BUILD_STATUS_AUDIT.md).
- **Verified Implementation Score**:
  - **DONE**: 55 features (89.18%)
  - **PARTIAL**: 5 features (8.20%)
  - **DEVIATED**: 1 feature (1.64%) — F-91 intentional privacy isolation
  - **Formula**: `(55 + 0.5 * 5) / 61 * 100 = 94.26%`
- **Launch Hardening Deliverables**:
  - **Part J5**: Syllabus Add-node modal hierarchy, exam sort priority (JEE Main -> NEET -> Boards -> SSC -> Banking), listbox scrolling (`size={8}`), match count badge (`#parent-filter-match-count`), and parent breadcrumb (`#selected-parent-breadcrumb`).
  - **Part L1**: Build status audit with feature-by-feature verification matrix (`docs/BUILD_STATUS_AUDIT.md`).
  - **Part L2**: Production readiness fail-fast startup validator (`apps/api/src/config/startupValidator.ts`), Helmet-equivalent security headers, `trust proxy` configuration, and structured `.env.example`.
  - **Part L3**: Database snapshot manager with 7-file rolling retention (`scripts/backup_db.mjs`), `.gitignore` protection for `backups/`, and comprehensive operations runbook (`docs/OPERATIONS.md`).
  - **Part L4**: Dependency vulnerability audit and modern semantic package locking.
  - **Part L5**: Web bundle code-splitting via `React.lazy` and Rollup `manualChunks`, reducing the initial client download chunk from 2,035 kB down to 27.6 kB.
  - **Part L6**: Master documentation suite: [README.md](../README.md), [docs/ARCHITECTURE.md](ARCHITECTURE.md), [docs/OPERATIONS.md](OPERATIONS.md), [docs/INTEGRATION.md](INTEGRATION.md), and [docs/INTERVIEW-GUIDE.md](INTERVIEW-GUIDE.md).
---

## 30. Student Settings, Notifications Popover, Exam Switch & Security Hardening (Task P11)

- **Feature name**: Student Settings Hub, Notification Popover Clamping, Robust Exam Switch, Security Hardening & Sharp 0.35.5 Engine
- **What the student sees**:
  - **Complete Settings Navigation**: Students can access all 9 settings sections from the left navigation card (Notifications & reminders, Appearance & language, Account & email, Change exam, AI settings & usage, Leaderboard & privacy, Login activity, Account security, and Two-factor authentication).
  - **Account & Email**: Real verified identity display showing primary email address, full name, phone number, academic track, and 1-click password reset dispatch.
  - **Appearance & Language**: Theme selector (Light, Dark, System) that persists preferences in `localStorage` across page reloads and toggles `.dark` / `data-theme` on document root, plus UI language preference selector (English, Hindi, Hinglish).
  - **Notification Popover**: Clicking the bell button in the header anchors the popover directly below the bell button, clamping within the viewport on all devices (desktop, tablet, mobile, and short viewports) with scrollable notification items, 44px touch targets, Escape key dismiss returning focus to the bell button, and backdrop click to dismiss.
  - **Robust Exam Switching**: Dropper / repeater students and multi-class exam students (e.g. JEE Main Class 11 & 12) can seamlessly switch between exam tracks. Cards reflect real active enrollment without erroneous locks; current exam card updates immediately; in-flight requests are protected against double-clicks; failed requests display an in-modal error notice with a Retry button; switching back safely restores previous progress without data loss. Switching exams broadcasts `smaran:exam-changed` so Home and Subjects immediately re-scope to the new curriculum.
  - **Honest Account Security Audit Log**: Displays real login sessions from the `sessions` table (device name, location, and IP) formatted in Indian Standard Time (IST), or an honest empty state ("Nothing to show yet") when no events exist. Placeholder text ("sample history") removed.
  - **Open-Redirect Protection**: All navigation and redirect routes are sanitized via `sanitizeRedirectPath()`, rejecting arbitrary schemes, protocol-relative paths (`//evil.com`), and backslash bypasses (`/\evil.com`).
  - **Native Sharp 0.35.5**: Validated native binary loading and operations (`stats()`, `metadata()`, rotation) for OCR image processing without regressions.
- **Where the code lives (files)**:
  - `apps/web/src/pages/settings/SettingsPage.tsx`
  - `apps/web/src/components/settings/AccountEmailView.tsx`
  - `apps/web/src/components/settings/AppearanceSettingsView.tsx`
  - `apps/web/src/components/settings/AccountSecurityView.tsx`
  - `apps/web/src/components/panels/NotificationsPanel.tsx`
  - `apps/web/src/lib/safeRedirect.ts`
  - `apps/web/src/App.tsx`
  - `apps/api/src/routes/onboarding.routes.ts`
  - `apps/api/src/routes/dashboard.routes.ts`
  - `apps/api/src/routes/security.routes.ts`
  - `scripts/check_redirect_safety.mjs`
  - `scripts/check_sharp_smoke.mjs`
  - `scripts/test_task_p11_browser.mjs`
- **Technology used**: React, TypeScript, Vite, Tailwind CSS, PostgreSQL, Sharp 0.35.5, Playwright test suite.
- **Test IDs**: `check_redirect_safety.mjs` (12/12 pass), `check_sharp_smoke.mjs` (11/11 pass), `test_task_p11_browser.mjs` (T1 to T7).

