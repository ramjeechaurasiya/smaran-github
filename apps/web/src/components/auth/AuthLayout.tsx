import React from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../ui/Logo.js';
import studyIllustration from '../../assets/study_illustration.svg';

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle: string;
  isSplit?: boolean;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  children,
  title,
  subtitle,
  isSplit = false,
}) => {
  if (isSplit) {
    return (
      <div className="min-h-screen bg-bg-app text-text-main flex flex-col lg:flex-row transition-colors duration-200">
        {/* Left Side: Form content */}
        <div className="flex-1 flex flex-col justify-between p-6 sm:p-10 lg:p-12 xl:p-16 max-w-2xl mx-auto lg:mx-0 w-full">
          {/* Header */}
          <header className="w-full flex items-center justify-between pb-8">
            <Link to="/" className="flex items-center gap-2.5 focus:outline-none group min-h-[44px] min-w-[44px]">
              <Logo variant="full" className="h-9 w-auto" dataTestId="brand-logo" />
            </Link>
          </header>

          {/* Form Area */}
          <main className="w-full my-auto py-4">
            <div className="mb-6">
              <h1 className="text-2xl sm:text-3xl font-bold text-text-main tracking-tight font-sans">
                {title}
              </h1>
              <p className="text-sm text-text-muted mt-2 leading-relaxed">
                {subtitle}
              </p>
            </div>
            {children}
          </main>

          {/* Footer */}
          <footer className="w-full pt-8 text-xs text-text-muted">
            <div className="flex items-center gap-2">
              <Link to="/privacy" className="hover:text-text-main transition-colors min-h-[44px] min-w-[44px] px-2 inline-flex items-center justify-center">Privacy</Link>
              <span>·</span>
              <Link to="/terms" className="hover:text-text-main transition-colors min-h-[44px] min-w-[44px] px-2 inline-flex items-center justify-center">Terms</Link>
              <span>·</span>
              <a
                href={`mailto:${import.meta.env.VITE_SECURITY_EMAIL || 'security@smaran.app'}`}
                className="hover:text-text-main transition-colors min-h-[44px] px-2 inline-flex items-center"
              >
                Report a security issue
              </a>
            </div>
          </footer>
        </div>

        {/* Right Side: Dark Decorative Panel (Desktop Only >= 1024px) */}
        <div className="hidden lg:flex flex-1 bg-[#241B1D] items-center justify-center p-8 relative overflow-hidden border-l border-border">
          <div className="w-full h-full max-w-[620px] max-h-[900px] flex items-center justify-center">
            <img
              src={studyIllustration}
              alt="Smaran Study Space"
              className="w-full h-full object-contain drop-shadow-2xl"
            />
          </div>
        </div>
      </div>
    );
  }

  // Centered Card Layout for Screens 3, 4, 4b, 5a, 5b
  return (
    <div className="min-h-screen bg-bg-app text-text-main flex flex-col justify-between p-4 sm:p-6 transition-colors duration-200">
      {/* Top Bar with Logo */}
      <header className="w-full max-w-5xl mx-auto flex items-center justify-between py-4">
        <Link to="/" className="flex items-center gap-2.5 focus:outline-none group min-h-[44px] min-w-[44px]">
          <Logo variant="full" className="h-9 w-auto" dataTestId="brand-logo" />
        </Link>
      </header>

      {/* Centered Auth Card */}
      <main className="w-full max-w-[480px] mx-auto my-auto py-6">
        <div className="bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-sm transition-all duration-200">
          <div className="mb-6 text-center sm:text-left">
            <h1 className="text-2xl sm:text-[26px] font-bold text-text-main tracking-tight font-sans">
              {title}
            </h1>
            <p className="text-sm text-text-muted mt-1.5 leading-relaxed">
              {subtitle}
            </p>
          </div>

          {children}
        </div>
      </main>

      {/* Footer matching Figma Screen 2-5 */}
      <footer className="w-full max-w-5xl mx-auto py-6 text-center text-xs text-text-muted">
        <div className="flex items-center justify-center gap-4 text-xs text-text-muted">
          <Link to="/privacy" className="hover:text-text-main transition-colors min-h-[44px] min-w-[44px] px-2.5 inline-flex items-center justify-center">Privacy</Link>
          <span>·</span>
          <Link to="/terms" className="hover:text-text-main transition-colors min-h-[44px] min-w-[44px] px-2.5 inline-flex items-center justify-center">Terms</Link>
          <span>·</span>
          <a
            href={`mailto:${import.meta.env.VITE_SECURITY_EMAIL || 'security@smaran.app'}`}
            className="hover:text-text-main transition-colors min-h-[44px] px-2.5 inline-flex items-center"
          >
            Report a security issue
          </a>
        </div>
      </footer>
    </div>
  );
};
