import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, BookOpen, RotateCcw, TrendingUp, Clock, CalendarCheck, Flame, Bell } from 'lucide-react';
import { Logo } from '../ui/Logo.js';
import { FocusTimerPanel } from '../panels/FocusTimerPanel.js';
import { TodaysPlanPanel } from '../panels/TodaysPlanPanel.js';
import { StreakXpPanel } from '../panels/StreakXpPanel.js';
import { NotificationsPanel } from '../panels/NotificationsPanel.js';
import { UserAvatar } from '../profile/UserAvatar.js';
import { api } from '../../lib/api.js';

import { ChapterOption, SavedSession } from '../panels/FocusTimerPanel.js';
import { PlannedTopic } from '../panels/TodaysPlanPanel.js';

export function computeAvatarInitials(firstName?: string, lastName?: string, fullName?: string): string {
  let first = (firstName || '').trim();
  let last = (lastName || '').trim();
  if (!first && fullName) {
    const parts = fullName.trim().split(/\s+/);
    first = parts[0] || '';
    last = parts.slice(1).join(' ') || '';
  }
  if (first && last) {
    return `${first[0]}${last[0]}`.toUpperCase();
  }
  if (first) {
    return first[0].toUpperCase();
  }
  return '';
}

interface AppShellProps {
  children: React.ReactNode;
  pageTitle?: string;
  streakDays?: number;
  bestStreakDays?: number;
  xp?: number;
  chapters?: ChapterOption[];
  focusSessions?: SavedSession[];
  plannedTopics?: PlannedTopic[];
  activePanel?: 'timer' | 'plan' | 'streak' | null;
  onActivePanelChange?: (panel: 'timer' | 'plan' | 'streak' | null) => void;
  user?: {
    firstName?: string;
    lastName?: string;
    fullName?: string;
    email?: string;
  } | null;
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  pageTitle = 'Home',
  streakDays = 0,
  bestStreakDays,
  xp = 0,
  chapters = [],
  focusSessions = [],
  plannedTopics = [],
  activePanel: propsActivePanel,
  onActivePanelChange,
  user,
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  // User profile state
  const [currentUser, setCurrentUser] = useState<{
    firstName?: string;
    lastName?: string;
    fullName?: string;
    email?: string;
    avatar_type?: 'photo' | 'emoji' | 'preset' | null;
    avatar_value?: string | null;
    avatar_bg?: string | null;
  } | null>(user as any || null);
  const [loadingUser, setLoadingUser] = useState<boolean>(!user || (!user.firstName && !user.fullName));

  useEffect(() => {
    if (user && (user.firstName || user.fullName)) {
      setCurrentUser(user as any);
      setLoadingUser(false);
      return;
    }

    let isMounted = true;
    setLoadingUser(true);
    api.auth
      .getMe()
      .then((res) => {
        if (isMounted && res.user) {
          setCurrentUser({
            firstName: res.user.first_name,
            lastName: res.user.last_name,
            fullName: res.user.full_name,
            email: res.user.email,
            avatar_type: (res.user as any).avatar_type || null,
            avatar_value: (res.user as any).avatar_value || null,
            avatar_bg: (res.user as any).avatar_bg || null,
          });
        } else if (isMounted) {
          navigate('/auth/login', { replace: true });
        }
      })
      .catch(() => {
        if (isMounted) {
          navigate('/auth/login', { replace: true });
        }
      })
      .finally(() => {
        if (isMounted) setLoadingUser(false);
      });

    const handleAvatarUpdate = (e: any) => {
      const detail = e.detail;
      if (detail && isMounted) {
        setCurrentUser((prev) =>
          prev
            ? {
                ...prev,
                avatar_type: detail.avatar_type ?? null,
                avatar_value: detail.avatar_value ?? null,
                avatar_bg: detail.avatar_bg ?? null,
              }
            : null
        );
      }
    };
    window.addEventListener('smaran:avatar-updated', handleAvatarUpdate);

    return () => {
      isMounted = false;
      window.removeEventListener('smaran:avatar-updated', handleAvatarUpdate);
    };
  }, [user]);

