import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, AlertTriangle, ShieldCheck, Scale } from 'lucide-react';
import { Logo } from '../../components/ui/Logo.js';
import { LEGAL_LAST_UPDATED, CONTACT_EMAIL_PLACEHOLDER, SECURITY_EMAIL_PLACEHOLDER } from '../../lib/legalConstants.js';

export const TermsPage: React.FC = () => {
  const contactEmail = import.meta.env.VITE_CONTACT_EMAIL || CONTACT_EMAIL_PLACEHOLDER;
  const securityEmail = import.meta.env.VITE_SECURITY_EMAIL || SECURITY_EMAIL_PLACEHOLDER;

  return (
    <div className="min-h-screen bg-bg-app text-text-main flex flex-col transition-colors duration-200">
      {/* Navigation Header */}
      <header className="w-full border-b border-border bg-surface/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 focus:outline-none min-h-[44px] min-w-[44px]">
            <Logo variant="full" className="h-8 w-auto" dataTestId="terms-brand-logo" />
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
              <Scale className="w-3.5 h-3.5" />
              <span>Terms of Service</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight font-sans text-text-main">
              Terms of Service
            </h1>
            <p className="text-xs text-text-muted mt-2">
              Last updated: {LEGAL_LAST_UPDATED}
            </p>
          </div>

          {/* Section 1: Agreement to Terms */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-text-main">1. Agreement to Terms</h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              Welcome to Smaran (स्मरण). These Terms of Service ("Terms") constitute a legally binding agreement between you
              and Smaran regarding your use of the Smaran study companion application, website, and associated services.
              By creating an account, accessing, or using the platform, you acknowledge that you have read, understood, and
              agree to be bound by these Terms and our Privacy Policy. If you are under 18 years of age, you confirm that your
              parent or legal guardian has reviewed and consented to these Terms on your behalf.
            </p>
          </section>

          {/* Section 2: Acceptable Use */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-text-main">2. Acceptable Use Policy</h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              Smaran is provided strictly for personal, non-commercial educational revision and study preparation. You agree
              not to:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-text-muted dark:text-gray-300">
              <li>Use automated tools, bots, or scrapers to extract content or overload system infrastructure.</li>
              <li>Attempt to reverse-engineer, decompile, or tamper with security controls or daily quota limiters.</li>
              <li>Upload material that infringes third-party intellectual property rights, copyrights, or privacy rights.</li>
              <li>Upload malicious code, harmful scripts, or unlawful content.</li>
              <li>Impersonate any other student or attempt unauthorized access to another user's account or private notes.</li>
            </ul>
          </section>

          {/* Section 3: Student-Owned Content */}
          <section className="space-y-3 p-5 rounded-2xl bg-surface border border-border">
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>3. Student-Owned Content</span>
            </h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              <strong className="text-text-main">You own your study notes:</strong> You retain complete ownership, copyright,
              and all intellectual property rights to the notes, summaries, diagrams, and study materials that you upload or
              create within Smaran.
            </p>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              By submitting notes to the platform, you grant Smaran only the limited, non-exclusive license necessary to store,
              format, process, and display your notes to you, and to transmit relevant excerpts to the configured AI provider
              (Google Gemini) when you specifically request study pack or explanation generation.
            </p>
          </section>

          {/* Section 4: AI Study Assistance & Textbook Verification */}
          <section className="space-y-3 p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <span>4. AI Study Assistance & Textbook Verification</span>
            </h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              Smaran employs generative artificial intelligence algorithms to help synthesize summaries, construct recall
              questions, and explain concepts. You acknowledge and agree that:
            </p>
            <ul className="list-disc pl-5 space-y-2 text-sm text-text-muted dark:text-gray-300">
              <li>
                <strong className="text-text-main">AI answers can occasionally be inaccurate:</strong> Generative models
                may generate subtle errors in scientific formulas, numerical calculations, or factual details.
              </li>
              <li>
                <strong className="text-text-main">Verify with your textbook:</strong> Smaran is designed as a study aid
                to complement, never replace, your official textbooks. You must cross-check important formulas, derivations,
                definitions, and numerical constants against your prescribed NCERT or state board textbooks.
              </li>
              <li>
                Smaran's AI generation pipelines include "Check this in your book" notices to emphasize diligent fact-checking.
              </li>
            </ul>
          </section>

          {/* Section 5: No Guarantee of Exam Results */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-text-main flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-primary" />
              <span>5. No Guarantee of Exam Results</span>
            </h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              While Smaran is designed using proven cognitive principles such as spaced repetition, active recall, and daily
              habit tracking, Smaran makes <strong className="text-text-main">no warranty, representation, or guarantee</strong>{' '}
              regarding examination outcomes, competitive ranks, test scores, or admission to any university, college, or
              institution. Academic performance depends entirely upon individual student dedication, practice, and personal
              effort.
            </p>
          </section>

          {/* Section 6: Account Termination */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-text-main">6. Account Termination & Deletion</h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              You are free to stop using Smaran and delete your account at any time by visiting{' '}
              <Link to="/settings/security/privacy" className="font-semibold text-primary underline hover:opacity-80">
                Settings &gt; Privacy and data
              </Link>.
            </p>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              Smaran reserves the right to suspend or terminate access for any account that violates these Terms, attempts
              denial-of-service or security intrusions, or engages in fraudulent activity.
            </p>
          </section>

          {/* Section 7: Changes to Terms */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-text-main">7. Changes to Terms</h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              We may update these Terms from time to time to accommodate new features or statutory requirements. When changes
              are published, the "Last updated" date at the top of this document will be updated. Continued use of Smaran after
              updates constitutes your acceptance of the revised Terms.
            </p>
          </section>

          {/* Section 8: Contact */}
          <section className="space-y-3 border-t border-border pt-6">
            <h2 className="text-xl font-bold text-text-main">8. Contact Us</h2>
            <p className="text-sm leading-relaxed text-text-muted dark:text-gray-300">
              For questions concerning these Terms of Service, please reach out to:
            </p>
            <div className="p-4 rounded-xl bg-surface border border-border text-xs space-y-1 font-sans">
              <div>
                <strong className="text-text-main">General Contact:</strong>{' '}
                <a href={`mailto:${contactEmail}`} className="text-primary hover:underline">
                  {contactEmail}
                </a>
              </div>
              <div>
                <strong className="text-text-main">Security Inquiries:</strong>{' '}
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
