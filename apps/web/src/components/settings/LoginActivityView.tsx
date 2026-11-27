import React, { useState, useEffect } from 'react';
import { Laptop, Smartphone, Tablet, Monitor, AlertCircle, RefreshCw, LogOut, CheckCircle2 } from 'lucide-react';
import { api } from '../../lib/api.js';

interface DeviceItem {
  id: string;
  device_name: string;
  approx_city: string;
  ip: string;
  last_seen_at: string;
  created_at: string;
  is_current: boolean;
}

export const LoginActivityView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [pendingLogoutId, setPendingLogoutId] = useState<string | null>(null);
  const [isBulkLogout, setIsBulkLogout] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchDevices = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await api.devices.list();
      setDevices(res.devices || []);
    } catch (err: any) {
      console.error('Failed to load devices:', err);
      setErrorMsg(err.message || 'Failed to load login activity. Check your connection.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDevices();
  }, []);

  const handleConfirmLogout = async () => {
    try {
      setActionLoading(true);
      if (isBulkLogout) {
        const res = await api.devices.logoutAllOther();
        setSuccessMsg(res.message || 'Logged out of all other devices.');
      } else if (pendingLogoutId) {
        const res = await api.devices.logout(pendingLogoutId);
        if (res.is_current) {
          window.location.href = '/login';
          return;
        }
        setSuccessMsg(res.message || 'Device session logged out.');
      }
      setPendingLogoutId(null);
      setIsBulkLogout(false);
      await fetchDevices();
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      console.error('Logout failed:', err);
      setErrorMsg(err.message || 'Failed to log out device.');
    } finally {
      setActionLoading(false);
    }
  };

  const getDeviceIcon = (name: string) => {
    const lower = (name || '').toLowerCase();
    if (lower.includes('iphone') || lower.includes('android') || lower.includes('mobile')) {
      return <Smartphone className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />;
    }
    if (lower.includes('tablet') || lower.includes('ipad')) {
      return <Tablet className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />;
    }
    if (lower.includes('windows') || lower.includes('mac') || lower.includes('desktop')) {
      return <Monitor className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />;
    }
    return <Laptop className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />;
  };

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

  if (loading) {
    return (
      <div id="devices-loading-skeleton" className="space-y-4 animate-pulse">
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
        id="devices-error"
        className="p-6 bg-white dark:bg-[#241B1D] border border-red-200 dark:border-red-900/40 rounded-2xl flex flex-col items-center gap-4 text-center"
      >
        <AlertCircle className="w-10 h-10 text-red-500" />
        <p className="text-sm text-[var(--primitive-ink)] dark:text-gray-200 max-w-md">{errorMsg}</p>
        <button
          type="button"
          id="btn-devices-retry"
          onClick={fetchDevices}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#7B3F57] text-white font-medium hover:opacity-95"
        >
          <RefreshCw className="w-4 h-4" />
          Retry
        </button>
      </div>
    );
  }

  const otherDevicesCount = devices.filter((d) => !d.is_current).length;

  return (
    <div id="login-activity-view" className="flex flex-col gap-6">
      <div>
        <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
          Login activity
        </h2>
        <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1">
          Review the devices signed in to your account.
        </p>
      </div>

      {successMsg && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-800 dark:text-emerald-200 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Approximate Location Notice matching Figma */}
      <div className="p-4 rounded-xl bg-[#FFF8FA] dark:bg-[#2A2022] border border-[#EADEDE] dark:border-[#4A383C] text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex flex-col gap-1">
        <span className="font-semibold text-[var(--primitive-ink)] dark:text-white">
          Location is approximate and based on your internet connection
        </span>
        <span>Sample sessions · approximate cities · times shown in IST</span>
      </div>

      {/* Devices List Card */}
      <div className="p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-sm flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[#E8DDE0] dark:border-[#4A383C]">
          <h3 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
            Active sessions ({devices.length})
          </h3>
          {otherDevicesCount > 0 && (
            <button
              type="button"
              id="btn-logout-all-other"
              onClick={() => {
                setIsBulkLogout(true);
                setPendingLogoutId(null);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[44px] text-xs font-bold text-[#B3261E] dark:text-[#FFB4AB] hover:bg-red-50 dark:hover:bg-red-950/30 border border-[#B3261E]/30 rounded-xl transition-all"
            >
              <LogOut className="w-4 h-4" />
              Log out of all other devices
            </button>
          )}
        </div>

        {devices.length === 0 ? (
          <div id="devices-empty" className="p-8 text-center text-sm text-gray-500">
            No active sessions recorded.
          </div>
        ) : (
          <div className="space-y-3">
            {devices.map((device) => (
              <div
                key={device.id}
                id={`device-row-${device.id}`}
                className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  device.is_current
                    ? 'border-emerald-200 dark:border-emerald-800/40 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-[#F7F1F3] dark:bg-[#3D2930] flex-shrink-0 mt-0.5">
                    {getDeviceIcon(device.device_name)}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-[var(--primitive-ink)] dark:text-white">
                        {device.device_name}
                      </span>
                      {device.is_current && (
                        <span
                          id="badge-current-device"
                          className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#D5F3D8] dark:bg-[#1E4620] text-[#1E5429] dark:text-[#A8E08A]"
                        >
                          This device
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                      {device.approx_city} · {formatIST(device.last_seen_at)} IST
                    </span>
                  </div>
                </div>

                {!device.is_current && (
                  <button
                    type="button"
                    id={`btn-logout-device-${device.id}`}
                    onClick={() => {
                      setPendingLogoutId(device.id);
                      setIsBulkLogout(false);
                    }}
                    className="self-end sm:self-center px-4 py-2 min-h-[44px] text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] transition-colors"
                  >
                    Log out
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {(pendingLogoutId || isBulkLogout) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-md p-6 bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-2xl shadow-xl flex flex-col gap-4">
            <h4 className="font-bold text-lg text-[var(--primitive-ink)] dark:text-white">
              {isBulkLogout ? 'Log out all other devices?' : 'Log out of device?'}
            </h4>
            <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              {isBulkLogout
                ? 'You will remain signed in on this device. Any other sessions on computers, tablets, or phones will require signing in again.'
                : 'This session will be terminated immediately. To use Smaran on that device again, sign in with your credentials.'}
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                id="btn-cancel-logout"
                disabled={actionLoading}
                onClick={() => {
                  setPendingLogoutId(null);
                  setIsBulkLogout(false);
                }}
                className="px-4 py-2.5 min-h-[44px] rounded-xl border border-[#7B3F57] dark:border-[#FFB7C5] text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-logout"
                disabled={actionLoading}
                onClick={handleConfirmLogout}
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#B3261E] text-white text-xs font-bold hover:opacity-90"
              >
                {actionLoading ? 'Logging out…' : 'Log out'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

