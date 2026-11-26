import React, { useState, useEffect, useCallback } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  Sun,
  Moon,
  ArrowUpRight,
  Check,
  CalendarClock,
  BookOpen,
  Lightbulb,
  CircleHelp,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  Flame,
  Award,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { Logo } from '../../components/ui/Logo.js';

// The 6-colour palette from Standing Rules and Figma:
// #6DB8FF (Blue), #A8E08A (Green), #FFC66B (Yellow), #B79CFF (Purple), #FF9DC0 (Pink), #5FD6C8 (Teal)

export const LandingPage: React.FC = () => {
  const [authStatus, setAuthStatus] = useState<'checking' | 'logged_in' | 'logged_out'>('checking');
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = localStorage.getItem('smaran_theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  // Check auth state without landing page flash
  useEffect(() => {
    let isMounted = true;
    api.auth
      .getMe()
      .then((res) => {
        if (!isMounted) return;
        if (res && res.user) {
          setAuthStatus('logged_in');
        } else {
          setAuthStatus('logged_out');
        }
      })
      .catch(() => {
        if (isMounted) setAuthStatus('logged_out');
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Title and meta description per A3
  useEffect(() => {
    document.title = 'Smaran — Learn, Remember, Grow';
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'description');
      document.head.appendChild(meta);
    }
    meta.setAttribute(
      'content',
      'Turn your own notes into a calm daily loop for understanding, revision, and recall with Smaran.'
    );
  }, []);

  // Sync theme
  const toggleTheme = useCallback(() => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    const themeStr = nextDark ? 'dark' : 'light';
    localStorage.setItem('smaran_theme', themeStr);
    if (nextDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
    }
  }, [isDark]);

  // Section anchor scroll with keyboard focus moved properly per A3/A4
  const scrollToSection = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (el) {
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      el.focus({ preventScroll: true });
      window.history.pushState(null, '', `#${id}`);
    }
  };

  if (authStatus === 'checking') {
    // Neutral skeleton: no broken buttons, no landing flash
    return (
      <div
        data-testid="landing-skeleton"
        className="min-h-screen bg-[#FFF8FA] dark:bg-[#1A1315] flex flex-col items-center justify-center p-6 text-center"
      >
        <div className="w-12 h-12 rounded-full border-4 border-[#EADEDE] dark:border-[#4A383C] border-t-[#241B1D] dark:border-t-[#FFB7C5] animate-spin mb-4" />
        <p className="text-sm font-medium text-[#574145] dark:text-[#D9CED0]">Loading Smaran...</p>
      </div>
    );
  }

  if (authStatus === 'logged_in') {
    return <Navigate to="/app" replace />;
  }

  return (
    <div
      id="top"
      tabIndex={-1}
      className="min-h-screen bg-[#FFF8FA] dark:bg-[#1A1315] text-[#241B1D] dark:text-[#F4E9EA] font-sans antialiased selection:bg-[#FFB7C5] selection:text-[#241B1D] overflow-x-hidden focus:outline-none"
    >
      {/* Skip to Content accessible link */}
      <a
        href="#main-content"
        onClick={(e) => scrollToSection(e, 'main-content')}
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#241B1D] focus:text-white dark:focus:bg-[#FFB7C5] dark:focus:text-[#1A1A1A] focus:rounded-md focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#6DB8FF] min-h-[44px] min-w-[44px] inline-flex items-center justify-center font-bold"
      >
        Skip to content
      </a>

      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#241B1D]/95 backdrop-blur-md border-b border-[#EADEDE] dark:border-[#4A383C] transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
          {/* Logo */}
          <a
            href="#top"
            onClick={(e) => scrollToSection(e, 'top')}
            aria-label="Smaran home"
            className="flex items-center min-h-[44px] min-w-[44px] rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
          >
            <Logo variant="full" className="h-9 w-auto" dataTestId="brand-logo" />
          </a>

          {/* Primary Navigation */}
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6">
            <a
              href="#features"
              onClick={(e) => scrollToSection(e, 'features')}
              className="text-base font-semibold text-[#241B1D] dark:text-[#F4E9EA] hover:text-[#B42318] dark:hover:text-[#FFB7C5] min-h-[44px] min-w-[44px] inline-flex items-center px-3 py-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5] transition-colors"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => scrollToSection(e, 'how-it-works')}
              className="text-base font-semibold text-[#241B1D] dark:text-[#F4E9EA] hover:text-[#B42318] dark:hover:text-[#FFB7C5] min-h-[44px] min-w-[44px] inline-flex items-center px-3 py-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5] transition-colors"
            >
              How it works
            </a>
            <a
              href="#syllabus"
              onClick={(e) => scrollToSection(e, 'syllabus')}
              className="text-base font-semibold text-[#241B1D] dark:text-[#F4E9EA] hover:text-[#B42318] dark:hover:text-[#FFB7C5] min-h-[44px] min-w-[44px] inline-flex items-center px-3 py-2 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5] transition-colors"
            >
              Syllabus
            </a>
          </nav>

          {/* Actions: Theme switch, Login, Signup */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              id="theme-switch-btn"
              data-testid="theme-toggle"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="min-h-[44px] min-w-[44px] p-2.5 rounded-lg border border-[#EADEDE] dark:border-[#4A383C] bg-white dark:bg-[#2E2325] text-[#241B1D] dark:text-[#F4E9EA] hover:bg-[#FFF8FA] dark:hover:bg-[#3F3234] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5] inline-flex items-center justify-center transition-colors"
            >
              {isDark ? <Sun className="w-5 h-5 text-[#FFC66B]" /> : <Moon className="w-5 h-5 text-[#241B1D]" />}
            </button>

            <Link
              to="/auth/login"
              id="header-login-btn"
              data-testid="header-login"
              className="text-base font-semibold text-[#241B1D] dark:text-[#F4E9EA] hover:text-[#B42318] dark:hover:text-[#FFB7C5] min-h-[44px] min-w-[44px] px-3 sm:px-4 py-2 inline-flex items-center justify-center rounded-lg border border-transparent hover:border-[#EADEDE] dark:hover:border-[#4A383C] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
            >
              Login
            </Link>

            <Link
              to="/auth/signup"
              id="header-signup-btn"
              data-testid="header-signup"
              className="text-base font-bold bg-[#241B1D] dark:bg-[#FFB7C5] text-white dark:text-[#1A1A1A] hover:bg-[#3F3234] dark:hover:bg-[#FF9DC0] min-h-[44px] min-w-[44px] px-4 sm:px-6 py-2.5 inline-flex items-center justify-center rounded-lg shadow-sm hover:shadow transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
            >
              Sign up
            </Link>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        {/* HERO SECTION */}
        <section
          id="hero"
          aria-labelledby="hero-title"
          className="relative pt-12 pb-16 md:pt-20 md:pb-24 border-b border-[#EADEDE] dark:border-[#4A383C]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/* Left Column: Hero Copy */}
              <div className="lg:col-span-7 flex flex-col gap-6 text-left">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EADEDE] dark:bg-[#3F3234] text-[#241B1D] dark:text-[#F4E9EA] text-sm font-semibold w-fit border border-[#D9CED0] dark:border-[#4A383C]">
                  <Sparkles className="w-4 h-4 text-[#8A4F0B] dark:text-[#FFC66B]" />
                  <span>Honest student learning loop</span>
                </div>

                <h1
                  id="hero-title"
                  className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#FFFFFF] leading-[1.15]"
                >
                  What you studied today, you still remember tonight and next week.
                </h1>

                <p className="text-lg sm:text-xl text-[#574145] dark:text-[#D9CED0] max-w-2xl leading-relaxed">
                  Turn your own notes into a calm daily loop for understanding, revision, and recall.
                </p>

                <p className="text-base sm:text-lg font-medium text-[#241B1D] dark:text-[#F4E9EA] italic">
                  आज पढ़ें · रात को दोहराएँ · समय पर याद करें
                </p>

                {/* Hero CTAs */}
                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <Link
                    to="/auth/signup"
                    id="hero-primary-cta"
                    data-testid="hero-signup"
                    className="text-lg font-bold bg-[#241B1D] dark:bg-[#FFB7C5] text-white dark:text-[#1A1A1A] hover:bg-[#3F3234] dark:hover:bg-[#FF9DC0] min-h-[44px] min-w-[44px] px-8 py-3.5 inline-flex items-center justify-center rounded-xl shadow-md hover:shadow-lg transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Start free
                  </Link>

                  <a
                    href="#how-it-works"
                    id="hero-secondary-cta"
                    data-testid="hero-how-it-works"
                    onClick={(e) => scrollToSection(e, 'how-it-works')}
                    className="text-lg font-semibold text-[#1A1A1A] dark:text-[#FFFFFF] bg-white dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C] hover:bg-[#FFF8FA] dark:hover:bg-[#3F3234] min-h-[44px] min-w-[44px] px-6 py-3.5 inline-flex items-center justify-center rounded-xl transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    See how it works
                    <ArrowUpRight className="w-5 h-5 ml-1.5 text-[#574145] dark:text-[#D9CED0]" />
                  </a>
                </div>
              </div>

              {/* Right Column: Hero Visual Illustration (Matching Figma #3:35060) */}
              <div className="lg:col-span-5 flex justify-center">
                <div className="relative w-full max-w-md p-6 bg-white dark:bg-[#241B1D] rounded-3xl border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-xl">
                  {/* Visual notebook transforming to mind map nodes */}
                  <div className="flex items-center justify-between pb-4 border-b border-[#EADEDE] dark:border-[#4A383C]">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full bg-[#FF9DC0]" />
                      <div className="w-3 h-3 rounded-full bg-[#FFC66B]" />
                      <div className="w-3 h-3 rounded-full bg-[#A8E08A]" />
                    </div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#574145] dark:text-[#D9CED0]">
                      From your notes
                    </span>
                  </div>

                  <div className="py-6 flex flex-col gap-4">
                    {/* Central Idea Node */}
                    <div className="p-4 rounded-xl bg-[#241B1D] text-white dark:bg-[#FFB7C5] dark:text-[#1A1A1A] font-bold text-center flex items-center justify-center gap-2 shadow-sm">
                      <Sparkles className="w-5 h-5 text-[#FFC66B] dark:text-[#241B1D]" />
                      <span>Thermodynamics</span>
                    </div>

                    {/* Branch Nodes */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-[#6DB8FF] text-[#1A1A1A] font-bold text-sm text-center shadow-sm">
                        Heat transfer
                      </div>
                      <div className="p-3 rounded-xl bg-[#A8E08A] text-[#1A1A1A] font-bold text-sm text-center shadow-sm">
                        First law
                      </div>
                      <div className="p-3 rounded-xl bg-[#FFC66B] text-[#1A1A1A] font-bold text-sm text-center shadow-sm">
                        Work done: W = PΔV
                      </div>
                      <div className="p-3 rounded-xl bg-[#B79CFF] text-[#1A1A1A] font-bold text-sm text-center shadow-sm">
                        Carnot cycle
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] flex items-center justify-between text-xs text-[#574145] dark:text-[#D9CED0]">
                    <span className="flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-[#A8CDAA]" /> Verbatim note preservation
                    </span>
                    <span className="font-semibold">Review before saving</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Turn your notes into: Transformation strip with the 6 cycling colours */}
            <div className="mt-12 pt-8 border-t border-[#EADEDE] dark:border-[#4A383C]">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <span className="text-sm sm:text-base font-bold text-[#1A1A1A] dark:text-[#FFFFFF] whitespace-nowrap">
                  Turn your notes into:
                </span>

                {/* Drifting horizontal loop container with motion-reduce safety */}
                <div
                  id="drifting-chips-band"
                  data-testid="drifting-chips-band"
                  className="flex flex-wrap items-center gap-2.5 overflow-x-auto w-full py-1 animate-chip-drift motion-reduce:animate-none motion-reduce:transition-none"
                >
                  <span
                    id="chip-mindmap"
                    data-testid="chip-mindmap"
                    className="px-3.5 py-1.5 rounded-lg text-sm font-bold shadow-sm"
                    style={{ backgroundColor: '#6DB8FF', color: '#1A1A1A' }}
                  >
                    Mind map
                  </span>
                  <span
                    id="chip-flowchart"
                    data-testid="chip-flowchart"
                    className="px-3.5 py-1.5 rounded-lg text-sm font-bold shadow-sm"
                    style={{ backgroundColor: '#A8E08A', color: '#1A1A1A' }}
                  >
                    Flowchart
                  </span>
                  <span
                    id="chip-formulasheet"
                    data-testid="chip-formulasheet"
                    className="px-3.5 py-1.5 rounded-lg text-sm font-bold shadow-sm"
                    style={{ backgroundColor: '#FFC66B', color: '#1A1A1A' }}
                  >
                    Formula sheet
                  </span>
                  <span
                    id="chip-cheatsheet"
                    data-testid="chip-cheatsheet"
                    className="px-3.5 py-1.5 rounded-lg text-sm font-bold shadow-sm"
                    style={{ backgroundColor: '#B79CFF', color: '#1A1A1A' }}
                  >
                    Cheat sheet
                  </span>
                  <span
                    id="chip-flashcards"
                    data-testid="chip-flashcards"
                    className="px-3.5 py-1.5 rounded-lg text-sm font-bold shadow-sm"
                    style={{ backgroundColor: '#FF9DC0', color: '#1A1A1A' }}
                  >
                    Flashcards
                  </span>
                  <span
                    id="chip-quiz"
                    data-testid="chip-quiz"
                    className="px-3.5 py-1.5 rounded-lg text-sm font-bold shadow-sm"
                    style={{ backgroundColor: '#5FD6C8', color: '#1A1A1A' }}
                  >
                    Daily quiz
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 1: PROBLEMS & SMARAN SOLUTIONS */}
        <section
          id="features"
          tabIndex={-1}
          aria-labelledby="features-title"
          className="py-16 md:py-24 border-b border-[#EADEDE] dark:border-[#4A383C] focus:outline-none"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl text-left mb-12">
              <h2
                id="features-title"
                className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#FFFFFF] mb-3"
              >
                Studying is hard enough. Remembering should feel lighter.
              </h2>
              <p className="text-lg text-[#574145] dark:text-[#D9CED0]">
                Smaran connects the moment something goes wrong with one practical next step.
              </p>
            </div>

            {/* 5 Problem & Solution Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {/* Card 1 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-bold"
                      style={{ backgroundColor: '#6DB8FF', color: '#1A1A1A' }}
                    >
                      <CalendarClock className="w-5 h-5" />
                    </span>
                    <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Revision gets skipped</h3>
                  </div>
                  <p className="text-base text-[#574145] dark:text-[#D9CED0] mb-6">
                    Bring it back with gentle, spaced revision reminders.
                  </p>
                </div>
                <div className="pt-4 border-t border-[#EADEDE] dark:border-[#4A383C] flex items-center justify-between text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  <span>Connected screen:</span>
                  <Link to="/revise" className="min-h-[44px] min-w-[44px] inline-flex items-center hover:underline text-[#241B1D] dark:text-[#FFB7C5]">
                    Revision Hub
                  </Link>
                </div>
              </div>

              {/* Card 2 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-bold"
                      style={{ backgroundColor: '#A8E08A', color: '#1A1A1A' }}
                    >
                      <BookOpen className="w-5 h-5" />
                    </span>
                    <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Notes take too long</h3>
                  </div>
                  <p className="text-base text-[#574145] dark:text-[#D9CED0] mb-6">
                    Turn your own notes into a mind map, formula sheet, or cheat sheet.
                  </p>
                </div>
                <div className="pt-4 border-t border-[#EADEDE] dark:border-[#4A383C] flex items-center justify-between text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  <span>Connected screen:</span>
                  <Link to="/study" className="min-h-[44px] min-w-[44px] inline-flex items-center hover:underline text-[#241B1D] dark:text-[#FFB7C5]">
                    Study Packs
                  </Link>
                </div>
              </div>

              {/* Card 3 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-bold"
                      style={{ backgroundColor: '#FFC66B', color: '#1A1A1A' }}
                    >
                      <Lightbulb className="w-5 h-5" />
                    </span>
                    <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">The topic is not understood</h3>
                  </div>
                  <p className="text-base text-[#574145] dark:text-[#D9CED0] mb-6">
                    See the idea as a visual structure, then ask for a hint before an answer.
                  </p>
                </div>
                <div className="pt-4 border-t border-[#EADEDE] dark:border-[#4A383C] flex items-center justify-between text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  <span>Connected screen:</span>
                  <Link to="/study" className="min-h-[44px] min-w-[44px] inline-flex items-center hover:underline text-[#241B1D] dark:text-[#FFB7C5]">
                    Mind Map & Hints
                  </Link>
                </div>
              </div>

              {/* Card 4 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-bold"
                      style={{ backgroundColor: '#B79CFF', color: '#1A1A1A' }}
                    >
                      <CircleHelp className="w-5 h-5" />
                    </span>
                    <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Problems are not solving</h3>
                  </div>
                  <p className="text-base text-[#574145] dark:text-[#D9CED0] mb-6">
                    Play a short quiz that starts with recall and offers hints first.
                  </p>
                </div>
                <div className="pt-4 border-t border-[#EADEDE] dark:border-[#4A383C] flex items-center justify-between text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  <span>Connected screen:</span>
                  <Link to="/study" className="min-h-[44px] min-w-[44px] inline-flex items-center hover:underline text-[#241B1D] dark:text-[#FFB7C5]">
                    Quiz & Flashcards
                  </Link>
                </div>
              </div>

              {/* Card 5 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between md:col-span-2 lg:col-span-1">
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-bold"
                      style={{ backgroundColor: '#FF9DC0', color: '#1A1A1A' }}
                    >
                      <RotateCcw className="w-5 h-5" />
                    </span>
                    <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">You forget after studying</h3>
                  </div>
                  <p className="text-base text-[#574145] dark:text-[#D9CED0] mb-6">
                    Revisit the same material after 1, 3, 7, 15, and 30 days.
                  </p>
                </div>
                <div className="pt-4 border-t border-[#EADEDE] dark:border-[#4A383C] flex items-center justify-between text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  <span>Connected screen:</span>
                  <Link to="/recall" className="min-h-[44px] min-w-[44px] inline-flex items-center hover:underline text-[#241B1D] dark:text-[#FFB7C5]">
                    Quick Recall Queue
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: HOW THE DAILY LOOP WORKS */}
        <section
          id="how-it-works"
          tabIndex={-1}
          aria-labelledby="how-it-works-title"
          className="py-16 md:py-24 border-b border-[#EADEDE] dark:border-[#4A383C] focus:outline-none"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-6">
              <div className="max-w-3xl text-left">
                <h2
                  id="how-it-works-title"
                  className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#FFFFFF] mb-3"
                >
                  How the daily loop works
                </h2>
                <p className="text-lg text-[#574145] dark:text-[#D9CED0]">
                  Five steps, in order. Each one gives the next study session a clear starting point.
                </p>
              </div>

              {/* Loop Progress preview badge */}
              <div className="px-5 py-3 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex items-center gap-4 w-fit">
                <span className="text-2xl font-bold text-[#241B1D] dark:text-[#FFB7C5]">82%</span>
                <div className="text-left">
                  <div className="text-sm font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Today’s loop</div>
                  <div className="text-xs text-[#574145] dark:text-[#D9CED0]">A functional progress cue, not a score.</div>
                </div>
              </div>
            </div>

            {/* 5 Sequential Steps */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
              {/* Step 1 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm mb-4"
                    style={{ backgroundColor: '#6DB8FF', color: '#1A1A1A' }}
                  >
                    01
                  </div>
                  <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF] mb-2">Plan</h3>
                  <p className="text-sm text-[#574145] dark:text-[#D9CED0]">Choose what you want to study next.</p>
                </div>
                <div className="mt-6 pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  Mapped: /today
                </div>
              </div>

              {/* Step 2 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm mb-4"
                    style={{ backgroundColor: '#A8E08A', color: '#1A1A1A' }}
                  >
                    02
                  </div>
                  <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF] mb-2">Study</h3>
                  <p className="text-sm text-[#574145] dark:text-[#D9CED0]">Learn from your class notes and books.</p>
                </div>
                <div className="mt-6 pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  Mapped: /study
                </div>
              </div>

              {/* Step 3 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm mb-4"
                    style={{ backgroundColor: '#FFC66B', color: '#1A1A1A' }}
                  >
                    03
                  </div>
                  <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF] mb-2">Revise at night</h3>
                  <p className="text-sm text-[#574145] dark:text-[#D9CED0]">
                    Return to a low-glare summary of the day.
                  </p>
                </div>
                <div className="mt-6 pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  Mapped: /revise
                </div>
              </div>

              {/* Step 4 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm mb-4"
                    style={{ backgroundColor: '#B79CFF', color: '#1A1A1A' }}
                  >
                    04
                  </div>
                  <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF] mb-2">Play a short quiz</h3>
                  <p className="text-sm text-[#574145] dark:text-[#D9CED0]">Recall first, then use a hint if needed.</p>
                </div>
                <div className="mt-6 pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  Mapped: /recall
                </div>
              </div>

              {/* Step 5 */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm mb-4"
                    style={{ backgroundColor: '#FF9DC0', color: '#1A1A1A' }}
                  >
                    05
                  </div>
                  <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF] mb-2">Remember</h3>
                  <p className="text-sm text-[#574145] dark:text-[#D9CED0]">Come back when the next revision is due.</p>
                </div>
                <div className="mt-6 pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  Mapped: /reports/weekly
                </div>
              </div>
            </div>

            <div className="mt-8 p-4 rounded-xl bg-white dark:bg-[#241B1D] border border-[#EADEDE] dark:border-[#4A383C] text-center text-sm font-medium text-[#574145] dark:text-[#D9CED0]">
              Reminders return you to Plan — the loop stays useful without becoming a performance chart.
            </div>
          </div>
        </section>

        {/* SECTION 3: YOUR SYLLABUS, YOUR WAY */}
        <section
          id="syllabus"
          tabIndex={-1}
          aria-labelledby="syllabus-title"
          className="py-16 md:py-24 border-b border-[#EADEDE] dark:border-[#4A383C] focus:outline-none"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-12 gap-4">
              <div>
                <h2
                  id="syllabus-title"
                  className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#FFFFFF] mb-3"
                >
                  Your syllabus, your way
                </h2>
                <p className="text-lg text-[#574145] dark:text-[#D9CED0]">
                  Start with a familiar path, then edit subjects so the workspace matches what you study.
                </p>
              </div>

              <div className="px-4 py-2 rounded-xl bg-[#EADEDE] dark:bg-[#3F3234] text-[#241B1D] dark:text-[#F4E9EA] text-sm font-bold w-fit">
                Every subject is editable
              </div>
            </div>

            {/* 4 Exam Tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
              {/* JEE */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-2xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">JEE</span>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[#6DB8FF] text-[#1A1A1A]">
                      Engineering
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 mb-4">
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Physics
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Chemistry
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Mathematics
                    </span>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs text-[#574145] dark:text-[#D9CED0]">
                  Mapped: /settings?section=exam
                </div>
              </div>

              {/* NEET */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-2xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">NEET</span>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[#A8E08A] text-[#1A1A1A]">
                      Medical
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 mb-4">
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Physics
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Chemistry
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Biology
                    </span>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs text-[#574145] dark:text-[#D9CED0]">
                  Mapped: /settings?section=exam
                </div>
              </div>

              {/* Board */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-2xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Board</span>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[#FFC66B] text-[#1A1A1A]">
                      Class 9–12
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 mb-4">
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Science
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Maths
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Social Science
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      English
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Hindi
                    </span>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs text-[#574145] dark:text-[#D9CED0]">
                  Mapped: /settings?section=exam
                </div>
              </div>

              {/* Other: SSC / Banking */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-2xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Other</span>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[#5FD6C8] text-[#1A1A1A]">
                      General
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 mb-4">
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      SSC
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Banking
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C]">
                      Custom Subjects
                    </span>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs text-[#574145] dark:text-[#D9CED0]">
                  Mapped: /settings?section=exam
                </div>
              </div>
            </div>

            {/* Revision Rhythm Gaps */}
            <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                <div>
                  <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Your revision rhythm</h3>
                  <p className="text-sm text-[#574145] dark:text-[#D9CED0]">Editable gaps keep reminders predictable.</p>
                </div>
                <span className="text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  Configured under: /settings?section=reminders
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <span className="px-4 py-2 rounded-xl text-sm font-bold bg-[#6DB8FF] text-[#1A1A1A] shadow-sm">
                  1 day
                </span>
                <span className="px-4 py-2 rounded-xl text-sm font-bold bg-[#A8E08A] text-[#1A1A1A] shadow-sm">
                  3 days
                </span>
                <span className="px-4 py-2 rounded-xl text-sm font-bold bg-[#FFC66B] text-[#1A1A1A] shadow-sm">
                  7 days
                </span>
                <span className="px-4 py-2 rounded-xl text-sm font-bold bg-[#B79CFF] text-[#1A1A1A] shadow-sm">
                  15 days
                </span>
                <span className="px-4 py-2 rounded-xl text-sm font-bold bg-[#FF9DC0] text-[#1A1A1A] shadow-sm">
                  30 days
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: AI YOU CAN TRUST & FREE PLAN QUOTA */}
        <section
          id="trust"
          tabIndex={-1}
          aria-labelledby="trust-title"
          className="py-16 md:py-24 border-b border-[#EADEDE] dark:border-[#4A383C] focus:outline-none"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/* Left Column: Trust Principles */}
              <div className="lg:col-span-6 flex flex-col gap-6 text-left">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EADEDE] dark:bg-[#3F3234] text-[#241B1D] dark:text-[#F4E9EA] text-sm font-semibold w-fit border border-[#D9CED0] dark:border-[#4A383C]">
                  <ShieldCheck className="w-4 h-4 text-[#A8CDAA]" />
                  <span>Student safety principles</span>
                </div>

                <h2
                  id="trust-title"
                  className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#FFFFFF]"
                >
                  AI you can trust
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-white dark:bg-[#241B1D] border border-[#EADEDE] dark:border-[#4A383C]">
                    <h3 className="font-bold text-base text-[#1A1A1A] dark:text-[#FFFFFF] mb-1">
                      Made only from your own notes
                    </h3>
                    <p className="text-sm text-[#574145] dark:text-[#D9CED0]">
                      Generated material stays anchored to the sources you add.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-white dark:bg-[#241B1D] border border-[#EADEDE] dark:border-[#4A383C]">
                    <h3 className="font-bold text-base text-[#1A1A1A] dark:text-[#FFFFFF] mb-1">Review before saving</h3>
                    <p className="text-sm text-[#574145] dark:text-[#D9CED0]">
                      Nothing becomes study material until you have checked it.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-white dark:bg-[#241B1D] border border-[#EADEDE] dark:border-[#4A383C]">
                    <h3 className="font-bold text-base text-[#1A1A1A] dark:text-[#FFFFFF] mb-1">
                      “This looks wrong” control
                    </h3>
                    <p className="text-sm text-[#574145] dark:text-[#D9CED0]">
                      Flag a doubtful result instead of learning around it.
                    </p>
                  </div>

                  <div className="p-4 rounded-xl bg-white dark:bg-[#241B1D] border border-[#EADEDE] dark:border-[#4A383C]">
                    <h3 className="font-bold text-base text-[#1A1A1A] dark:text-[#FFFFFF] mb-1">Hints before answers</h3>
                    <p className="text-sm text-[#574145] dark:text-[#D9CED0]">
                      Keep the thinking with you; reveal only what helps next.
                    </p>
                  </div>
                </div>

                {/* Free Plan Policy matching docs/FEATURES.md */}
                <div className="p-4 rounded-xl bg-[#FFF8FA] dark:bg-[#2E2325] border-2 border-[#FFC66B] dark:border-[#E3A861] text-sm text-[#241B1D] dark:text-[#F4E9EA]">
                  <p className="font-bold text-base mb-1 text-[#8A4F0B] dark:text-[#FFC66B]">
                    Honest free-tier AI daily allowance
                  </p>
                  <p className="text-xs sm:text-sm text-[#574145] dark:text-[#D9CED0]">
                    Free tier gives each student 45 daily AI calls for study packs, OCR, and chat, resetting every
                    midnight America/Los_Angeles with verbatim note preservation and zero hidden subscriptions.
                  </p>
                </div>
              </div>

              {/* Right Column: Review Generated Material Preview */}
              <div className="lg:col-span-6">
                <div className="p-6 rounded-3xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-lg">
                  <div className="flex items-center justify-between pb-4 border-b border-[#EADEDE] dark:border-[#4A383C] mb-4">
                    <span className="font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">
                      Review generated study material
                    </span>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-[#D5F3D8] text-[#1A1A1A]">
                      From your notes
                    </span>
                  </div>

                  <div className="p-4 rounded-xl bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C] mb-6">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#574145] dark:text-[#D9CED0] mb-2">
                      Before saving
                    </div>
                    <p className="text-sm text-[#241B1D] dark:text-[#F4E9EA]">
                      Compare this summary with the note beside it. Edit anything that does not match your understanding.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="px-4 py-2 rounded-xl text-sm font-bold bg-[#241B1D] text-white dark:bg-[#FFB7C5] dark:text-[#1A1A1A] shadow-sm">
                      Review
                    </span>
                    <span className="px-4 py-2 rounded-xl text-sm font-bold bg-white dark:bg-[#2E2325] border border-[#EADEDE] dark:border-[#4A383C] text-[#241B1D] dark:text-[#F4E9EA]">
                      Edit
                    </span>
                    <span className="px-4 py-2 rounded-xl text-sm font-bold bg-[#A8E08A] text-[#1A1A1A] shadow-sm">
                      Approve
                    </span>
                    <span className="px-4 py-2 rounded-xl text-sm font-bold bg-[#FF9DC0] text-[#1A1A1A] shadow-sm">
                      This looks wrong
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: NIGHT REVISION MODE */}
        <section
          id="night-revision"
          tabIndex={-1}
          aria-labelledby="night-revision-title"
          className="py-16 md:py-24 border-b border-[#EADEDE] dark:border-[#4A383C] focus:outline-none"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl text-left mb-12">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#EADEDE] dark:bg-[#3F3234] text-[#241B1D] dark:text-[#F4E9EA] text-sm font-semibold w-fit border border-[#D9CED0] dark:border-[#4A383C] mb-4">
                <Moon className="w-4 h-4 text-[#FFC66B]" />
                <span>Low-glare treatment</span>
              </div>
              <h2
                id="night-revision-title"
                className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#FFFFFF] mb-3"
              >
                Night revision mode
              </h2>
              <p className="text-lg text-[#574145] dark:text-[#D9CED0]">
                Warm plum surfaces, reduced contrast glare, and only the study material you need tonight.
              </p>
            </div>

            {/* 3 Material Preview Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Mind map card */}
              <div className="p-6 rounded-2xl bg-[#2E2325] text-white border-2 border-[#4A383C] shadow-md flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-[#4A383C] mb-4">
                    <span className="font-bold text-lg">Mind map</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-[#4A383C] text-[#D9CED0]">From your notes</span>
                  </div>
                  <div className="flex flex-col gap-2">
                    <div className="p-2.5 rounded-lg bg-[#3F3234] font-semibold text-sm">Heat transfer</div>
                    <div className="p-2.5 rounded-lg bg-[#3F3234] font-semibold text-sm">First law</div>
                  </div>
                </div>
                <div className="mt-6 pt-3 border-t border-[#4A383C] text-xs text-[#D9CED0]">
                  Connected route: /study
                </div>
              </div>

              {/* Formula sheet card */}
              <div className="p-6 rounded-2xl bg-[#2E2325] text-white border-2 border-[#4A383C] shadow-md flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-[#4A383C] mb-4">
                    <span className="font-bold text-lg">Formula sheet</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-[#4A383C] text-[#D9CED0]">Current Electricity</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#3F3234] font-mono font-bold text-lg text-center text-[#FFC66B] mb-2">
                    V = I × R
                  </div>
                  <p className="text-xs text-[#D9CED0]">Potential difference = current × resistance</p>
                </div>
                <div className="mt-6 pt-3 border-t border-[#4A383C] text-xs text-[#D9CED0]">
                  Connected route: /study
                </div>
              </div>

              {/* Cheat sheet card */}
              <div className="p-6 rounded-2xl bg-[#2E2325] text-white border-2 border-[#4A383C] shadow-md flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between pb-3 border-b border-[#4A383C] mb-4">
                    <span className="font-bold text-lg">Cheat sheet</span>
                    <span className="text-xs px-2 py-0.5 rounded bg-[#4A383C] text-[#D9CED0]">Summary</span>
                  </div>
                  <ul className="flex flex-col gap-2 text-sm text-[#D9CED0]">
                    <li className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#4A383C] flex items-center justify-center font-bold text-xs text-white">
                        1
                      </span>
                      Key idea
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#4A383C] flex items-center justify-center font-bold text-xs text-white">
                        2
                      </span>
                      Remember
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-[#4A383C] flex items-center justify-center font-bold text-xs text-white">
                        3
                      </span>
                      Check yourself
                    </li>
                  </ul>
                </div>
                <div className="mt-6 pt-3 border-t border-[#4A383C] text-xs text-[#D9CED0]">
                  Connected route: /revise
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6: STUDY RHYTHM AND PLAY */}
        <section
          id="play"
          tabIndex={-1}
          aria-labelledby="play-title"
          className="py-16 md:py-24 border-b border-[#EADEDE] dark:border-[#4A383C] focus:outline-none"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-12 gap-4">
              <div>
                <h2
                  id="play-title"
                  className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#FFFFFF] mb-3"
                >
                  A little play, after the study loop
                </h2>
                <p className="text-lg text-[#574145] dark:text-[#D9CED0]">
                  Streaks, a short game, and a friend leaderboard stay secondary — useful encouragement, never the main
                  task.
                </p>
              </div>

              <div className="px-4 py-2 rounded-xl bg-[#EADEDE] dark:bg-[#3F3234] text-[#241B1D] dark:text-[#F4E9EA] text-sm font-bold w-fit">
                Daily loop first · play second
              </div>
            </div>

            {/* 3 Play Previews */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Streak */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span className="w-10 h-10 rounded-xl bg-[#FFC66B] text-[#1A1A1A] flex items-center justify-center font-bold">
                      <Flame className="w-5 h-5 text-[#8A4F0B]" />
                    </span>
                    <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Keep your rhythm</h3>
                  </div>
                  <p className="text-base text-[#574145] dark:text-[#D9CED0] mb-4">
                    A focused session keeps the habit visible. No public performance claim — just your own study rhythm.
                  </p>
                </div>
                <div className="pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  Connected screen: /progress (Habit Heatmap)
                </div>
              </div>

              {/* Short recall game */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span className="w-10 h-10 rounded-xl bg-[#5FD6C8] text-[#1A1A1A] flex items-center justify-center font-bold">
                      <Award className="w-5 h-5" />
                    </span>
                    <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Short recall game</h3>
                  </div>
                  <p className="text-base text-[#574145] dark:text-[#D9CED0] mb-4">
                    Choose what to do when you are unsure.
                  </p>
                  <div className="flex flex-wrap gap-2 mb-2">
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#A8E08A] text-[#1A1A1A]">
                      Try recall
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#FFC66B] text-[#1A1A1A]">
                      Use a hint
                    </span>
                    <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#6DB8FF] text-[#1A1A1A]">
                      Review notes
                    </span>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  Connected screen: /recall (Quick Recall)
                </div>
              </div>

              {/* Friend leaderboard */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#EADEDE] dark:border-[#4A383C] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-3 mb-4">
                    <span className="w-10 h-10 rounded-xl bg-[#B79CFF] text-[#1A1A1A] flex items-center justify-center font-bold">
                      <Users className="w-5 h-5" />
                    </span>
                    <h3 className="text-xl font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Friends this week</h3>
                  </div>
                  <p className="text-base text-[#574145] dark:text-[#D9CED0] mb-4">
                    You decide who joins. A small friend view, without public counts.
                  </p>
                </div>
                <div className="pt-3 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs font-semibold text-[#574145] dark:text-[#D9CED0]">
                  Connected screen: /leaderboard (Opt-in only)
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 7: CLOSING CALL TO ACTION BANNER */}
        <section
          id="closing-cta"
          aria-labelledby="closing-cta-title"
          className="py-16 md:py-20 border-b border-[#EADEDE] dark:border-[#4A383C]"
          style={{ backgroundColor: isDark ? '#2E2325' : '#F2C7C7' }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8">
              <div className="max-w-3xl text-left">
                <h2
                  id="closing-cta-title"
                  className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1A1A1A] dark:text-[#FFFFFF] mb-3"
                >
                  Make tonight’s revision easier to begin.
                </h2>
                <p className="text-lg text-[#241B1D] dark:text-[#F4E9EA]">
                  Bring your notes. Smaran helps you plan, study, revise, quiz, and return at the right gap.
                </p>
              </div>

              <Link
                to="/auth/signup"
                id="footer-primary-cta"
                data-testid="footer-signup"
                className="text-lg font-bold bg-[#241B1D] dark:bg-[#FFB7C5] text-white dark:text-[#1A1A1A] hover:bg-[#3F3234] dark:hover:bg-[#FF9DC0] min-h-[44px] min-w-[44px] px-8 py-4 inline-flex items-center justify-center rounded-xl shadow-md hover:shadow-lg transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5] w-fit"
              >
                Start free
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="py-16 bg-white dark:bg-[#241B1D] border-t border-[#EADEDE] dark:border-[#4A383C]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8 mb-12">
            {/* Brand Column */}
            <div className="sm:col-span-2 lg:col-span-1 flex flex-col gap-4 text-left">
              <div className="flex items-center min-h-[44px] min-w-[44px]">
                <Logo variant="full" className="h-9 w-auto" dataTestId="footer-brand-logo" />
              </div>
              <p className="text-sm text-[#574145] dark:text-[#D9CED0] leading-relaxed">
                A calmer study companion for learning, revision, and remembering.
              </p>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#574145] dark:text-[#D9CED0]">
                <span>LEARN</span>
                <span>·</span>
                <span>REMEMBER</span>
                <span>·</span>
                <span>GROW</span>
              </div>
            </div>

            {/* Links Column 1: Features & Study */}
            <div className="flex flex-col gap-3 text-left">
              <span className="text-base font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Study & Features</span>
              <ul className="flex flex-col gap-2">
                <li>
                  <Link
                    to="/study"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Notes & Study Packs
                  </Link>
                </li>
                <li>
                  <Link
                    to="/mistakes"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Mistake Notebook
                  </Link>
                </li>
                <li>
                  <Link
                    to="/recall"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Quick Recall Queue
                  </Link>
                </li>
                <li>
                  <Link
                    to="/today"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Today’s Plan
                  </Link>
                </li>
                <li>
                  <Link
                    to="/app?panel=timer"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Focus Timer
                  </Link>
                </li>
              </ul>
            </div>

            {/* Links Column 2: Progress & Rhythm */}
            <div className="flex flex-col gap-3 text-left">
              <span className="text-base font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Progress & Rhythm</span>
              <ul className="flex flex-col gap-2">
                <li>
                  <Link
                    to="/progress"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Habit Heatmap
                  </Link>
                </li>
                <li>
                  <Link
                    to="/reports/weekly"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Weekly Report
                  </Link>
                </li>
                <li>
                  <Link
                    to="/leaderboard"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Friend Leaderboard
                  </Link>
                </li>
                <li>
                  <Link
                    to="/revise"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Revision Rhythm
                  </Link>
                </li>
                <li>
                  <Link
                    to="/maintenance"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    System Status
                  </Link>
                </li>
              </ul>
            </div>

            {/* Links Column 3: Account & Security */}
            <div className="flex flex-col gap-3 text-left">
              <span className="text-base font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Account & Security</span>
              <ul className="flex flex-col gap-2">
                <li>
                  <Link
                    to="/auth/signup"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Sign Up
                  </Link>
                </li>
                <li>
                  <Link
                    to="/auth/login"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Log In
                  </Link>
                </li>
                <li>
                  <Link
                    to="/auth/forgot-password"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Forgot Password
                  </Link>
                </li>
                <li>
                  <Link
                    to="/profile"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Student Profile
                  </Link>
                </li>
                <li>
                  <Link
                    to="/settings/security/2fa"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Security & 2FA
                  </Link>
                </li>
                <li>
                  <Link
                    to="/settings/security/devices"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Linked Devices
                  </Link>
                </li>
                <li>
                  <Link
                    to="/settings/security/privacy"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Privacy and Data
                  </Link>
                </li>
              </ul>
            </div>

            {/* Links Column 4: Legal & Policies */}
            <div className="flex flex-col gap-3 text-left">
              <span className="text-base font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Legal</span>
              <ul className="flex flex-col gap-2">
                <li>
                  <Link
                    to="/privacy"
                    id="footer-link-privacy"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link
                    to="/terms"
                    id="footer-link-terms"
                    className="text-sm text-[#574145] dark:text-[#D9CED0] hover:text-[#241B1D] dark:hover:text-[#FFFFFF] min-h-[44px] min-w-[44px] inline-flex items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#241B1D] dark:focus-visible:ring-[#FFB7C5]"
                  >
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Honest Exams Supported text line per B0.1 */}
          <div className="py-4 border-t border-[#EADEDE] dark:border-[#4A383C] text-xs font-semibold text-[#574145] dark:text-[#D9CED0] flex flex-wrap items-center gap-2">
            <span className="font-bold text-[#1A1A1A] dark:text-[#FFFFFF]">Exams we support:</span>
            <span>JEE Main & Advanced</span>
            <span>·</span>
            <span>NEET UG</span>
            <span>·</span>
            <span>CBSE & State Boards</span>
            <span>·</span>
            <span>SSC CGL</span>
            <span>·</span>
            <span>Banking</span>
          </div>

          <div className="pt-6 border-t border-[#EADEDE] dark:border-[#4A383C] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#574145] dark:text-[#D9CED0]">
            <div>© Smaran. All rights reserved.</div>
            <div className="flex items-center gap-2 font-medium">
              <span>Learn</span>
              <span>·</span>
              <span>Remember</span>
              <span>·</span>
              <span>Grow</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;

