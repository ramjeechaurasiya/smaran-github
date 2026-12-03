import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useSearchParams } from 'react-router-dom';
import { SystemBanners } from './components/SystemBanners.js';

// Lazy-loaded routes for optimal bundle code-splitting
const SignupPage = lazy(() => import('./pages/auth/SignupPage.js').then((m) => ({ default: m.SignupPage })));
const VerifyOtpPage = lazy(() => import('./pages/auth/VerifyOtpPage.js').then((m) => ({ default: m.VerifyOtpPage })));
const LoginPage = lazy(() => import('./pages/auth/LoginPage.js').then((m) => ({ default: m.LoginPage })));
const TwoFactorPage = lazy(() => import('./pages/auth/TwoFactorPage.js').then((m) => ({ default: m.TwoFactorPage })));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage.js').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage.js').then((m) => ({ default: m.ResetPasswordPage })));
const NotFoundPage = lazy(() => import('./pages/system/NotFoundPage.js').then((m) => ({ default: m.NotFoundPage })));
const SessionExpiredPage = lazy(() => import('./pages/system/SessionExpiredPage.js').then((m) => ({ default: m.SessionExpiredPage })));
const MaintenancePage = lazy(() => import('./pages/system/MaintenancePage.js').then((m) => ({ default: m.MaintenancePage })));
const ComponentShowcase = lazy(() => import('./components/ComponentShowcase.js').then((m) => ({ default: m.ComponentShowcase })));
const OnboardingPage = lazy(() => import('./pages/onboarding/OnboardingPage.js').then((m) => ({ default: m.OnboardingPage })));
const HomePage = lazy(() => import('./pages/app/HomePage.js').then((m) => ({ default: m.HomePage })));
const SettingsPage = lazy(() => import('./pages/settings/SettingsPage.js').then((m) => ({ default: m.SettingsPage })));
const SubjectsPage = lazy(() => import('./pages/study/SubjectsPage.js').then((m) => ({ default: m.SubjectsPage })));
const RevisePage = lazy(() => import('./pages/revise/RevisePage.js').then((m) => ({ default: m.RevisePage })));
const ProgressPage = lazy(() => import('./pages/progress/ProgressPage.js').then((m) => ({ default: m.ProgressPage })));
const FiguresGalleryPage = lazy(() => import('./pages/dev/FiguresGalleryPage.js').then((m) => ({ default: m.FiguresGalleryPage })));
const LandingPage = lazy(() => import('./pages/landing/LandingPage.js').then((m) => ({ default: m.LandingPage })));
const PrivacyPage = lazy(() => import('./pages/public/PrivacyPage.js').then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import('./pages/public/TermsPage.js').then((m) => ({ default: m.TermsPage })));

const RouteLoadingFallback: React.FC = () => (
  <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#181113]" role="status" aria-label="Loading page">
    <div className="w-8 h-8 border-3 border-[#7B3F57] border-t-transparent rounded-full animate-spin" />
  </div>
);

const PreservedRedirect: React.FC<{ to: string; defaultParamKey?: string; defaultParamValue?: string }> = ({
  to,
  defaultParamKey,
  defaultParamValue,
}) => {
  const [searchParams] = useSearchParams();
  const next = new URLSearchParams(searchParams);
  if (defaultParamKey && defaultParamValue && !next.has(defaultParamKey)) {
    next.set(defaultParamKey, defaultParamValue);
  }
  const q = next.toString();
  return <Navigate to={q ? `${to}?${q}` : to} replace />;
};

const StudyPackRedirect: React.FC = () => {
  const [params] = useSearchParams();
  const nodeId = params.get('node_id') || params.get('node') || '';
  const kind = params.get('kind') || '';
  const chapter = params.get('chapter') || '';
  const search = new URLSearchParams();
  search.set('tab', 'notes');
  if (nodeId) search.set('node', nodeId);
  if (chapter) search.set('chapter', chapter);
  if (kind) search.set('kind', kind);
  return <Navigate to={`/study?${search.toString()}`} replace />;
};

