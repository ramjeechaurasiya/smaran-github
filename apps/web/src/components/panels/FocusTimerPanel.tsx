import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PanelDrawer } from './PanelDrawer.js';
import {
  Clock,
  Minus,
  Plus,
  Atom,
  FlaskConical,
  Sigma,
  Calculator,
  HeartPulse,
  Landmark,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Search,
  CheckCircle2,
  Settings,
  Volume2,
  Vibrate,
  Play,
  RotateCcw,
  Sparkles,
  Coffee,
  X,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { formatClassLabel } from '@smaran/shared';
import {
  unlockAudioContext,
  ringTimerAlarm,
  stopTimerAlarm,
  testTimerAlarmSound,
  triggerAlarmVibration,
  startTabTitleFlash,
  showBrowserTimerNotification,
  getLocalAlarmSettings,
  saveLocalAlarmSettings,
  TIMER_ALARM_SOUNDS,
  type AlarmSoundId,
} from '../../lib/audioAlarm.js';

export interface ChapterOption {
  id: string;
  name: string;
  subject: string;
  section?: string;
  class?: string;
  status?: string;
}

export interface FocusSummaryRow {
  subject: string;
  chapter: string;
  minutes: number;
  formattedDuration: string;
}

export type SavedSession = FocusSummaryRow;

interface FocusTimerPanelProps {
  isOpen: boolean;
  onClose: () => void;
  availableChapters?: ChapterOption[];
  plannedTopics?: Array<{ id: string; name: string; subject: string; completed?: boolean }>;
  savedSessions?: FocusSummaryRow[];
  presetChapterId?: string;
  onSessionComplete?: (session: any) => void;
  // External timer state hooks
  onTimerStateChange?: (isRunning: boolean, timeFormatted: string, chapterName?: string) => void;
}

export const FocusTimerPanel: React.FC<FocusTimerPanelProps> = ({
  isOpen,
  onClose,
  availableChapters = [],
  plannedTopics = [],
  savedSessions = [],
  presetChapterId,
  onSessionComplete,
  onTimerStateChange,
}) => {
  // 1. Load persisted timer state synchronously
  const [timerMode, setTimerMode] = useState<'pomodoro' | 'countdown' | 'stopwatch'>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.timerMode) return parsed.timerMode;
      }
    } catch {}
    return 'pomodoro';
  });

  const [selectedPreset, setSelectedPreset] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.selectedPreset) return parsed.selectedPreset;
      }
    } catch {}
    return 25;
  });

  const [timerDuration, setTimerDuration] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.timerDuration) return parsed.timerDuration;
      }
    } catch {}
    return 25 * 60;
  });

  const [elapsedAtPause, setElapsedAtPause] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.elapsedAtPause === 'number') return parsed.elapsedAtPause;
      }
    } catch {}
    return 0;
  });

  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.isTimerRunning && parsed.startTimestamp) {
          const now = Date.now();
          const elapsed = (parsed.elapsedAtPause || 0) + Math.floor((now - parsed.startTimestamp) / 1000);
          if (parsed.timerMode === 'stopwatch') return true;
          return Math.max(0, (parsed.timerDuration || 25 * 60) - elapsed) > 0;
        }
      }
    } catch {}
    return false;
  });

  const [startTimestamp, setStartTimestamp] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.isTimerRunning && parsed.startTimestamp) {
          const now = Date.now();
          const elapsed = (parsed.elapsedAtPause || 0) + Math.floor((now - parsed.startTimestamp) / 1000);
          if (parsed.timerMode === 'stopwatch') return parsed.startTimestamp;
          const remaining = Math.max(0, (parsed.timerDuration || 25 * 60) - elapsed);
          return remaining > 0 ? parsed.startTimestamp : null;
        }
      }
    } catch {}
    return null;
  });

  const [displaySeconds, setDisplaySeconds] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.isTimerRunning && parsed.startTimestamp) {
          const now = Date.now();
          const elapsed = (parsed.elapsedAtPause || 0) + Math.floor((now - parsed.startTimestamp) / 1000);
          if (parsed.timerMode === 'stopwatch') return elapsed;
          return Math.max(0, (parsed.timerDuration || 25 * 60) - elapsed);
        } else {
          if (parsed.timerMode === 'stopwatch') return parsed.elapsedAtPause || 0;
          return Math.max(0, (parsed.timerDuration || 25 * 60) - (parsed.elapsedAtPause || 0));
        }
      }
    } catch {}
    return 25 * 60;
  });

  // 2. Selected Chapter ID
  const [selectedChapterId, setSelectedChapterId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('smaran_timer_state');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.selectedChapterId) return parsed.selectedChapterId;
      }
    } catch {}
    return '';
  });

  useEffect(() => {
    if (presetChapterId) {
      setSelectedChapterId(presetChapterId);
    }
  }, [presetChapterId]);

  // 3. Focus Sessions Summary from server API (No localStorage fallback!)
  const [summaryRows, setSummaryRows] = useState<FocusSummaryRow[]>(() => {
    if (savedSessions && savedSessions.length > 0) {
      return savedSessions.map((s: any) => ({
        subject: s.subject,
        chapter: s.chapter,
        minutes: s.minutes || s.durationMinutes || 1,
        formattedDuration: s.formattedDuration || `${s.minutes || s.durationMinutes || 1} min`,
      }));
    }
    return [];
  });

  const [isMoreDropdownOpen, setIsMoreDropdownOpen] = useState<boolean>(false);
  const [chapterSearchQuery, setChapterSearchQuery] = useState<string>('');

  // End of session summary & offline error states
  const [completedSummary, setCompletedSummary] = useState<{
    chapterId: string;
    chapterName: string;
    minutes: number;
  } | null>(null);
  const [isDoneMarked, setIsDoneMarked] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingRetrySession, setPendingRetrySession] = useState<{
    chapterId: string;
    elapsed: number;
  } | null>(null);

  // Alarm settings & completion modal state (Phase P5 / Timer Alarm fix)
  const [showAlarmSettings, setShowAlarmSettings] = useState<boolean>(false);
  const [showCompletionAlarmModal, setShowCompletionAlarmModal] = useState<boolean>(false);
  const [isAudioBlockedState, setIsAudioBlockedState] = useState<boolean>(false);
  const hasAlarmRungForCurrentSessionRef = useRef<boolean>(false);

  const [alarmSettings, setAlarmSettings] = useState<{
    enabled: boolean;
    sound: AlarmSoundId;
    volume: number;
    vibrate: boolean;
    stopwatchAlertMinutes?: number;
  }>(() => {
    const local = getLocalAlarmSettings();
    return {
      enabled: local.enabled,
      sound: local.sound,
      volume: local.volume,
      vibrate: true,
      stopwatchAlertMinutes: 25,
    };
  });

  // Sync alarm settings while keeping per-device local storage primary
  useEffect(() => {
    let mounted = true;
    api.reminders
      .getSettings()
      .then((res) => {
        if (mounted && res) {
          const local = getLocalAlarmSettings();
          setAlarmSettings((prev) => ({
            ...prev,
            enabled: local.enabled,
            sound: local.sound,
            volume: local.volume,
            vibrate: res.timer_alarm_vibrate ?? prev.vibrate,
          }));
        }
      })
      .catch(() => {});

    const handleTestComplete = (e?: any) => {
      setShowCompletionAlarmModal(true);
      if (e?.detail?.blocked !== undefined) {
        setIsAudioBlockedState(Boolean(e.detail.blocked));
      }
    };
    window.addEventListener('test-trigger-timer-modal', handleTestComplete);

    return () => {
      mounted = false;
      window.removeEventListener('test-trigger-timer-modal', handleTestComplete);
    };
  }, []);


  // Sync savedSessions from props
  useEffect(() => {
    if (savedSessions && savedSessions.length > 0) {
      setSummaryRows(
        savedSessions.map((s: any) => ({
          subject: s.subject,
          chapter: s.chapter,
          minutes: s.minutes || s.durationMinutes || 1,
          formattedDuration: s.formattedDuration || `${s.minutes || s.durationMinutes || 1} min`,
        }))
      );
    }
  }, [savedSessions]);

  // Re-fetch focus summary when panel drawer opens
  useEffect(() => {
    if (isOpen) {
      api.dashboard
        .getFocusSummary('today')
        .then((res) => {
          if (res && Array.isArray(res.rows)) {
            setSummaryRows(res.rows);
          }
        })
        .catch((err) => console.warn('Error fetching focus summary:', err));
    }
  }, [isOpen]);

  // Sync running timer from server /api/timer on initial mount
  useEffect(() => {
    let mounted = true;
    api.timer.get().then((res) => {
      if (!mounted) return;
      if (res && res.timer) {
        setSelectedChapterId(res.timer.node_id);
        setTimerMode(res.timer.mode);
        if (res.timer.target_seconds) {
          const mins = Math.round(res.timer.target_seconds / 60);
          setSelectedPreset(mins);
          setTimerDuration(res.timer.target_seconds);
        }
        if (res.timer.is_paused) {
          setIsTimerRunning(false);
          setElapsedAtPause(res.timer.elapsed_seconds);
          setStartTimestamp(null);
          if (res.timer.mode === 'stopwatch') {
            setDisplaySeconds(res.timer.elapsed_seconds);
          } else {
            const target = res.timer.target_seconds || 1500;
            setDisplaySeconds(Math.max(0, target - res.timer.elapsed_seconds));
          }
        } else {
          setIsTimerRunning(true);
          const elapsed = res.timer.elapsed_seconds;
          setStartTimestamp(Date.now() - elapsed * 1000);
          setElapsedAtPause(0);
          if (res.timer.mode === 'stopwatch') {
            setDisplaySeconds(elapsed);
          } else {
            const target = res.timer.target_seconds || 1500;
            setDisplaySeconds(Math.max(0, target - elapsed));
          }
        }
      }
    }).catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Periodic server ping (every 30s) while timer is running
  useEffect(() => {
    if (!isTimerRunning) return;
    const interval = setInterval(() => {
      api.timer.ping().catch(() => {});
    }, 30000);
    return () => clearInterval(interval);
  }, [isTimerRunning]);

  // Notify parent AppShell when timer state or display time changes
  useEffect(() => {
    if (onTimerStateChange) {
      const m = Math.floor(displaySeconds / 60);
      const s = displaySeconds % 60;
      const formatted = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      onTimerStateChange(isTimerRunning, formatted);
    }
  }, [isTimerRunning, displaySeconds, onTimerStateChange]);

  // 4. Topic source computation
  // A. Deduplicate availableChapters preserving exact serial order
  const allOrderedChapters = useMemo(() => {
    if (!availableChapters || availableChapters.length === 0) return [];
    const seen = new Set<string>();
    const list: ChapterOption[] = [];
    for (const chap of availableChapters) {
      const key = `${chap.subject.toLowerCase().trim()}|${chap.name.toLowerCase().trim()}|${(chap.section || chap.class || '').toLowerCase().trim()}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push(chap);
      }
    }
    return list;
  }, [availableChapters]);

  // B. Suggested rows (as in Figma, compact, 3–5 rows):
  // - Today's planned topics first (when a plan exists);
  // - Otherwise one row per subject = the FIRST not-yet-covered chapter of that subject in serial order
  const quickOptions = useMemo(() => {
    if (!allOrderedChapters || allOrderedChapters.length === 0) return [];

    // 1. Today's planned topics first (when a plan exists)
    if (plannedTopics && plannedTopics.length > 0) {
      return plannedTopics.slice(0, 5).map((pt) => {
        const found = allOrderedChapters.find(
          (c) =>
            c.id === pt.id ||
            (c.name.toLowerCase() === pt.name.toLowerCase() &&
              c.subject.toLowerCase() === pt.subject.toLowerCase())
        );
        return found || { id: pt.id, name: pt.name, subject: pt.subject };
      });
    }

    // 2. Otherwise one row per subject = FIRST not-yet-covered chapter in serial order
    const subjectMap = new Map<string, ChapterOption>();
    // First pass: first chapter where status !== 'done'
    for (const chap of allOrderedChapters) {
      if (!subjectMap.has(chap.subject) && chap.status !== 'done') {
        subjectMap.set(chap.subject, chap);
      }
    }
    // Second pass: if all chapters for that subject are done, take the first chapter
    for (const chap of allOrderedChapters) {
      if (!subjectMap.has(chap.subject)) {
        subjectMap.set(chap.subject, chap);
      }
    }

    return Array.from(subjectMap.values()).slice(0, 5);
  }, [allOrderedChapters, plannedTopics]);

  // C. Grouped chapters for "More chapters" dropdown (searchable, grouped by Subject · Class / Section)
  const groupedChapters = useMemo(() => {
    const q = chapterSearchQuery.trim().toLowerCase();
    const filtered = allOrderedChapters.filter((c) => {
      if (!q) return true;
      const groupTitle = `${c.subject} · ${c.class || c.section || ''}`.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        groupTitle.includes(q)
      );
    });

    const groups: Array<{ groupHeader: string; chapters: ChapterOption[] }> = [];
    const groupMap = new Map<string, ChapterOption[]>();

    for (const chap of filtered) {
      const formattedClass = formatClassLabel(chap.class);
      const header = formattedClass
        ? `${chap.subject} · ${formattedClass}`
        : chap.section
        ? `${chap.subject} · ${chap.section}`
        : chap.subject;

      if (!groupMap.has(header)) {
        const list: ChapterOption[] = [];
        groupMap.set(header, list);
        groups.push({ groupHeader: header, chapters: list });
      }
      groupMap.get(header)!.push(chap);
    }

    return groups;
  }, [allOrderedChapters, chapterSearchQuery]);

  // Default selection
  useEffect(() => {
    if (quickOptions.length > 0) {
      const exists = allOrderedChapters.some((c) => c.id === selectedChapterId);
      if (!selectedChapterId || !exists) {
        setSelectedChapterId(quickOptions[0].id);
      }
    }
  }, [quickOptions, selectedChapterId, allOrderedChapters]);

  // Persist state to localStorage
  useEffect(() => {
    const stateToSave = {
      timerMode,
      selectedPreset,
      timerDuration,
      isTimerRunning,
      startTimestamp,
      elapsedAtPause,
      selectedChapterId,
    };
    localStorage.setItem('smaran_timer_state', JSON.stringify(stateToSave));
  }, [timerMode, selectedPreset, timerDuration, isTimerRunning, startTimestamp, elapsedAtPause, selectedChapterId]);

  // Active selected chapter
  const activeChapter = useMemo(() => {
    return (
      allOrderedChapters.find((c) => c.id === selectedChapterId) ||
      quickOptions.find((c) => c.id === selectedChapterId) ||
      quickOptions[0] ||
      null
    );
  }, [allOrderedChapters, quickOptions, selectedChapterId]);

  const isMoreSelected = useMemo(() => {
    if (!activeChapter || quickOptions.length === 0) return false;
    return !quickOptions.some((q) => q.id === activeChapter.id);
  }, [activeChapter, quickOptions]);

  // 5. Timer ticker
  useEffect(() => {
    if (!isTimerRunning) return;

    const tick = () => {
      const now = Date.now();
      const currentElapsed = elapsedAtPause + Math.floor((now - (startTimestamp || now)) / 1000);

      if (timerMode === 'stopwatch') {
        setDisplaySeconds(currentElapsed);
        if (
          alarmSettings.stopwatchAlertMinutes &&
          currentElapsed > 0 &&
          currentElapsed === alarmSettings.stopwatchAlertMinutes * 60
        ) {
          // Stopwatch has no completion alarm; optional reminder milestone notification only
          showBrowserTimerNotification(activeChapter?.name || 'Chapter', alarmSettings.stopwatchAlertMinutes);
          startTabTitleFlash(`⏰ ${alarmSettings.stopwatchAlertMinutes} min milestone!`);
        }
      } else {
        const remaining = Math.max(0, timerDuration - currentElapsed);
        setDisplaySeconds(remaining);
        if (remaining === 0) {
          setIsTimerRunning(false);
          setStartTimestamp(null);
          setElapsedAtPause(timerDuration);

          // Ring alarm once per session end (docs/phase4/planner-spec.md)
          if (!hasAlarmRungForCurrentSessionRef.current) {
            hasAlarmRungForCurrentSessionRef.current = true;

            const ringRes = ringTimerAlarm({
              sound: alarmSettings.sound,
              volumePercent: alarmSettings.volume,
              enabled: alarmSettings.enabled,
            });

            setIsAudioBlockedState(Boolean(ringRes.blocked));

            if (alarmSettings.enabled && alarmSettings.vibrate) {
              triggerAlarmVibration();
            }

            showBrowserTimerNotification(activeChapter?.name || 'Chapter', Math.round(timerDuration / 60));
            setShowCompletionAlarmModal(true);
          }
        }
      }
    };

    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [isTimerRunning, timerMode, timerDuration, elapsedAtPause, startTimestamp, alarmSettings, activeChapter]);

  // Format MM:SS
  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const timeFormatted = formatTimer(displaySeconds);

  // Notify parent of running state and formatted time
  useEffect(() => {
    if (onTimerStateChange) {
      onTimerStateChange(isTimerRunning, timeFormatted);
    }
  }, [isTimerRunning, timeFormatted, onTimerStateChange]);

  // Mode Selection
  const handleSelectMode = (newMode: 'pomodoro' | 'countdown' | 'stopwatch') => {
    stopTimerAlarm();
    hasAlarmRungForCurrentSessionRef.current = false;
    setTimerMode(newMode);
    setIsTimerRunning(false);
    setStartTimestamp(null);
    setElapsedAtPause(0);

    if (newMode === 'stopwatch') {
      setTimerDuration(0);
      setDisplaySeconds(0);
    } else if (newMode === 'pomodoro') {
      setSelectedPreset(25);
      setTimerDuration(25 * 60);
      setDisplaySeconds(25 * 60);
    } else if (newMode === 'countdown') {
      setSelectedPreset(15);
      setTimerDuration(15 * 60);
      setDisplaySeconds(15 * 60);
    }
  };

  // Preset Selection
  const handleSelectPreset = (mins: number) => {
    stopTimerAlarm();
    hasAlarmRungForCurrentSessionRef.current = false;
    const clamped = Math.max(5, Math.min(120, mins));
    setSelectedPreset(clamped);
    setIsTimerRunning(false);
    setStartTimestamp(null);
    setElapsedAtPause(0);
    setTimerDuration(clamped * 60);
    setDisplaySeconds(clamped * 60);
  };

  const handleStepPreset = (delta: number) => {
    handleSelectPreset(selectedPreset + delta);
  };

  // Start Session
  const handleStartSession = async () => {
    if (!activeChapter) return;
    stopTimerAlarm();
    hasAlarmRungForCurrentSessionRef.current = false;
    unlockAudioContext().catch(() => {});
    try {
      const targetSec = timerMode === 'stopwatch' ? undefined : timerDuration;
      await api.timer.start({
        node_id: activeChapter.id,
        mode: timerMode,
        target_seconds: targetSec,
      });
      setIsTimerRunning(true);
      setStartTimestamp(Date.now());
      setElapsedAtPause(0);
    } catch (err: any) {
      if (err.status === 409 || err.message?.includes('ALREADY_RUNNING')) {
        const current = await api.timer.get().catch(() => ({ timer: null }));
        if (current.timer) {
          setIsTimerRunning(!current.timer.is_paused);
          setStartTimestamp(Date.now() - current.timer.elapsed_seconds * 1000);
        }
      } else {
        setIsTimerRunning(true);
        setStartTimestamp(Date.now());
      }
    }
  };

  // Pause Session
  const handlePauseSession = async () => {
    stopTimerAlarm();
    try {
      await api.timer.pause();
    } catch {}
    const now = Date.now();
    const currentElapsed = elapsedAtPause + (startTimestamp ? Math.floor((now - startTimestamp) / 1000) : 0);
    setIsTimerRunning(false);
    setStartTimestamp(null);
    setElapsedAtPause(currentElapsed);
  };

  // Resume Session
  const handleResumeSession = async () => {
    stopTimerAlarm();
    try {
      await api.timer.resume();
    } catch {}
    setIsTimerRunning(true);
    setStartTimestamp(Date.now());
  };

  // Finish/End Session
  const handleFinishSession = async (totalSecondsRan?: number) => {
    stopTimerAlarm();
    hasAlarmRungForCurrentSessionRef.current = false;
    const now = Date.now();

    const currentElapsed =
      totalSecondsRan ??
      (elapsedAtPause + (startTimestamp ? Math.floor((now - startTimestamp) / 1000) : 0));

    const currentSubject = activeChapter?.subject || 'Study';
    const currentChapterName = activeChapter?.name || 'General Focus';
    const chapId = activeChapter?.id || '';
    const minutesFocused = Math.floor(currentElapsed / 60);

    // Stop timer on server (saves session and deletes active timer)
    try {
      await api.timer.stop();
      setSaveError(null);
      setPendingRetrySession(null);

      // Live re-fetch from API to update "Where your time goes" without reload
      const freshSummary = await api.dashboard.getFocusSummary('today');
      if (freshSummary && Array.isArray(freshSummary.rows)) {
        setSummaryRows(freshSummary.rows);
      }

      if (minutesFocused >= 1 && chapId) {
        setCompletedSummary({
          chapterId: chapId,
          chapterName: currentChapterName,
          minutes: minutesFocused,
        });
        setIsDoneMarked(false);
      }
    } catch (err: any) {
      console.warn('Failed to stop timer on server:', err);
      setSaveError('Unable to save session to server. Your focus time is preserved.');
      setPendingRetrySession({ chapterId: chapId, elapsed: currentElapsed });
    }

    if (onSessionComplete) {
      onSessionComplete({
        subject: currentSubject,
        chapter: currentChapterName,
        minutes: Math.max(1, Math.round(currentElapsed / 60)),
        formattedDuration: `${Math.max(1, Math.round(currentElapsed / 60))} min`,
      });
    }

    // Reset timer
    setIsTimerRunning(false);
    setStartTimestamp(null);
    setElapsedAtPause(0);
    if (timerMode === 'stopwatch') {
      setDisplaySeconds(0);
    } else {
      setDisplaySeconds(timerDuration);
    }
  };

  const handleRetrySave = async () => {
    if (!pendingRetrySession) return;
    try {
      if (pendingRetrySession.chapterId && pendingRetrySession.chapterId !== 'default') {
        await api.dashboard.saveFocusSession({
          chapterId: pendingRetrySession.chapterId,
          nodeId: pendingRetrySession.chapterId,
          mode: timerMode,
          durationSeconds: pendingRetrySession.elapsed,
          actualSeconds: pendingRetrySession.elapsed,
        });
      }
      const freshSummary = await api.dashboard.getFocusSummary('today');
      if (freshSummary && Array.isArray(freshSummary.rows)) {
        setSummaryRows(freshSummary.rows);
      }
      setSaveError(null);
      setPendingRetrySession(null);
    } catch {
      setSaveError('Retry failed. Please check your connection.');
    }
  };

  const handleMarkDone = async () => {
    if (!completedSummary?.chapterId || isDoneMarked) return;
    try {
      await api.dashboard.updateNodeStatus(completedSummary.chapterId, 'done');
      setIsDoneMarked(true);
    } catch (err) {
      console.error('Failed to mark chapter done:', err);
    }
  };

  // Subject icon helper (matching Figma atom/flask/sigma)
  const getSubjectIcon = (subjectName: string) => {
    const lower = subjectName.toLowerCase();
    if (lower.includes('physic')) return Atom;
    if (lower.includes('chem')) return FlaskConical;
    if (lower.includes('math')) return Sigma;
    if (lower.includes('quant')) return Calculator;
    if (lower.includes('bio') || lower.includes('botan') || lower.includes('zool')) return HeartPulse;
    if (lower.includes('reason') || lower.includes('aware') || lower.includes('bank') || lower.includes('econ')) return Landmark;
    return BookOpen;
  };

  // Header Subtitle: Default #88:11833 vs Running #88:12046
  const subtitleText = isTimerRunning || elapsedAtPause > 0
    ? (activeChapter ? `${activeChapter.subject} · ${activeChapter.name}` : 'Focus session in progress')
    : 'Choose a chapter and give it your full attention.';

  return (
    <PanelDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Focus timer"
      subtitle={subtitleText}
      panelId="focus-timer-panel"
      triggerId="topbar-focus-timer-btn"
    >
      {/* 1. Timer Tabs & Alarm Settings Button */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          id="timer-mode-tabs"
          role="tablist"
          aria-label="Timer mode"
          className="grid grid-cols-3 gap-1 bg-[#F7F1F3] dark:bg-[#2D2224] p-1 rounded-xl flex-1"
        >
          {(['pomodoro', 'countdown', 'stopwatch'] as const).map((m) => {
            const isActive = timerMode === m;
            return (
              <button
                key={m}
                id={`timer-mode-${m}`}
                data-testid={`timer-mode-${m}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectMode(m)}
                className={`min-h-[44px] py-[9px] px-3 rounded-[9px] text-xs font-bold capitalize transition-all ${
                  isActive
                    ? 'bg-white dark:bg-[#1E1719] text-[#7B3F57] dark:text-[#FFB7C5] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs'
                    : 'bg-transparent text-[#6B5A5C] dark:text-[#C9B7B9] font-medium hover:text-[#241B1D] dark:hover:text-white'
                }`}
              >
                {m}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          id="btn-timer-alarm-settings"
          data-testid="btn-timer-alarm-settings"
          onClick={() => setShowAlarmSettings(!showAlarmSettings)}
          className={`min-h-[44px] min-w-[44px] flex items-center justify-center p-2.5 rounded-xl border transition-all ${
            showAlarmSettings
              ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] text-[#7B3F57] dark:text-[#FFB7C5]'
              : 'border-[#E8DDE0] dark:border-[#4A383C] text-gray-500 hover:text-[var(--primitive-ink)] dark:hover:text-white'
          }`}
          title="Alarm settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* Alarm Settings Tray */}
      {showAlarmSettings && (
        <div
          id="alarm-settings-tray"
          data-testid="alarm-settings-tray"
          className="p-3.5 rounded-2xl bg-white dark:bg-[#1E1719] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs flex flex-col gap-3 shrink-0 animate-fadeIn text-xs"
        >
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--primitive-ink)] dark:text-white">Timer alarm sound</span>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                id="alarm-toggle-enabled"
                data-testid="alarm-toggle-enabled"
                checked={alarmSettings.enabled}
                onChange={(e) => {
                  const val = e.target.checked;
                  setAlarmSettings((prev) => ({ ...prev, enabled: val }));
                  saveLocalAlarmSettings({ enabled: val });
                  api.reminders.updateSettings({ timer_alarm_enabled: val }).catch(() => {});
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7B3F57]" />
            </label>
          </div>

          {alarmSettings.enabled && (
            <>
              {/* Sound choices */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  Chime sound
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {TIMER_ALARM_SOUNDS.map((s: { id: AlarmSoundId; label: string }) => (
                    <button
                      key={s.id}
                      type="button"
                      id={`alarm-sound-${s.id}`}
                      data-testid={`alarm-sound-${s.id}`}
                      onClick={() => {
                        setAlarmSettings((prev) => ({ ...prev, sound: s.id }));
                        saveLocalAlarmSettings({ sound: s.id });
                        testTimerAlarmSound(s.id, alarmSettings.volume);
                        api.reminders.updateSettings({ timer_alarm_sound: s.id }).catch(() => {});
                      }}
                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium capitalize flex items-center justify-center gap-1 transition-all ${
                        alarmSettings.sound === s.id
                          ? 'border-[#7B3F57] bg-[#FFF0F4] text-[#7B3F57] dark:bg-[#3D2930] dark:text-[#FFB7C5]'
                          : 'border-[#E8DDE0] dark:border-[#4A383C] text-gray-600 dark:text-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      <Play className="w-2.5 h-2.5" />
                      <span>{s.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Volume */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1">
                  <Volume2 className="w-3.5 h-3.5" />
                  Volume ({alarmSettings.volume}%)
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={alarmSettings.volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setAlarmSettings((prev) => ({ ...prev, volume: v }));
                    saveLocalAlarmSettings({ volume: v });
                    api.reminders.updateSettings({ timer_alarm_volume: v }).catch(() => {});
                  }}
                  className="w-28 accent-[#7B3F57]"
                />
              </div>


              {/* Vibrate */}
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1">
                  <Vibrate className="w-3.5 h-3.5" />
                  Vibrate on zero
                </span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alarmSettings.vibrate}
                    onChange={(e) => {
                      const v = e.target.checked;
                      setAlarmSettings((prev) => ({ ...prev, vibrate: v }));
                      api.reminders.updateSettings({ timer_alarm_vibrate: v }).catch(() => {});
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#7B3F57]" />
                </label>
              </div>
            </>
          )}
        </div>
      )}

      {/* 2. Timer Display Card (Default #88:11844 / Running #88:12057) */}
      <div
        id="timer-display-card"
        data-testid="timer-display-card"
        className={`rounded-[20px] p-[14px_18px] flex flex-col items-center justify-center transition-colors shrink-0 ${
          isTimerRunning || elapsedAtPause > 0
            ? 'bg-[#241B1D] dark:bg-[#150F11] border border-[#241B1D] dark:border-[#3D2930] shadow-md'
            : 'bg-[#FFF8FA] dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] shadow-xs'
        }`}
      >
        <div
          id="timer-display"
          data-testid="timer-display"
          className={`font-display font-bold text-[46px] tracking-tight leading-none ${
            isTimerRunning || elapsedAtPause > 0 ? 'text-[#F4E9EA]' : 'text-[#241B1D] dark:text-white'
          }`}
        >
          {timeFormatted}
        </div>
        <span
          id="timer-status-text"
          className={`text-[11px] mt-1 font-normal ${
            isTimerRunning || elapsedAtPause > 0
              ? 'text-[#C9B7B9]'
              : 'text-[#6B5A5C] dark:text-[#C9B7B9]'
          }`}
        >
          {isTimerRunning
            ? 'Focus session in progress'
            : elapsedAtPause > 0
            ? 'Focus session paused'
            : `${timerMode.charAt(0).toUpperCase() + timerMode.slice(1)} · ready to begin`}
        </span>
      </div>

      {/* Save Error / Offline Retry Banner */}
      {saveError && (
        <div
          id="timer-save-error-banner"
          data-testid="timer-save-error-banner"
          className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2 shrink-0"
        >
          <span>{saveError}</span>
          {pendingRetrySession && (
            <button
              type="button"
              onClick={handleRetrySave}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1 rounded bg-amber-600 text-white font-bold hover:bg-amber-700 transition-colors shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Session Completed Summary Card */}
      {completedSummary && (
        <div
          id="session-completed-summary"
          data-testid="session-completed-summary"
          className="p-4 rounded-2xl bg-[#FFF8FA] dark:bg-[#241B1D] border border-[#7B3F57] dark:border-[#FFB7C5] flex flex-col gap-3 shrink-0 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-green-600 dark:text-green-400 shrink-0" />
            <span className="font-bold text-sm text-[#241B1D] dark:text-white">
              {completedSummary.minutes} min on {completedSummary.chapterName}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!isDoneMarked ? (
              <button
                id="btn-mark-chapter-done"
                data-testid="btn-mark-chapter-done"
                type="button"
                onClick={handleMarkDone}
                className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold bg-[#FAF4F6] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5] border border-[#7B3F57] dark:border-[#FFB7C5] hover:bg-[#7B3F57] hover:text-white transition-colors"
              >
                Mark chapter done?
              </button>
            ) : (
              <span className="text-xs font-bold text-green-600 dark:text-green-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Marked done
              </span>
            )}
            <button
              id="btn-start-another"
              data-testid="btn-start-another"
              type="button"
              onClick={() => {
                setCompletedSummary(null);
                setIsDoneMarked(false);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] text-white hover:opacity-90 transition-opacity"
            >
              Start another
            </button>
          </div>
        </div>
      )}

      {/* 3. Controls dependent on running/idle state */}
      {isTimerRunning || elapsedAtPause > 0 ? (
        /* Running / Paused Controls (#88:12060) */
        <div className="flex items-center gap-2.5 shrink-0">
          {isTimerRunning ? (
            <button
              id="btn-pause-session"
              data-testid="btn-pause-session"
              type="button"
              onClick={handlePauseSession}
              className="w-[190px] h-11 px-4 rounded-[10px] font-bold text-sm bg-[#7B3F57] text-white hover:opacity-95 transition-opacity"
            >
              Pause
            </button>
          ) : (
            <button
              id="btn-resume-session"
              data-testid="btn-resume-session"
              type="button"
              onClick={handleResumeSession}
              className="w-[190px] h-11 px-4 rounded-[10px] font-bold text-sm bg-[#7B3F57] text-white hover:opacity-95 transition-opacity"
            >
              Resume
            </button>
          )}
          <button
            id="btn-end-session"
            data-testid="btn-end-session"
            type="button"
            onClick={() => handleFinishSession()}
            className="flex-1 h-11 px-4 rounded-[10px] font-bold text-[13px] bg-white dark:bg-[#241B1D] border border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors"
          >
            End
          </button>
        </div>
      ) : (
        /* Idle Setup Controls (#88:11706) */
        <div className="flex flex-col gap-5 shrink-0">
          {/* Session Length (only for Pomodoro and Countdown) #88:11847 */}
          {timerMode !== 'stopwatch' && (
            <div className="flex flex-col gap-2">
              <span className="font-bold text-xs text-[#241B1D] dark:text-white">
                Session length
              </span>
              <div className="flex items-center gap-2">
                <button
                  id="btn-timer-decrement"
                  data-testid="btn-timer-decrement"
                  type="button"
                  onClick={() => handleStepPreset(-5)}
                  disabled={selectedPreset <= 5}
                  aria-label="Decrease session length by 5 minutes"
                  className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-[10px] border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] flex items-center justify-center text-[#241B1D] dark:text-white hover:border-[#7B3F57] disabled:opacity-40 transition-colors shrink-0"
                >
                  <Minus className="w-4 h-4" />
                </button>

                {[15, 25, 50].map((mins) => {
                  const isSelected = selectedPreset === mins;
                  return (
                    <button
                      key={mins}
                      id={`timer-preset-${mins}`}
                      data-testid={`timer-preset-${mins}`}
                      type="button"
                      onClick={() => handleSelectPreset(mins)}
                      className={`flex-1 h-11 min-h-[44px] rounded-[10px] text-xs font-bold border transition-all ${
                        isSelected
                          ? 'bg-[#F2C7C7] dark:bg-[#4D313A] border-[#7B3F57] dark:border-[#FFB7C5] text-[#241B1D] dark:text-[#FFB7C5] shadow-xs'
                          : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] text-[#241B1D] dark:text-white hover:border-[#7B3F57]'
                      }`}
                    >
                      {mins} min
                    </button>
                  );
                })}

                <button
                  id="btn-timer-increment"
                  data-testid="btn-timer-increment"
                  type="button"
                  onClick={() => handleStepPreset(5)}
                  disabled={selectedPreset >= 120}
                  aria-label="Increase session length by 5 minutes"
                  className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-[10px] border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] flex items-center justify-center text-[#241B1D] dark:text-white hover:border-[#7B3F57] disabled:opacity-40 transition-colors shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* What are you working on? #88:11860 */}
          <div className="flex flex-col gap-2">
            <span className="font-bold text-xs text-[#241B1D] dark:text-white">
              What are you working on?
            </span>
            <div
              id="focus-chapter-picker"
              data-testid="focus-chapter-picker"
              className="flex flex-col gap-[9px]"
            >
              {quickOptions.length > 0 ? (
                <>
                  {quickOptions.map((chap) => {
                    const IconComp = getSubjectIcon(chap.subject);
                    const isSelected = selectedChapterId === chap.id;
                    return (
                      <button
                        key={chap.id}
                        id={`focus-chapter-${chap.id}`}
                        data-testid={`focus-chapter-${chap.id}`}
                        role="radio"
                        aria-checked={isSelected}
                        type="button"
                        onClick={() => setSelectedChapterId(chap.id)}
                        className={`w-full p-3 rounded-[10px] border flex items-center justify-between gap-2.5 text-left transition-all ${
                          isSelected
                            ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] shadow-xs'
                            : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] hover:border-[#7B3F57]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <IconComp className="w-[17px] h-[17px] text-[#7B3F57] dark:text-[#FFB7C5] shrink-0" />
                          <div className="flex flex-col gap-[2px] min-w-0">
                            <span className="text-[10px] font-normal text-[#6B5A5C] dark:text-[#C9B7B9] leading-tight truncate">
                              {chap.subject}
                            </span>
                            <span className="text-xs font-bold text-[#241B1D] dark:text-white leading-tight truncate">
                              {chap.name}
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 flex items-center justify-center">
                          {isSelected ? (
                            <div className="w-4 h-4 rounded-full bg-[#7B3F57] dark:bg-[#FFB7C5] border-2 border-[#7B3F57] dark:border-[#FFB7C5] flex items-center justify-center">
                              <div className="w-1.5 h-1.5 rounded-full bg-white dark:bg-[#1E1719]" />
                            </div>
                          ) : (
                            <div className="w-4 h-4 rounded-full bg-white dark:bg-[#241B1D] border-2 border-[#E8DDE0] dark:border-[#4A383C]" />
                          )}
                        </div>
                      </button>
                    );
                  })}                  {/* More chapters contained selector */}
                  {allOrderedChapters.length > 0 && (
                    <div className="flex flex-col gap-1 mt-0.5 relative">
                      <button
                        id="focus-more-chapters-trigger"
                        data-testid="focus-more-chapters-trigger"
                        type="button"
                        onClick={() => setIsMoreDropdownOpen(!isMoreDropdownOpen)}
                        className={`w-full h-11 min-h-[44px] px-3.5 rounded-[10px] border text-xs font-semibold flex items-center justify-between transition-all ${
                          isMoreSelected
                            ? 'bg-[#FFF0F4] dark:bg-[#3D2930] border-[#7B3F57] dark:border-[#FFB7C5] text-[#241B1D] dark:text-white'
                            : 'bg-white dark:bg-[#241B1D] border-[#E8DDE0] dark:border-[#4A383C] text-[#6B5A5C] dark:text-[#C9B7B9] hover:border-[#7B3F57]'
                        }`}
                      >
                        <span className="truncate">
                          {isMoreSelected && activeChapter
                            ? `${activeChapter.subject} · ${activeChapter.name}`
                            : plannedTopics && plannedTopics.length > 0
                            ? '+ Something else'
                            : `More chapters (${allOrderedChapters.length} available)...`}
                        </span>
                        {isMoreDropdownOpen ? (
                          <ChevronUp className="w-4 h-4 shrink-0 text-[#7B3F57] dark:text-[#FFB7C5]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 shrink-0 text-[#6B5A5C] dark:text-[#C9B7B9]" />
                        )}
                      </button>

                      {isMoreDropdownOpen && (
                        <div
                          id="focus-more-chapters-dropdown"
                          data-testid="focus-more-chapters-dropdown"
                          className="p-2 max-h-60 overflow-y-auto rounded-[10px] border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#241B1D] shadow-lg flex flex-col gap-2 z-20"
                        >
                          {/* Search box */}
                          <div className="relative sticky top-0 bg-white dark:bg-[#241B1D] pb-1 z-10">
                            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#6B5A5C] dark:text-[#C9B7B9]" />
                            <input
                              type="text"
                              id="input-chapter-search"
                              data-testid="input-chapter-search"
                              placeholder="Search chapters..."
                              value={chapterSearchQuery}
                              onChange={(e) => setChapterSearchQuery(e.target.value)}
                              className="w-full h-8 pl-8 pr-2.5 text-xs rounded-lg border border-[#E8DDE0] dark:border-[#4A383C] bg-[#F7F1F3] dark:bg-[#2D2224] text-[#241B1D] dark:text-white placeholder-[#6B5A5C] dark:placeholder-[#C9B7B9] focus:outline-none focus:border-[#7B3F57]"
                            />
                          </div>

                          {/* Grouped chapters */}
                          {groupedChapters.length === 0 ? (
                            <div className="text-center py-3 text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                              No matching chapters found
                            </div>
                          ) : (
                            groupedChapters.map(({ groupHeader, chapters }) => (
                              <div key={groupHeader} className="flex flex-col gap-0.5">
                                <span className="text-[10px] font-bold tracking-wide uppercase text-[#7B3F57] dark:text-[#FFB7C5] px-2 py-1 bg-[#FFF0F4] dark:bg-[#3D2930] rounded-md">
                                  {groupHeader}
                                </span>
                                {chapters.map((chap) => {
                                  const isSelected = selectedChapterId === chap.id;
                                  return (
                                    <button
                                      key={chap.id}
                                      id={`more-chap-${chap.id}`}
                                      data-testid={`more-chap-${chap.id}`}
                                      role="option"
                                      aria-selected={isSelected}
                                      type="button"
                                      onClick={() => {
                                        setSelectedChapterId(chap.id);
                                        setIsMoreDropdownOpen(false);
                                      }}
                                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs transition-colors flex items-center justify-between ${
                                        isSelected
                                          ? 'bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5] font-bold'
                                          : 'text-[#241B1D] dark:text-white hover:bg-[#F7F1F3] dark:hover:bg-[#2D2224]'
                                      }`}
                                    >
                                      <span className="truncate">{chap.name}</span>
                                      {isSelected && (
                                        <span className="w-2 h-2 rounded-full bg-[#7B3F57] dark:bg-[#FFB7C5] shrink-0 ml-2" />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                /* Empty state when student has no subjects #88:12101 / Empty state */
                <div
                  id="focus-picker-empty"
                  data-testid="focus-picker-empty"
                  className="p-3 rounded-[10px] border border-[#E8DDE0] dark:border-[#4A383C] bg-[#FFF8FA] dark:bg-[#241B1D] text-xs text-[#6B5A5C] dark:text-[#C9B7B9] text-center"
                >
                  No enrolled chapters yet. Add a subject to choose chapters.
                </div>
              )}
            </div>
          </div>

          {/* Primary Action Button (#88:11880) */}
          <button
            id="btn-start-focus-session"
            data-testid="btn-start-focus-session"
            type="button"
            onClick={handleStartSession}
            disabled={!activeChapter || availableChapters.length === 0}
            className="w-full h-11 rounded-[10px] font-bold text-sm bg-[#7B3F57] text-white hover:opacity-95 shadow-xs transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Start focus session
          </button>
        </div>
      )}

      {/* 4. Where your time goes (#88:11882 populated / #88:12101 empty) */}
      <div
        id="section-where-time-goes"
        data-testid="section-where-time-goes"
        className="p-4 rounded-2xl bg-[#F7F1F3] dark:bg-[#2D2224] flex flex-col gap-3 shrink-0"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-lg text-[#241B1D] dark:text-white">
            Where your time goes
          </h3>
          {summaryRows.length === 0 && (
            <span
              id="tag-no-sessions-yet"
              data-testid="tag-no-sessions-yet"
              className="text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]"
            >
              No sessions yet
            </span>
          )}
        </div>

        {summaryRows.length > 0 ? (
          <div id="focus-time-summary-rows" data-testid="focus-time-summary-rows" className="flex flex-col gap-2.5">
            {summaryRows.slice(0, 5).map((row, idx) => {
              const maxMinutes = Math.max(...summaryRows.map((r) => r.minutes), 1);
              const filledSegments = Math.max(1, Math.min(5, Math.round((row.minutes / maxMinutes) * 5)));
              return (
                <div key={`${row.subject}-${row.chapter}-${idx}`} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[11px] font-normal text-[#241B1D] dark:text-white truncate">
                      {row.subject} · {row.chapter}
                    </span>
                    <span className="text-[11px] font-bold text-[#241B1D] dark:text-white shrink-0 ml-2">
                      {row.formattedDuration || `${row.minutes} min`}
                    </span>
                  </div>
                  {/* 5-segment bar (#88:11891) */}
                  <div className="flex items-center gap-[3px] w-full h-1.5">
                    {Array.from({ length: 5 }).map((_, segIdx) => (
                      <div
                        key={segIdx}
                        className={`h-full flex-1 rounded-full ${
                          segIdx < filledSegments
                            ? 'bg-[#7B3F57] dark:bg-[#FFB7C5]'
                            : 'bg-[#E8DDE0] dark:bg-[#4A383C]'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Empty state matching Figma #88:12101 */
          <div
            id="focus-timer-empty-state"
            data-testid="focus-timer-empty-state"
            className="flex items-center gap-3 py-3"
          >
            <Clock className="w-6 h-6 text-[#6B5A5C] dark:text-[#C9B7B9] shrink-0" />
            <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] leading-[1.45]">
              Completed focus sessions will appear here by subject and chapter.
            </p>
          </div>
        )}
      </div>

      {/* Completion Alarm Card Modal (Phase P5 & Alarm Fix) */}
      {showCompletionAlarmModal && (
        <div
          id="completion-alarm-modal"
          data-testid="completion-alarm-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              stopTimerAlarm();
              setShowCompletionAlarmModal(false);
            }
          }}
          className="fixed inset-0 bg-black/40 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn"
        >
          <div className="bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] rounded-3xl p-6 max-w-sm w-full shadow-2xl flex flex-col items-center text-center gap-4 relative">
            {/* Header with Sparkles & Close button */}
            <div className="flex items-center justify-between w-full">
              <div className="w-6" />
              <div className="w-14 h-14 rounded-2xl bg-[#FFF0F4] dark:bg-[#3D2930] text-[#7B3F57] dark:text-[#FFB7C5] flex items-center justify-center animate-bounce">
                <Sparkles className="w-7 h-7" />
              </div>
              <button
                type="button"
                id="btn-close-completion-alarm"
                data-testid="btn-close-completion-alarm"
                onClick={() => {
                  stopTimerAlarm();
                  setShowCompletionAlarmModal(false);
                }}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <h3 className="font-display font-bold text-xl text-[var(--primitive-ink)] dark:text-white">
                Session complete
              </h3>
              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                {Math.round(timerDuration / 60)} min on{' '}
                <span className="font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">
                  {activeChapter?.name || 'your chapter'}
                </span>
              </p>
            </div>

            {/* Audio Blocked Fallback (Browser Autoplay Policy) */}
            {isAudioBlockedState && (
              <button
                type="button"
                id="alarm-tap-to-enable"
                data-testid="alarm-tap-to-enable"
                onClick={async () => {
                  const unblocked = await unlockAudioContext();
                  if (unblocked) {
                    setIsAudioBlockedState(false);
                    ringTimerAlarm({
                      sound: alarmSettings.sound,
                      volumePercent: alarmSettings.volume,
                      enabled: alarmSettings.enabled,
                    });
                  }
                }}
                className="w-full py-2 px-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors animate-pulse"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Tap to enable sound</span>
              </button>
            )}

            <div className="flex flex-col w-full gap-2 pt-2">
              <button
                type="button"
                id="btn-take-break"
                data-testid="btn-take-break"
                onClick={() => {
                  stopTimerAlarm();
                  setShowCompletionAlarmModal(false);
                  handleFinishSession(timerDuration);
                  // Start 5 min break
                  handleSelectMode('countdown');
                  setTimerDuration(5 * 60);
                  setDisplaySeconds(5 * 60);
                }}
                className="w-full py-3 px-4 rounded-xl font-bold text-xs bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer"
              >
                <Coffee className="w-4 h-4" />
                <span>Take a break (5m)</span>
              </button>

              <button
                type="button"
                id="btn-start-another"
                data-testid="btn-start-another"
                onClick={() => {
                  stopTimerAlarm();
                  setShowCompletionAlarmModal(false);
                  handleFinishSession(timerDuration);
                  handleStartSession();
                }}
                className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800/40 flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Another session</span>
              </button>

              <button
                type="button"
                id="btn-finish-alarm"
                data-testid="btn-finish-alarm"
                onClick={() => {
                  stopTimerAlarm();
                  setShowCompletionAlarmModal(false);
                  handleFinishSession(timerDuration);
                }}
                className="w-full py-2 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 font-medium cursor-pointer"
              >
                Finish
              </button>
            </div>
          </div>
        </div>
      )}
    </PanelDrawer>
  );
};
