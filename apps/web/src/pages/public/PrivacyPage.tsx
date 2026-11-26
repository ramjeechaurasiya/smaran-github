import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Shield, Lock, CheckCircle2, UserCheck, Trash2 } from 'lucide-react';
import { Logo } from '../../components/ui/Logo.js';
import { LEGAL_LAST_UPDATED, CONTACT_EMAIL_PLACEHOLDER, SECURITY_EMAIL_PLACEHOLDER } from '../../lib/legalConstants.js';

export const PrivacyPage: React.FC = () => {
  const contactEmail = import.meta.env.VITE_CONTACT_EMAIL || CONTACT_EMAIL_PLACEHOLDER;
  const securityEmail = import.meta.env.VITE_SECURITY_EMAIL || SECURITY_EMAIL_PLACEHOLDER;

  return (
    <div className="min-h-screen bg-bg-app text-text-main flex flex-col transition-colors duration-200">
      {/* Navigation Header */}
      <header className="w-full border-b border-border bg-surface/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 focus:outline-none min-h-[44px] min-w-[44px]">
            <Logo variant="full" className="h-8 w-auto" dataTestId="privacy-brand-logo" />
          </Link>

          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="text-xs font-semibold text-text-muted hover:text-text-main transition-colors min-h-[44px] px-3 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to home</span>
            </Link>
            <Link
              to="/auth/login"
              className="text-xs font-semibold px-3.5 py-2 rounded-xl bg-primary text-white hover:opacity-90 transition-all min-h-[44px] inline-flex items-center justify-center"
            >
              Log in
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <article className="prose dark:prose-invert max-w-none space-y-8 text-[var(--primitive-ink)] dark:text-gray-100">
          {/* Header section */}
          <div className="border-b border-border pb-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent/15 text-accent text-xs font-semibold mb-3">
              <Shield className="w-3.5 h-3.5" />
              <span>Student Privacy & Data Protection</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight font-sans text-text-main">
              Privacy Policy
            </h1>
            <p className="text-xs text-text-muted mt-2">
              Last updated: {LEGAL_LAST_UPDATED}
            </p>
          </div>

          {/* Plain language overview */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <span>1. Overview & Commitment</span>
            </h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              Smaran (स्मरण) is a calm study companion built for Indian students preparing for competitive and board
              examinations such as JEE Main, JEE Advanced, NEET UG, and CBSE. We believe that your study notes and academic
              progress belong entirely to you. This Privacy Policy describes how we collect, use, and protect your information
              in accordance with Indian laws, including the Digital Personal Data Protection Act, 2023 (DPDP).
            </p>
          </section>

          {/* Section 2: What we collect */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-text-main">2. What We Collect</h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              We collect only the minimum information necessary to provide you with your personal study and revision tools:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-text-muted dark:text-gray-300">
              <li>
                <strong className="text-text-main">Account Metadata:</strong> Your name, email address, salted and hashed
                password (using argon2id), and optional phone number. We also record your chosen exam target and class stage.
              </li>
              <li>
                <strong className="text-text-main">Student Notes & Materials:</strong> Study notes, typed outlines,
                equations, or handwritten note images that you upload to generate study packs and cheat sheets.
              </li>
              <li>
                <strong className="text-text-main">Study Activity & Progress:</strong> Your spaced repetition schedules,
                daily planner records, quick recall ratings, mistake notebook entries, focus timer sessions, study streaks,
                and earned points.
              </li>
              <li>
                <strong className="text-text-main">Security & Telemetry Logs:</strong> Timestamped authentication logs,
                session tokens, and rolling rate-limiting counters. These logs are maintained strictly for security, abuse
                prevention, and system stability.
              </li>
            </ul>
          </section>

          {/* Section 3: AI Processing Notice */}
          <section className="space-y-3 p-5 rounded-2xl bg-surface border border-border">
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <Lock className="w-5 h-5 text-accent" />
              <span>3. How We Process Notes & Our AI Provider</span>
            </h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              When you upload or select notes to generate study packs, summaries, cheat sheets, flashcards, or interactive
              chat explanations, your relevant note text or images are sent securely to our configured artificial intelligence
              provider: <strong className="text-text-main">Google Gemini</strong> (via the Google AI / Gemini API).
            </p>
            <div className="space-y-2 pt-2 border-t border-border/60">
              <div className="flex items-start gap-2 text-sm text-text-muted dark:text-gray-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>
                  <strong>We do not train models on your notes:</strong> Smaran does not use your private notes, study materials,
                  or personal questions to train or fine-tune any foundational AI models.
                </span>
              </div>
              <div className="flex items-start gap-2 text-sm text-text-muted dark:text-gray-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>
                  <strong>Provider API Terms:</strong> Under Google Gemini API developer and enterprise terms, data submitted
                  through standard API requests is not used to train Google models. For complete details, see Google's official API
                  terms and AI data governance documentation.
                </span>
              </div>
              <div className="flex items-start gap-2 text-sm text-text-muted dark:text-gray-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <span>
                  <strong>Check key facts with your textbook:</strong> AI-generated explanations and quizzes are automated study
                  aids. Because language models can occasionally make mistakes, you should always verify critical formulas,
                  definitions, and numerical constants against your prescribed standard textbook.
                </span>
              </div>
            </div>
          </section>

          {/* Section 4: Minors & Student Data Protection */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-primary" />
              <span>4. Minors & Student Data Protection (DPDP Act, 2023)</span>
            </h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              Many students using Smaran are minors under the age of 18. In accordance with the Digital Personal Data
              Protection Act (DPDP), verifiable parental or guardian consent is required during registration for students under 18.
            </p>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              <strong className="text-text-main">Strict Leaderboard & Public Privacy Boundary:</strong> When participating in
              optional social features such as friend leaderboards, only your student nickname (or chosen display name), avatar,
              study streak, and points are shown. Your email address, phone number, full real name, uploaded notes, and personal
              mistake notebook are <span className="underline">never</span> displayed on public or friend leaderboards, and are
              never sold or shared with third parties.
            </p>
          </section>

          {/* Section 5: Data Rights, Export & Deletion */}
          <section className="space-y-3 p-5 rounded-2xl bg-surface border border-border">
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-[#B42318] dark:text-[#FFB7C5]" />
              <span>5. Your Data Rights: Download & Account Deletion</span>
            </h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              You own your academic records and have complete control over your data at any time:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-text-muted dark:text-gray-300">
              <li>
                <strong className="text-text-main">Download your data:</strong> You can download a complete, machine-readable
                JSON export of your profile, notes, and study history directly from{' '}
                <Link
                  to="/settings/security/privacy"
                  className="font-semibold text-primary underline hover:opacity-80"
                >
                  Settings &gt; Privacy and data
                </Link>.
              </li>
              <li>
                <strong className="text-text-main">Permanently delete your account:</strong> You may permanently delete your
                account at any time by visiting{' '}
                <Link
                  to="/settings/security/privacy"
                  className="font-semibold text-primary underline hover:opacity-80"
                >
                  Settings &gt; Privacy and data
                </Link>. Permanent account deletion immediately and irreversibly purges your personal profile, uploaded notes,
                study packs, revision progress, and activity history from our systems.
              </li>
            </ul>
          </section>

          {/* Section 6: Security & Storage */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-text-main">6. Security & Encryption Standards</h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              We apply industry-standard security safeguards to protect student data against unauthorized access:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-text-muted dark:text-gray-300">
              <li>All traffic is encrypted in transit using TLS 1.3 / 1.2 with strict transport security.</li>
              <li>Databases and backups are encrypted at rest using AES-256.</li>
              <li>Student passwords are protected using the memory-hard argon2id hashing algorithm and are never stored in plaintext.</li>
              <li>Session tokens and one-time verification codes are cryptographically random and expire automatically.</li>
            </ul>
          </section>

          {/* Section 7: Contact & Grievance */}
          <section className="space-y-3 border-t border-border pt-6">
            <h2 className="text-xl font-bold text-text-main">7. Contact & Data Protection Grievances</h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              If you or your parent/guardian have any questions, concerns, or requests regarding this Privacy Policy or
              your data protection rights, please contact our Grievance Officer:
            </p>
            <div className="p-4 rounded-xl bg-surface border border-border text-xs space-y-1.5 font-sans">
              <div>
                <strong className="text-text-main">Privacy Inquiries:</strong>{' '}
                <a href={`mailto:${contactEmail}`} className="text-primary hover:underline">
                  {contactEmail}
                </a>
              </div>
              <div>
                <strong className="text-text-main">Security Vulnerability Disclosures:</strong>{' '}
                <a href={`mailto:${securityEmail}`} className="text-primary hover:underline">
                  {securityEmail}
                </a>
              </div>
            </div>
          </section>
        </article>
      </main>

      {/* Footer */}
      <footer className="w-full border-t border-border py-8 bg-surface text-xs text-text-muted">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div>© Smaran. All rights reserved.</div>
          <div className="flex items-center gap-4">
            <Link to="/terms" className="hover:text-text-main transition-colors min-h-[44px] inline-flex items-center">
              Terms of Service
            </Link>
            <span>·</span>
            <Link to="/privacy" className="hover:text-text-main transition-colors min-h-[44px] inline-flex items-center">
              Privacy Policy
            </Link>
            <span>·</span>
            <a href={`mailto:${securityEmail}`} className="hover:text-text-main transition-colors min-h-[44px] inline-flex items-center">
              Report a security issue
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
