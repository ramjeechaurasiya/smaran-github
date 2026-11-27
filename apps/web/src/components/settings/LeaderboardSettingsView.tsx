// apps/web/src/components/settings/LeaderboardSettingsView.tsx
// TASK P7-A: Settings section for Leaderboard Opt-in & Privacy Nickname

import React, { useState, useEffect } from 'react';
import { Trophy, ShieldCheck, Check, AlertCircle } from 'lucide-react';
import { api } from '../../lib/api.js';

interface LeaderboardSettingsViewProps {
  onSuccess?: (msg: string) => void;
  onError?: (err: string) => void;
}

export const LeaderboardSettingsView: React.FC<LeaderboardSettingsViewProps> = ({
  onSuccess,
  onError,
}) => {
  const [loading, setLoading] = useState(true);
  const [optedIn, setOptedIn] = useState(false);
  const [nickname, setNickname] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        setLoading(true);
        const settings = await api.leaderboard.getSettings();
        if (mounted) {
          setOptedIn(settings.opted_in);
          setNickname(settings.display_name || '');
        }
      } catch (err: any) {
        console.error('[LeaderboardSettingsView] failed to load:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleToggleOptIn = async (newVal: boolean) => {
    setOptedIn(newVal);
    if (!newVal) {
      // Opt out immediately
      try {
        setSaving(true);
        setErrorMsg(null);
        await api.leaderboard.updateSettings({ opted_in: false, display_name: '' });
        setSuccessMsg('You have opted out of the leaderboard.');
        if (onSuccess) onSuccess('You have opted out of the leaderboard.');
      } catch (err: any) {
        setErrorMsg(err.message || 'Failed to update setting');
        if (onError) onError(err.message || 'Failed to update setting');
      } finally {
        setSaving(false);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setErrorMsg(null);
      setSuccessMsg(null);

      const trimmed = nickname.trim();
      if (optedIn && (trimmed.length < 3 || trimmed.length > 20)) {
        throw new Error('Leaderboard nickname must be between 3 and 20 characters');
      }

      await api.leaderboard.updateSettings({
        opted_in: optedIn,
        display_name: trimmed,
      });

      setSuccessMsg(optedIn ? 'Leaderboard profile saved!' : 'Leaderboard settings updated.');
      if (onSuccess) onSuccess(optedIn ? 'Leaderboard profile saved!' : 'Leaderboard settings updated.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save settings');
      if (onError) onError(err.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div id="leaderboard-settings-loading-skeleton" className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] animate-pulse h-48" />
    );
  }

  return (
    <div id="leaderboard-settings-container" className="flex flex-col gap-6 max-w-2xl animate-fadeIn">
      <div className="flex flex-col gap-1">
        <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white flex items-center gap-2.5">
          <Trophy className="w-6 h-6 text-[#7B3F57] dark:text-[#FFB7C5]" />
          <span>Leaderboard & Privacy</span>
        </h2>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          Control whether you participate in the community leaderboard and how your name is shown.
        </p>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-sm flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-6">
        {/* Opt-in Toggle */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
              Participate in Leaderboard
            </span>
            <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              When enabled, other students can see your nickname, avatar, streak and points.
            </span>
          </div>

          <label htmlFor="switch-leaderboard-opt-in" className="relative inline-flex items-center cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              id="switch-leaderboard-opt-in"
              data-testid="switch-leaderboard-opt-in"
              checked={optedIn}
              onChange={(e) => handleToggleOptIn(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-hidden rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[12px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-[#7B3F57] dark:peer-checked:bg-[#FFB7C5]" />
          </label>
        </div>

        {/* Display Nickname Field */}
        {optedIn && (
          <div className="flex flex-col gap-2 pt-4 border-t border-[#E8DDE0] dark:border-[#4A383C]">
            <label htmlFor="input-leaderboard-name" className="text-xs font-bold text-[var(--primitive-ink)] dark:text-white">
              Display nickname (3 to 20 characters)
            </label>
            <input
              type="text"
              id="input-leaderboard-name"
              data-testid="input-leaderboard-name"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="e.g. StudyChampion"
              maxLength={20}
              className="min-h-[44px] px-3.5 py-2 rounded-xl text-sm bg-[#F7F1F3] dark:bg-[#2D2124] text-[var(--primitive-ink)] dark:text-white border border-[#E8DDE0] dark:border-[#4A383C] focus:ring-2 focus:ring-[#7B3F57] focus:outline-hidden"
            />
            <p className="text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              This is the only name other students will see. Never use your real full legal name.
            </p>
          </div>
        )}

        {/* Plain Language Privacy Note */}
        <div id="privacy-leaderboard-notice" className="p-4 rounded-xl bg-[#FFF0F4] dark:bg-[#3D2930] border border-[#E8DDE0] dark:border-[#4A383C] flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5] shrink-0 mt-0.5" />
          <p className="text-xs text-[#7B3F57] dark:text-[#FFB7C5]">
            Minors study here. Only your nickname, avatar, streak and points are shown to others. Your email, phone and real name are never displayed.
          </p>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          id="btn-save-leaderboard-settings"
          data-testid="btn-save-leaderboard-settings"
          disabled={saving || (optedIn && nickname.trim().length < 3)}
          className="min-h-[44px] self-start px-5 py-2.5 rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#241B1D] disabled:opacity-50 hover:opacity-90 transition-opacity cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save settings'}
        </button>
      </form>
    </div>
  );
};

