import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Search,
  ChevronDown,
  X,
  ShieldAlert,
  AlertCircle,
  RefreshCw,
  Loader2,
  CheckCircle2,
  UserCheck,
  UserX,
  ArrowLeft,
  Download,
} from 'lucide-react';
import { adminFetch } from '../lib/api';

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  signup_date: string;
  last_login: string;
  email_verified: boolean;
  exam: string;
  account_status: 'active' | 'disabled';
}

export interface UserDetail {
  id: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  class: string;
  exam: string;
  target_date: string;
  joined: string;
  last_login: string;
  verified: string;
  account_status: 'active' | 'disabled';
  role: string;
}

// Deterministic avatar palette
const AVATAR_PALETTES = [
  { bg: 'bg-[#7B3F57]', text: 'text-white' },
  { bg: 'bg-[#059669]', text: 'text-white' },
  { bg: 'bg-[#2563EB]', text: 'text-white' },
  { bg: 'bg-[#7C3AED]', text: 'text-white' },
  { bg: 'bg-[#D97706]', text: 'text-white' },
  { bg: 'bg-[#0891B2]', text: 'text-white' },
  { bg: 'bg-[#BE185D]', text: 'text-white' },
];

function getAvatarPalette(email: string) {
  let hash = 0;
  for (let i = 0; i < email.length; i++) {
    hash = (hash << 5) - hash + email.charCodeAt(i);
    hash |= 0;
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
}

function getInitials(name?: string, email?: string): string {
  if (name && name.trim()) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
  }
  if (email) {
    return email.slice(0, 2).toUpperCase();
  }
  return 'ST';
}

function getExamPill(exam?: string) {
  const norm = (exam || '').toLowerCase().trim();
  if (norm.includes('jee')) {
    return {
      label: exam || 'JEE Main',
      className:
        'bg-[#FCE7F3] text-[#9D174D] dark:bg-[#831843]/40 dark:text-[#F472B6] border border-[#FBCFE8] dark:border-[#9D174D]',
    };
  }
  if (norm.includes('neet')) {
    return {
      label: exam || 'NEET',
      className:
        'bg-[#EDE9FE] text-[#6D28D9] dark:bg-[#4C1D95]/40 dark:text-[#C4B5FD] border border-[#DDD6FE] dark:border-[#6D28D9]',
    };
  }
  if (norm.includes('cbse') || norm.includes('board')) {
    return {
      label: exam || 'CBSE',
      className:
        'bg-[#E0F2FE] text-[#0369A1] dark:bg-[#075985]/40 dark:text-[#7DD3FC] border border-[#BAE6FD] dark:border-[#0284C7]',
    };
  }
  if (!exam || exam === '—' || exam.trim() === '') {
    return {
      label: '—',
      className: 'text-gray-400 dark:text-gray-500 font-normal',
    };
  }
  return {
    label: exam,
    className:
      'bg-[#F3F4F6] text-[#374151] dark:bg-[#374151]/40 dark:text-[#D1D5DB] border border-[#E5E7EB] dark:border-[#4B5563]',
  };
}

function formatCompactDate(iso?: string) {
  if (!iso || iso === '-') return '—';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return iso;
  }
}

function formatRelativeTime(iso?: string) {
  if (!iso || iso === '-') return { relative: 'Never', full: 'Never logged in' };
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return { relative: '—', full: 'Invalid date' };
    const full =
      d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) +
      ', ' +
      d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) +
      ' IST';
    const now = Date.now();
    const diffMs = now - d.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSec < 60) return { relative: 'Just now', full };
    if (diffMin < 60) return { relative: `${diffMin}m ago`, full };
    if (diffHours < 24) return { relative: `${diffHours}h ago`, full };
    if (diffDays === 1) return { relative: 'Yesterday', full };
    if (diffDays < 30) return { relative: `${diffDays}d ago`, full };
    const diffMonths = Math.floor(diffDays / 30);
    if (diffMonths < 12) return { relative: `${diffMonths}mo ago`, full };
    return { relative: formatCompactDate(iso), full };
  } catch {
    return { relative: '—', full: 'Invalid date' };
  }
}

