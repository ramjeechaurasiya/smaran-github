import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users, BookOpen, LogOut, Sun, Moon, Menu, X, Activity, Compass, Mail } from 'lucide-react';
import { Logo } from '../ui/Logo';
import { useAdminAuth } from '../../context/AdminAuthContext';

interface AdminLayoutProps {
  children: React.ReactNode;
  pageTitle: string;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ children, pageTitle }) => {
  const { logout, admin } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return (
      document.documentElement.classList.contains('dark') ||
      document.documentElement.getAttribute('data-theme') === 'dark'
    );
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
    }
  }, [isDark]);

  const toggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { name: 'Overview', to: '/overview', icon: LayoutDashboard, id: 'nav-overview' },
    { name: 'Feature Usage', to: '/feature-usage', icon: Activity, id: 'nav-feature-usage' },
    { name: 'Who is Studying What', to: '/exam-split', icon: Compass, id: 'nav-exam-split' },
    { name: 'Syllabus Manager', to: '/syllabus', icon: BookOpen, id: 'nav-syllabus' },
    { name: 'Users', to: '/users', icon: Users, id: 'nav-users' },
    { name: 'Email Templates', to: '/email-templates', icon: Mail, id: 'nav-email-templates' },
  ];

  return (
    <div className="w-full max-w-full overflow-x-hidden min-h-screen bg-[var(--primitive-surface-light)] dark:bg-[var(--primitive-surface-dark)] text-[var(--primitive-near-black)] dark:text-[#F4E9EA] flex flex-col lg:flex-row transition-colors">
      {/* Mobile Header Bar */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 bg-white dark:bg-[#241B1D] border-b border-[var(--primitive-border-light)] dark:border-[#4A383C] w-full">
        <div className="flex items-center gap-3">
          <Logo width={140} height={38} className="h-9 w-auto" />
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[var(--primitive-pink-soft)] dark:bg-[#4A383C] text-[var(--primitive-near-black)] dark:text-white">
            Admin
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            id="btn-theme-toggle-mobile"
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle dark mode"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/5 dark:hover:bg-white/5"
          >
            {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            id="btn-mobile-nav"
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation menu"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </header>

      {/* Sidebar Navigation */}
      <aside
        id="admin-sidebar"
        className={`fixed inset-y-0 left-0 z-40 w-[260px] min-w-[260px] max-w-[260px] lg:static lg:w-[260px] bg-white dark:bg-[#241B1D] border-r border-[var(--primitive-border-light)] dark:border-[#4A383C] flex flex-col justify-between p-6 transform transition-transform duration-200 ease-in-out ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="space-y-6">
          {/* Brand header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Logo width={160} height={44} className="h-10 w-auto" />
              <span className="text-sm font-medium text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Admin
              </span>
            </div>
            <button
              id="btn-close-mobile-nav"
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-[var(--primitive-text-secondary-light)]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation links */}
          <nav aria-label="Admin Navigation" className="space-y-2 pt-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname.startsWith(item.to);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  id={item.id}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-[var(--primitive-pink-soft)] text-[var(--primitive-near-black)] dark:bg-[#4A383C] dark:text-white shadow-xs border-l-4 border-l-[#7B3F57] dark:border-l-[#FFB7C5]'
                      : 'text-[var(--primitive-near-black)] dark:text-[#EADEDE] hover:bg-black/5 dark:hover:bg-white/5 border-l-4 border-l-transparent'
                  }`}
                >
                  <Icon className="w-5 h-5 flex-shrink-0" />
                  <span>{item.name}</span>
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* User identity & Logout area */}
        <div className="space-y-3 pt-6 border-t border-[var(--primitive-border-light)] dark:border-[#4A383C]">
          {admin && (
            <div className="px-1 text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] truncate">
              Signed in as <span className="font-semibold">{admin.email}</span>
            </div>
          )}
          <button
            id="btn-admin-logout"
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-medium border border-[var(--color-accent-primary)] text-[var(--color-accent-primary)] hover:bg-[var(--color-accent-primary)]/10 dark:text-[#FFB7C5] dark:border-[#FFB7C5] dark:hover:bg-[#FFB7C5]/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-black/40 lg:hidden backdrop-blur-sm"
        />
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0 w-full max-w-full overflow-x-hidden">
        {/* Desktop Top Bar */}
        <div className="hidden lg:flex items-center justify-between h-[72px] px-8 bg-white dark:bg-[#241B1D] border-b border-[var(--primitive-border-light)] dark:border-[#4A383C] w-full">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--primitive-near-black)] dark:text-white truncate">
            {pageTitle}
          </h1>
          <div className="flex items-center gap-4 flex-shrink-0">
            {admin && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                <div className="w-6 h-6 rounded-full bg-[#7B3F57] text-white flex items-center justify-center text-xs font-semibold">
                  {(admin.name || admin.email || 'A')[0].toUpperCase()}
                </div>
                <span className="text-xs font-medium text-[var(--primitive-near-black)] dark:text-[#EADEDE] max-w-[160px] truncate">
                  {admin.name || admin.email}
                </span>
              </div>
            )}
            <button
              id="btn-theme-toggle"
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark mode"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2.5 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Page Inner Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
};

