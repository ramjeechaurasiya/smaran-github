import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { BookmarkCheck, Check, AlertCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell.js';
import { api } from '../../lib/api.js';
import {
  deriveEligibleOptions,
  EligibleExamOption,
  getStudentTypeLabel,
} from '@smaran/shared';
import { RemindersSettingsView } from '../../components/settings/RemindersSettingsView.js';
import { ProfileCompletionCard } from '../../components/profile/ProfileCompletionCard.js';
import { UserAvatar } from '../../components/profile/UserAvatar.js';
import { AvatarPickerPanel } from '../../components/profile/AvatarPickerPanel.js';
import { AiUsageView } from '../../components/settings/AiUsageView.js';
import { LeaderboardSettingsView } from '../../components/settings/LeaderboardSettingsView.js';
import { LoginActivityView } from '../../components/settings/LoginActivityView.js';
import { AccountSecurityView } from '../../components/settings/AccountSecurityView.js';
import { TwoFactorSetupView } from '../../components/settings/TwoFactorSetupView.js';
import { PrivacyDataView } from '../../components/settings/PrivacyDataView.js';
import { AppearanceSettingsView } from '../../components/settings/AppearanceSettingsView.js';
import { AccountEmailView } from '../../components/settings/AccountEmailView.js';
import { setActiveExam } from '../../lib/examScopeStore.js';

interface SettingsPageProps {
  defaultTab?: 'profile' | 'settings';
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ defaultTab }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const tabParam = searchParams.get('tab') as 'profile' | 'settings' | null;
  const sectionParam = searchParams.get('section');
  const initialTab =
    tabParam ||
    defaultTab ||
    (location.pathname.includes('/profile') ? 'profile' : 'settings');
  const [activeMainTab, setActiveMainTab] = useState<'profile' | 'settings'>(initialTab);
  type SettingsSection = 'exam' | 'reminders' | 'appearance' | 'account' | 'ai' | 'leaderboard' | 'devices' | 'security' | '2fa' | 'privacy';
  const validSections: SettingsSection[] = ['exam', 'reminders', 'appearance', 'account', 'ai', 'leaderboard', 'devices', 'security', '2fa', 'privacy'];
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSection>(
    validSections.includes(sectionParam as any) ? (sectionParam as SettingsSection) : 'exam'
  );

  const handleSelectSection = (sec: SettingsSection) => {
    setSettingsSubTab(sec);
    navigate(`/settings?section=${sec}`, { replace: true });
  };

  useEffect(() => {
    if (sectionParam && validSections.includes(sectionParam as SettingsSection)) {
      setSettingsSubTab(sectionParam as SettingsSection);
    }
  }, [sectionParam]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [currentExam, setCurrentExam] = useState<string>('');
  const [currentClass, setCurrentClass] = useState<string>('');
  const [studentType, setStudentType] = useState<string>('');
  const [stream, setStream] = useState<string | null>(null);
  const [activeEnrollment, setActiveEnrollment] = useState<{
    activeExamId: string | null;
    activeClassIds: string[] | null;
    activeStageId: string | null;
    activeStreamId: string | null;
  } | null>(null);
  const [profileData, setProfileData] = useState<{
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
  } | null>(null);

  const [eligibleOptions, setEligibleOptions] = useState<EligibleExamOption[]>([]);
  const [selectedTarget, setSelectedTarget] = useState<EligibleExamOption | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Avatar state (Part 2)
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [avatarType, setAvatarType] = useState<'photo' | 'emoji' | 'preset' | null>(null);
  const [avatarValue, setAvatarValue] = useState<string | null>(null);
  const [avatarBg, setAvatarBg] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [prefill, eligibility, catalog, avatarRes] = await Promise.all([
        api.onboarding.getPrefill(),
        api.onboarding.getEligibility().catch(() => ({ rules: [] })),
        api.onboarding.getCatalog().catch(() => null),
        api.user.getAvatar().catch(() => null),
      ]);

      if (avatarRes) {
        setAvatarType((avatarRes.avatar_type as any) || null);
        setAvatarValue(avatarRes.avatar_value || null);
        setAvatarBg(avatarRes.avatar_bg || null);
      }

      const st = prefill.student_type || '';
      const strm = prefill.stream || null;
      setStudentType(st);
      setStream(strm);
      setCurrentExam(prefill.exam_type || '');
      setCurrentClass(st === 'college_other' ? '' : (prefill.class_grade || ''));
      setActiveEnrollment({
        activeExamId: prefill.active_exam_id || null,
        activeClassIds: prefill.active_class_ids || null,
        activeStageId: prefill.active_stage_id || null,
        activeStreamId: prefill.active_stream_id || null,
      });

      setProfileData({
        firstName: prefill.first_name || '',
        lastName: prefill.last_name || '',
        email: prefill.email || '',
        phone: prefill.phone || '',
      });

      if (catalog && st) {
        const derived = deriveEligibleOptions({
          studentType: st,
          stream: strm,
          catalog,
          eligibilityRules: eligibility.rules || [],
        });
        setEligibleOptions(derived);
      } else {
        setEligibleOptions([]);
      }
    } catch (err: any) {
      console.error('Failed to load settings:', err);
      setErrorMsg(err.message || 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSelectTarget = (opt: EligibleExamOption) => {
    setSelectedTarget(opt);
    setModalError(null);
    setShowConfirmModal(true);
  };

  const handleConfirmChange = async () => {
    if (!selectedTarget || submitting) return;
    setSubmitting(true);
    setModalError(null);
    setErrorMsg(null);
    try {
      await api.dashboard.changeEnrollment({
        examId: selectedTarget.examId,
        stageId: selectedTarget.stageId,
        streamId: selectedTarget.streamId,
        classId: selectedTarget.classId,
        classIds: selectedTarget.classIds,
        student_type: studentType,
        stream: stream,
      });

      setShowConfirmModal(false);
      setSuccessMsg(`Exam changed to ${selectedTarget.displayLabel}`);
      setActiveExam(selectedTarget.examId);
      await loadData();
      window.dispatchEvent(new CustomEvent('smaran:exam-changed', { detail: selectedTarget }));
    } catch (err: any) {
      console.error('Failed to change enrollment:', err);
      const msg = err.message || 'Failed to change exam.';
      setModalError(msg);
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  // Group eligible options by exam family
  const groupedOptions = useMemo(() => {
    const map = new Map<string, EligibleExamOption[]>();
    for (const opt of eligibleOptions) {
      const list = map.get(opt.familyLabel) || [];
      list.push(opt);
      map.set(opt.familyLabel, list);
    }
    return Array.from(map.entries());
  }, [eligibleOptions]);

  const isOptionCurrent = (opt: EligibleExamOption) => {
    if (activeEnrollment && activeEnrollment.activeExamId) {
      if (opt.examId.toLowerCase() !== activeEnrollment.activeExamId.toLowerCase()) return false;
      if (opt.stageId && opt.stageId !== activeEnrollment.activeStageId) return false;
      if (opt.streamId && opt.streamId !== activeEnrollment.activeStreamId) return false;
      if (opt.classIds && opt.classIds.length > 0 && activeEnrollment.activeClassIds && activeEnrollment.activeClassIds.length > 0) {
        const optSorted = [...opt.classIds].sort().join(',');
        const actSorted = [...activeEnrollment.activeClassIds].sort().join(',');
        if (optSorted !== actSorted) return false;
        return true;
      } else if (opt.classId && activeEnrollment.activeClassIds && activeEnrollment.activeClassIds.length > 0) {
        if (activeEnrollment.activeClassIds.length > 1) return false;
        if (!activeEnrollment.activeClassIds.includes(opt.classId)) return false;
        return true;
      } else if (!opt.classId && (!opt.classIds || opt.classIds.length === 0)) {
        if (activeEnrollment.activeClassIds && activeEnrollment.activeClassIds.length > 0) return false;
        return true;
      }
    }
    if (!currentExam) return false;
    const curLower = currentExam.toLowerCase();
    const nameLower = opt.name.toLowerCase();
    if (opt.stageName) {
      return curLower.includes(nameLower) && curLower.includes(opt.stageName.toLowerCase());
    }
    if (opt.classIds && opt.classIds.length > 1) {
      return curLower.includes(nameLower) && currentClass.includes('&');
    }
    if (opt.classId) {
      return curLower.includes(nameLower) && (currentClass ? currentClass.includes(opt.classId) : curLower.includes(opt.classId));
    }
    return curLower.includes(nameLower) || curLower.includes(opt.examId.toLowerCase());
  };


  const fullName = [profileData?.firstName, profileData?.lastName].filter(Boolean).join(' ') || 'Student';

  return (
    <AppShell pageTitle={activeMainTab === 'profile' ? 'Profile' : 'Settings'}>
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 flex flex-col gap-6 animate-fadeIn min-h-[calc(100vh-var(--app-header-h,64px))]">
        {/* Navigation Tabs matching Figma #208:24793 */}
        <div className="flex items-center gap-2 border-b border-[#EADEDE] dark:border-[#4A383C] pb-2">
          <button
            type="button"
            id="tab-profile"
            data-testid="tab-profile"
            onClick={() => {
              setActiveMainTab('profile');
              navigate('/profile', { replace: true });
            }}
            className={`min-h-[44px] px-4 py-2 text-sm flex items-center transition-all ${
              activeMainTab === 'profile'
                ? 'font-semibold text-[#7B3F57] dark:text-[#FFB7C5] border-b-2 border-[#7B3F57] dark:border-[#FFB7C5]'
                : 'font-medium text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-[var(--primitive-ink)] dark:hover:text-white'
            }`}
          >
            Profile
          </button>
          <button
            type="button"
            id="tab-settings"
            data-testid="tab-settings"
            onClick={() => {
              setActiveMainTab('settings');
              navigate('/settings', { replace: true });
            }}
            className={`min-h-[44px] px-4 py-2 text-sm flex items-center transition-all ${
              activeMainTab === 'settings'
                ? 'font-semibold text-[#7B3F57] dark:text-[#FFB7C5] border-b-2 border-[#7B3F57] dark:border-[#FFB7C5]'
                : 'font-medium text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-[var(--primitive-ink)] dark:hover:text-white'
            }`}
          >
            Settings
          </button>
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

        {/* ======================================================== */}
        {/* PROFILE TAB (Figma Screen 18 #107:57796 / #107:58982)    */}
        {/* ======================================================== */}
        {activeMainTab === 'profile' && (
          <div id="profile-container" className="flex flex-col gap-6 max-w-3xl animate-fadeIn">
            {/* Screen 18: Profile Setup & Completion Meter */}
            <ProfileCompletionCard
              onProfileUpdated={loadData}
              onOpenAvatarPicker={() => setShowAvatarPicker(true)}
            />

            <div className="flex flex-col gap-1">
              <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
                Personal details
              </h2>
              <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Manage your student identity and study profile information.
              </p>
            </div>

            {loading ? (
              <div id="profile-details-loading-skeleton" className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#EADEDE] dark:border-[#4A383C] shadow-xs animate-pulse h-60" />
            ) : (
              <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#EADEDE] dark:border-[#4A383C] shadow-xs flex flex-col gap-5">
              {/* User Avatar & Name header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EADEDE] dark:border-[#4A383C]">
                <div className="flex items-center gap-4">
                  <UserAvatar
                    id="profile-user-avatar"
                    data-testid="profile-user-avatar"
                    avatarType={avatarType}
                    avatarValue={avatarValue}
                    avatarBg={avatarBg}
                    initials={fullName.charAt(0) || 'S'}
                    size="lg"
                  />
                  <div className="flex flex-col">
                    <span id="profile-student-name" className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
                      {fullName}
                    </span>
                    <span id="profile-student-email" className="text-xs text-[#5A4B4D] dark:text-[#D5C6C8]">
                      {profileData?.email || 'No email registered'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  id="btn-change-avatar"
                  data-testid="btn-change-avatar"
                  onClick={() => setShowAvatarPicker((prev) => !prev)}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57]/10 dark:bg-[#FFB7C5]/15 text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#7B3F57]/20 transition-colors cursor-pointer flex items-center justify-center gap-1.5 self-start sm:self-auto"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{showAvatarPicker ? 'Close avatar editor' : 'Change avatar'}</span>
                </button>
              </div>

              {/* Inline Avatar Picker Panel (Screen 18 / 2.1) */}
              {showAvatarPicker && (
                <AvatarPickerPanel
                  currentType={avatarType}
                  currentValue={avatarValue}
                  currentBg={avatarBg}
                  onAvatarSaved={(saved) => {
                    setAvatarType((saved.avatar_type as any) || null);
                    setAvatarValue(saved.avatar_value || null);
                    setAvatarBg(saved.avatar_bg || null);
                    setShowAvatarPicker(false);
                    try {
                      window.dispatchEvent(new CustomEvent('smaran:avatar-updated', { detail: saved }));
                    } catch {}
                    loadData();
                  }}
                  onClose={() => setShowAvatarPicker(false)}
                />
              )}

              {/* Grid of Profile Information Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* First Name */}
                <div className="flex flex-col gap-1 p-3.5 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325]">
                  <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    First Name
                  </span>
                  <span id="profile-firstname-value" className="text-sm font-medium text-[var(--primitive-ink)] dark:text-white">
                    {profileData?.firstName || 'Not provided'}
                  </span>
                </div>

                {/* Last Name */}
                <div className="flex flex-col gap-1 p-3.5 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325]">
                  <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Last Name
                  </span>
                  <span id="profile-lastname-value" className="text-sm font-medium text-[var(--primitive-ink)] dark:text-white">
                    {profileData?.lastName || 'Not provided'}
                  </span>
                </div>

                {/* Phone */}
                <div className="flex flex-col gap-1 p-3.5 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325]">
                  <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Phone
                  </span>
                  <span id="profile-phone-value" className="text-sm font-medium text-[var(--primitive-ink)] dark:text-white">
                    {profileData?.phone || 'Not provided'}
                  </span>
                </div>

                {/* Email */}
                <div className="flex flex-col gap-1 p-3.5 rounded-xl bg-[#F7F1F3] dark:bg-[#2E2325]">
                  <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Email
                  </span>
                  <span className="text-sm font-medium text-[var(--primitive-ink)] dark:text-white">
                    {profileData?.email || 'Not provided'}
                  </span>
                </div>
              </div>

              {/* Academic Details (Derived from Onboarding - Read-only per Ground Rules A1-A3) */}
              {/* Study Track & Curriculum Section */}
              <div id="section-study-track" className="pt-2 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                    Study Track & Curriculum
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
                    Read-only
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Class / Student Type Field */}
                  <div className="p-4 rounded-xl border border-[#EADEDE] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] flex flex-col justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Class / Student profile
                      </span>
                      <div id="profile-class-value" className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                        {studentType ? (
                          <span>
                            {getStudentTypeLabel(studentType)}
                            {stream ? ` (${stream})` : ''}
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">Not set</span>
                        )}
                      </div>
                    </div>

                    {!studentType && (
                      <button
                        type="button"
                        id="btn-choose-class"
                        data-testid="btn-choose-class"
                        onClick={() => navigate('/onboarding?returnTo=/profile')}
                        className="w-fit min-h-[44px] min-w-[44px] px-4 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-opacity inline-flex items-center justify-center"
                      >
                        Choose
                      </button>
                    )}
                  </div>

                  {/* Exam Type Field (Read-only on Profile) */}
                  <div className="p-4 rounded-xl border border-[#EADEDE] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] flex flex-col justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Exam type
                      </span>
                      <div id="profile-exam-value" className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                        {currentExam ? (
                          <span id="profile-exam-display">
                            Exam: {currentExam.toUpperCase().includes('NEET') ? 'NEET' : currentExam.toUpperCase().includes('JEE') ? 'JEE' : currentExam}
                          </span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">Not set</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

        {/* ======================================================== */}
        {/* SETTINGS TAB: Workspace & Change Exam                    */}
        {/* ======================================================== */}
        {activeMainTab === 'settings' && (
          <div className="flex flex-col lg:flex-row gap-6 items-start min-h-[calc(100vh-var(--app-header-h,64px)+450px)]">
            {/* Section List on Left matching Figma #208:24797 */}
            <div
              id="settings-sidebar-nav"
              data-testid="settings-sidebar-nav"
              style={{
                top: 'calc(var(--app-header-h, 64px) + 16px)',
                maxHeight: 'calc(100vh - var(--app-header-h, 64px) - 32px)',
              }}
              className="w-full lg:w-72 shrink-0 p-3 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#EADEDE] dark:border-[#4A383C] shadow-xs flex flex-col gap-1 lg:sticky self-start overflow-y-auto"
            >
              <button
                type="button"
                id="sidebar-notifications-reminders"
                data-testid="sidebar-notifications-reminders"
                onClick={() => handleSelectSection('reminders')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === 'reminders'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                Notifications and reminders
              </button>
              <button
                type="button"
                id="sidebar-appearance-language"
                data-testid="sidebar-appearance-language"
                onClick={() => handleSelectSection('appearance')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === 'appearance'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                Appearance and language
              </button>
              <button
                type="button"
                id="sidebar-account-email"
                data-testid="sidebar-account-email"
                onClick={() => handleSelectSection('account')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === 'account'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                Account and email
              </button>
              {/* Selected Change exam item matching Figma #208:43206 */}
              <button
                type="button"
                id="sidebar-change-exam"
                data-testid="sidebar-change-exam"
                onClick={() => handleSelectSection('exam')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === 'exam'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                Change exam
              </button>
              <button
                type="button"
                id="sidebar-ai-settings"
                data-testid="sidebar-ai-settings"
                onClick={() => handleSelectSection('ai')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === 'ai'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                AI settings & usage
              </button>
              <button
                type="button"
                id="sidebar-leaderboard-settings"
                data-testid="sidebar-leaderboard-settings"
                onClick={() => handleSelectSection('leaderboard')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === 'leaderboard'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                Leaderboard & privacy
              </button>
              <button
                type="button"
                id="sidebar-devices"
                data-testid="sidebar-devices"
                onClick={() => handleSelectSection('devices')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === 'devices'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                Login activity
              </button>
              <button
                type="button"
                id="sidebar-security"
                data-testid="sidebar-security"
                onClick={() => handleSelectSection('security')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === 'security'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                Account security
              </button>
              <button
                type="button"
                id="sidebar-2fa"
                data-testid="sidebar-2fa"
                onClick={() => handleSelectSection('2fa')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === '2fa'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                Two-factor authentication
              </button>
              <button
                type="button"
                id="sidebar-privacy"
                data-testid="sidebar-privacy"
                onClick={() => handleSelectSection('privacy')}
                className={`w-full text-left px-3 py-2.5 min-h-[44px] text-sm font-medium rounded-xl cursor-pointer transition-all ${
                  settingsSubTab === 'privacy'
                    ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] border-l-4 border-[#7B3F57] dark:border-[#FFB7C5]'
                    : 'text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40'
                }`}
              >
                Privacy and data
              </button>
            </div>

            {settingsSubTab === 'reminders' ? (
              <div className="flex-1 w-full">
                <RemindersSettingsView
                  onSuccess={(msg) => {
                    setSuccessMsg(msg);
                    setTimeout(() => setSuccessMsg(null), 3000);
                  }}
                  onError={(err) => setErrorMsg(err)}
                />
              </div>
            ) : settingsSubTab === 'appearance' ? (
              <div className="flex-1 w-full">
                <AppearanceSettingsView />
              </div>
            ) : settingsSubTab === 'account' ? (
              <div className="flex-1 w-full">
                <AccountEmailView />
              </div>
            ) : settingsSubTab === 'ai' ? (
              <div className="flex-1 w-full">
                <AiUsageView />
              </div>
            ) : settingsSubTab === 'leaderboard' ? (
              <div className="flex-1 w-full">
                <LeaderboardSettingsView
                  onSuccess={(msg) => {
                    setSuccessMsg(msg);
                    setTimeout(() => setSuccessMsg(null), 3000);
                  }}
                  onError={(err) => setErrorMsg(err)}
                />
              </div>
            ) : settingsSubTab === 'devices' ? (
              <div className="flex-1 w-full">
                <LoginActivityView />
              </div>
            ) : settingsSubTab === 'security' ? (
              <div className="flex-1 w-full">
                <AccountSecurityView />
              </div>
            ) : settingsSubTab === '2fa' ? (
              <div className="flex-1 w-full">
                <TwoFactorSetupView />
              </div>
            ) : settingsSubTab === 'privacy' ? (
              <div className="flex-1 w-full">
                <PrivacyDataView />
              </div>
            ) : (
              /* Selected Settings Panel matching Figma #208:24809 */
              <div className="flex-1 w-full flex flex-col gap-6">
                <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
                  Change exam
                </h2>

              {/* Current Exam Card matching Figma #208:24812 */}
              <div id="current-exam-card" className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-sm flex flex-col gap-3">
                <span className="font-medium text-lg sm:text-xl text-[var(--primitive-ink)] dark:text-white">
                  Current exam
                </span>
                <div id="current-exam-title" className="font-display font-bold text-2xl sm:text-3xl text-[#7B3F57] dark:text-[#FFB7C5]">
                  {currentExam ? `${currentExam}${currentClass && !currentExam.includes(currentClass) ? ` (${currentClass})` : ''}` : 'Not set'}
                </div>
                <span id="current-exam-class" className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  {studentType ? (
                    studentType === 'college_other'
                      ? `Student profile: ${getStudentTypeLabel(studentType)}`
                      : `${currentClass ? `${currentClass} · ` : ''}Student profile: ${getStudentTypeLabel(studentType)}${stream ? ` (${stream})` : ''}`
                  ) : (
                    'Student profile: Not set'
                  )}
                </span>

                {!currentExam && (
                  <div className="pt-1">
                    <button
                      type="button"
                      id="btn-settings-choose-exam"
                      data-testid="btn-settings-choose-exam"
                      onClick={() => navigate('/onboarding?returnTo=/settings')}
                      className="min-h-[44px] min-w-[44px] px-4 py-2.5 rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-opacity inline-flex items-center justify-center"
                    >
                      Choose exam
                    </button>
                  </div>
                )}
              </div>

              {/* Available Eligible Options to switch */}
              {currentExam ? (
                <div className="flex flex-col gap-5">
                  <div>
                    <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                      Available exams for your profile
                    </h3>
                    <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
                      Selecting a different exam archives your current study track and restores past progress if you return.
                    </p>
                  </div>

                  {groupedOptions.map(([groupName, groupOpts]) => (
                    <div key={groupName} className="flex flex-col gap-3">
                      <h4 className="font-bold text-xs uppercase tracking-wider text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        {groupName}
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {groupOpts.map((opt) => {
                          const isCurrent = isOptionCurrent(opt);
                          const cardId = `exam-card-${opt.examId}${opt.stageId ? `-${opt.stageId}` : opt.classId ? `-${opt.classId}` : ''}`;
                          return (
                            <button
                              key={opt.examId + (opt.stageId || '') + (opt.classId || '')}
                              id={cardId}
                              data-select-btn={`btn-select-exam-${opt.examId.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                              data-card-id={cardId}
                              data-exam-btn={opt.examId}
                              type="button"
                              disabled={isCurrent}
                              onClick={() => handleSelectTarget(opt)}
                              className={`p-4 rounded-xl border text-left transition-all flex items-center justify-between ${
                                isCurrent
                                  ? 'bg-[#F7F1F3] dark:bg-[#2D2224] border-[#E8DDE0] dark:border-[#4A383C] opacity-70 cursor-default'
                                  : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#7B3F57] dark:hover:border-[#FFB7C5] hover:shadow-xs'
                              }`}
                            >
                              <div className="flex flex-col gap-1">
                                <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                                  {opt.displayLabel}
                                </span>
                                <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                                  Family: {opt.examFamily}
                                </span>
                              </div>
                              {isCurrent ? (
                                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#E8DDE0] dark:bg-[#4A383C] text-[var(--primitive-ink)] dark:text-white">
                                  Active
                                </span>
                              ) : (
                                <span className="text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                                  Switch →
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-[#F7F1F3] dark:bg-[#2E2325] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-2">
                  <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                    No active study track
                  </span>
                  <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
                    You have not chosen an exam yet. Select your exam to view eligible tracks and switch between them.
                  </p>
                </div>
              )}
            </div>
            )}
          </div>
        )}
      </div>

      {/* Confirmation Modal matching Figma #208:25399 & Task P7-C 1.3(a) */}
      {showConfirmModal && selectedTarget && (() => {
        const curUpper = (currentExam || '').toUpperCase();
        const curClean = curUpper.includes('NEET') ? 'NEET' : curUpper.includes('JEE') ? 'JEE' : (currentExam || 'JEE');
        const tgtUpper = (selectedTarget.displayLabel || selectedTarget.name || '').toUpperCase();
        const tgtClean = tgtUpper.includes('NEET') ? 'NEET' : tgtUpper.includes('JEE') ? 'JEE' : (selectedTarget.displayLabel || selectedTarget.name);

        return (
          <div
            id="change-exam-modal-scrim"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(36,27,29,0.45)] backdrop-blur-xs animate-fadeIn"
          >
            <div
              id="change-exam-modal"
              className="w-full max-w-[430px] rounded-2xl bg-white dark:bg-[#241B1D] p-6 shadow-2xl border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col gap-5 animate-scaleUp"
            >
              {/* Modal Icon matching Figma #208:25526 */}
              <div className="w-11 h-11 rounded-full bg-[#F2C7C7] dark:bg-[#4D313A] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5] mx-auto">
                <BookmarkCheck className="w-5 h-5" />
              </div>

              {/* Modal Content matching Figma #208:25529 & Task P7-C 1.3(a) */}
              <div className="flex flex-col gap-2 text-center">
                <h3
                  id="change-exam-modal-title"
                  className="font-display font-medium text-xl text-[var(--primitive-ink)] dark:text-white"
                >
                  Switch to {tgtClean}?
                </h3>
                <p
                  id="change-exam-modal-desc"
                  className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed"
                >
                  Switch to {tgtClean}? Your {curClean} notes, mistakes, and recall queue stay saved under {curClean}. You'll start a fresh queue for {tgtClean}.
                </p>
              </div>

              {/* Modal Error with Retry */}
              {modalError && (
                <div
                  id="change-exam-modal-error"
                  className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-600 dark:text-red-400 flex items-center justify-between gap-2"
                >
                  <span>{modalError}</span>
                  <button
                    type="button"
                    id="btn-retry-change-exam"
                    onClick={handleConfirmChange}
                    className="font-bold underline hover:opacity-80"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Modal Actions matching Figma #208:25532 */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  id="btn-cancel-change-exam"
                  onClick={() => {
                    setShowConfirmModal(false);
                    setModalError(null);
                  }}
                  className="py-2 px-4 min-h-[44px] rounded-xl font-bold text-sm border border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  id="btn-confirm-change-exam"
                  disabled={submitting}
                  onClick={handleConfirmChange}
                  className="py-2.5 px-6 min-h-[44px] rounded-xl font-bold text-sm bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-95 shadow-sm transition-all disabled:opacity-50"
                >
                  {submitting ? 'Changing...' : modalError ? 'Retry' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </AppShell>
  );
};

export default SettingsPage;
