import React, { useEffect, useState, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  X,
  RotateCcw,
  Flame,
  CheckCircle2,
  Clock,
  Settings,
  BookOpen,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { sanitizeRedirectPath } from '../../lib/safeRedirect.js';

export interface NotificationItem {
  id: string;
  kind: string;
  payload: {
    title?: string;
    message?: string;
    link?: string;
    count?: number;
    chapter_name?: string;
  };
  channel: string;
  sent_at: string;
  read_at: string | null;
}

interface NotificationsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onUnreadCountChange?: (count: number) => void;
}

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  isOpen,
  onClose,
  onUnreadCountChange,
}) => {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const res = await api.notifications.get();
      setNotifications(res.notifications || []);
      if (onUnreadCountChange) {
        onUnreadCountChange(res.unread_count || 0);
      }
    } catch (err) {
      console.warn('Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchNotifications();
    }
  }, [isOpen]);

  // Handle Escape key to close popover and return focus to bell button
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        const bellBtn = document.getElementById('topbar-notifications-btn');
        bellBtn?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Viewport clamping & position anchoring below bell
  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const winW = typeof window !== 'undefined' ? window.innerWidth : 1440;
      const winH = typeof window !== 'undefined' ? window.innerHeight : 900;
      const bell = document.getElementById('topbar-notifications-btn');

      if (winW < 640) {
        // Mobile viewports (< 640px): fixed full-width card with 12px margins
        setPopoverStyle({
          position: 'fixed',
          left: '12px',
          right: '12px',
          top: 'calc(var(--app-header-h, 64px) + 8px)',
          width: 'auto',
          maxHeight: 'calc(100vh - var(--app-header-h, 64px) - 24px)',
          overflowY: 'auto',
          zIndex: 50,
        });
      } else {
        // Wider viewports (>= 640px): anchored dropdown clamped inside [8px, winW - 8px]
        const popoverWidth = Math.min(380, Math.max(300, winW - 24));
        let top = 72;
        let right = 16;

        if (bell) {
          const rect = bell.getBoundingClientRect();
          top = Math.max(0, rect.bottom + 8);
          right = winW - rect.right;
        }

        // Clamp so left edge is never below 8px and right edge never above (winW - 8px)
        const maxRight = Math.max(8, winW - popoverWidth - 8);
        right = Math.max(8, Math.min(right, maxRight));

        const maxH = Math.max(220, winH - top - 16);

        setPopoverStyle({
          position: 'fixed',
          top: `${top}px`,
          right: `${right}px`,
          width: `${popoverWidth}px`,
          maxHeight: `${maxH}px`,
          overflowY: 'auto',
          zIndex: 50,
        });
      }
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [isOpen]);

  const handleMarkAllRead = async () => {
    try {
      await api.notifications.markAllRead();
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, read_at: new Date().toISOString() }))
      );
      if (onUnreadCountChange) onUnreadCountChange(0);
    } catch (err) {
      console.warn('Failed to mark all as read:', err);
    }
  };

  const handleNotificationClick = async (item: NotificationItem) => {
    if (!item.read_at) {
      api.notifications.markRead(item.id).catch(() => {});
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n))
      );
      if (onUnreadCountChange) {
        const remainingUnread = notifications.filter((n) => !n.read_at && n.id !== item.id).length;
        onUnreadCountChange(remainingUnread);
      }
    }

    onClose();
    if (item.payload?.link) {
      const safeTarget = sanitizeRedirectPath(item.payload.link, '/');
      navigate(safeTarget);
    }
  };

  const getNotificationIcon = (kind: string) => {
    switch (kind) {
      case 'revision_due':
        return <RotateCcw className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />;
      case 'close_day':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'streak_at_risk':
        return <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
      case 'planned_study':
        return <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
      case 'syllabus_updated':
        return <BookOpen className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />;
      default:
        return <Bell className="w-4 h-4 text-[var(--primitive-ink)] dark:text-white" />;
    }
  };

  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return (
    <>
      {/* Backdrop for outside click */}
      <div
        className="fixed inset-0 bg-black/20 dark:bg-black/40 z-40 backdrop-blur-[1px]"
        onClick={() => {
          onClose();
          const bellBtn = document.getElementById('topbar-notifications-btn');
          bellBtn?.focus();
        }}
        aria-hidden="true"
      />

      {/* Floating Popover Container */}
      <div
        id="notifications-popover"
        data-testid="notifications-popover"
        role="dialog"
        aria-modal="true"
        aria-label="Notifications"
        style={popoverStyle}
        className="bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-xl flex flex-col overflow-hidden animate-fadeIn"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#E8DDE0] dark:border-[#4A383C] shrink-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-[var(--primitive-ink)] dark:text-white">
              Notifications
            </span>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#7B3F57] text-white">
                {unreadCount} new
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                id="btn-mark-all-read"
                data-testid="btn-mark-all-read"
                onClick={handleMarkAllRead}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-2 text-xs text-[#7B3F57] dark:text-[#FFB7C5] hover:underline font-medium"
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                const bellBtn = document.getElementById('topbar-notifications-btn');
                bellBtn?.focus();
              }}
              aria-label="Close notifications"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content list */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#F2E8EB] dark:divide-[#332427]">
          {loading && notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-500">Loading...</div>
          ) : notifications.length === 0 ? (
            <div className="p-8 text-center flex flex-col items-center gap-2 text-gray-500 dark:text-gray-400">
              <CheckCircle2 className="w-8 h-8 text-emerald-500/60" />
              <span className="text-xs font-medium">You're all caught up!</span>
              <span className="text-[11px] text-gray-400">No new reminders right now.</span>
            </div>
          ) : (
            notifications.map((item) => {
              const isUnread = !item.read_at;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => handleNotificationClick(item)}
                  className={`w-full text-left p-3.5 min-h-[44px] flex items-start gap-3 cursor-pointer transition-colors hover:bg-[#FFF8FA] dark:hover:bg-[#2F2124] ${
                    isUnread ? 'bg-[#FFF0F4]/60 dark:bg-[#3D2930]/40 font-medium' : ''
                  }`}
                >
                  <div className="p-2 rounded-xl bg-[#F7EDF0] dark:bg-[#352528] shrink-0 mt-0.5">
                    {getNotificationIcon(item.kind)}
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white truncate">
                        {item.payload?.title || 'Reminder'}
                      </span>
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-[#7B3F57] dark:bg-[#FFB7C5] shrink-0" />
                      )}
                    </div>

                    <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] line-clamp-2">
                      {item.payload?.message || ''}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-2.5 px-4 bg-[#FAF5F7] dark:bg-[#1E1719] border-t border-[#E8DDE0] dark:border-[#4A383C] flex items-center justify-between shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate('/settings?section=reminders');
            }}
            className="min-h-[44px] flex items-center gap-1.5 text-xs text-[#7B3F57] dark:text-[#FFB7C5] hover:underline font-semibold"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Reminder settings</span>
          </button>
        </div>
      </div>
    </>
  );
};
