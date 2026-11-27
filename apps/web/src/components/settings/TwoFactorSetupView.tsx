import React, { useState, useEffect } from 'react';
import { ShieldCheck, ShieldAlert, Copy, Check, AlertCircle, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api.js';

export const TwoFactorSetupView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(false);

  // Setup wizard states: null | 'password' | 'scan' | 'backup'
  const [setupStep, setSetupStep] = useState<'password' | 'scan' | 'backup' | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [totpCodeInput, setTotpCodeInput] = useState('');
  const [setupData, setSetupData] = useState<{
    secret: string;
    qr_code_url: string;
    backup_codes: string[];
  } | null>(null);

  // Disable modal state
  const [showDisableModal, setShowDisableModal] = useState(false);
  const [disablePasswordInput, setDisablePasswordInput] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const fetchStatus = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await api.twoFactor.getStatus();
      setEnabled(res.enabled);
    } catch (err: any) {
      console.error('Failed to get 2FA status:', err);
      setErrorMsg(err.message || 'Failed to check two-factor authentication status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleStartSetup = () => {
    setErrorMsg(null);
    setPasswordInput('');
    setTotpCodeInput('');
    setSetupStep('password');
  };

  const handleVerifyPasswordForSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput.trim()) {
      setErrorMsg('Please enter your password.');
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);
      const res = await api.twoFactor.setup(passwordInput);
      setSetupData(res);
      setSetupStep('scan');
    } catch (err: any) {
      setErrorMsg(err.message || 'Incorrect password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyTotpCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpCodeInput.trim() || totpCodeInput.trim().length !== 6) {
      setErrorMsg('Please enter a 6-digit code.');
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);
      await api.twoFactor.enable(totpCodeInput.trim());
      setSetupStep('backup');
      setEnabled(true);
      setSuccessMsg('Two-factor authentication enabled!');
    } catch (err: any) {
      setErrorMsg(err.message || 'Invalid verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinishSetup = () => {
    setSetupStep(null);
    setSetupData(null);
    setPasswordInput('');
    setTotpCodeInput('');
    fetchStatus();
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disablePasswordInput.trim()) {
      setErrorMsg('Please enter your password.');
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);
      await api.twoFactor.disable(disablePasswordInput.trim());
      setShowDisableModal(false);
      setDisablePasswordInput('');
      setEnabled(false);
      setSuccessMsg('Two-factor authentication turned off.');
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      setErrorMsg(err.message || 'Incorrect password.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyBackupCodes = () => {
    if (!setupData?.backup_codes) return;
    navigator.clipboard.writeText(setupData.backup_codes.join('\n'));
    setCopiedCodes(true);
    setTimeout(() => setCopiedCodes(false), 2500);
  };

  if (loading) {
    return (
      <div id="twofa-loading-skeleton" className="space-y-4 animate-pulse">
        <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded-lg w-48" />
        <div className="h-4 bg-gray-100 dark:bg-gray-800 rounded w-80" />
        <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl space-y-4">
          <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded w-1/3" />
          <div className="h-16 bg-gray-100 dark:bg-gray-800/60 rounded-xl" />
        </div>
      </div>
    );
  }

  if (errorMsg && !setupStep && !showDisableModal) {
    return (
      <div
        id="twofa-error"
        className="p-6 bg-white dark:bg-[#241B1D] border border-red-200 dark:border-red-900/40 rounded-2xl flex flex-col items-center gap-4 text-center"
      >
        <AlertCircle className="w-10 h-10 text-red-500" />
        <p className="text-sm text-[var(--primitive-ink)] dark:text-gray-200 max-w-md">{errorMsg}</p>
        <button
          type="button"
          id="btn-twofa-retry"
          onClick={fetchStatus}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] text-white font-medium hover:opacity-95"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div id="twofa-view" className="flex flex-col gap-6">
      <div>
        <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
          Two-factor authentication
        </h2>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
          Optional · add an authenticator-app code when signing in.
        </p>
      </div>

      {successMsg && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-800 dark:text-emerald-200 text-sm">
          {successMsg}
        </div>
      )}

      {errorMsg && (
        <div className="p-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-xl text-red-800 dark:text-red-200 text-sm">
          {errorMsg}
        </div>
      )}

      {/* Main Status Card */}
      {!setupStep && (
        <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-sm flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`p-3 rounded-2xl ${
                enabled
                  ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
              }`}
            >
              {enabled ? <ShieldCheck className="w-6 h-6" /> : <ShieldAlert className="w-6 h-6" />}
            </div>
            <div>
              <h3
                id="twofa-status-heading"
                className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white"
              >
                {enabled ? 'Two-factor authentication is On' : 'Two-factor authentication is Off'}
              </h3>
              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-0.5">
                {enabled
                  ? 'Your account is protected with an authenticator app.'
                  : 'It’s optional. When enabled, you’ll use a two-factor code at next login, after your password.'}
              </p>
            </div>
          </div>

          <div className="pt-2">
            {enabled ? (
              <button
                type="button"
                id="btn-disable-2fa"
                onClick={() => {
                  setErrorMsg(null);
                  setShowDisableModal(true);
                }}
                className="px-5 py-2.5 min-h-[44px] rounded-xl border border-[#B3261E] text-xs font-bold text-[#B3261E] dark:text-[#FFB4AB] hover:bg-red-50 dark:hover:bg-red-950/30 transition-all"
              >
                Turn off two-factor
              </button>
            ) : (
              <button
                type="button"
                id="btn-start-2fa-setup"
                onClick={handleStartSetup}
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] text-xs font-bold hover:opacity-90 transition-all"
              >
                Set up two-factor
              </button>
            )}
          </div>
        </div>
      )}

      {/* Step 1: Password Confirmation */}
      {setupStep === 'password' && (
        <form
          onSubmit={handleVerifyPasswordForSetup}
          className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-sm flex flex-col gap-4"
        >
          <h3 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
            Step 1: Confirm your password
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Enter your current password to start setting up two-factor authentication.
          </p>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
              Password
            </label>
            <input
              type="password"
              id="input-2fa-password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Enter current password"
              className="w-full px-4 py-2.5 min-h-[44px] rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] text-sm text-[var(--primitive-ink)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
              autoFocus
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              id="btn-cancel-2fa-step"
              onClick={() => setSetupStep(null)}
              className="px-4 py-2.5 min-h-[44px] rounded-xl border border-[#7B3F57] text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-submit-2fa-password"
              disabled={submitting}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] text-white text-xs font-bold hover:opacity-90"
            >
              {submitting ? 'Verifying…' : 'Continue'}
            </button>
          </div>
        </form>
      )}

      {/* Step 2: QR Code & Verification Code */}
      {setupStep === 'scan' && setupData && (
        <form
          onSubmit={handleVerifyTotpCode}
          className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-sm flex flex-col gap-5"
        >
          <h3 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
            Step 2: Scan QR code
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Open Google Authenticator, Authy, or another authenticator app and scan this QR code.
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-6 p-4 rounded-xl bg-[#FFF8FA] dark:bg-[#2A2022] border border-[#EADEDE] dark:border-[#4A383C]">
            <img
              src={setupData.qr_code_url}
              alt="Two-factor QR Code"
              id="twofa-qr-code"
              className="w-44 h-44 rounded-lg bg-white p-2 border border-gray-200"
            />
            <div className="flex flex-col gap-2 text-center sm:text-left">
              <span className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Can't scan? Enter this code manually:
              </span>
              <code
                id="twofa-secret-key"
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] font-mono text-sm font-bold tracking-wider text-[#7B3F57] dark:text-[#FFB7C5] select-all"
              >
                {setupData.secret}
              </code>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
              6-digit Authenticator Code
            </label>
            <input
              type="text"
              id="input-2fa-code"
              maxLength={6}
              value={totpCodeInput}
              onChange={(e) => setTotpCodeInput(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
              className="w-full max-w-xs px-4 py-2.5 min-h-[44px] rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] text-lg font-mono tracking-widest text-center text-[var(--primitive-ink)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
              autoFocus
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSetupStep(null)}
              className="px-4 py-2.5 min-h-[44px] rounded-xl border border-[#7B3F57] text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              id="btn-verify-2fa-code"
              disabled={submitting || totpCodeInput.length !== 6}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Verifying…' : 'Verify & Enable'}
            </button>
          </div>
        </form>
      )}

      {/* Step 3: Backup Codes */}
      {setupStep === 'backup' && setupData && (
        <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-sm flex flex-col gap-4">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <Check className="w-5 h-5" />
            <h3 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
              Step 3: Save your backup recovery codes
            </h3>
          </div>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            If you lose access to your phone or authenticator app, these 8 single-use codes can be used to sign in. Save them in a secure place.
          </p>

          <div
            id="twofa-backup-codes-list"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-4 rounded-xl bg-[#FFF8FA] dark:bg-[#2A2022] border border-[#EADEDE] dark:border-[#4A383C] font-mono text-sm font-semibold text-center text-[#7B3F57] dark:text-[#FFB7C5]"
          >
            {setupData.backup_codes.map((code, idx) => (
              <div
                key={idx}
                className="p-2 rounded-lg bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C]"
              >
                {code}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              id="btn-copy-backup-codes"
              onClick={copyBackupCodes}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-[#7B3F57] text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              {copiedCodes ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              {copiedCodes ? 'Copied!' : 'Copy codes'}
            </button>
            <button
              type="button"
              id="btn-finish-2fa"
              onClick={handleFinishSetup}
              className="px-6 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] text-white text-xs font-bold hover:opacity-90"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Disable Modal */}
      {showDisableModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
          <form
            onSubmit={handleDisable2FA}
            className="w-full max-w-md p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-xl flex flex-col gap-4"
          >
            <h4 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
              Turn off two-factor authentication?
            </h4>
            <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              Your account will no longer require an authenticator app code when signing in. Enter your password to confirm.
            </p>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
                Password
              </label>
              <input
                type="password"
                id="input-disable-2fa-password"
                value={disablePasswordInput}
                onChange={(e) => setDisablePasswordInput(e.target.value)}
                placeholder="Enter password"
                className="w-full px-4 py-2.5 min-h-[44px] rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] text-sm text-[var(--primitive-ink)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                autoFocus
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                id="btn-cancel-disable-2fa"
                disabled={submitting}
                onClick={() => {
                  setShowDisableModal(false);
                  setDisablePasswordInput('');
                }}
                className="px-4 py-2.5 min-h-[44px] rounded-xl border border-[#7B3F57] text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5]"
              >
                Cancel
              </button>
              <button
                type="submit"
                id="btn-confirm-disable-2fa"
                disabled={submitting}
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#B3261E] text-white text-xs font-bold hover:opacity-90"
              >
                {submitting ? 'Turning off…' : 'Turn off'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
