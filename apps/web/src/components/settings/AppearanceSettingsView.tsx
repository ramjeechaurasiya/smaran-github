import React, { useState, useEffect } from 'react';
import { Sun, Moon, Monitor, Check } from 'lucide-react';

type ThemeMode = 'light' | 'dark' | 'system';

export const AppearanceSettingsView: React.FC = () => {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('smaran_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return 'system';
  });

  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  // Apply theme to document
  const applyTheme = (mode: ThemeMode) => {
    const isDark =
      mode === 'dark' ||
      (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
    }
  };

  const handleSelectTheme = (mode: ThemeMode) => {
    setTheme(mode);
    if (mode === 'system') {
      localStorage.removeItem('smaran_theme');
    } else {
      localStorage.setItem('smaran_theme', mode);
    }
    applyTheme(mode);
    showFeedback('Theme preference saved');
  };

  const showFeedback = (msg: string) => {
    setSavedFeedback(msg);
    setTimeout(() => setSavedFeedback(null), 3000);
  };

  useEffect(() => {
    if (theme === 'system') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = () => applyTheme('system');
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    }
  }, [theme]);

  return (
    <div id="appearance-settings-view" data-testid="appearance-settings-view" className="flex flex-col gap-6 animate-fadeIn">
      <div>
        <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
          Appearance and language
        </h2>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
          Customize your visual comfort and color theme.
        </p>
      </div>

      {savedFeedback && (
        <div
          id="appearance-feedback"
          className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2 animate-fadeIn"
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{savedFeedback}</span>
        </div>
      )}

      {/* Theme Selection Card */}
      <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-xs flex flex-col gap-4">
        <div>
          <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
            Interface Theme
          </h3>
          <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-0.5">
            Choose light or dark mode, or automatically synchronize with your device preferences.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          {/* Light Theme */}
          <button
            type="button"
            id="theme-btn-light"
            data-testid="theme-btn-light"
            onClick={() => handleSelectTheme('light')}
            className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all min-h-[44px] cursor-pointer ${
              theme === 'light'
                ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-xs'
                : 'bg-[#FAF5F7] dark:bg-[#2E2325] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9BEC0]'
            }`}
          >
            <div className="p-2 rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
              <Sun className="w-5 h-5" />
            </div>
            <div className="flex flex-col flex-1 gap-0.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                  Light
                </span>
                {theme === 'light' && <Check className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />}
              </div>
              <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Bright background for well-lit rooms.
              </span>
            </div>
          </button>

          {/* Dark Theme */}
          <button
            type="button"
            id="theme-btn-dark"
            data-testid="theme-btn-dark"
            onClick={() => handleSelectTheme('dark')}
            className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all min-h-[44px] cursor-pointer ${
              theme === 'dark'
                ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-xs'
                : 'bg-[#FAF5F7] dark:bg-[#2E2325] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9BEC0]'
            }`}
          >
            <div className="p-2 rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
              <Moon className="w-5 h-5" />
            </div>
            <div className="flex flex-col flex-1 gap-0.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                  Dark
                </span>
                {theme === 'dark' && <Check className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />}
              </div>
              <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Reduced eye strain for nighttime study.
              </span>
            </div>
          </button>

          {/* System Theme */}
          <button
            type="button"
            id="theme-btn-system"
            data-testid="theme-btn-system"
            onClick={() => handleSelectTheme('system')}
            className={`p-4 rounded-xl border text-left flex items-start gap-3 transition-all min-h-[44px] cursor-pointer ${
              theme === 'system'
                ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-2 border-[#7B3F57] dark:border-[#FFB7C5] shadow-xs'
                : 'bg-[#FAF5F7] dark:bg-[#2E2325] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#C9BEC0]'
            }`}
          >
            <div className="p-2 rounded-lg bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300 shrink-0">
              <Monitor className="w-5 h-5" />
            </div>
            <div className="flex flex-col flex-1 gap-0.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                  System
                </span>
                {theme === 'system' && <Check className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />}
              </div>
              <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Match operating system setting automatically.
              </span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