export const App: React.FC = () => {
  React.useEffect(() => {
    const savedTheme = localStorage.getItem('smaran_theme');
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark = savedTheme === 'dark' || ((!savedTheme || savedTheme === 'system') && media.matches);
      if (isDark) {
        document.documentElement.classList.add('dark');
        document.documentElement.setAttribute('data-theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        document.documentElement.setAttribute('data-theme', 'light');
      }
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, []);

  return (
    <BrowserRouter future={{ v7_relativeSplatPath: true, v7_startTransition: true }}>
      <SystemBanners />
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
        {/* Phase 1 Auth Routes */}
        <Route path="/signup" element={<Navigate to="/auth/signup" replace />} />
        <Route path="/login" element={<Navigate to="/auth/login" replace />} />
        <Route path="/auth/signup" element={<SignupPage />} />
        <Route path="/auth/verify-otp" element={<VerifyOtpPage />} />
        <Route path="/auth/login" element={<LoginPage />} />
        <Route path="/auth/2fa" element={<TwoFactorPage />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/auth/reset-password" element={<ResetPasswordPage />} />

        {/* Phase 2 Onboarding & Home App Routes */}
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/onboarding/exam" element={<OnboardingPage />} />
        <Route path="/app" element={<HomePage />} />
        <Route path="/profile" element={<SettingsPage defaultTab="profile" />} />
        <Route path="/settings/profile" element={<SettingsPage defaultTab="profile" />} />
        <Route path="/settings" element={<SettingsPage defaultTab="settings" />} />
        <Route path="/settings/exam" element={<SettingsPage defaultTab="settings" />} />
        <Route path="/settings/security/2fa" element={<PreservedRedirect to="/settings" defaultParamKey="section" defaultParamValue="2fa" />} />
        <Route path="/settings/security/devices" element={<PreservedRedirect to="/settings" defaultParamKey="section" defaultParamValue="devices" />} />
        <Route path="/settings/security/privacy" element={<PreservedRedirect to="/settings" defaultParamKey="section" defaultParamValue="privacy" />} />
        <Route path="/settings/security/events" element={<PreservedRedirect to="/settings" defaultParamKey="section" defaultParamValue="security" />} />
        <Route path="/app/settings" element={<SettingsPage defaultTab="settings" />} />

        {/* Phase 3 Study > Subjects (Screen 8) */}
        <Route path="/study" element={<SubjectsPage />} />
        <Route path="/app/study" element={<SubjectsPage />} />
        <Route path="/notes" element={<PreservedRedirect to="/study" defaultParamKey="tab" defaultParamValue="notes" />} />
        <Route path="/app/notes" element={<PreservedRedirect to="/study" defaultParamKey="tab" defaultParamValue="notes" />} />
        <Route path="/study/pack" element={<StudyPackRedirect />} />
        <Route path="/app/study/pack" element={<StudyPackRedirect />} />
        <Route path="/today" element={<Navigate to="/study?tab=today" replace />} />
        <Route path="/app/today" element={<Navigate to="/study?tab=today" replace />} />
        {/* Phase 6 Connected Learning Loop: Revise Hub (Mistake Notebook & Quick Recall) */}
        <Route path="/revise" element={<RevisePage />} />
        <Route path="/app/revise" element={<RevisePage />} />
        <Route path="/mistakes" element={<PreservedRedirect to="/revise" defaultParamKey="tab" defaultParamValue="mistakes" />} />
        <Route path="/app/mistakes" element={<PreservedRedirect to="/revise" defaultParamKey="tab" defaultParamValue="mistakes" />} />
        <Route path="/recall" element={<PreservedRedirect to="/revise" defaultParamKey="tab" defaultParamValue="recall" />} />
        <Route path="/app/recall" element={<PreservedRedirect to="/revise" defaultParamKey="tab" defaultParamValue="recall" />} />

        {/* Phase 6 Part 2: Progress Hub (Heatmap, Weekly Report & Leaderboard) */}
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/app/progress" element={<ProgressPage />} />
        <Route path="/progress/heatmap" element={<PreservedRedirect to="/progress" defaultParamKey="tab" defaultParamValue="heatmap" />} />
        <Route path="/app/progress/heatmap" element={<PreservedRedirect to="/progress" defaultParamKey="tab" defaultParamValue="heatmap" />} />
        <Route path="/reports/weekly" element={<PreservedRedirect to="/progress" defaultParamKey="tab" defaultParamValue="weekly" />} />
        <Route path="/app/reports/weekly" element={<PreservedRedirect to="/progress" defaultParamKey="tab" defaultParamValue="weekly" />} />
        <Route path="/leaderboard" element={<PreservedRedirect to="/progress" defaultParamKey="tab" defaultParamValue="leaderboard" />} />
        <Route path="/app/leaderboard" element={<PreservedRedirect to="/progress" defaultParamKey="tab" defaultParamValue="leaderboard" />} />

        {/* Screen S1 System Pages */}
        <Route path="/auth/session-expired" element={<SessionExpiredPage />} />
        <Route path="/maintenance" element={<MaintenancePage />} />

        {/* Dev-only Design System Showcase */}
        {import.meta.env.DEV && (
          <Route path="/showcase" element={<ComponentShowcase />} />
        )}

        {/* Dev-only Figures Gallery */}
        {import.meta.env.DEV && (
          <Route path="/__figures" element={<FiguresGalleryPage />} />
        )}

        {/* Public Legal Pages */}
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />

        {/* Root Route: Public Landing Page (Frame 1) */}
        <Route path="/" element={<LandingPage />} />

        {/* 404 Fallback */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default App;

