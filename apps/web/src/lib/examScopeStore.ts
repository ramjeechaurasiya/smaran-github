/**
 * Global Exam Scope Store & Reactive Event Bus
 * Tracks active exam selection across the entire student client application.
 * Persists in localStorage and synchronizes across tabs (via BroadcastChannel and storage events).
 * Allows any exam-scoped component to reactively refetch and clear stale data immediately on exam switch.
 */

import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY_EXAM = 'smaran:active-exam-id';
const STORAGE_KEY_VERSION = 'smaran:exam-version';
const EVENT_NAME = 'smaran:exam-changed';
const CHANNEL_NAME = 'smaran_exam_scope';

export interface ExamScopeState {
  activeExamId: string;
  examVersion: number;
}

function normalizeExam(raw?: string | null): string {
  if (!raw) return 'JEE';
  const s = String(raw).trim();
  const lower = s.toLowerCase();
  if (lower.includes('neet')) return 'NEET';
  if (lower.includes('jee')) return 'JEE';
  if (lower.includes('board') || lower.includes('cbse') || lower.includes('icse')) return 'BOARD';
  if (lower.includes('ssc')) return 'SSC';
  if (lower.includes('bank')) return 'BANKING';
  return s.toUpperCase();
}

function getInitialState(): ExamScopeState {
  if (typeof window === 'undefined') {
    return { activeExamId: 'JEE', examVersion: 1 };
  }
  const storedExam = localStorage.getItem(STORAGE_KEY_EXAM);
  const storedVer = localStorage.getItem(STORAGE_KEY_VERSION);
  return {
    activeExamId: normalizeExam(storedExam),
    examVersion: storedVer ? parseInt(storedVer, 10) || 1 : 1,
  };
}

let memoryState: ExamScopeState = getInitialState();
const listeners = new Set<(state: ExamScopeState) => void>();

let channel: BroadcastChannel | null = null;
if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event) => {
      if (event?.data && typeof event.data.version === 'number') {
        applyState(event.data.examId || memoryState.activeExamId, event.data.version, false);
      }
    };
  } catch {
    channel = null;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY_VERSION && e.newValue) {
      const newVersion = parseInt(e.newValue, 10) || memoryState.examVersion + 1;
      const newExam = localStorage.getItem(STORAGE_KEY_EXAM) || memoryState.activeExamId;
      applyState(newExam, newVersion, false);
    }
  });

  window.addEventListener(EVENT_NAME, (e: any) => {
    const detail = e.detail;
    const examId = detail?.examId || detail?.examType || detail?.displayLabel;
    const version = detail?.version;
    if (examId) {
      const targetVer = typeof version === 'number' ? version : memoryState.examVersion + 1;
      applyState(examId, targetVer, false);
    }
  });
}

function applyState(examId: string, version: number, broadcast: boolean) {
  const normExam = normalizeExam(examId);
  memoryState = {
    activeExamId: normExam,
    examVersion: version,
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY_EXAM, normExam);
      localStorage.setItem(STORAGE_KEY_VERSION, String(version));
    } catch {}
  }

  listeners.forEach((fn) => {
    try {
      fn(memoryState);
    } catch (err) {
      console.error('[ExamScopeStore] Error in listener:', err);
    }
  });

  if (broadcast && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { examId: normExam, version } }));
    if (channel) {
      try {
        channel.postMessage({ examId: normExam, version });
      } catch {}
    }
  }
}

export function setActiveExam(examId: string): void {
  applyState(examId, memoryState.examVersion + 1, true);
}

export function invalidateExamScope(): void {
  applyState(memoryState.activeExamId, memoryState.examVersion + 1, true);
}

export function getActiveExamState(): ExamScopeState {
  return memoryState;
}

export function useActiveExam() {
  const [state, setState] = useState<ExamScopeState>(memoryState);

  useEffect(() => {
    listeners.add(setState);
    return () => {
      listeners.delete(setState);
    };
  }, []);

  const changeExam = useCallback((newExamId: string) => {
    setActiveExam(newExamId);
  }, []);

  const invalidate = useCallback(() => {
    invalidateExamScope();
  }, []);

  return {
    activeExamId: state.activeExamId,
    examVersion: state.examVersion,
    setActiveExam: changeExam,
    invalidateExamScope: invalidate,
  };
}

