import React, { useState, useEffect } from 'react';
import { Mail, User, Phone, ShieldCheck, KeyRound, AlertCircle, CheckCircle2, RefreshCw, Calendar } from 'lucide-react';
import { api } from '../../lib/api.js';
import { TurnstileWidget, TURNSTILE_LOAD_ERROR, TURNSTILE_REQUIRED_ERROR, clearTurnstileError, useTurnstile } from '../auth/TurnstileWidget.js';
import { getStudentTypeLabel } from '@smaran/shared';

interface AccountInfo {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  studentType: string;
  stream: string | null;
  classGrade: string | null;
  examType: string | null;
  onboardedAt?: string | null;
}

export const AccountEmailView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const turnstile = useTurnstile();

  const loadAccountInfo = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const [meRes, prefillRes] = await Promise.all([
        api.auth.getMe().catch(() => null),
        api.onboarding.getPrefill().catch(() => null),
      ]);

      const email = meRes?.user?.email || prefillRes?.email || '';
      const firstName = meRes?.user?.first_name || prefillRes?.first_name || '';
      const lastName = meRes?.user?.last_name || prefillRes?.last_name || '';
      const fullName = [firstName, lastName].filter(Boolean).join(' ') || meRes?.user?.full_name || 'Student';

      setInfo({
        id: meRes?.user?.id || prefillRes?.id || '',
        email,
        firstName,
        lastName,
        fullName,
        phone: prefillRes?.phone || '',
        studentType: prefillRes?.student_type || '',
        stream: prefillRes?.stream || null,
        classGrade: prefillRes?.class_grade || null,
        examType: prefillRes?.exam_type || null,
        onboardedAt: prefillRes?.onboarded_at || null,
      });
    } catch (err: any) {
      console.error('Failed to load account identity:', err);
      setErrorMsg(err.message || 'Failed to load account information.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAccountInfo();
  }, []);

  const handleSendPasswordReset = async () => {
    if (!info?.email) return;
    if (!turnstile.canSubmit) {
      setResetError(TURNSTILE_REQUIRED_ERROR);
      return;
    }
    try {
      setResetLoading(true);
      setResetError(null);
      await api.auth.forgotPassword({
        email: info.email,
        ...turnstile.tokenPayload,
      });
      setResetSent(true);
    } catch (err: any) {
      setResetError(err.message || 'Failed to send password reset link. Please try again.');
    } finally {
      turnstile.reset();
      setResetLoading(false);
    }
  };

  if (loading) {
    return (
      <div id="account-loading-skeleton" className="space-y-4 animate-pulse">
        <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded-lg w-48" />
        <div className="h-4 bg-gray-100 dark:bg-gray-800 rounded w-80" />
        <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl h-64" />
      </div>
    );
  }

  if (errorMsg && !info) {
    return (
      <div className="p-6 bg-white dark:bg-[#241B1D] border border-red-200 dark:border-red-900/40 rounded-2xl flex flex-col items-center gap-4 text-center">
        <AlertCircle className="w-10 h-10 text-red-500" />
        <p className="text-sm text-[var(--primitive-ink)] dark:text-gray-200 max-w-md">{errorMsg}</p>
        <button
          type="button"
          onClick={loadAccountInfo}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] text-white font-medium hover:opacity-95"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div id="account-email-view" data-testid="account-email-view" className="flex flex-col gap-6 animate-fadeIn">
      <div>
        <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
          Account and email
        </h2>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
          Review your primary student account identity, email address, and security credentials.
        </p>
      </div>

      {/* Primary Account Identity Card */}
      <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-xs flex flex-col gap-5">
        <div className="flex items-center justify-between pb-3 border-b border-[#E8DDE0] dark:border-[#4A383C]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5]">
              <Mail className="w-5 h-5" />
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
                Primary Email
              </span>
              <span id="account-email-address" data-testid="account-email-address" className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                {info?.email || 'No email set'}
              </span>
            </div>
          </div>
          <span
            id="badge-email-verified"
            data-testid="badge-email-verified"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Verified</span>
          </span>
        </div>

        {/* Identity Details Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Full Name */}
          <div className="p-3.5 rounded-xl bg-[#FAF5F7] dark:bg-[#2E2325] flex flex-col gap-1">
            <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
              <span>Student Name</span>
            </span>
            <span id="account-student-name" className="text-sm font-bold text-[var(--primitive-ink)] dark:text-white">
              {info?.fullName || 'Student'}
            </span>
          </div>

          {/* Phone Number */}
          <div className="p-3.5 rounded-xl bg-[#FAF5F7] dark:bg-[#2E2325] flex flex-col gap-1">
            <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
              <span>Contact Phone</span>
            </span>
            <span id="account-student-phone" className="text-sm font-medium text-[var(--primitive-ink)] dark:text-white">
              {info?.phone || 'Not provided'}
            </span>
          </div>

          {/* Student Profile / Track */}
          <div className="p-3.5 rounded-xl bg-[#FAF5F7] dark:bg-[#2E2325] flex flex-col gap-1">
            <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
              <span>Student Track</span>
            </span>
            <span id="account-student-track" className="text-sm font-medium text-[var(--primitive-ink)] dark:text-white">
              {info?.studentType ? getStudentTypeLabel(info.studentType) : 'Not specified'}
              {info?.stream ? ` · ${info.stream}` : ''}
            </span>
          </div>

          {/* Current Class Coverage */}
          <div className="p-3.5 rounded-xl bg-[#FAF5F7] dark:bg-[#2E2325] flex flex-col gap-1">
            <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5]" />
              <span>Class Coverage</span>
            </span>
            <span id="account-student-class" className="text-sm font-medium text-[var(--primitive-ink)] dark:text-white">
              {info?.classGrade || 'Not specified'}
            </span>
          </div>
        </div>
      </div>

      {/* Password & Credentials Card */}
      <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-xs flex flex-col gap-4">
        <div>
          <h3 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
            <span>Password & Login Credentials</span>
          </h3>
          <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-0.5">
            Manage your account login credentials. Passwords are encrypted with Argon2id and never stored in plain text.
          </p>
        </div>

        {resetSent ? (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200 text-sm flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>
              A password reset link has been dispatched to <strong>{info?.email}</strong>. Check your inbox and spam folder.
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-[#FAF5F7] dark:bg-[#2E2325] border border-[#E8DDE0] dark:border-[#4A383C]">
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-[var(--primitive-ink)] dark:text-white">
                  Change your password
                </span>
                <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  We'll email a secure one-time link to update your login password.
                </span>
              </div>
              <button
                type="button"
                id="btn-request-password-reset"
                data-testid="btn-request-password-reset"
                disabled={resetLoading || !turnstile.canSubmit}
                onClick={handleSendPasswordReset}
                className="px-4 py-2.5 min-h-[44px] min-w-[44px] rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-opacity disabled:opacity-50 self-start sm:self-auto cursor-pointer"
              >
                {resetLoading ? 'Sending...' : 'Send reset link'}
              </button>
            </div>
            {turnstile.enabled && (
              <div className="flex justify-start">
                <TurnstileWidget
                  onToken={(tok) => {
                    turnstile.setToken(tok);
                    if (tok) setResetError(clearTurnstileError);
                  }}
                  onError={() => setResetError(TURNSTILE_LOAD_ERROR)}
                  resetSignal={turnstile.resetSignal}
                />
              </div>
            )}
          </div>
        )}

        {resetError && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs">
            {resetError}
          </div>
        )}
      </div>
    </div>
  );
};
