import React, { useState, useEffect } from 'react';
import { ShieldCheck, KeyRound, Mail, Smartphone, AlertCircle, RefreshCw, Lock, BookOpen } from 'lucide-react';
import { api } from '../../lib/api.js';

interface SecurityEventItem {
  id: string;
  event_type: string;
  description: string;
  ip: string;
  approx_city: string;
  created_at: string;
}

export const AccountSecurityView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [events, setEvents] = useState<SecurityEventItem[]>([]);

  const fetchEvents = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await api.security.getEvents();
      setEvents(res.events || []);
    } catch (err: any) {
      console.error('Failed to load security events:', err);
      setErrorMsg(err.message || 'Failed to load account security events. Check your connection.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const formatIST = (isoString: string) => {
    if (!isoString) return '';
    try {
      return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(new Date(isoString));
    } catch {
      return isoString;
    }
  };

  const getEventIcon = (eventType: string) => {
    switch (eventType) {
      case 'password_changed':
        return <KeyRound className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />;
      case 'email_changed':
        return <Mail className="w-5 h-5 text-[#6DB8FF] dark:text-[#90CAFF]" />;
      case '2fa_enabled':
      case '2fa_disabled':
        return <ShieldCheck className="w-5 h-5 text-[#A8E08A] dark:text-[#5FD6C8]" />;
      case 'device_revoked':
      case 'all_other_devices_revoked':
      case 'session_login':
        return <Smartphone className="w-5 h-5 text-[#FF9DC0] dark:text-[#FFB7C5]" />;
      default:
        return <Lock className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />;
    }
  };

  if (loading) {
    return (
      <div id="security-loading-skeleton" className="space-y-4 animate-pulse">
        <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded-lg w-48" />
        <div className="h-4 bg-gray-100 dark:bg-gray-800 rounded w-80" />
        <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl space-y-4">
          <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded w-1/3" />
          <div className="h-16 bg-gray-100 dark:bg-gray-800/60 rounded-xl" />
          <div className="h-16 bg-gray-100 dark:bg-gray-800/60 rounded-xl" />
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div
        id="security-error"
        className="p-6 bg-white dark:bg-[#241B1D] border border-red-200 dark:border-red-900/40 rounded-2xl flex flex-col items-center gap-4 text-center"
      >
        <AlertCircle className="w-10 h-10 text-red-500" />
        <p className="text-sm text-[var(--primitive-ink)] dark:text-gray-200 max-w-md">{errorMsg}</p>
        <button
          type="button"
          id="btn-security-retry"
          onClick={fetchEvents}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] text-white font-medium hover:opacity-95"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div id="account-security-view" className="flex flex-col gap-6">
      <div>
        <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
          Account security
        </h2>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
          Recent account events in plain language · times in IST.
        </p>
      </div>

      <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-sm flex flex-col gap-4">
        <h3 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white pb-2 border-b border-[#E8DDE0] dark:border-[#4A383C]">
          Recent events
        </h3>

        {events.length === 0 ? (
          <div
            id="security-empty"
            className="p-10 flex flex-col items-center justify-center gap-3 text-center rounded-2xl border border-dashed border-[#E8DDE0] dark:border-[#4A383C]"
          >
            <div className="w-16 h-16 rounded-2xl bg-[#FFF0F4] dark:bg-[#3D2930] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5]">
              <BookOpen className="w-8 h-8" />
            </div>
            <h4 className="font-bold text-base text-[var(--primitive-ink)] dark:text-white">
              Nothing to show yet
            </h4>
            <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-xs">
              Account changes will appear here when there are events to show.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {events.map((event) => (
              <div
                key={event.id}
                id={`security-event-${event.id}`}
                className="p-4 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] flex items-start gap-3.5"
              >
                <div className="p-2.5 rounded-xl bg-[#F7F1F3] dark:bg-[#3D2930] flex-shrink-0 mt-0.5">
                  {getEventIcon(event.event_type)}
                </div>
                <div className="flex flex-col gap-0.5 flex-1">
                  <span className="font-medium text-sm text-[var(--primitive-ink)] dark:text-white">
                    {event.description}
                  </span>
                  <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    {formatIST(event.created_at)} IST
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="pt-2 text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          No raw logs or technical codes are shown.
        </div>
      </div>
    </div>
  );
};

