/**
 * Web Audio API alarm sound synthesizer and notification alarm helpers.
 * Fully self-contained — no external audio assets or network downloads required.
 * Built for Smaran Phase P5 / Alarm spec (docs/phase4/planner-spec.md).
 */

import {
  ALARM_RING_SECONDS,
  ALARM_CYCLE_SECONDS,
  DEFAULT_TIMER_ALARM_SOUND,
  DEFAULT_TIMER_ALARM_VOLUME,
  TIMER_ALARM_SOUNDS,
  type AlarmSoundId,
  normalizeAlarmSound,
} from '@smaran/shared';

export {
  ALARM_RING_SECONDS,
  ALARM_CYCLE_SECONDS,
  DEFAULT_TIMER_ALARM_SOUND,
  DEFAULT_TIMER_ALARM_VOLUME,
  TIMER_ALARM_SOUNDS,
  type AlarmSoundId,
  normalizeAlarmSound,
};

export type AlarmSoundType = AlarmSoundId | 'soft_chime' | 'bell' | 'ripple';

export interface LocalAlarmSettings {
  enabled: boolean;
  sound: AlarmSoundId;
  volume: number;
}

const LOCAL_STORAGE_KEY = 'smaran_timer_alarm_settings';

/**
 * Safely loads alarm settings from localStorage per-device with defaults.
 */
export function getLocalAlarmSettings(): LocalAlarmSettings {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
          sound: normalizeAlarmSound(parsed.sound),
          volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(100, parsed.volume)) : DEFAULT_TIMER_ALARM_VOLUME,
        };
      }
    }
  } catch {}
  return {
    enabled: true,
    sound: DEFAULT_TIMER_ALARM_SOUND,
    volume: DEFAULT_TIMER_ALARM_VOLUME,
  };
}

/**
 * Safely persists alarm settings to localStorage per-device.
 */
export function saveLocalAlarmSettings(updates: Partial<LocalAlarmSettings>): LocalAlarmSettings {
  const current = getLocalAlarmSettings();
  const next: LocalAlarmSettings = {
    ...current,
    ...updates,
    sound: normalizeAlarmSound(updates.sound ?? current.sound),
    volume: typeof updates.volume === 'number' ? Math.max(0, Math.min(100, updates.volume)) : current.volume,
    enabled: typeof updates.enabled === 'boolean' ? updates.enabled : current.enabled,
  };

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {}

  return next;
}

// Web Audio Context & Active Ring State
let audioCtx: AudioContext | null = null;
let activeRingGain: GainNode | null = null;
let activeOscillators: OscillatorNode[] = [];
let ringStopTimer: any = null;
let testSoundEndedCallback: (() => void) | null = null;
let isCurrentlyRinging: boolean = false;
let titleFlashInterval: any = null;
let originalDocumentTitle: string = '';

/**
 * Gets or creates the shared AudioContext.
 */
export function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * Checks if browser audio is currently blocked/suspended.
 */
export function isAudioBlocked(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    const ctx = getAudioContext();
    if (!ctx) return true;
    return ctx.state === 'suspended';
  } catch {
    return true;
  }
}

/**
 * Unlocks the Web Audio context on student interaction (e.g. clicking Start Timer).
 */
export async function unlockAudioContext(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

/**
 * Schedules the 15-second continuous "Piano morning" piece.
 * Soft plucked piano-like notes, gentle rising & falling arpeggio in major pentatonic scale.
 * Frequencies up to ~880 Hz (2nd harmonic 1760 Hz <= 2000 Hz limit).
 */
function schedulePianoMorning(
  ctx: AudioContext,
  targetGain: GainNode,
  startTime: number
): void {
  // C major pentatonic across octaves 4 & 5: C4, D4, E4, G4, A4, C5, D5, E5, G5, A5
  const arpeggio = [
    261.63, 329.63, 392.00, 440.00, 523.25, 659.25, 783.99,
    659.25, 523.25, 440.00, 392.00, 329.63,
  ];

  const noteStep = 0.42; // notes every 420ms -> unbroken, continuous motion
  const totalNotes = Math.floor(14.5 / noteStep);

  for (let i = 0; i < totalNotes; i++) {
    const noteStart = startTime + i * noteStep;
    const freq = arpeggio[i % arpeggio.length];

    // Fundamental plucked piano note (sine)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, noteStart);

    gain1.gain.setValueAtTime(0.0001, noteStart);
    gain1.gain.linearRampToValueAtTime(0.48, noteStart + 0.008);
    gain1.gain.exponentialRampToValueAtTime(0.0001, noteStart + 1.25);

    osc1.connect(gain1);
    gain1.connect(targetGain);

    osc1.start(noteStart);
    osc1.stop(Math.min(startTime + 15.0, noteStart + 1.30));
    activeOscillators.push(osc1);

    // Warm harmonic overtone (triangle)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, noteStart);

    gain2.gain.setValueAtTime(0.0001, noteStart);
    gain2.gain.linearRampToValueAtTime(0.12, noteStart + 0.008);
    gain2.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.65);

    osc2.connect(gain2);
    gain2.connect(targetGain);

    osc2.start(noteStart);
    osc2.stop(Math.min(startTime + 15.0, noteStart + 0.70));
    activeOscillators.push(osc2);
  }
}

