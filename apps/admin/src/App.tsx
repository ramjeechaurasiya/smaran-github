import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { UsersPage } from './pages/UsersPage';
import { SyllabusPage } from './pages/SyllabusPage';
import { FeatureUsagePage } from './pages/FeatureUsagePage';
import { ExamSplitPage } from './pages/ExamSplitPage';
import { EmailTemplatesPage } from './pages/EmailTemplatesPage';
import { AdminLayout } from './components/layout/AdminLayout';
import { Loader2 } from 'lucide-react';

const ProtectedRoute: React.FC<{ children: React.ReactNode; pageTitle: string }> = ({
  children,
  pageTitle,
}) => {
  const { admin, isLoading } = useAdminAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--primitive-surface-light)] dark:bg-[var(--primitive-surface-dark)] flex items-center justify-center p-6 text-[var(--color-accent-primary)]">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin" />
          <span className="text-sm font-medium text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Loading Smaran Admin…
          </span>
        </div>
      </div>
    );
  }

  if (!admin) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <AdminLayout pageTitle={pageTitle}>{children}</AdminLayout>;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AdminAuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route
            path="/overview"
            element={
              <ProtectedRoute pageTitle="Overview">
                <OverviewPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/feature-usage"
            element={
              <ProtectedRoute pageTitle="Feature Usage">
                <FeatureUsagePage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/exam-split"
            element={
              <ProtectedRoute pageTitle="Who is Studying What">
                <ExamSplitPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/email-templates"
            element={
              <ProtectedRoute pageTitle="System Email Templates">
                <EmailTemplatesPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/users"
            element={
              <ProtectedRoute pageTitle="Users">
                <UsersPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/syllabus"
            element={
              <ProtectedRoute pageTitle="Syllabus Manager">
                <SyllabusPage />
              </ProtectedRoute>
            }
          />

          <Route path="/" element={<Navigate to="/overview" replace />} />
          <Route
            path="*"
            element={
              <div className="min-h-screen bg-[var(--primitive-surface-light)] dark:bg-[var(--primitive-surface-dark)] flex items-center justify-center p-6">
                <div className="max-w-md w-full bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] rounded-2xl p-8 text-center shadow-lg space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-[#FFB7C5]/30 dark:bg-[#FFB7C5]/20 flex items-center justify-center text-[var(--color-accent-primary)] dark:text-[#FFB7C5] font-bold text-2xl font-mono">
                    404
                  </div>
                  <h1 className="text-xl font-bold text-[var(--primitive-near-black)] dark:text-white">
                    Page Not Found
                  </h1>
                  <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    The requested admin page does not exist or has been moved.
                  </p>
                  <div className="pt-2">
                    <Link
                      id="btn-404-overview"
                      to="/overview"
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--color-accent-primary)] hover:bg-[#683549] text-white text-sm font-semibold transition-colors min-h-[44px]"
                    >
                      Go to Overview
                    </Link>
                  </div>
                </div>
              </div>
            }
          />
        </Routes>
      </AdminAuthProvider>
    </BrowserRouter>
  );
};

export default App;
