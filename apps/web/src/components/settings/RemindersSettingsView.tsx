import React, { useState, useEffect } from 'react';
import {
  Bell,
  Clock,
  RotateCcw,
  CheckCircle2,
  Flame,
  Volume2,
  Play,
  Square,
  Smartphone,
  PauseCircle,
} from 'lucide-react';
import {
  api
} from '../../lib/api.js';
import {
  testTimerAlarmSound,
  stopTimerAlarm,
  getLocalAlarmSettings,
  saveLocalAlarmSettings,
  TIMER_ALARM_SOUNDS,
  normalizeAlarmSound,
} from '../../lib/audioAlarm.js';

interface RemindersSettingsViewProps {
  onSuccess?: (msg: string) => void;
  onError?: (msg: string) => void;
}

export const RemindersSettingsView: React.FC<RemindersSettingsViewProps> = ({
  onSuccess,
  onError,
}) => {
  const [loading, setLoading] = useState(true);
  const [isPlayingTest, setIsPlayingTest] = useState(false);
  const [settings, setSettings] = useState(() => {
    const local = getLocalAlarmSettings();
    return {
      reminders_enabled: true,
      revision_reminders: true,
      morning_reminder_time: '08:00',
      study_reminders: true,
      close_day_reminders: true,
      evening_reminder_time: '21:30',
      streak_reminders: true,
      is_paused_today: false,
      timer_alarm_enabled: local.enabled,
      timer_alarm_sound: local.sound as string,
      timer_alarm_volume: local.volume,
      timer_alarm_vibrate: true,
    };
  });

  const [browserPermission, setBrowserPermission] = useState<string>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'unsupported';
  });

  const loadSettings = async () => {
    try {
      setLoading(true);
      const res = await api.reminders.getSettings();
      if (res) {
        const local = getLocalAlarmSettings();
        setSettings({
          ...res,
          timer_alarm_enabled: local.enabled,
          timer_alarm_sound: local.sound,
          timer_alarm_volume: local.volume,
        });
      }
    } catch (err: any) {
      if (onError) onError('Failed to load reminder settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
    return () => {
      stopTimerAlarm();
    };
  }, []);

  const updateSetting = async (patch: Partial<typeof settings>) => {
    const updated = { ...settings, ...patch };
    setSettings(updated);

    if (
      patch.timer_alarm_enabled !== undefined ||
      patch.timer_alarm_sound !== undefined ||
      patch.timer_alarm_volume !== undefined
    ) {
      saveLocalAlarmSettings({
        enabled: patch.timer_alarm_enabled ?? updated.timer_alarm_enabled,
        sound: normalizeAlarmSound(patch.timer_alarm_sound ?? updated.timer_alarm_sound),
        volume: patch.timer_alarm_volume ?? updated.timer_alarm_volume,
      });
    }

    try {
      await api.reminders.updateSettings(patch);
      if (onSuccess) onSuccess('Preferences updated');
    } catch {
      if (onError) onError('Failed to update setting');
    }
  };

  const handleRequestPermission = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        setBrowserPermission(perm);
        if (perm === 'granted') {
          if (onSuccess) onSuccess('Browser notifications enabled!');
          new Notification('Smaran notifications active', {
            body: 'You will receive gentle reminders for revisions and study blocks.',
            icon: '/smaran_icon_v3.svg',
          });
        }
      } catch (err) {
        console.warn('Error requesting notification permission:', err);
      }
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-gray-500">
        Loading reminder preferences...
      </div>
    );
  }

  return (
    <div id="reminders-settings-container" className="flex flex-col gap-6 max-w-3xl animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <h2 className="font-display font-medium text-2xl sm:text-3xl text-[var(--primitive-ink)] dark:text-white">
          Notifications and reminders
        </h2>
        <p className="text-xs sm:text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          Stay consistent with gentle, timely reminders designed around your focus.
        </p>
      </div>

      {/* 1. Pause All for Today Card */}
      <div className="p-5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5] shrink-0">
            <PauseCircle className="w-5 h-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-[var(--primitive-ink)] dark:text-white">
              Pause all for today
            </span>
            <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              Temporarily silence all in-app and browser reminders until tomorrow morning.
            </span>
          </div>
        </div>

        <label className="relative inline-flex items-center cursor-pointer shrink-0">
          <input
            type="checkbox"
            id="toggle-pause-today"
            data-testid="toggle-pause-today"
            checked={settings.is_paused_today}
            onChange={(e) => updateSetting({ pause_all_today: e.target.checked } as any)}
            className="sr-only peer"
          />
          <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#7B3F57]" />
        </label>
      </div>

      {/* 2. Reminder Types List */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-5">
        <div className="flex items-center justify-between pb-3 border-b border-[#F2E8EB] dark:border-[#3D2930]">
          <div className="flex flex-col">
            <span className="text-sm font-bold text-[var(--primitive-ink)] dark:text-white">
              Daily Reminders
            </span>
            <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              At most 3 reminders a day in total · Quiet hours 22:00 to 07:00
            </span>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              id="toggle-reminders-master"
              data-testid="toggle-reminders-master"
              checked={settings.reminders_enabled}
              onChange={(e) => updateSetting({ reminders_enabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#7B3F57]" />
          </label>
        </div>

        {/* Revision Due */}
        <div className="flex items-start justify-between gap-4 py-2">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-[#F7EDF0] dark:bg-[#352528] text-[#7B3F57] dark:text-[#FFB7C5] mt-0.5 shrink-0">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
                  Revision due digest
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5] font-medium">
                  Morning
                </span>
              </div>
              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                One digest showing chapters ready for spaced repetition revision.
              </p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-gray-500">Delivery time:</span>
                <input
                  type="time"
                  id="input-morning-time"
                  data-testid="input-morning-time"
                  value={settings.morning_reminder_time}
                  onChange={(e) => updateSetting({ morning_reminder_time: e.target.value })}
                  className="px-2 py-1 rounded-lg border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#1E1719] text-xs font-medium"
                />
              </div>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
            <input
              type="checkbox"
              id="toggle-revision-reminders"
              data-testid="toggle-revision-reminders"
              checked={settings.revision_reminders}
              onChange={(e) => updateSetting({ revision_reminders: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7B3F57]" />
          </label>
        </div>

        {/* Planned study time */}
        <div className="flex items-start justify-between gap-4 py-2 border-t border-[#F2E8EB] dark:border-[#3D2930]">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-[#F0F7FF] dark:bg-[#202E3D] text-sky-600 dark:text-sky-400 mt-0.5 shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
                Planned study time
              </span>
              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Reminds you at the time set on a plan item (only if you set a target time).
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
            <input
              type="checkbox"
              id="toggle-study-reminders"
              data-testid="toggle-study-reminders"
              checked={settings.study_reminders}
              onChange={(e) => updateSetting({ study_reminders: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7B3F57]" />
          </label>
        </div>

        {/* Close the day */}
        <div className="flex items-start justify-between gap-4 py-2 border-t border-[#F2E8EB] dark:border-[#3D2930]">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-[#F0FDF4] dark:bg-[#1C3325] text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
                  Close the day
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-medium">
                  Evening
                </span>
              </div>
              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Once in the evening if you planned or studied today, so you can review your progress.
              </p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs text-gray-500">Delivery time:</span>
                <input
                  type="time"
                  id="input-evening-time"
                  data-testid="input-evening-time"
                  value={settings.evening_reminder_time}
                  onChange={(e) => updateSetting({ evening_reminder_time: e.target.value })}
                  className="px-2 py-1 rounded-lg border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#1E1719] text-xs font-medium"
                />
              </div>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
            <input
              type="checkbox"
              id="toggle-close-day-reminders"
              data-testid="toggle-close-day-reminders"
              checked={settings.close_day_reminders}
              onChange={(e) => updateSetting({ close_day_reminders: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7B3F57]" />
          </label>
        </div>

        {/* Streak at risk */}
        <div className="flex items-start justify-between gap-4 py-2 border-t border-[#F2E8EB] dark:border-[#3D2930]">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-[#FFF7ED] dark:bg-[#382618] text-amber-600 dark:text-amber-400 mt-0.5 shrink-0">
              <Flame className="w-4 h-4" />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
                Streak at risk
              </span>
              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Once, 2 hours before midnight (22:00), only when your streak is 3 or more days and nothing is done today.
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1">
            <input
              type="checkbox"
              id="toggle-streak-reminders"
              data-testid="toggle-streak-reminders"
              checked={settings.streak_reminders}
              onChange={(e) => updateSetting({ streak_reminders: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7B3F57]" />
          </label>
        </div>
      </div>

      {/* 3. Browser Push Notifications Card */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />
            <span className="text-sm font-bold text-[var(--primitive-ink)] dark:text-white">
              Browser notifications
            </span>
          </div>

          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
              browserPermission === 'granted'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : browserPermission === 'denied'
                ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
            }`}
          >
            {browserPermission === 'granted' ? 'Allowed' : browserPermission === 'denied' ? 'Blocked' : 'Not enabled'}
          </span>
        </div>

        <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
          Receive reminder cards directly on your desktop or mobile browser. We ask for permission only when you tap Remind me.
        </p>

        {browserPermission !== 'granted' && (
          <div className="pt-1">
            <button
              type="button"
              id="btn-enable-browser-notifications"
              data-testid="btn-enable-browser-notifications"
              onClick={handleRequestPermission}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-opacity"
            >
              Enable browser notifications
            </button>
          </div>
        )}

        {browserPermission === 'denied' && (
          <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200 dark:border-amber-900">
            Browser notifications are blocked in your browser settings. You can still view reminders in the top-bar bell icon.
          </p>
        )}

        {/* Honest mobile limits note */}
        <div className="p-3.5 rounded-xl bg-[#FAF5F7] dark:bg-[#1E1719] border border-[#E8DDE0] dark:border-[#4A383C] flex items-start gap-2.5 text-xs text-gray-500 dark:text-gray-400">
          <Smartphone className="w-4 h-4 shrink-0 text-gray-400 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-semibold text-gray-700 dark:text-gray-200">Phone note: </span>
            Browser notifications on a phone arrive when the browser is allowed to run in the background. On iPhone, this works when Smaran is added to your Home Screen.
          </p>
        </div>
      </div>

      {/* 4. Timer Alarm Settings Card (docs/phase4/planner-spec.md) */}
      <div
        id="timer-alarm-settings-card"
        data-testid="timer-alarm-settings-card"
        className="p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-4 max-w-full"
      >
        <div className="flex items-center justify-between pb-2 border-b border-[#F2E8EB] dark:border-[#3D2930]">
          <div className="flex items-center gap-2.5">
            <Volume2 className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />
            <div className="flex flex-col">
              <span className="text-sm font-bold text-[var(--primitive-ink)] dark:text-white">
                Timer alarm
              </span>
              <span className="text-[11px] text-gray-500">
                Gentle sound when countdown or Pomodoro ends
              </span>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              id="alarm-toggle-enabled"
              data-testid="alarm-toggle-enabled"
              checked={settings.timer_alarm_enabled}
              onChange={(e) => updateSetting({ timer_alarm_enabled: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#7B3F57]" />
          </label>
        </div>

        {/* Chime sound selection */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
              Alarm sound
            </span>
            <span className="text-[11px] text-gray-500">Calm & study-friendly</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {TIMER_ALARM_SOUNDS.map((sound: { id: string; label: string }) => {
              const currentNorm = normalizeAlarmSound(settings.timer_alarm_sound);
              const isSelected = currentNorm === sound.id;
              return (
                <button
                  key={sound.id}
                  type="button"
                  id={`alarm-sound-${sound.id}`}
                  data-testid={`alarm-sound-${sound.id}`}
                  onClick={() => {
                    updateSetting({ timer_alarm_sound: sound.id });
                    setIsPlayingTest(true);
                    testTimerAlarmSound(sound.id as any, settings.timer_alarm_volume, () => {
                      setIsPlayingTest(false);
                    });
                  }}
                  className={`py-2 px-2.5 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-all ${
                    isSelected
                      ? 'border-[#7B3F57] bg-[#FFF0F4] text-[#7B3F57] dark:bg-[#3D2930] dark:text-[#FFB7C5]'
                      : 'border-[#E8DDE0] dark:border-[#4A383C] text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800/40'
                  }`}
                >
                  <span className="text-[11px] font-bold">{sound.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Volume & Test sound */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
              Alarm volume ({settings.timer_alarm_volume}%)
            </span>
            <input
              type="range"
              id="alarm-volume-slider"
              data-testid="alarm-volume-slider"
              min="0"
              max="100"
              value={settings.timer_alarm_volume}
              onChange={(e) => updateSetting({ timer_alarm_volume: Number(e.target.value) })}
              className="w-44 accent-[#7B3F57]"
            />
          </div>

          <button
            type="button"
            id="btn-test-sound"
            data-testid="btn-test-sound"
            onClick={() => {
              if (isPlayingTest) {
                stopTimerAlarm();
                setIsPlayingTest(false);
              } else {
                setIsPlayingTest(true);
                testTimerAlarmSound(
                  settings.timer_alarm_sound as any,
                  settings.timer_alarm_volume,
                  () => {
                    setIsPlayingTest(false);
                  }
                );
              }
            }}
            className="px-3.5 py-2 rounded-xl border border-[#7B3F57] dark:border-[#FFB7C5] bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5] font-semibold text-xs flex items-center justify-center gap-1.5 hover:opacity-90 transition-opacity self-start sm:self-auto shrink-0 shadow-xs"
          >
            {isPlayingTest ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current text-[#7B3F57] dark:text-[#FFB7C5]" />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Test sound</span>
              </>
            )}
          </button>
        </div>

        {/* Mobile Vibrate */}
        <div className="flex items-center justify-between pt-2 border-t border-[#F2E8EB] dark:border-[#3D2930]">
          <div className="flex flex-col">
            <span className="text-xs font-semibold text-[var(--primitive-ink)] dark:text-white">
              Vibrate on mobile
            </span>
            <span className="text-[11px] text-gray-500">Vibrates device when countdown finishes</span>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              id="toggle-alarm-vibrate"
              data-testid="toggle-alarm-vibrate"
              checked={settings.timer_alarm_vibrate}
              onChange={(e) => updateSetting({ timer_alarm_vibrate: e.target.checked })}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7B3F57]" />
          </label>
        </div>
      </div>
    </div>
  );
};