/**
 * Schedules the 15-second continuous "Soft bells" piece.
 * Warm bells with long overlapping decays (3.2s) every ~850ms.
 * Frequencies up to 880 Hz (octave harmonic 1760 Hz <= 2000 Hz limit).
 */
function scheduleSoftBells(
  ctx: AudioContext,
  targetGain: GainNode,
  startTime: number
): void {
  // D major warm bell sequence: D4, A4, F#4, D5, E5, F#5, D5, A4...
  const bellFreqs = [
    293.66, 440.00, 369.99, 587.33, 659.25, 739.99, 587.33, 440.00,
    369.99, 293.66, 440.00, 587.33, 739.99, 880.00, 587.33, 440.00,
  ];

  const strikeStep = 0.85;
  const numStrikes = Math.min(bellFreqs.length, Math.floor(14.5 / strikeStep));

  for (let i = 0; i < numStrikes; i++) {
    const strikeStart = startTime + i * strikeStep;
    const baseFreq = bellFreqs[i];

    // Three bell partials (fundamental, tierce/fifth, octave)
    const partials = [
      { ratio: 1.0, amp: 0.42, decay: 3.2 },
      { ratio: 1.5, amp: 0.18, decay: 2.2 },
      { ratio: 2.0, amp: 0.10, decay: 1.5 },
    ];

    partials.forEach(({ ratio, amp, decay }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratio, strikeStart);

      gain.gain.setValueAtTime(0.0001, strikeStart);
      gain.gain.linearRampToValueAtTime(amp, strikeStart + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, strikeStart + decay);

      osc.connect(gain);
      gain.connect(targetGain);

      osc.start(strikeStart);
      osc.stop(Math.min(startTime + 15.0, strikeStart + decay + 0.05));
      activeOscillators.push(osc);
    });
  }
}

/**
 * Schedules the 15-second continuous "Focus glow" piece.
 * Soft pad-like tones that slowly swell with a light plucked melody.
 * Frequencies up to 1174.66 Hz (<= 2000 Hz limit).
 */
function scheduleFocusGlow(
  ctx: AudioContext,
  targetGain: GainNode,
  startTime: number
): void {
  // 1. Warm ambient swelling pad chords
  const padChords = [
    { start: 0.0, end: 6.0, freqs: [196.00, 293.66, 493.88] },  // G3, D4, B4
    { start: 4.8, end: 11.0, freqs: [261.63, 392.00, 659.25] }, // C4, G4, E5
    { start: 9.8, end: 15.0, freqs: [293.66, 440.00, 739.99] }, // D4, A4, F#5
  ];

  padChords.forEach(({ start, end, freqs }) => {
    const chordStart = startTime + start;
    const chordEnd = startTime + end;

    freqs.forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, chordStart);

      // Slow swell (1.5s attack, sustain, 1.5s decay)
      gain.gain.setValueAtTime(0.0001, chordStart);
      gain.gain.linearRampToValueAtTime(0.18, chordStart + 1.5);
      gain.gain.setValueAtTime(0.18, Math.max(chordStart + 1.5, chordEnd - 1.5));
      gain.gain.linearRampToValueAtTime(0.0001, chordEnd);

      osc.connect(gain);
      gain.connect(targetGain);

      osc.start(chordStart);
      osc.stop(chordEnd);
      activeOscillators.push(osc);
    });
  });

  // 2. Light melodic plucks on top
  const pluckNotes = [
    587.33, 659.25, 783.99, 987.77, 1174.66, 987.77, 880.00, 783.99,
    659.25, 783.99, 880.00, 1174.66, 987.77, 880.00, 783.99, 587.33,
  ];
  const pluckStep = 0.85;
  const numPlucks = Math.min(pluckNotes.length, Math.floor(14.5 / pluckStep));

  for (let i = 0; i < numPlucks; i++) {
    const pStart = startTime + i * pluckStep;
    const freq = pluckNotes[i];

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, pStart);

    gain.gain.setValueAtTime(0.0001, pStart);
    gain.gain.linearRampToValueAtTime(0.25, pStart + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, pStart + 0.8);

    osc.connect(gain);
    gain.connect(targetGain);

    osc.start(pStart);
    osc.stop(Math.min(startTime + 15.0, pStart + 0.85));
    activeOscillators.push(osc);
  }
}

