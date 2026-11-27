import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Circle, Sparkles, Edit3, ArrowRight, AlertCircle, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api.js';
import { sanitizeRedirectPath } from '../../lib/safeRedirect.js';
import { ProfileCompletionRing } from './ProfileCompletionRing.js';

interface ProfileCompletionData {
  completion_pct: number;
  completed_count: number;
  total_count: number;
  items: Record<string, boolean>;
  profile: {
    first_name: string;
    last_name: string;
    class_grade: string;
    exam_type: string;
    target_exam_date: string | null;
    avatar_choice: string | null;
    photo_file_id: string | null;
    daily_study_goal_minutes: number | null;
    days_until_target: number | null;
  };
  xp_awarded_already: boolean;
}

const CHECKLIST_METADATA: Array<{
  key: string;
  label: string;
  actionText: string;
  description: string;
  actionRoute?: string;
}> = [
  {
    key: 'photo_avatar',
    label: 'Profile avatar chosen',
    actionText: 'Choose avatar',
    description: 'Pick an avatar that represents your study persona',
  },
  {
    key: 'full_name',
    label: 'First & last name',
    actionText: 'Add name',
    description: 'Personalize your greeting and certificates',
  },
  {
    key: 'class_grade',
    label: 'Class or study grade',
    actionText: 'Set class',
    description: 'Ensure accurate syllabus recommendations',
  },
  {
    key: 'exam_target',
    label: 'Target competitive exam',
    actionText: 'Select exam',
    description: 'Tailors your revision priority and countdowns',
  },
  {
    key: 'target_exam_date',
    label: 'Target exam date',
    actionText: 'Set date',
    description: 'Enables days-to-go timer and pacing plan',
  },
  {
    key: 'daily_goal',
    label: 'Daily study goal',
    actionText: 'Set goal (min)',
    description: 'Target minutes per day for consistency',
  },
  {
    key: 'study_pack',
    label: 'Generate first study pack',
    actionText: 'Create pack',
    description: 'Upload notes or build flashcards & quizzes',
    actionRoute: '/study',
  },
  {
    key: 'focus_session',
    label: 'Complete first focus session',
    actionText: 'Start timer',
    description: 'Log at least one Pomodoro or deep study block',
    actionRoute: '/',
  },
];

interface ProfileCompletionCardProps {
  onProfileUpdated?: () => void;
  onOpenAvatarPicker?: () => void;
  compact?: boolean;
}

