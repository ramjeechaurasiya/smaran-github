import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Download, Trash2, AlertTriangle, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api.js';

export const PrivacyDataView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [exportStatus, setExportStatus] = useState<'idle' | 'preparing' | 'ready' | 'error'>('idle');
  const [downloadToken, setDownloadToken] = useState<string | null>(null);
  const [exportLoading, setExportLoading] = useState(false);

  // Delete modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fetchExportStatus = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await api.privacy.getExportStatus();
      setExportStatus(res.status);
      setDownloadToken(res.download_token);
    } catch (err: any) {
      console.error('Failed to get export status:', err);
      setErrorMsg(err.message || 'Failed to load privacy & data status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExportStatus();
  }, []);

  const handleRequestExport = async () => {
    try {
      setExportLoading(true);
      setErrorMsg(null);
      const res = await api.privacy.requestExport();
      setExportStatus(res.status);
      setDownloadToken(res.download_token);
      setSuccessMsg('Your data export package is ready for download.');
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to prepare data export.');
    } finally {
      setExportLoading(false);
    }
  };

  const handleDownload = () => {
    if (!downloadToken) return;
    window.open(`/api/settings/data-export/download?token=${downloadToken}`, '_blank');
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);

    if (deleteConfirmationText.trim() !== 'DELETE') {
      setDeleteError('Please type DELETE exactly to confirm.');
      return;
    }

    if (!deletePassword.trim()) {
      setDeleteError('Please enter your password.');
      return;
    }

    try {
      setDeleteSubmitting(true);
      await api.privacy.deleteAccount(deletePassword.trim(), deleteConfirmationText.trim());
      window.location.href = '/login';
    } catch (err: any) {
      setDeleteError(err.message || 'Failed to delete account. Please check your password.');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div id="privacy-loading-skeleton" className="space-y-4 animate-pulse">
        <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded-lg w-48" />
        <div className="h-4 bg-gray-100 dark:bg-gray-800 rounded w-80" />
        <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl space-y-4">
          <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded w-1/3" />
          <div className="h-16 bg-gray-100 dark:bg-gray-800/60 rounded-xl" />
        </div>
      </div>
    );
  }

  if (errorMsg && !showDeleteModal) {
    return (
      <div
        id="privacy-error"
        className="p-6 bg-white dark:bg-[#241B1D] border border-red-200 dark:border-red-900/40 rounded-2xl flex flex-col items-center gap-4 text-center"
      >
        <AlertCircle className="w-10 h-10 text-red-500" />
        <p className="text-sm text-[var(--primitive-ink)] dark:text-gray-200 max-w-md">{errorMsg}</p>
        <button
          type="button"
          id="btn-privacy-retry"
          onClick={fetchExportStatus}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] text-white font-medium hover:opacity-95"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div id="privacy-data-view" className="flex flex-col gap-6">
      <div>
        <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
          Privacy and data
        </h2>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
          Understand how your notes are used, download your data, or leave Smaran.
        </p>
      </div>

      {successMsg && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-800 dark:text-emerald-200 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 1. Where your notes go (Transparency statement matching Figma #107:61876) */}
      <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-sm flex flex-col gap-3">
        <h3 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
          Where your notes go
        </h3>
        <p className="text-sm text-[var(--primitive-ink)] dark:text-white leading-relaxed">
          When you request AI study material, relevant note content goes to a configured AI provider to generate the result. Your notes are strictly private to you and are never used to train foundational AI models.
        </p>
        <div className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          Configured provider · Google Gemini (zero data retention / no training)
        </div>
        <div className="pt-2 flex flex-wrap gap-4 text-xs font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">
          <Link
            to="/privacy"
            id="link-privacy-policy"
            className="hover:underline min-h-[44px] inline-flex items-center"
          >
            Privacy Policy
          </Link>
          <Link
            to="/terms"
            id="link-terms-of-service"
            className="hover:underline min-h-[44px] inline-flex items-center"
          >
            Terms of Service
          </Link>
          <a
            href={`mailto:${import.meta.env.VITE_SECURITY_EMAIL || 'security@smaran.app'}`}
            id="link-security-report"
            className="hover:underline min-h-[44px] inline-flex items-center"
          >
            Report a security issue
          </a>
        </div>
      </div>

      {/* 2. Download my data */}
      <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-sm flex flex-col gap-4">
        <h3 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
          Download my data
        </h3>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          Export your notes, profile and study progress as a machine-readable JSON archive.
        </p>

        <div className="pt-1">
          {exportStatus === 'ready' && downloadToken ? (
            <button
              type="button"
              id="btn-download-data-export"
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-all shadow-sm"
            >
              <Download className="w-4 h-4" />
              Download export package
            </button>
          ) : (
            <button
              type="button"
              id="btn-request-data-export"
              disabled={exportLoading}
              onClick={handleRequestExport}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] text-xs font-bold hover:opacity-90 transition-all"
            >
              <Download className="w-4 h-4" />
              {exportLoading ? 'Preparing export…' : 'Request data export'}
            </button>
          )}
        </div>
      </div>

      {/* 3. Delete my account (Destructive area matching Figma) */}
      <div className="p-6 bg-white dark:bg-[#241B1D] border border-red-200 dark:border-red-900/40 rounded-2xl shadow-sm flex flex-col gap-3">
        <h3
          id="heading-delete-account"
          className="font-bold text-lg text-[#B3261E] dark:text-[#FFB4AB]"
        >
          Delete my account
        </h3>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          Permanent deletion removes everything: notes, study packs, profile, and revision progress. This cannot be undone.
        </p>
        <div className="pt-2">
          <button
            type="button"
            id="btn-open-delete-account"
            onClick={() => {
              setDeleteError(null);
              setDeleteConfirmationText('');
              setDeletePassword('');
              setShowDeleteModal(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-all"
          >
            <Trash2 className="w-4 h-4" />
            Delete account
          </button>
        </div>
      </div>

      {/* Account Deletion Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
          <form
            onSubmit={handleDeleteAccount}
            className="w-full max-w-md p-6 bg-white dark:bg-[#241B1D] border border-red-300 dark:border-red-800 rounded-2xl shadow-2xl flex flex-col gap-4"
          >
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-6 h-6 flex-shrink-0" />
              <h4 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
                Delete account permanently?
              </h4>
            </div>

            <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              This action is permanent and immediate. All your notes, flashcards, quizzes, streak, and account details will be irreversibly erased.
            </p>

            {deleteError && (
              <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-200 text-xs">
                {deleteError}
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
                Type DELETE to confirm:
              </label>
              <input
                type="text"
                id="input-delete-confirm-text"
                value={deleteConfirmationText}
                onChange={(e) => setDeleteConfirmationText(e.target.value)}
                placeholder="DELETE"
                className="w-full px-4 py-2.5 min-h-[44px] rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] text-sm text-[var(--primitive-ink)] dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500 font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
                Enter your password:
              </label>
              <input
                type="password"
                id="input-delete-confirm-password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Your password"
                className="w-full px-4 py-2.5 min-h-[44px] rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] text-sm text-[var(--primitive-ink)] dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                id="btn-cancel-delete-account"
                disabled={deleteSubmitting}
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2.5 min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                id="btn-confirm-delete-account"
                disabled={deleteSubmitting || deleteConfirmationText !== 'DELETE'}
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-50"
              >
                {deleteSubmitting ? 'Deleting account…' : 'Permanently Delete'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