/**
 * Dispatches to the chosen 15-second sound piece synthesis routine.
 */
function scheduleAlarmPiece(
  ctx: AudioContext,
  targetGain: GainNode,
  sound: AlarmSoundId,
  startTime: number
): void {
  if (sound === 'soft_bells') {
    scheduleSoftBells(ctx, targetGain, startTime);
  } else if (sound === 'focus_glow') {
    scheduleFocusGlow(ctx, targetGain, startTime);
  } else {
    schedulePianoMorning(ctx, targetGain, startTime);
  }
}

export interface RingTimerAlarmOptions {
  sound?: AlarmSoundType;
  volumePercent?: number;
  enabled?: boolean;
  totalRingSeconds?: number;
}

/**
 * Rings the timer alarm playing a continuous 15-second piece.
 * Web Audio only, smooth fade-in (0.3s) and fade-out (last 1.5s), no internal gap > 1s.
 * Auto-stops after ALARM_RING_SECONDS (15s) or on explicit student action.
 */
export function ringTimerAlarm(options: RingTimerAlarmOptions = {}): { blocked: boolean } {
  // Always stop previous ring cleanly first
  stopTimerAlarm();

  const totalRingSeconds = options.totalRingSeconds ?? ALARM_RING_SECONDS;
  const normalizedSound = normalizeAlarmSound(options.sound);
  const volume = options.volumePercent ?? DEFAULT_TIMER_ALARM_VOLUME;
  const isEnabled = options.enabled ?? true;

  // Tab title flash runs regardless of sound mute
  startTabTitleFlash("⏰ Time's up! · Focus complete");

  if (!isEnabled) {
    isCurrentlyRinging = true;
    ringStopTimer = setTimeout(() => {
      stopTimerAlarm();
    }, totalRingSeconds * 1000);
    return { blocked: false };
  }

  const ctx = getAudioContext();
  if (!ctx) {
    return { blocked: true };
  }

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const isBlocked = ctx.state === 'suspended';

  try {
    activeRingGain = ctx.createGain();
    const vol = (Math.max(0, Math.min(100, volume)) / 100) * 0.70; // safe peak ceiling <= 0.8
    const now = ctx.currentTime;

    // Master Envelope:
    // 0.3s fade-in
    activeRingGain.gain.setValueAtTime(0.0001, now);
    activeRingGain.gain.linearRampToValueAtTime(vol, now + 0.3);

    // Sustain until last 1.5s
    activeRingGain.gain.setValueAtTime(vol, now + (totalRingSeconds - 1.5));

    // 1.5s smooth fade-out down to 0.0001
    activeRingGain.gain.linearRampToValueAtTime(0.0001, now + totalRingSeconds);

    activeRingGain.connect(ctx.destination);

    // Schedule the 15-second piece
    scheduleAlarmPiece(ctx, activeRingGain, normalizedSound, now);

    isCurrentlyRinging = true;

    // Auto-stop at totalRingSeconds limit
    ringStopTimer = setTimeout(() => {
      stopTimerAlarm();
    }, totalRingSeconds * 1000);
  } catch (err) {
    console.warn('[AudioAlarm] Error starting alarm:', err);
    return { blocked: true };
  }

  return { blocked: isBlocked };
}

/**
 * Stops the alarm ring immediately: mutes audio, stops oscillators, restores tab title.
 */
export function stopTimerAlarm(): void {
  if (ringStopTimer) {
    clearTimeout(ringStopTimer);
    ringStopTimer = null;
  }

  const cb = testSoundEndedCallback;
  testSoundEndedCallback = null;
  if (cb) {
    try {
      cb();
    } catch {}
  }

  stopTabTitleFlash();
  isCurrentlyRinging = false;

  if (activeRingGain && audioCtx) {
    try {
      const now = audioCtx.currentTime;
      activeRingGain.gain.cancelScheduledValues(now);
      activeRingGain.gain.setValueAtTime(activeRingGain.gain.value, now);
      activeRingGain.gain.linearRampToValueAtTime(0.0001, now + 0.02);
      setTimeout(() => {
        try {
          activeRingGain?.disconnect();
          activeRingGain = null;
        } catch {}
      }, 30);
    } catch {
      try {
        activeRingGain.disconnect();
      } catch {}
      activeRingGain = null;
    }
  }

  // Stop and disconnect any active oscillators
  for (const osc of activeOscillators) {
    try {
      osc.stop();
      osc.disconnect();
    } catch {}
  }
  activeOscillators = [];
}