export const UsersPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const urlQ = searchParams.get('q') || '';
  const urlSort = (searchParams.get('sort') as 'newest' | 'oldest') || 'newest';

  // List state
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Sorting
  const [search, setSearch] = useState<string>(urlQ);
  const [debouncedSearch, setDebouncedSearch] = useState<string>(urlQ);
  const [sort, setSort] = useState<'newest' | 'oldest'>(urlSort);

  // Sync state if URL changes externally (Back/Forward)
  useEffect(() => {
    const q = searchParams.get('q') || '';
    if (q !== search) {
      setSearch(q);
      setDebouncedSearch(q);
    }
    const s = (searchParams.get('sort') as 'newest' | 'oldest') || 'newest';
    if (s !== sort) {
      setSort(s);
    }
  }, [searchParams]);

  // Export CSV state & handler (P18 Item 6)
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleExportCsv = async () => {
    try {
      setIsExporting(true);
      setExportNotice(null);
      const token = localStorage.getItem('smaran_admin_token');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/admin/users/export.csv', {
        headers,
        credentials: 'include',
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Export failed with status ${res.status}`);
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smaran_users_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      setExportNotice({ type: 'success', text: 'CSV export downloaded successfully.' });
      setTimeout(() => setExportNotice(null), 4000);
    } catch (err: any) {
      setExportNotice({ type: 'error', text: err.message || 'Failed to export users CSV.' });
    } finally {
      setIsExporting(false);
    }
  };

  const handleSearchChange = (val: string) => {
    setSearch(val);
    const next = new URLSearchParams(searchParams);
    if (val.trim()) {
      next.set('q', val);
    } else {
      next.delete('q');
    }
    setSearchParams(next, { replace: true });
  };

  const handleSortChange = (newSort: 'newest' | 'oldest') => {
    setSort(newSort);
    const next = new URLSearchParams(searchParams);
    if (newSort !== 'newest') {
      next.set('sort', newSort);
    } else {
      next.delete('sort');
    }
    setSearchParams(next, { replace: true });
  };

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Sidepanel state synced with URL ?user=<id>
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUserDetail, setSelectedUserDetail] = useState<UserDetail | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState<boolean>(false);
  const lastFocusedTriggerRef = useRef<HTMLElement | null>(null);

  const effectiveUserDetail = useMemo<UserDetail | null>(() => {
    if (selectedUserDetail) return selectedUserDetail;
    if (!selectedUserId) return null;
    const summary = users.find((u) => u.id === selectedUserId);
    if (!summary) return null;
    return {
      id: summary.id,
      name: summary.name,
      email: summary.email,
      phone: '—',
      city: '—',
      class: '—',
      exam: summary.exam,
      target_date: '—',
      joined: summary.signup_date,
      last_login: summary.last_login,
      verified: summary.email_verified ? 'Verified' : 'Unverified',
      account_status: summary.account_status,
      role: 'student',
    };
  }, [selectedUserDetail, selectedUserId, users]);

  useEffect(() => {
    const userParam = searchParams.get('user');
    if (userParam) {
      setSelectedUserId(userParam);
      const summary = users.find((u) => u.id === userParam);
      if (summary) {
        setSelectedUserDetail((prev) =>
          prev && prev.id === userParam
            ? prev
            : {
                id: summary.id,
                name: summary.name,
                email: summary.email,
                phone: '—',
                city: '—',
                class: '—',
                exam: summary.exam,
                target_date: '—',
                joined: summary.signup_date,
                last_login: summary.last_login,
                verified: summary.email_verified ? 'Verified' : 'Unverified',
                account_status: summary.account_status,
                role: 'student',
              }
        );
      }
      setIsDetailLoading(true);
      adminFetch<UserDetail>(`/users/${userParam}`)
        .then((detail) => setSelectedUserDetail(detail))
        .catch((err) => showToast(err.message || 'Failed to load user details.'))
        .finally(() => setIsDetailLoading(false));
    } else {
      setSelectedUserId(null);
      setSelectedUserDetail(null);
    }
  }, [searchParams, users]);

  // Modal dialog states
  const [activeModal, setActiveModal] = useState<'disable' | 'enable' | 'delete' | null>(null);
  const [isActionPending, setIsActionPending] = useState<boolean>(false);

  // Toast notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 5000);
  };

  const fetchUsers = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const queryParams = new URLSearchParams();
      if (debouncedSearch) queryParams.set('search', debouncedSearch);
      queryParams.set('sort', sort);

      const data = await adminFetch<{ users: UserSummary[]; total: number }>(
        `/users?${queryParams.toString()}`
      );
      setUsers(data.users || []);
      setTotal(data.total || 0);
    } catch (err: any) {
      setError(err.message || 'Couldn’t load users');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, [debouncedSearch, sort]);

  // Sidepanel management
  const openSidepanel = (userId: string, triggerEl?: HTMLElement) => {
    if (triggerEl) {
      lastFocusedTriggerRef.current = triggerEl;
    }
    const next = new URLSearchParams(searchParams);
    next.set('user', userId);
    setSearchParams(next);
  };

  const closeSidepanel = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('user');
    setSearchParams(next);
    if (lastFocusedTriggerRef.current) {
      lastFocusedTriggerRef.current.focus();
    }
  };

  // Keyboard accessibility for sidepanel (Escape closes)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeModal) {
          if (!isActionPending) setActiveModal(null);
        } else if (selectedUserId) {
          closeSidepanel();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedUserId, activeModal, isActionPending]);

  // Focus trap for modals
  useEffect(() => {
    if (!activeModal) return;

    const modalSelector =
      activeModal === 'disable'
        ? '#modal-disable-confirm'
        : activeModal === 'enable'
        ? '#modal-enable-confirm'
        : '#modal-delete-confirm';

    const timer = setTimeout(() => {
      const modalEl = document.querySelector(modalSelector) as HTMLElement | null;
      if (!modalEl) return;

      const focusableSelectors = 'button:not([disabled]), [tabindex]:not([tabindex="-1"])';
      const focusables = Array.from(modalEl.querySelectorAll<HTMLElement>(focusableSelectors));
      if (focusables.length > 0 && !modalEl.contains(document.activeElement)) {
        focusables[0].focus();
      }
    }, 50);

    const handleModalKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;

      const modalEl = document.querySelector(modalSelector) as HTMLElement | null;
      if (!modalEl) return;

      const focusableSelectors = 'button:not([disabled]), [tabindex]:not([tabindex="-1"])';
      const focusables = Array.from(modalEl.querySelectorAll<HTMLElement>(focusableSelectors));
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first || !modalEl.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last || !modalEl.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleModalKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleModalKey);
    };
  }, [activeModal, isActionPending]);

  // Actions
  const handleDisableConfirm = async () => {
    if (!selectedUserId) return;
    setIsActionPending(true);
    try {
      await adminFetch(`/users/${selectedUserId}/disable`, { method: 'POST' });
      showToast('Account disabled successfully. All active sessions have been revoked.');
      setActiveModal(null);
      setUsers((prev) =>
        prev.map((u) => (u.id === selectedUserId ? { ...u, account_status: 'disabled' } : u))
      );
      setSelectedUserDetail((prev) =>
        prev && prev.id === selectedUserId ? { ...prev, account_status: 'disabled' } : prev
      );
      await fetchUsers();
      if (selectedUserId) {
        const refreshed = await adminFetch<UserDetail>(`/users/${selectedUserId}`);
        setSelectedUserDetail(refreshed);
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to disable user account.');
    } finally {
      setIsActionPending(false);
    }
  };

  const handleEnableConfirm = async () => {
    if (!selectedUserId) return;
    setIsActionPending(true);
    try {
      await adminFetch(`/users/${selectedUserId}/enable`, { method: 'POST' });
      showToast('Account re-enabled successfully.');
      setActiveModal(null);
      setUsers((prev) =>
        prev.map((u) => (u.id === selectedUserId ? { ...u, account_status: 'active' } : u))
      );
      setSelectedUserDetail((prev) =>
        prev && prev.id === selectedUserId ? { ...prev, account_status: 'active' } : prev
      );
      await fetchUsers();
      if (selectedUserId) {
        const refreshed = await adminFetch<UserDetail>(`/users/${selectedUserId}`);
        setSelectedUserDetail(refreshed);
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to re-enable user account.');
    } finally {
      setIsActionPending(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedUserId) return;
    setIsActionPending(true);
    try {
      await adminFetch(`/users/${selectedUserId}`, { method: 'DELETE' });
      showToast('Account permanently deleted. All user data has been removed.');
      setActiveModal(null);
      closeSidepanel();
      await fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to delete user account.');
    } finally {
      setIsActionPending(false);
    }
  };

  return (
    <div className="space-y-6 relative" id="users-page">
      {/* Toast Notification (Frame 110:13525) */}
      {toastMessage && (
        <div
          id="toast-success"
          role="status"
          className="fixed bottom-6 right-6 z-50 p-4 rounded-xl bg-[#D5F3D8] dark:bg-[#1E3B22] border border-[#A8CDAA] dark:border-[#2D5A34] text-[var(--primitive-near-black)] dark:text-white text-sm shadow-lg flex items-center gap-3 animate-fade-in"
        >
          <CheckCircle2 className="w-5 h-5 text-green-700 dark:text-green-300 flex-shrink-0" />
          <span className="font-medium">{toastMessage}</span>
          <button
            id="btn-close-toast"
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-auto min-h-[44px] min-w-[44px] w-11 h-11 -my-2.5 -mr-2.5 inline-flex items-center justify-center text-gray-500 hover:text-black dark:hover:text-white rounded"
            aria-label="Close toast"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header and Controls */}
      <div className="flex flex-col gap-3 pb-2 border-b border-[var(--primitive-border-light)] dark:border-[#4A383C]">
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => navigate('/overview')}
            className="min-h-[44px] min-w-[44px] inline-flex items-center px-2 py-2 hover:underline gap-1 text-xs"
          >
            <span>Admin</span>
          </button>
          <span aria-hidden="true" className="opacity-50">/</span>
          <button
            type="button"
            onClick={() => {
              if (selectedUserId) closeSidepanel();
            }}
            className={`min-h-[44px] min-w-[44px] inline-flex items-center px-2 py-2 hover:underline text-xs ${!selectedUserDetail ? 'font-semibold text-[var(--primitive-near-black)] dark:text-white' : ''}`}
            aria-current={!selectedUserDetail ? 'page' : undefined}
          >
            Users
          </button>
          {selectedUserDetail && (
            <>
              <span aria-hidden="true" className="opacity-50">/</span>
              <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white max-w-[200px] truncate" aria-current="page">
                {selectedUserDetail.name || selectedUserDetail.email}
              </span>
            </>
          )}
        </nav>

        {/* Title, Back button & Search/Sort */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              id="btn-back-nav"
              type="button"
              onClick={() => {
                if (selectedUserId) {
                  closeSidepanel();
                } else {
                  navigate('/overview');
                }
              }}
              aria-label="Go back"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors flex-shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white">
                User accounts
              </h2>
              <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Registered students, account standing, and security controls
              </p>
            </div>
          </div>

          {/* Search & Sort Controls */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Search Box */}
            <div className="relative flex-1 sm:w-72">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]" />
              <input
                id="input-user-search"
                type="text"
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search by name or email…"
                className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm rounded-xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white placeholder-[var(--primitive-text-secondary-light)] dark:placeholder-[var(--primitive-text-secondary-dark)] focus:outline-none focus:ring-2 focus:ring-[#7B3F57] shadow-xs"
              />
              {search && (
                <button
                  id="btn-clear-user-search"
                  type="button"
                  onClick={() => handleSearchChange('')}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] w-11 h-11 inline-flex items-center justify-center text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Sort Dropdown */}
            <div className="relative">
              <select
                id="select-user-sort"
                value={sort}
                onChange={(e) => handleSortChange(e.target.value as 'newest' | 'oldest')}
                className="min-h-[44px] pl-3.5 pr-8 py-2 text-sm rounded-xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7B3F57] appearance-none cursor-pointer shadow-xs"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]" />
            </div>

            {/* Export CSV Button (P18 Item 6) */}
            <button
              id="btn-export-users-csv"
              type="button"
              disabled={isExporting}
              onClick={handleExportCsv}
              aria-label="Export users CSV"
              className="min-h-[44px] min-w-[44px] px-4 py-2 text-sm font-semibold rounded-xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50 inline-flex items-center gap-2 transition-colors shadow-xs"
              title="Export up to 5,000 active student records without PII"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#7B3F57]" />
                  <span>Exporting…</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
                  <span>Export CSV</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Capped Row Note & Toast */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] pt-1">
          <span id="users-export-capped-note">
            Exports up to 5,000 student accounts (account metadata only; zero student notes, chats, or PII).
          </span>
          {exportNotice && (
            <div
              id="users-export-feedback"
              role="status"
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold ${
                exportNotice.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                  : 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-800'
              }`}
            >
              {exportNotice.type === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5" />
              )}
              <span>{exportNotice.text}</span>
            </div>
          )}
        </div>
      </div>

      {/* Loading Skeleton State (Frame 110:12866) */}
      {isLoading && (
        <div id="users-loading-state" className="space-y-4">
          <div className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 shadow-sm animate-pulse">
            <div className="h-6 w-48 bg-gray-200 dark:bg-gray-700 rounded" />
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-14 bg-gray-100 dark:bg-gray-800 rounded-xl" />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Error State with Retry (Frame 110:12918) */}
      {!isLoading && error && (
        <div
          id="users-error-state"
          className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 shadow-sm text-center"
        >
          <div className="inline-flex p-3 rounded-full bg-[#FFF8FA] dark:bg-[#3D1E22] text-[#B42318] dark:text-[#FFB7C5] mb-2">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h3 className="text-xl font-bold text-[var(--primitive-near-black)] dark:text-white">
            Couldn’t load users
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-md mx-auto">
            Failed to connect to the directory service. Your data is safe.
          </p>
          <div>
            <button
              id="btn-users-retry"
              type="button"
              onClick={fetchUsers}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#7B3F57] hover:bg-[#683348] text-white text-sm font-semibold transition-colors inline-flex items-center gap-2 shadow-sm"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      )}

      {/* Empty Search State (Frame 110:12970) */}
      {!isLoading && !error && users.length === 0 && (
        <div
          id="users-empty-search-state"
          className="p-8 sm:p-12 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-center space-y-3 shadow-sm"
        >
          <div className="inline-flex p-3 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 mb-2">
            <Search className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-bold text-[var(--primitive-near-black)] dark:text-white">
            No users match your search
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-sm mx-auto">
            {search
              ? `No user records matched "${search}". Check for spelling errors or try a broader search term.`
              : 'There are currently no registered student accounts on the platform.'}
          </p>
          {search && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setSearch('')}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-sm font-semibold text-[var(--primitive-near-black)] dark:text-white hover:bg-black/5 dark:hover:bg-white/5"
              >
                Clear search
              </button>
            </div>
          )}
        </div>
      )}

      {/* Users Table Default State (Cards on <768px, fixed table on >=768px) */}
      {!isLoading && !error && users.length > 0 && (
        <div
          id="users-table-container"
          className="p-4 sm:p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-4 shadow-sm overflow-x-auto min-w-0"
        >
          <table className="w-full text-left border-collapse">
            <thead className="hidden md:table-header-group">
              <tr className="border-b border-[var(--primitive-border-light)] dark:border-[#4A383C] text-xs font-semibold uppercase tracking-wider text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                <th className="pb-3 pl-3 font-semibold">Student</th>
                <th className="pb-3 px-3 font-semibold">Sign-up date</th>
                <th className="pb-3 px-3 font-semibold">Last login</th>
                <th className="pb-3 px-3 font-semibold w-28">Verified</th>
                <th className="pb-3 px-3 font-semibold w-32">Exam</th>
                <th className="pb-3 pr-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-transparent md:divide-[var(--primitive-border-light)] dark:md:divide-[#4A383C] space-y-3 md:space-y-0 block md:table-row-group text-sm">
              {users.map((u) => {
                const isDisabled = u.account_status === 'disabled';
                const palette = getAvatarPalette(u.email);
                const initials = getInitials(u.name, u.email);
                const examPill = getExamPill(u.exam);
                const lastLoginInfo = formatRelativeTime(u.last_login);
                const signupFormatted = formatCompactDate(u.signup_date);

                return (
                  <tr
                    key={u.id}
                    id={`user-row-${u.id}`}
                    onClick={(e) => openSidepanel(u.id, e.currentTarget as HTMLElement)}
                    className="block md:table-row p-4 md:p-0 rounded-xl md:rounded-none bg-black/[0.015] md:bg-transparent dark:bg-white/[0.02] dark:md:bg-transparent border md:border-0 border-[var(--primitive-border-light)] dark:border-[#4A383C] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] cursor-pointer transition-colors"
                  >
                    {/* Student: Avatar + Name + Email merged */}
                    <td className="block md:table-cell py-3.5 pl-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shadow-xs flex-shrink-0 ${palette.bg} ${palette.text}`}
                        >
                          {initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white truncate">
                              {u.name && u.name.trim() !== '-' ? (
                                u.name
                              ) : (
                                <span className="italic opacity-60">No name set</span>
                              )}
                            </span>
                            {isDisabled && (
                              <span
                                id={`badge-disabled-${u.id}`}
                                className="inline-block px-2 py-0.5 rounded text-[11px] font-bold bg-[#FFF8FA] dark:bg-[#3D1E22] text-[#B42318] dark:text-[#FFB7C5] border border-[#F2C7C7] dark:border-[#B42318]"
                              >
                                Disabled
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] truncate max-w-[240px]">
                            {u.email}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Sign-up Date */}
                    <td className="block md:table-cell py-1.5 md:py-3.5 px-3 text-[var(--primitive-near-black)] dark:text-[#EADEDE] whitespace-nowrap font-sans tabular-nums text-xs md:text-sm">
                      <span className="md:hidden font-semibold text-xs text-[var(--primitive-text-secondary-light)] mr-2">
                        Joined:
                      </span>
                      {signupFormatted}
                    </td>

                    {/* Last Login */}
                    <td
                      className="block md:table-cell py-1.5 md:py-3.5 px-3 text-[var(--primitive-near-black)] dark:text-[#EADEDE] text-xs md:text-sm"
                      title={lastLoginInfo.full}
                    >
                      <span className="md:hidden font-semibold text-xs text-[var(--primitive-text-secondary-light)] mr-2">
                        Last login:
                      </span>
                      <span className="font-sans tabular-nums">{lastLoginInfo.relative}</span>
                    </td>

                    {/* Email Verification Status Pill */}
                    <td className="block md:table-cell py-1.5 md:py-3.5 px-3">
                      <span className="md:hidden font-semibold text-xs text-[var(--primitive-text-secondary-light)] mr-2">
                        Status:
                      </span>
                      {u.email_verified ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#D1FAE5] text-[#065F46] dark:bg-[#064E3B]/50 dark:text-[#34D399] border border-[#A7F3D0] dark:border-[#065F46]">
                          <UserCheck className="w-3 h-3" />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FEF3C7] text-[#92400E] dark:bg-[#78350F]/50 dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#92400E]">
                          <UserX className="w-3 h-3" />
                          Unverified
                        </span>
                      )}
                    </td>

                    {/* Exam Pill */}
                    <td className="block md:table-cell py-1.5 md:py-3.5 px-3">
                      <span className="md:hidden font-semibold text-xs text-[var(--primitive-text-secondary-light)] mr-2">
                        Exam:
                      </span>
                      {examPill.label !== '—' ? (
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${examPill.className}`}
                        >
                          {examPill.label}
                        </span>
                      ) : (
                        <span className="text-gray-400 dark:text-gray-500">—</span>
                      )}
                    </td>

                    {/* Action Button: Single line compact with 44px hit target */}
                    <td className="block md:table-cell pt-3 md:pt-3.5 pb-2 md:pb-3.5 pr-3 text-right">
                      <button
                        id={`btn-view-user-${u.id}`}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openSidepanel(u.id, e.currentTarget);
                        }}
                        className="w-full md:w-auto min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-[var(--color-accent-primary)] text-[var(--color-accent-primary)] dark:border-[#FFB7C5] dark:text-[#FFB7C5] hover:bg-[var(--color-accent-primary)]/10 text-xs font-semibold inline-flex items-center justify-center transition-colors whitespace-nowrap shadow-2xs"
                      >
                        View account
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="pt-2 text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Showing {users.length} of {total} accounts
          </div>
        </div>
      )}

      {/* User Sidepanel (Frame 110:13062) */}
      {selectedUserId && (
        <div className="fixed inset-0 z-40 flex justify-end">
          {/* Backdrop */}
          <div
            onClick={closeSidepanel}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
          />

          {/* Sidepanel Drawer */}
          <div
            id="user-sidepanel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sidepanel-user-name"
            className="relative z-50 w-full max-w-[456px] h-full bg-white dark:bg-[#241B1D] border-l border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-2xl p-6 sm:p-8 flex flex-col justify-between overflow-y-auto"
          >
            <div className="space-y-6">
              {/* Header */}
              <div className="space-y-3 pb-4 border-b border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                <div className="flex items-center justify-between">
                  <button
                    id="btn-sidepanel-back-to-list"
                    type="button"
                    onClick={closeSidepanel}
                    className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-accent-primary)] dark:text-[#FFB7C5] hover:underline"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>‹ Back to list</span>
                  </button>
                  <button
                    id="btn-close-sidepanel"
                    type="button"
                    onClick={closeSidepanel}
                    className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-gray-500 hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                    aria-label="Close sidepanel"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div>
                  <h3
                    id="sidepanel-user-name"
                    className="text-xl font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white"
                  >
                    {isDetailLoading && !effectiveUserDetail ? 'Loading details…' : effectiveUserDetail?.name || 'User Profile'}
                  </h3>
                  <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    {effectiveUserDetail?.account_status === 'disabled'
                      ? 'Disabled account'
                      : 'Active account'}
                  </p>
                </div>
              </div>

              {/* Sidepanel Body */}
              {isDetailLoading && !effectiveUserDetail ? (
                <div className="space-y-4 py-8 animate-pulse">
                  <div className="h-4 w-32 bg-gray-200 dark:bg-gray-700 rounded" />
                  <div className="h-4 w-48 bg-gray-200 dark:bg-gray-700 rounded" />
                  <div className="h-4 w-40 bg-gray-200 dark:bg-gray-700 rounded" />
                </div>
              ) : effectiveUserDetail ? (
                <div className="space-y-5 text-sm">
                  {/* Account Metadata List */}
                  <div className="space-y-3">
                    <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Email
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                        {effectiveUserDetail.email}
                      </span>
                    </div>

                    <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Role
                      </span>
                      <span className="capitalize font-semibold text-[var(--primitive-near-black)] dark:text-white">
                        {effectiveUserDetail.role}
                      </span>
                    </div>

                    <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Exam target
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                        {effectiveUserDetail.exam || '—'}
                      </span>
                    </div>

                    <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Class / Grade
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                        {effectiveUserDetail.class || '—'}
                      </span>
                    </div>

                    <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Target date
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                        {formatCompactDate(effectiveUserDetail.target_date)}
                      </span>
                    </div>

                    <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        City
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                        {effectiveUserDetail.city || '—'}
                      </span>
                    </div>

                    <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Phone
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                        {effectiveUserDetail.phone || '—'}
                      </span>
                    </div>

                    <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Email verified
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                        {effectiveUserDetail.verified === 'Verified' ? 'Yes' : 'No'}
                      </span>
                    </div>

                    <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Joined
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white font-sans tabular-nums">
                        {formatCompactDate(effectiveUserDetail.joined)}
                      </span>
                    </div>

                    <div className="flex justify-between py-1.5">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                        Last login
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white font-sans tabular-nums">
                        {formatCompactDate(effectiveUserDetail.last_login)}
                      </span>
                    </div>
                  </div>

                  {/* Privacy note */}
                  <div className="p-3.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.03] text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] border border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                    Notes, chats and files are never shown here. Student study notes, chat transcripts, and personal revision packs are private and cannot be viewed by administrators.
                  </div>
                </div>
              ) : null}
            </div>

            {/* Sidepanel Action Buttons */}
            {effectiveUserDetail && (
              <div className="pt-6 border-t border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-3">
                {effectiveUserDetail.role === 'admin' ? (
                  <div className="text-xs text-[var(--primitive-text-secondary-light)] italic text-center py-2">
                    Administrative accounts cannot be disabled or deleted from this screen.
                  </div>
                ) : (
                  <>
                    {effectiveUserDetail.account_status === 'disabled' ? (
                      <button
                        id="btn-enable-user"
                        type="button"
                        onClick={() => setActiveModal('enable')}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#2E7D32] hover:bg-[#256629] text-white text-sm font-semibold transition-colors shadow-xs"
                      >
                        Re-enable account
                      </button>
                    ) : (
                      <button
                        id="btn-disable-user"
                        type="button"
                        onClick={() => setActiveModal('disable')}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold transition-colors shadow-xs"
                      >
                        Disable account
                      </button>
                    )}

                    <button
                      id="btn-delete-user"
                      type="button"
                      onClick={() => setActiveModal('delete')}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#B42318] text-[#B42318] dark:border-[#F29A93] dark:text-[#F29A93] hover:bg-[#B42318]/10 dark:hover:bg-[#F29A93]/15 text-sm font-semibold transition-colors"
                    >
                      Delete account
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Disable Confirmation Modal (Frame 110:13309) */}
      {activeModal === 'disable' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !isActionPending && setActiveModal(null)}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
          />
          <div
            id="modal-disable-confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-disable-title"
            aria-describedby="modal-disable-desc"
            className="relative z-50 w-full max-w-md bg-white dark:bg-[#241B1D] rounded-2xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] p-6 shadow-2xl space-y-4"
          >
            <button
              type="button"
              disabled={isActionPending}
              onClick={() => setActiveModal(null)}
              aria-label="Close dialog"
              className="absolute top-4 right-4 w-10 h-10 min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-gray-400 hover:text-black dark:hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 text-[#B45309]">
              <ShieldAlert className="w-6 h-6 flex-shrink-0" />
              <h3 id="modal-disable-title" className="text-lg font-bold text-[var(--primitive-near-black)] dark:text-white">
                Disable this account?
              </h3>
            </div>
            <p id="modal-disable-desc" className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              {selectedUserDetail ? `${selectedUserDetail.name} (${selectedUserDetail.email}). ` : ''}The student will be immediately signed out of all active sessions and prevented from logging in. Their notes, progress, and study packs will be preserved.
            </p>
            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                id="btn-cancel-disable"
                type="button"
                disabled={isActionPending}
                onClick={() => setActiveModal(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                id="btn-confirm-disable"
                type="button"
                disabled={isActionPending}
                onClick={handleDisableConfirm}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center gap-2 shadow-xs"
              >
                {isActionPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Disabling…</span>
                  </>
                ) : (
                  <span>Disable account</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Enable Confirmation Modal (Frame 110:13361) */}
      {activeModal === 'enable' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !isActionPending && setActiveModal(null)}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
          />
          <div
            id="modal-enable-confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-enable-title"
            aria-describedby="modal-enable-desc"
            className="relative z-50 w-full max-w-md bg-white dark:bg-[#241B1D] rounded-2xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] p-6 shadow-2xl space-y-4"
          >
            <button
              type="button"
              disabled={isActionPending}
              onClick={() => setActiveModal(null)}
              aria-label="Close dialog"
              className="absolute top-4 right-4 w-10 h-10 min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-gray-400 hover:text-black dark:hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 text-[#2E7D32]">
              <CheckCircle2 className="w-6 h-6 flex-shrink-0" />
              <h3 id="modal-enable-title" className="text-lg font-bold text-[var(--primitive-near-black)] dark:text-white">
                Re-enable this account?
              </h3>
            </div>
            <p id="modal-enable-desc" className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              {selectedUserDetail ? `${selectedUserDetail.name} (${selectedUserDetail.email}). ` : ''}The student can sign in again. Their existing profile and study data will remain unchanged.
            </p>
            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                id="btn-cancel-enable"
                type="button"
                disabled={isActionPending}
                onClick={() => setActiveModal(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                id="btn-confirm-enable"
                type="button"
                disabled={isActionPending}
                onClick={handleEnableConfirm}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2E7D32] hover:bg-[#256629] text-white text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center gap-2 shadow-xs"
              >
                {isActionPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Re-enabling…</span>
                  </>
                ) : (
                  <span>Re-enable account</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (Frame 110:13413) */}
      {activeModal === 'delete' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !isActionPending && setActiveModal(null)}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
          />
          <div
            id="modal-delete-confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-delete-title"
            className="relative z-50 w-full max-w-md bg-white dark:bg-[#241B1D] rounded-2xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] p-6 shadow-2xl space-y-4"
          >
            <button
              type="button"
              disabled={isActionPending}
              onClick={() => setActiveModal(null)}
              aria-label="Close dialog"
              className="absolute top-4 right-4 w-10 h-10 min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-gray-400 hover:text-black dark:hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 text-[#B42318] dark:text-[#F29A93]">
              <AlertCircle className="w-6 h-6 flex-shrink-0" />
              <h3 id="modal-delete-title" className="text-lg font-bold text-[var(--primitive-near-black)] dark:text-white">
                Permanently delete this account?
              </h3>
            </div>
            <p id="modal-delete-desc" className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              Everything—notes, profile and progress—will be permanently deleted. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                id="btn-cancel-delete"
                type="button"
                disabled={isActionPending}
                onClick={() => setActiveModal(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                id="btn-confirm-delete"
                type="button"
                disabled={isActionPending}
                onClick={handleDeleteConfirm}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#B42318] hover:bg-[#911D13] text-white text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center gap-2 shadow-xs"
              >
                {isActionPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Deleting…</span>
                  </>
                ) : (
                  <span>Delete permanently</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