export const ProfileCompletionCard: React.FC<ProfileCompletionCardProps> = ({
  onProfileUpdated,
  onOpenAvatarPicker,
  compact = false,
}) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<ProfileCompletionData | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);
  const [editingItem, setEditingItem] = useState<string | null>(null);

  // Edit form state
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editExamDate, setEditExamDate] = useState('');
  const [editDailyGoal, setEditDailyGoal] = useState<number>(45);
  const [editAvatar, setEditAvatar] = useState('owl');
  const [editClassGrade, setEditClassGrade] = useState('Class 12');
  const [editExamType, setEditExamType] = useState('JEE Main');
  const [saving, setSaving] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const tomorrowStr = new Date(Date.now() + 86400000).toISOString().split('T')[0];

  const loadCompletion = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const res = await api.user.getProfileCompletion();
      setData(res);
      setEditFirstName(res.profile.first_name || '');
      setEditLastName(res.profile.last_name || '');
      setEditExamDate(res.profile.target_exam_date || '');
      setEditDailyGoal(res.profile.daily_study_goal_minutes || 45);
      setEditAvatar(res.profile.avatar_choice || 'owl');
      setEditClassGrade(res.profile.class_grade || 'Class 12');
      setEditExamType(res.profile.exam_type || 'JEE Main');

      if (res.completion_pct === 100 && !res.xp_awarded_already) {
        setShowCelebration(true);
      }
    } catch (err: any) {
      console.error('Failed to load profile completion:', err);
      setLoadError(err.message || 'Failed to load profile completion');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCompletion();
  }, [loadCompletion]);

  useEffect(() => {
    const handleUpdate = () => {
      loadCompletion();
    };
    window.addEventListener('smaran:avatar-updated', handleUpdate);
    window.addEventListener('smaran:profile-updated', handleUpdate);
    return () => {
      window.removeEventListener('smaran:avatar-updated', handleUpdate);
      window.removeEventListener('smaran:profile-updated', handleUpdate);
    };
  }, [loadCompletion]);

  const handleSaveProfile = async (updates: any) => {
    try {
      setSaving(true);
      setUpdateError(null);
      const res = await api.user.updateProfile(updates);
      if (res.completion.just_completed_100) {
        setShowCelebration(true);
      }
      setEditingItem(null);
      await loadCompletion();
      if (onProfileUpdated) onProfileUpdated();
    } catch (err: any) {
      console.error('Failed to update profile:', err);
      setUpdateError(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div
        id="profile-loading-skeleton"
        data-testid="profile-loading-skeleton"
        className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] animate-pulse h-40"
      />
    );
  }

  if (loadError || !data) {
    return (
      <div
        id="profile-error-state"
        data-testid="profile-error-state"
        className="p-6 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 flex flex-col items-center justify-center gap-3 text-center"
      >
        <AlertCircle className="w-8 h-8 text-red-600 dark:text-red-400" />
        <h4 className="font-bold text-base text-red-800 dark:text-red-200">Unable to load profile completion</h4>
        <p className="text-xs text-red-700 dark:text-red-300 max-w-sm">{loadError || 'An error occurred'}</p>
        <button
          type="button"
          id="btn-retry-profile"
          data-testid="btn-retry-profile"
          onClick={loadCompletion}
          className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const pct = data.completion_pct;

  if (compact) {
    // Compact widget on Home page
    if (pct === 100) return null; // Disappears when 100% per SPEC

    return (
      <div
        id="card-profile-completion-nudge"
        data-testid="card-profile-completion-nudge"
        onClick={() => navigate('/settings?tab=profile')}
        className="p-4 sm:p-5 rounded-2xl bg-[#FFF0F4] dark:bg-[#3D2930] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex items-center justify-between gap-3.5 sm:gap-4 cursor-pointer hover:shadow-md transition-all"
      >
        <div id="profile-completion-card" data-testid="profile-completion-card" className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
          <ProfileCompletionRing
            percent={pct}
            size={64}
            ringId="profile-completion-ring"
            pctId="profile-completion-pct"
          />

          <div className="flex flex-col min-w-0">
            <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white leading-tight">
              Complete your profile ({data.completed_count}/{data.total_count} steps)
            </span>
            <span className="text-xs text-[#7B3F57] dark:text-[#FFB7C5] leading-normal">
              Reach 100% to unlock a 50 XP study booster bonus!
            </span>
          </div>
        </div>

        <button
          type="button"
          className="min-h-[44px] flex items-center gap-1 text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] shrink-0 cursor-pointer"
        >
          <span>Complete</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // Full Screen 18 Profile Completion Card
  return (
    <div
      id="profile-completion-card"
      data-testid="profile-completion-card"
      className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-6"
    >
      {/* 100% Celebration Banner */}
      {(showCelebration || (pct === 100 && !data.xp_awarded_already)) && (
        <div
          id="profile-celebration"
          data-testid="profile-celebration"
          className="p-4 rounded-xl bg-gradient-to-r from-amber-100 to-rose-100 dark:from-amber-950/40 dark:to-rose-950/40 border border-amber-300 dark:border-amber-700 flex items-center justify-between gap-3 animate-fadeIn"
        >
          <div className="flex items-center gap-3">
            <Sparkles className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <span className="font-bold text-sm text-amber-900 dark:text-amber-200">
                Congratulations! Profile 100% Complete!
              </span>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                You've earned <strong>+50 XP</strong> for setting up your full study workspace.
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-amber-500 text-white font-bold text-xs shrink-0">
            +50 XP Awarded
          </span>
        </div>
      )}

      {/* Header with Circular Meter */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1 min-w-0 flex-1">
          <h3
            id="profile-completion-title"
            data-testid="profile-completion-title"
            className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white"
          >
            Profile Setup & Readiness
          </h3>
          <p className="text-xs sm:text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Complete all 8 items to optimize your AI revision pacing and earn 50 XP.
          </p>
        </div>

        {/* Circular SVG Meter */}
        <ProfileCompletionRing
          percent={pct}
          size={72}
          ringId="profile-completion-ring"
          pctId="profile-completion-pct"
        />
      </div>

      {/* 8-Item Checklist */}
      <div
        id="profile-checklist"
        data-testid="profile-checklist"
        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
      >
        {CHECKLIST_METADATA.map((item) => {
          const isDone = Boolean(data.items[item.key]);
          const isEditing = editingItem === item.key;

          return (
            <div
              key={item.key}
              id={`item-${item.key}`}
              data-testid={`item-${item.key}`}
              data-completed={isDone ? 'true' : 'false'}
              className={`p-4 rounded-xl border flex flex-col justify-between gap-2.5 transition-all ${
                isDone
                  ? 'bg-[#F7FBF8] dark:bg-[#1A261E] border-emerald-200 dark:border-emerald-900/60'
                  : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {isDone ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="w-5 h-5 text-gray-400 dark:text-gray-600 shrink-0" />
                  )}
                  <span className={`font-bold text-xs sm:text-sm ${isDone ? 'text-emerald-900 dark:text-emerald-200' : 'text-[var(--primitive-ink)] dark:text-white'}`}>
                    {item.label}
                  </span>
                </div>

                {!isDone && !isEditing && (
                  <button
                    type="button"
                    onClick={() => {
                      if (item.key === 'photo_avatar' && onOpenAvatarPicker) {
                        onOpenAvatarPicker();
                      } else if (item.actionRoute) {
                        navigate(sanitizeRedirectPath(item.actionRoute, '/settings?tab=profile'));
                      } else {
                        setEditingItem(item.key);
                      }
                    }}
                    className="min-h-[44px] flex items-center text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline shrink-0 cursor-pointer"
                  >
                    {item.actionText} →
                  </button>
                )}
                {isDone && !item.actionRoute && (
                  <button
                    type="button"
                    onClick={() => {
                      if (item.key === 'photo_avatar' && onOpenAvatarPicker) {
                        onOpenAvatarPicker();
                      } else {
                        setEditingItem(item.key);
                      }
                    }}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
                    title="Edit"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <p className="text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9] pl-7.5">
                {item.description}
              </p>

              {/* Inline editor when user clicks action */}
              {isEditing && (
                <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-800 flex flex-col gap-2">
                  {item.key === 'full_name' && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="First name"
                        value={editFirstName}
                        onChange={(e) => setEditFirstName(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#171214] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white"
                      />
                      <input
                        type="text"
                        placeholder="Last name"
                        value={editLastName}
                        onChange={(e) => setEditLastName(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#171214] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={saving || !editFirstName.trim()}
                        onClick={() => handleSaveProfile({ first_name: editFirstName, last_name: editLastName })}
                        className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] disabled:opacity-50 cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  )}

                  {item.key === 'target_exam_date' && (
                    <div className="flex flex-col gap-1">
                      <div className="flex gap-2">
                        <input
                          type="date"
                          id="input-target-exam-date"
                          data-testid="input-target-exam-date"
                          min={tomorrowStr}
                          value={editExamDate}
                          onChange={(e) => {
                            setEditExamDate(e.target.value);
                            setUpdateError(null);
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#171214] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white"
                        />
                        <button
                          type="button"
                          id="btn-save-target-exam-date"
                          data-testid="btn-save-target-exam-date"
                          disabled={saving || !editExamDate}
                          onClick={() => handleSaveProfile({ target_exam_date: editExamDate })}
                          className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] disabled:opacity-50 cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                      {updateError && (
                        <p id="exam-date-error" data-testid="exam-date-error" className="text-xs text-rose-600 dark:text-rose-400">
                          {updateError}
                        </p>
                      )}
                    </div>
                  )}

                  {item.key === 'daily_goal' && (
                    <div className="flex gap-2 items-center">
                      <input
                        type="number"
                        min="10"
                        max="360"
                        value={editDailyGoal}
                        onChange={(e) => setEditDailyGoal(Number(e.target.value))}
                        className="w-24 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#171214] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white"
                      />
                      <span className="text-xs text-gray-500">minutes</span>
                      <button
                        type="button"
                        disabled={saving || editDailyGoal <= 0}
                        onClick={() => handleSaveProfile({ daily_study_goal_minutes: editDailyGoal })}
                        className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] disabled:opacity-50 cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  )}

                  {item.key === 'photo_avatar' && (
                    <div className="flex gap-2 items-center flex-wrap">
                      {['owl', 'fox', 'lion', 'panda', 'tiger'].map((av) => (
                        <button
                          key={av}
                          type="button"
                          onClick={() => setEditAvatar(av)}
                          className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium border capitalize cursor-pointer ${
                            editAvatar === av
                              ? 'bg-[#7B3F57] text-white border-[#7B3F57]'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
                          }`}
                        >
                          {av}
                        </button>
                      ))}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSaveProfile({ avatar_choice: editAvatar })}
                        className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] disabled:opacity-50 cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  )}

                  {item.key === 'class_grade' && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="e.g. Class 12"
                        value={editClassGrade}
                        onChange={(e) => setEditClassGrade(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#171214] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={saving || !editClassGrade.trim()}
                        onClick={() => handleSaveProfile({ class_grade: editClassGrade })}
                        className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] disabled:opacity-50 cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  )}

                  {item.key === 'exam_target' && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="e.g. JEE Main"
                        value={editExamType}
                        onChange={(e) => setEditExamType(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-[#171214] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={saving || !editExamType.trim()}
                        onClick={() => handleSaveProfile({ exam_type: editExamType })}
                        className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] disabled:opacity-50 cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="min-h-[44px] flex items-center text-[11px] text-gray-500 hover:underline self-start cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