/**
 * Returns whether the alarm is currently ringing.
 */
export function isAlarmRinging(): boolean {
  return isCurrentlyRinging;
}

/**
 * Plays the FULL 15-second piece as a preview in Settings.
 * Toggles Stop when pressed again, or stops on page unmount.
 */
export function testTimerAlarmSound(
  sound: AlarmSoundType = DEFAULT_TIMER_ALARM_SOUND,
  volumePercent: number = DEFAULT_TIMER_ALARM_VOLUME,
  onEnded?: () => void
): void {
  stopTimerAlarm();
  testSoundEndedCallback = onEnded || null;

  const ctx = getAudioContext();
  if (!ctx) {
    testSoundEndedCallback?.();
    testSoundEndedCallback = null;
    return;
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const totalRingSeconds = ALARM_RING_SECONDS; // Plays FULL 15s piece
  const normalizedSound = normalizeAlarmSound(sound);
  const volume = volumePercent ?? DEFAULT_TIMER_ALARM_VOLUME;

  try {
    activeRingGain = ctx.createGain();
    const vol = (Math.max(0, Math.min(100, volume)) / 100) * 0.70;
    const now = ctx.currentTime;

    activeRingGain.gain.setValueAtTime(0.0001, now);
    activeRingGain.gain.linearRampToValueAtTime(vol, now + 0.3);
    activeRingGain.gain.setValueAtTime(vol, now + (totalRingSeconds - 1.5));
    activeRingGain.gain.linearRampToValueAtTime(0.0001, now + totalRingSeconds);

    activeRingGain.connect(ctx.destination);

    scheduleAlarmPiece(ctx, activeRingGain, normalizedSound, now);
    isCurrentlyRinging = true;

    ringStopTimer = setTimeout(() => {
      stopTimerAlarm();
    }, totalRingSeconds * 1000);
  } catch (err) {
    console.warn('[AudioAlarm] Error playing test sound:', err);
    testSoundEndedCallback?.();
    testSoundEndedCallback = null;
  }
}

/**
 * Backward-compatible single sound trigger.
 */
export function playTimerAlarm(
  soundType: AlarmSoundType = DEFAULT_TIMER_ALARM_SOUND,
  volumePercent: number = DEFAULT_TIMER_ALARM_VOLUME
): void {
  ringTimerAlarm({ sound: soundType, volumePercent });
}

/**
 * Triggers vibration on supported mobile devices.
 */
export function triggerAlarmVibration(): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([250, 150, 250, 150, 400]);
    }
  } catch {}
}

/**
 * Starts flashing the browser tab title alternating between alert and original title.
 */
export function startTabTitleFlash(alertText: string = "⏰ Time's up!"): void {
  stopTabTitleFlash();
  try {
    if (typeof document === 'undefined') return;
    originalDocumentTitle = document.title || 'Smaran';
    let isAlert = true;

    document.title = alertText;
    titleFlashInterval = setInterval(() => {
      document.title = isAlert ? originalDocumentTitle : alertText;
      isAlert = !isAlert;
    }, 1200);

    // Stop flashing automatically if window gains focus
    window.addEventListener(
      'focus',
      () => {
        stopTabTitleFlash();
      },
      { once: true }
    );
  } catch {}
}

/**
 * Stops flashing the tab title and restores original title.
 */
export function stopTabTitleFlash(): void {
  if (titleFlashInterval) {
    clearInterval(titleFlashInterval);
    titleFlashInterval = null;
  }
  if (originalDocumentTitle && typeof document !== 'undefined') {
    document.title = originalDocumentTitle;
  }
}

/**
 * Shows browser native notification if permitted.
 */
export function showBrowserTimerNotification(chapterName: string, minutes: number): void {
  try {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(`${minutes} min done: ${chapterName}`, {
        body: 'Great focus! Take a 5-minute break or start your next block.',
        icon: '/smaran_icon_v3.svg',
      });
    }
  } catch {}
}

if (typeof window !== 'undefined') {
  (window as any).__smaranAudioAlarm = {
    ringTimerAlarm,
    stopTimerAlarm,
    testTimerAlarmSound,
    isAlarmRinging,
    getAudioContext,
    unlockAudioContext,
  };
}