  const avatarInitials = computeAvatarInitials(
    currentUser?.firstName,
    currentUser?.lastName,
    currentUser?.fullName
  );

  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const updateHeaderH = () => {
      const h = el.offsetHeight || 64;
      document.documentElement.style.setProperty('--app-header-h', `${h}px`);
    };
    updateHeaderH();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateHeaderH);
      ro.observe(el);
    }
    window.addEventListener('resize', updateHeaderH);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateHeaderH);
    };
  }, []);
  const displayName = currentUser?.firstName || currentUser?.fullName?.split(' ')[0] || '';

  // Panels Open State
  const [internalActivePanel, setInternalActivePanel] = useState<'timer' | 'plan' | 'streak' | null>(null);
  const activePanel = propsActivePanel !== undefined ? propsActivePanel : internalActivePanel;
  const setActivePanel = (panel: 'timer' | 'plan' | 'streak' | null) => {
    if (onActivePanelChange) onActivePanelChange(panel);
    setInternalActivePanel(panel);
  };

  const [presetTimerChapterId, setPresetTimerChapterId] = useState<string>('');

  useEffect(() => {
    const handler = (e: any) => {
      const chId = e.detail?.chapterId || '';
      setPresetTimerChapterId(chId);
      setActivePanel('timer');
    };
    window.addEventListener('smaran:open-focus-timer', handler);
    return () => window.removeEventListener('smaran:open-focus-timer', handler);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('panel') === 'timer') {
      setActivePanel('timer');
    }
  }, [location.search]);

  // Notifications popover state
  const [isNotificationsOpen, setIsNotificationsOpen] = useState<boolean>(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);

  useEffect(() => {
    let mounted = true;
    api.notifications
      .get()
      .then((res) => {
        if (mounted && res) {
          setUnreadNotificationsCount(res.unread_count || 0);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Timer running state reported from FocusTimerPanel or persisted in localStorage
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.isTimerRunning && parsed.startTimestamp) {
          const now = Date.now();
          const elapsed = (parsed.elapsedAtPause || 0) + Math.floor((now - parsed.startTimestamp) / 1000);
          if (parsed.timerMode === 'stopwatch') return true;
          return Math.max(0, (parsed.timerDuration || 25 * 60) - elapsed) > 0;
        }
      }
    } catch {}
    return false;
  });

  const [runningTime, setRunningTime] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.isTimerRunning && parsed.startTimestamp) {
          const now = Date.now();
          const elapsed = (parsed.elapsedAtPause || 0) + Math.floor((now - parsed.startTimestamp) / 1000);
          if (parsed.timerMode === 'stopwatch') {
            const m = Math.floor(elapsed / 60);
            const s = elapsed % 60;
            return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
          } else {
            const remaining = Math.max(0, (parsed.timerDuration || 25 * 60) - elapsed);
            const m = Math.floor(remaining / 60);
            const s = remaining % 60;
            return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
          }
        }
      }
    } catch {}
    return '25:00';
  });

  const [timerChapterName, setTimerChapterName] = useState<string>('');

  // Sync running timer from server /api/timer on initial mount
  useEffect(() => {
    let mounted = true;
    api.timer
      .get()
      .then((res) => {
        if (!mounted) return;
        if (res && res.timer) {
          setIsTimerRunning(!res.timer.is_paused);
          setTimerChapterName(res.timer.chapter?.name || '');
          if (res.timer.mode === 'stopwatch') {
            const m = Math.floor(res.timer.elapsed_seconds / 60);
            const s = res.timer.elapsed_seconds % 60;
            setRunningTime(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
          } else {
            const target = res.timer.target_seconds || 1500;
            const remaining = Math.max(0, target - res.timer.elapsed_seconds);
            const m = Math.floor(remaining / 60);
            const s = remaining % 60;
            setRunningTime(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
          }
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Keep runningTime updated when timer is running
  useEffect(() => {
    if (!isTimerRunning) return;
    const interval = setInterval(() => {
      try {
        const saved = localStorage.getItem('smaran_timer_state');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.isTimerRunning && parsed.startTimestamp) {
            const now = Date.now();
            const elapsed = (parsed.elapsedAtPause || 0) + Math.floor((now - parsed.startTimestamp) / 1000);
            if (parsed.timerMode === 'stopwatch') {
              const m = Math.floor(elapsed / 60);
              const s = elapsed % 60;
              setRunningTime(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
            } else {
              const remaining = Math.max(0, (parsed.timerDuration || 25 * 60) - elapsed);
              const m = Math.floor(remaining / 60);
              const s = remaining % 60;
              setRunningTime(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
              if (remaining === 0) {
                setIsTimerRunning(false);
              }
            }
          }
        }
      } catch {}
    }, 500);
    return () => clearInterval(interval);
  }, [isTimerRunning]);

  const navItems = [
    { key: 'home', label: 'Home', icon: Home, path: '/app', available: true },
    { key: 'study', label: 'Study', icon: BookOpen, path: '/study', available: true },
    { key: 'revise', label: 'Revise', icon: RotateCcw, path: '/revise', available: true },
    { key: 'progress', label: 'Progress', icon: TrendingUp, path: '/progress', available: true },
  ];

  const isNavItemActive = (key: string) => {
    if (key === 'home') {
      return (
        (location.pathname === '/app' || location.pathname === '/') &&
        !location.pathname.startsWith('/study') &&
        !location.pathname.startsWith('/revise') &&
        !location.pathname.startsWith('/progress') &&
        !location.pathname.startsWith('/mistakes') &&
        !location.pathname.startsWith('/recall') &&
        !location.pathname.startsWith('/reports') &&
        pageTitle !== 'Study'
      );
    }
    if (key === 'study') {
      return (
        location.pathname.startsWith('/study') ||
        location.pathname.startsWith('/app/study') ||
        pageTitle === 'Study'
      );
    }
    if (key === 'revise') {
      return (
        location.pathname.startsWith('/revise') ||
        location.pathname.startsWith('/app/revise') ||
        location.pathname.startsWith('/mistakes') ||
        location.pathname.startsWith('/app/mistakes') ||
        location.pathname.startsWith('/recall') ||
        location.pathname.startsWith('/app/recall') ||
        pageTitle === 'Revise' ||
        pageTitle === 'Mistake Notebook' ||
        pageTitle === 'Quick Recall'
      );
    }
    if (key === 'progress') {
      return (
        location.pathname.startsWith('/progress') ||
        location.pathname.startsWith('/app/progress') ||
        location.pathname.startsWith('/reports') ||
        location.pathname.startsWith('/app/reports') ||
        pageTitle === 'Progress' ||
        pageTitle === 'Study Activity Heatmap' ||
        pageTitle === 'Weekly Study Report'
      );
    }
    return false;
  };

  const handleLogout = async () => {
    try {
      Object.keys(sessionStorage).forEach((k) => {
        if (k.startsWith('smaran_onboarding_draft')) sessionStorage.removeItem(k);
      });
      await api.auth.logout();
      navigate('/auth/login', { replace: true });
    } catch {
      navigate('/auth/login', { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-[var(--primitive-surface-light)] dark:bg-[var(--primitive-surface-dark)] text-[var(--primitive-ink)] dark:text-[var(--primitive-off-white)] flex flex-col md:flex-row transition-colors">
      {/* 1. Left Menu Rail (Desktop 88px wide #88:10929) */}
      <aside className="hidden md:flex flex-col items-center justify-between w-[88px] h-screen sticky top-0 bg-white dark:bg-[#1E1719] border-r border-[#E8DDE0] dark:border-[#4A383C] py-3.5 px-2 shrink-0 z-40 select-none">
        {/* Brand Logo at top */}
        <div className="flex flex-col items-center gap-6 w-full">
          <button
            type="button"
            onClick={() => navigate('/app')}
            className="w-13 h-13 rounded-2xl flex items-center justify-center hover:opacity-90 transition-opacity focus:outline-none"
            title="Smaran Home"
          >
            <Logo variant="symbol" className="w-11 h-11" dataTestId="sidebar-logo" />
          </button>

          {/* Primary Menu (4 items) */}
          <nav className="flex flex-col items-center gap-2 w-full">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = isNavItemActive(item.key);
              if (!item.available) {
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled
                    className="w-full py-2.5 px-1 rounded-xl flex flex-col items-center justify-center gap-1 opacity-50 cursor-not-allowed text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] select-none min-h-[44px] min-w-[44px]"
                    title={`${item.label} (Coming soon)`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="text-[11px] leading-none">{item.label}</span>
                  </button>
                );
              }
              return (
                <button
                  key={item.key}
                  id={`nav-${item.key}`}
                  data-testid={`nav-${item.key}`}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`w-full py-2.5 px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-all min-h-[44px] min-w-[44px] ${
                    isActive
                      ? 'bg-[#F2C7C7] dark:bg-[#4D313A] text-[#7B3F57] dark:text-[#FFB7C5] font-semibold'
                      : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-[#F7F1F3] dark:hover:bg-[#2E2325]'
                  }`}
                  title={item.label}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="text-[11px] leading-none">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Profile Item at bottom */}
        <div className="flex flex-col items-center gap-3 w-full pb-1">
          <button
            id="sidebar-profile-btn"
            data-testid="sidebar-profile-btn"
            type="button"
            onClick={() => navigate('/settings')}
            className="w-full py-2 px-1 rounded-xl flex flex-col items-center gap-1 text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-[#F7F1F3] dark:hover:bg-[#2E2325] transition-colors"
            title="Settings & Profile"
            aria-label={displayName ? `Settings & Profile (${displayName})` : 'Settings & Profile'}
          >
            {loadingUser ? (
              <div
                id="sidebar-profile-skeleton"
                data-testid="profile-avatar-skeleton"
                className="w-9 h-9 rounded-full bg-[#E8DDE0] dark:bg-[#4A383C] animate-pulse"
              />
            ) : (
              <UserAvatar
                id="sidebar-profile-avatar"
                data-testid="sidebar-profile-avatar"
                avatarType={currentUser?.avatar_type}
                avatarValue={currentUser?.avatar_value}
                avatarBg={currentUser?.avatar_bg}
                initials={avatarInitials}
                size="sm"
                className="w-9 h-9"
              />
            )}
            <span className="text-[11px] leading-none">Settings</span>
          </button>
          <button
            id="sidebar-logout-btn"
            type="button"
            onClick={handleLogout}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-red-500 hover:underline transition-colors"
            title="Log out"
          >
            Logout
          </button>
        </div>
      </aside>

      {/* 2. Main Content Container */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (64px high #88:10967) */}
        <header
          ref={headerRef}
          id="app-header"
          className="h-16 px-4 sm:px-8 bg-white dark:bg-[#1E1719] border-b border-[#E8DDE0] dark:border-[#4A383C] flex items-center justify-between sticky top-0 z-30 select-none transition-colors"
        >
          <div className="flex items-center gap-3">
            {/* Topbar Logo */}
            <div className="flex items-center gap-2">
              <Logo variant="full" className="h-8 w-auto" dataTestId="brand-logo" />
            </div>
            <h1 className="font-display font-bold text-xl sm:text-2xl text-[var(--primitive-ink)] dark:text-white">
              {pageTitle}
            </h1>
          </div>

          {/* Top Bar Panels Triggers (44x44 icon-only buttons per WCAG 2.5.5) */}
          <div className="flex items-center gap-2">
            {/* Focus Timer Trigger */}
            {isTimerRunning ? (
              <button
                id="topbar-timer-running-pill"
                data-testid="topbar-timer-running-pill"
                type="button"
                onClick={() => setActivePanel(activePanel === 'timer' ? null : 'timer')}
                className={`min-h-[44px] px-2.5 rounded-[10px] border border-[#E8DDE0] dark:border-[#4A383C] bg-[#F2C7C7] dark:bg-[#4D313A] text-[#241B1D] dark:text-[#FFB7C5] flex items-center justify-center gap-1.5 font-bold text-xs shadow-xs transition-all ${
                  activePanel === 'timer' ? 'ring-2 ring-[#7B3F57]' : ''
                }`}
                title={`Focus timer (${runningTime}${timerChapterName ? ` · ${timerChapterName}` : ''})`}
                aria-label={`Focus timer (${runningTime}${timerChapterName ? ` · ${timerChapterName}` : ''})`}
              >
                <Clock className="w-4 h-4 shrink-0" />
                <span className="font-sans font-bold">{runningTime}</span>
              </button>
            ) : (
              <button
                id="topbar-focus-timer-btn"
                data-testid="topbar-focus-timer-btn"
                type="button"
                onClick={() => setActivePanel(activePanel === 'timer' ? null : 'timer')}
                className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-[10px] border flex items-center justify-center transition-all ${
                  activePanel === 'timer'
                    ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                    : 'bg-transparent border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#7B3F57]'
                }`}
                title="Focus timer"
                aria-label="Focus timer"
              >
                <Clock className="w-[18px] h-[18px]" />
              </button>
            )}

            {/* Today's Plan Trigger */}
            <button
              id="topbar-todays-plan-btn"
              data-testid="topbar-todays-plan-btn"
              type="button"
              onClick={() => setActivePanel(activePanel === 'plan' ? null : 'plan')}
              className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-[10px] border flex items-center justify-center transition-all ${
                activePanel === 'plan'
                  ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                  : 'bg-transparent border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#7B3F57]'
              }`}
              title="Today's plan"
              aria-label="Today's plan"
            >
              <CalendarCheck className="w-[18px] h-[18px]" />
            </button>

            {/* Streak & XP Trigger */}
            <button
              id="topbar-streak-xp-btn"
              data-testid="topbar-streak-xp-btn"
              type="button"
              onClick={() => setActivePanel(activePanel === 'streak' ? null : 'streak')}
              className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-[10px] border flex items-center justify-center transition-all ${
                activePanel === 'streak'
                  ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                  : 'bg-transparent border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#7B3F57]'
              }`}
              title="Streak and XP"
              aria-label="Streak and XP"
            >
              <Flame className="w-[18px] h-[18px]" />
            </button>

            {/* In-app Notifications Bell */}
            <button
              id="topbar-notifications-btn"
              data-testid="topbar-notifications-btn"
              type="button"
              onClick={() => setIsNotificationsOpen((prev) => !prev)}
              className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-[10px] border flex items-center justify-center transition-all relative ${
                isNotificationsOpen
                  ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5]'
                  : 'bg-transparent border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:border-[#7B3F57]'
              }`}
              title="Notifications"
              aria-label="Notifications"
            >
              <Bell className="w-[18px] h-[18px]" />
              {unreadNotificationsCount > 0 && (
                <span
                  id="topbar-notifications-badge"
                  data-testid="topbar-notifications-badge"
                  className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[#7B3F57] dark:bg-[#FFB7C5] ring-2 ring-white dark:ring-[#241B1D]"
                />
              )}
            </button>
          </div>

          {/* Floating Panels Container */}
          <NotificationsPanel
            isOpen={isNotificationsOpen}
            onClose={() => setIsNotificationsOpen(false)}
            onUnreadCountChange={(cnt) => setUnreadNotificationsCount(cnt)}
          />

          <FocusTimerPanel
            isOpen={activePanel === 'timer'}
            onClose={() => setActivePanel(null)}
            availableChapters={chapters}
            plannedTopics={plannedTopics}
            savedSessions={focusSessions}
            presetChapterId={presetTimerChapterId}
            onTimerStateChange={(running: boolean, formatted: string, chapterName?: string) => {
              setIsTimerRunning(running);
              setRunningTime(formatted);
              if (chapterName !== undefined) {
                setTimerChapterName(chapterName);
              }
            }}
          />

          <TodaysPlanPanel
            isOpen={activePanel === 'plan'}
            onClose={() => setActivePanel(null)}
            plannedTopics={plannedTopics}
          />

          <StreakXpPanel
            isOpen={activePanel === 'streak'}
            onClose={() => setActivePanel(null)}
            streakDays={streakDays}
            bestStreakDays={bestStreakDays}
            xp={xp}
          />
        </header>

        {/* Page Content */}
        <main className="flex-1 pb-20 md:pb-8 min-w-0">{children}</main>
      </div>

      {/* 3. Mobile Bottom Navigation Bar (390px, 5 items) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-white dark:bg-[#1E1719] border-t border-[#E8DDE0] dark:border-[#4A383C] flex items-center justify-around px-2 z-40 select-none">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = isNavItemActive(item.key);
          if (!item.available) {
            return (
              <button
                key={item.key}
                type="button"
                disabled
                className="h-full min-h-[44px] flex flex-col items-center justify-center flex-1 py-1 opacity-50 cursor-not-allowed text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] select-none"
                title={`${item.label} (Coming soon)`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="text-[10px] mt-0.5">{item.label}</span>
              </button>
            );
          }
          return (
            <button
              key={item.key}
              id={`mobile-nav-${item.key}`}
              data-testid={`mobile-nav-${item.key}`}
              type="button"
              onClick={() => navigate(item.path)}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center flex-1 py-1 transition-colors ${
                isActive
                  ? 'text-[#7B3F57] dark:text-[#FFB7C5] font-semibold'
                  : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-[10px] mt-0.5">{item.label}</span>
            </button>
          );
        })}
        <button
          id="mobile-profile-btn"
          data-testid="mobile-profile-btn"
          type="button"
          onClick={() => navigate('/settings')}
          className="h-full min-h-[44px] flex flex-col items-center justify-center flex-1 py-1 text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]"
          title={displayName ? `Settings & Profile (${displayName})` : 'Profile'}
        >
          {loadingUser ? (
            <div
              id="mobile-profile-skeleton"
              data-testid="mobile-avatar-skeleton"
              className="w-6 h-6 rounded-full bg-[#E8DDE0] dark:bg-[#4A383C] animate-pulse"
            />
          ) : (
            <UserAvatar
              id="mobile-profile-avatar"
              data-testid="mobile-profile-avatar"
              avatarType={currentUser?.avatar_type}
              avatarValue={currentUser?.avatar_value}
              avatarBg={currentUser?.avatar_bg}
              initials={avatarInitials}
              size="xs"
              className="w-6 h-6"
            />
          )}
          <span className="text-[10px] mt-0.5">Profile</span>
        </button>
      </nav>
    </div>
  );
};
