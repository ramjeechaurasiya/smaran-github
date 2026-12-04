import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Loader2,
  AlertCircle,
  Inbox,
  Check,
  Sparkles,
  X,
  Upload,
  Edit2,
  Image,
  FileText,
  PenLine,
  Eye,
  EyeOff,
  Trash2,
} from 'lucide-react';
import {
  CHAT_DAILY_CALLS,
  STUDY_PACK_KINDS,
  StudyPackKind,
  ScopeLine,
  parseSourceLines,
  AI_COPY,
  pluralize,
} from '@smaran/shared';
import { api } from '../../lib/api';
import { MindMapTreeView } from './MindMapTreeView';
import { FlowchartView } from './FlowchartView';
import { CheatSheetView } from './CheatSheetView';
import { FormulaSheetView } from './FormulaSheetView';
import { FlashcardsView } from './FlashcardsView';
import { QuizView } from './QuizView';
import { TodayAiUsagePanel } from './TodayAiUsagePanel';
import { useAiUsage, notifyAiUsageUpdated } from '../../lib/useAiUsage.js';
import { UsageNote } from './UsageNote.js';

export interface StudyPackItem {
  text?: string;
  parent?: string | null;
  step_no?: number;
  formula_text?: string;
  meaning?: string;
  front?: string;
  back?: string;
  question?: string;
  options?: string[];
  correct_index?: number;
  explanation?: string;
  source_line: string;
  note_id?: string | null;
  line_in_note?: number | null;
  note_label?: string | null;
  attempted?: boolean;
  selected_index?: number;
  is_correct?: boolean;
  reported?: boolean;
}

export interface StudyPackData {
  id: string;
  user_id: string;
  enrollment_id: string;
  node_id: string;
  scope_notes?: Array<{ note_id: string; version: number }>;
  kind: StudyPackKind;
  status: 'draft' | 'approved' | 'NO_PROCESS' | 'reported_removed';
  items: StudyPackItem[];
  covers_lines: number;
  total_lines: number;
  created_at: string;
  approved_at?: string | null;
  changed_since_generated?: boolean;
  message?: string;
  run_id?: string;
  set_label?: string;
}

export interface StudyPackSet {
  run_id: string;
  node_id: string;
  set_label: string;
  created_at: string;
  notes_count: number;
  scope_notes: Array<{ note_id: string; version: number }>;
  packs: Record<string, StudyPackData>;
  status: 'complete' | 'partial';
  is_newest: boolean;
  changed_since_generated: boolean;
}

export interface ScopeNoteSummary {
  id: string;
  label: string;
  node_id?: string;
  kind: 'text' | 'file';
  title?: string;
  file_original_name?: string | null;
  file_mime?: string | null;
  file_size_bytes?: number | string | null;
  body?: string | null;
  version: number;
  ocr_status?: string | null;
  ocr_unread?: any;
  ocr_engine?: string | null;
  ocr_error_code?: string | null;
  ocr_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface UnreadFileSummary {
  id: string;
  label: string;
  node_id: string;
  kind: 'file';
  file_original_name: string;
  file_mime?: string | null;
  file_size_bytes?: number | string | null;
  ocr_status?: string | null;
  ocr_unread?: any;
  ocr_engine?: string | null;
  ocr_at?: string | null;
  created_at: string;
}

export interface StudyPackViewProps {
  nodeId: string;
  nodeName: string;
  hierarchyBreadcrumb?: string;
  initialKind?: StudyPackKind;
  onBackToSubjects?: () => void;
  onActivityHappened?: () => void;
  onNavigateToChat?: () => void;
}

const KIND_LABELS: Record<StudyPackKind, string> = {
  mind_map: 'Mind map',
  flowchart: 'Flowchart',
  formula_sheet: 'Formula sheet',
  cheat_sheet: 'Cheat sheet',
  flashcards: 'Flashcards',
  daily_quiz: 'Daily quiz',
};

/**
 * Honest AI error code to student-friendly copy mapper (Part 7: Specific Failure Reasons)
 */
export function getHonestErrorMessage(code?: string, status?: number, fallbackMsg?: string): string {
  const c = (code || '').toUpperCase();
  const msg = (fallbackMsg || '').toLowerCase();

  if (c === 'ZERO_ITEMS' || c === 'NO_READABLE_TEXT' || c === 'NOTES_TOO_SHORT' || msg.includes('nothing could be made') || msg.includes('zero items') || msg.includes('too short')) {
    return 'Nothing could be made from these notes. Check that the notes have enough text, then retry.';
  }
  if (c === 'NO_NOTES_SELECTED' || msg.includes('no notes selected')) {
    return 'No notes selected to generate study pack. Check at least one note, then retry.';
  }
  if (c === 'AI_DAILY_LIMIT' || c === 'DAILY_LIMIT' || msg.includes("today's limit")) {
    return "Today's limit is finished. It resets tomorrow.";
  }
  if (c === 'AI_CALL_LIMIT' || msg.includes('ai calls left today') || msg.includes('needs about')) {
    return fallbackMsg || 'You have 0 AI calls left today. This needs about 1.';
  }
  if (c === 'CAPACITY_REACHED' || (status === 403 && (msg.includes('full') || msg.includes('capacity') || msg.includes('student'))) || msg.includes('full for now') || msg.includes('places taken')) {
    return fallbackMsg || 'Smaran is full for now. Please try again later.';
  }
  if (c === 'AI_DAILY_QUOTA_EXHAUSTED') {
    return fallbackMsg || "Today's shared AI quota is finished. Come back tomorrow.";
  }
  if (
    c === 'AI_RATE_LIMIT' ||
    c === 'RESOURCE_EXHAUSTED' ||
    status === 429 ||
    msg.includes('429') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('busy')
  ) {
    return 'AI limit reached for now. Try again later.';
  }
  if (c === 'AI_NOT_CONFIGURED' || status === 503 || msg.includes('not configured')) {
    return 'AI service not configured.';
  }
  if (
    c === 'AI_TIMEOUT' ||
    status === 504 ||
    msg.includes('timeout') ||
    msg.includes('deadline') ||
    msg.includes('took too long') ||
    msg.includes('stopped')
  ) {
    if (msg.includes('stopped')) {
      return 'This took too long and was stopped. Retry.';
    }
    return 'Took too long. Retry.';
  }
  if (c === 'SCOPE_TOO_LARGE' || status === 413 || msg.includes('too large')) {
    return 'Notes are too large. Uncheck some notes, then retry.';
  }
  if (c === 'INVALID_AI_RESPONSE' || msg.includes('unexpected response') || msg.includes('invalid ai response') || msg.includes('invalid response')) {
    return 'AI returned an unexpected response. Retry.';
  }
  return fallbackMsg || 'Something went wrong on our side.';
}

export const StudyPackView: React.FC<StudyPackViewProps> = ({
  nodeId,
  nodeName,
  hierarchyBreadcrumb = 'JEE Class 12 › Physics',
  initialKind = 'mind_map',
  onBackToSubjects,
  onActivityHappened,
  onNavigateToChat,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeKind, setActiveKind] = useState<StudyPackKind>(initialKind);

  // Scope state
  const [scopeNotes, setScopeNotes] = useState<ScopeNoteSummary[]>([]);
  const [unreadFiles, setUnreadFiles] = useState<UnreadFileSummary[]>([]);
  const [scopeLines, setScopeLines] = useState<ScopeLine[]>([]);

  // Sets state & Active Run (Item 1 & 2)
  const [sets, setSets] = useState<StudyPackSet[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);

  // Note selection state (Item 5)
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());
  const [expandedNoteTextIds, setExpandedNoteTextIds] = useState<Record<string, boolean>>({});
  const [showSetNotesRunId, setShowSetNotesRunId] = useState<string | null>(null);

  // Deletion modals state (Item 3 & 4)
  const [setToDelete, setSetToDelete] = useState<StudyPackSet | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<any | null>(null);

  // Active study pack
  const [activePack, setActivePack] = useState<StudyPackData | null>(null);
  const [packsMap, setPacksMap] = useState<Record<string, StudyPackData>>({});

  const [isLoadingScope, setIsLoadingScope] = useState<boolean>(true);
  const [isChapterScope, setIsChapterScope] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isApproving, setIsApproving] = useState<boolean>(false);
  const [isReporting, setIsReporting] = useState<boolean>(false);

  // 6-pack generation run states
  type KindRowStatus = 'waiting' | 'making' | 'done' | 'failed';
  const [isRunActive, setIsRunActive] = useState<boolean>(false);
  const [currentRunId, setCurrentRunId] = useState<string | null>(null);
  const [showRunRows, setShowRunRows] = useState<boolean>(false);
  const [runRowStatus, setRunRowStatus] = useState<Record<StudyPackKind, KindRowStatus>>({
    mind_map: 'waiting',
    flowchart: 'waiting',
    formula_sheet: 'waiting',
    cheat_sheet: 'waiting',
    flashcards: 'waiting',
    daily_quiz: 'waiting',
  });
  const [runRowErrors, setRunRowErrors] = useState<Record<StudyPackKind, string | null>>({
    mind_map: null,
    flowchart: null,
    formula_sheet: null,
    cheat_sheet: null,
    flashcards: null,
    daily_quiz: null,
  });

  // Shared AI Usage store (Limits Everywhere)
  const {
    usage: aiUsage,
    chatLimit,
    pagesRemaining,
    pagesLimit,
    resetsAtTime,
    isZeroCalls,
    isZeroChat,
  } = useAiUsage();

  // Chat input and sending states
  const [chatInput, setChatInput] = useState<string>('');
  const [isChatSending, setIsChatSending] = useState<boolean>(false);

  // Pre-OCR call & page estimate
  const [ocrEstimate, setOcrEstimate] = useState<{ pages: number; calls: number } | null>(null);

  // 60-second cooldown timer after 429 / quota error
  const [retryCooldown, setRetryCooldown] = useState<number>(0);

  // Note & Upload states matching Figma Screen 10 frames
  const [uploadProgress, setUploadProgress] = useState<{ fileName: string; percent: number } | null>(null);
  const [ocrStatus, setOcrStatus] = useState<'reading' | 'read' | 'partial' | 'failed' | null>(null);
  const [activeFileNote, setActiveFileNote] = useState<any>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteBody, setEditingNoteBody] = useState<string>('');
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);
  const ocrPollIntervalRef = useRef<any>(null);

  // Error & Status states
  const [aiError, setAiError] = useState<{ title: string; message: string; code?: string } | null>(null);
  const [isLimitReached, setIsLimitReached] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Dedicated toast helper: 4s auto-dismiss, one toast per action
  const showToast = useCallback((msg: string) => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
    }
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimeoutRef.current = null;
    }, 4000);
  }, []);

  // Clear toast on navigation, node change, or starting/changing a run
  useEffect(() => {
    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = null;
    }
    setToastMessage(null);
  }, [nodeId, searchParams, currentRunId, isRunActive]);

  // Decrement retryCooldown every second
  useEffect(() => {
    if (retryCooldown <= 0) return;
    const interval = setInterval(() => {
      setRetryCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [retryCooldown]);

  const fetchAiUsage = useCallback(async () => {
    notifyAiUsageUpdated();
  }, []);

  // Listen for global ai usage update events
  useEffect(() => {
    const handleUpdate = () => {
      fetchAiUsage();
    };
    window.addEventListener('smaran:ai-usage-updated', handleUpdate);
    return () => {
      window.removeEventListener('smaran:ai-usage-updated', handleUpdate);
    };
  }, [fetchAiUsage]);

  // Cross-screen and cross-tab live synchronization (Part 4 & 5)
  useEffect(() => {
    let spBc: BroadcastChannel | null = null;
    let notesBc: BroadcastChannel | null = null;

    try {
      spBc = new BroadcastChannel('smaran_study_pack_bus');
      spBc.onmessage = (evt) => {
        if (!evt.data?.nodeId || evt.data.nodeId === nodeId) {
          loadPacksForScope(nodeId);
          api.studyPack.getActiveRun(nodeId).then((res) => {
            if (res?.active_run) {
              const run = res.active_run;
              if (run.status === 'running') {
                setIsRunActive(true);
                setShowRunRows(true);
                setCurrentRunId(run.id);
                setRunRowStatus(run.kinds_status || {});
                setRunRowErrors(run.kinds_errors || {});
              } else if (run.status === 'partial') {
                setIsRunActive(false);
                setShowRunRows(true);
                setCurrentRunId(run.id);
                setRunRowStatus(run.kinds_status || {});
                setRunRowErrors(run.kinds_errors || {});
              } else if (run.status === 'failed') {
                setIsRunActive(false);
                setShowRunRows(true);
                setCurrentRunId(run.id);
                setRunRowStatus(run.kinds_status || {});
                setRunRowErrors(run.kinds_errors || {});
                setAiError({ title: 'Generation Stopped', message: run.error_message || 'Nothing could be made from these notes. Check that the notes have enough text, then retry.' });
              }
            }
          }).catch(() => {});
        }
      };

      notesBc = new BroadcastChannel('smaran_notes_bus');
      notesBc.onmessage = () => {
        loadScopeAndPacks();
      };
    } catch {}

    const handleWindowStudyPack = () => {
      loadPacksForScope(nodeId);
    };
    const handleWindowNotes = () => {
      loadScopeAndPacks();
    };

    window.addEventListener('smaran:study-pack-updated', handleWindowStudyPack);
    window.addEventListener('smaran:notes-updated', handleWindowNotes);

    return () => {
      spBc?.close();
      notesBc?.close();
      window.removeEventListener('smaran:study-pack-updated', handleWindowStudyPack);
      window.removeEventListener('smaran:notes-updated', handleWindowNotes);
    };
  }, [nodeId]);

  // Polling during an active run (Parts 1, 5, 6)
  useEffect(() => {
    if (!isRunActive || !nodeId) return;

    const interval = setInterval(async () => {
      try {
        const res = await api.studyPack.getActiveRun(nodeId);
        if (res?.active_run) {
          const run = res.active_run;
          setRunRowStatus(run.kinds_status || {});
          setRunRowErrors(run.kinds_errors || {});

          if (run.status === 'completed') {
            setIsRunActive(false);
            setShowRunRows(false);
            setCurrentRunId(run.id);
            await loadPacksForScope(nodeId, run.id);
            notifyAiUsageUpdated();
            try {
              const bc = new BroadcastChannel('smaran_study_pack_bus');
              bc.postMessage({ type: 'run_completed', nodeId, runId: run.id });
              bc.close();
            } catch {}
          } else if (run.status === 'partial') {
            setIsRunActive(false);
            setShowRunRows(true);
            setCurrentRunId(run.id);
            await loadPacksForScope(nodeId, run.id);
            notifyAiUsageUpdated();
          } else if (run.status === 'failed') {
            setIsRunActive(false);
            setShowRunRows(true);
            const failMsg = run.error_message || 'Nothing could be made from these notes. Check that the notes have enough text, then retry.';
            setAiError({ title: 'Generation Stopped', message: failMsg });
            notifyAiUsageUpdated();
          }
        }
      } catch (err) {
        console.error('Error polling active run:', err);
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [isRunActive, nodeId]);

  // Unified Note input state
  const [directNoteText, setDirectNoteText] = useState<string>('');
  const [isSavingDirectNote, setIsSavingDirectNote] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Source-line reveal floating card state
  const [selectedSourceLine, setSelectedSourceLine] = useState<{
    source_line: string;
    itemTitle?: string;
    note_label?: string | null;
    line_in_note?: number | null;
  } | null>(null);

  // AI Explanation Card state (91:42828)
  const [explainLanguage, setExplainLanguage] = useState<'english' | 'hindi' | 'hinglish'>('english');
  const [explanationText, setExplanationText] = useState<string>(
    'Current is how much charge passes each second. Example: 6 C in 2 s gives I = 3 A.'
  );
  const [isExplaining, setIsExplaining] = useState<boolean>(false);
  const [explainUnderstood, setExplainUnderstood] = useState<boolean | null>(null);
  const [isSavingExplain, setIsSavingExplain] = useState<boolean>(false);

  // Load scope and packs for this node
  const loadScopeAndPacks = async () => {
    try {
      setIsLoadingScope(true);
      setAiError(null);

      const urlKind = searchParams.get('kind') as StudyPackKind;
      if (urlKind && STUDY_PACK_KINDS.includes(urlKind)) {
        setActiveKind(urlKind);
      }

      // 1. Fetch scope
      const scopeData = await api.studyPack.getScope(nodeId);
      const notesList = scopeData.notes || [];
      const unreadList = scopeData.unreadFiles || [];
      setIsChapterScope(!!scopeData.isChapter);
      setScopeNotes(notesList);
      setUnreadFiles(unreadList);
      setScopeLines(scopeData.lines || []);

      // Note tick selection (Part 3): Remembered per scope in localStorage, survives reload
      const storageKey = `smaran_selected_notes_${nodeId}`;
      const savedSelection = localStorage.getItem(storageKey);
      const allScopeNoteIds = new Set<string>();
      for (const n of notesList) {
        if (n.ocr_status === 'read' || n.kind === 'text' || n.ocr_status === 'partial') {
          if (n.body && n.body.includes('[Saved from AI explanation]')) {
            continue;
          }
          allScopeNoteIds.add(n.id);
        }
      }
      for (const f of unreadList) {
        if (f.ocr_status === 'read' || f.ocr_status === 'partial') {
          allScopeNoteIds.add(f.id);
        }
      }

      if (savedSelection !== null) {
        try {
          const parsed = JSON.parse(savedSelection);
          if (Array.isArray(parsed)) {
            setSelectedNoteIds(new Set(parsed.filter((id: string) => allScopeNoteIds.has(id))));
          } else {
            setSelectedNoteIds(new Set(allScopeNoteIds));
          }
        } catch {
          setSelectedNoteIds(new Set(allScopeNoteIds));
        }
      } else {
        setSelectedNoteIds(new Set(allScopeNoteIds));
      }

      // 2. Fetch packs and sets for this node
      const urlRunId = searchParams.get('run') || searchParams.get('run_id') || undefined;
      await loadPacksForScope(nodeId, urlRunId);

      // 2b. Check for active or recently finished/failed run on server (Parts 1, 5, 6)
      try {
        const activeRes = await api.studyPack.getActiveRun(nodeId);
        if (activeRes?.active_run) {
          const run = activeRes.active_run;
          if (run.status === 'running') {
            setIsRunActive(true);
            setShowRunRows(true);
            setCurrentRunId(run.id);
            setRunRowStatus(run.kinds_status || {
              mind_map: 'waiting',
              flowchart: 'waiting',
              formula_sheet: 'waiting',
              cheat_sheet: 'waiting',
              flashcards: 'waiting',
              daily_quiz: 'waiting',
            });
            setRunRowErrors(run.kinds_errors || {});
          } else if (run.status === 'partial') {
            setIsRunActive(false);
            setShowRunRows(true);
            setCurrentRunId(run.id);
            setRunRowStatus(run.kinds_status || {});
            setRunRowErrors(run.kinds_errors || {});
          } else if (run.status === 'failed') {
            setIsRunActive(false);
            setShowRunRows(true);
            setCurrentRunId(run.id);
            setRunRowStatus(run.kinds_status || {});
            setRunRowErrors(run.kinds_errors || {});
            const failMsg = run.error_message || 'Nothing could be made from these notes. Check that the notes have enough text, then retry.';
            setAiError({ title: 'Generation Stopped', message: failMsg });
          }
        }
      } catch (err) {
        console.error('Failed to check active run:', err);
      }

      // 3. Check for target note from URL, or background reading, or problem file
      const urlNoteId = searchParams.get('note');
      if (urlNoteId) {
        const targetNote: any = (scopeData.unreadFiles || []).find((f: any) => f.id === urlNoteId) ||
                                (scopeData.notes || []).find((f: any) => f.id === urlNoteId);
        if (targetNote) {
          setOcrStatus((targetNote.ocr_status as any) || null);
          setActiveFileNote(targetNote);
          if (targetNote.ocr_status === 'reading') {
            pollOcrNote(targetNote.id);
          }
        }
      } else {
        const reading = (scopeData.unreadFiles || []).find((f: any) => f.ocr_status === 'reading');
        if (reading) {
          setOcrStatus('reading');
          setActiveFileNote(reading);
          pollOcrNote(reading.id);
        } else {
          const problemFile = (scopeData.unreadFiles || []).find((f: any) => f.ocr_status === 'partial' || f.ocr_status === 'failed');
          if (problemFile && !ocrStatus) {
            setOcrStatus((problemFile.ocr_status as any) || null);
            setActiveFileNote(problemFile);
          }
        }
      }

      await fetchAiUsage();
    } catch (err: any) {
      console.error('Failed to load scope for study pack:', err);
    } finally {
      setIsLoadingScope(false);
    }
  };

  useEffect(() => {
    return () => {
      if (ocrPollIntervalRef.current) {
        clearInterval(ocrPollIntervalRef.current);
      }
    };
  }, []);

  const loadPacksForScope = async (targetNodeId: string, preferredRunId?: string) => {
    try {
      const res = await api.studyPack.getPacks(targetNodeId);
      const fetchedSets = (res.sets || []) as StudyPackSet[];
      setSets(fetchedSets);

      // Choose which set to display (preferred, existing activeRunId, or newest set)
      let targetSet: StudyPackSet | undefined;
      if (preferredRunId) {
        targetSet = fetchedSets.find((s) => s.run_id === preferredRunId);
      }
      if (!targetSet && activeRunId) {
        targetSet = fetchedSets.find((s) => s.run_id === activeRunId);
      }
      if (!targetSet && fetchedSets.length > 0) {
        targetSet = fetchedSets[0]; // Newest first
      }

      if (targetSet) {
        if (!preferredRunId) {
          setShowRunRows(false);
        }
        setActiveRunId(targetSet.run_id);
        setPacksMap(targetSet.packs || {});
        setActivePack((targetSet.packs && targetSet.packs[activeKind]) || null);
      } else {
        setActiveRunId(null);
        setPacksMap({});
        setActivePack(null);
      }
    } catch (err: any) {
      console.error('Failed to load study packs:', err);
    }
  };

  useEffect(() => {
    if (nodeId) {
      loadScopeAndPacks();
    }
  }, [nodeId, searchParams]);

  useEffect(() => {
    const pack = packsMap[activeKind] || null;
    setActivePack(pack);
    setAiError(null);
    setIsLimitReached(false);
    setSelectedSourceLine(null);
    setExplainUnderstood(null);
  }, [activeKind, packsMap]);

  // Set selection handler
  const handleSelectSet = (targetSet: StudyPackSet) => {
    setShowRunRows(false);
    setActiveRunId(targetSet.run_id);
    setPacksMap(targetSet.packs || {});
    setActivePack((targetSet.packs && targetSet.packs[activeKind]) || null);
  };

  // Subtopic navigation handler (Item 6)
  const handleOpenSubtopic = (subtopicNodeId: string) => {
    const newParams = new URLSearchParams(searchParams);
    newParams.set('tab', 'notes');
    newParams.set('node', subtopicNodeId);
    setSearchParams(newParams);
  };

  // Toggle note selection for a pack (Item 5 & Part 3)
  const handleToggleNoteSelect = (noteId: string) => {
    setSelectedNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(noteId)) {
        next.delete(noteId);
      } else {
        next.add(noteId);
      }
      try {
        localStorage.setItem(`smaran_selected_notes_${nodeId}`, JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  // Toggle View Text expansion for a note (Item 4)
  const handleToggleViewText = (noteId: string) => {
    setExpandedNoteTextIds((prev) => ({
      ...prev,
      [noteId]: !prev[noteId],
    }));
  };

  // Delete Set handler (soft delete, confirm modal) (Item 3, V7 & Part 4)
  const handleConfirmDeleteSet = async () => {
    if (!setToDelete) return;
    try {
      await api.studyPack.deleteSet(setToDelete.run_id);
      showToast('Study pack set deleted.');
      setSetToDelete(null);
      await loadPacksForScope(nodeId);
      window.dispatchEvent(new CustomEvent('smaran:study-pack-updated', { detail: { nodeId } }));
      try {
        const bc = new BroadcastChannel('smaran_study_pack_bus');
        bc.postMessage({ type: 'set_deleted', nodeId });
        bc.close();
      } catch {}
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error('Failed to delete study pack set:', err);
      showToast(err.message || 'Failed to delete study pack set');
    }
  };

  // Delete Note handler (soft delete, confirm modal) (Item 4 & Part 4)
  const handleConfirmDeleteNote = async () => {
    if (!noteToDelete) return;
    try {
      await api.notes.deleteNote(noteToDelete.id);
      showToast('Note deleted.');
      setSelectedNoteIds((prev) => {
        const next = new Set(prev);
        next.delete(noteToDelete.id);
        try {
          localStorage.setItem(`smaran_selected_notes_${nodeId}`, JSON.stringify(Array.from(next)));
        } catch {}
        return next;
      });
      setNoteToDelete(null);
      await loadScopeAndPacks();
      window.dispatchEvent(new CustomEvent('smaran:notes-updated', { detail: { nodeId } }));
      try {
        const bc = new BroadcastChannel('smaran_notes_bus');
        bc.postMessage({ type: 'note_deleted', nodeId });
        bc.close();
      } catch {}
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error('Failed to delete note:', err);
      showToast(err.message || 'Failed to delete note');
    }
  };

  // 6-pack generation run handler (Parts 1, 5, 7)
  const handleStartRun = async () => {
    if (selectedNoteIds.size === 0 || isRunActive || sets.length >= 20) return;

    if (toastTimeoutRef.current) {
      clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = null;
    }
    setToastMessage(null);
    setAiError(null);
    setIsLimitReached(false);
    setSelectedSourceLine(null);

    const initialStatus: Record<StudyPackKind, KindRowStatus> = {
      mind_map: 'waiting',
      flowchart: 'waiting',
      formula_sheet: 'waiting',
      cheat_sheet: 'waiting',
      flashcards: 'waiting',
      daily_quiz: 'waiting',
    };
    const initialErrors: Record<StudyPackKind, string | null> = {
      mind_map: null,
      flowchart: null,
      formula_sheet: null,
      cheat_sheet: null,
      flashcards: null,
      daily_quiz: null,
    };
    setRunRowStatus(initialStatus);
    setRunRowErrors(initialErrors);

    const selectedIdsArray = Array.from(selectedNoteIds);
    const count = selectedIdsArray.length;
    const now = new Date();
    const day = now.getDate();
    const month = now.toLocaleDateString('en-GB', { month: 'short' });
    const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
    const setLabel = `${day} ${month}, ${time} · ${count} ${count === 1 ? 'note' : 'notes'}`;

    try {
      setIsRunActive(true);
      setShowRunRows(true);
      const res = await api.studyPack.startRun(nodeId, selectedIdsArray, setLabel);
      if (res?.run) {
        setCurrentRunId(res.run.id);
        setRunRowStatus(res.run.kinds_status || initialStatus);
      }
      try {
        const bc = new BroadcastChannel('smaran_study_pack_bus');
        bc.postMessage({ type: 'run_started', nodeId, runId: res?.run?.id });
        bc.close();
      } catch {}
      await fetchAiUsage();
    } catch (err: any) {
      setIsRunActive(false);
      const honestMsg = getHonestErrorMessage(err?.code, err?.status, err?.message);
      setAiError({ title: 'Generation Failed', message: honestMsg });
      if (err?.code === 'AI_DAILY_LIMIT' || honestMsg.includes("Today's limit")) {
        setIsLimitReached(true);
      }
      if (err?.code === 'AI_RATE_LIMIT' || err?.status === 429) {
        setRetryCooldown(60);
      }
    }
  };

  // Retry failed run (Parts 1, 6: creates new run, never leaves duplicate set)
  const handleRetryRun = async () => {
    if (retryCooldown > 0) return;
    const selectedIdsArray = selectedNoteIds.size > 0 ? Array.from(selectedNoteIds) : undefined;
    setAiError(null);
    setIsLimitReached(false);

    try {
      setIsRunActive(true);
      setShowRunRows(true);
      const res = await api.studyPack.startRun(nodeId, selectedIdsArray, undefined, true);
      if (res?.run) {
        setCurrentRunId(res.run.id);
        setRunRowStatus(res.run.kinds_status || {
          mind_map: 'waiting',
          flowchart: 'waiting',
          formula_sheet: 'waiting',
          cheat_sheet: 'waiting',
          flashcards: 'waiting',
          daily_quiz: 'waiting',
        });
        setRunRowErrors({
          mind_map: null,
          flowchart: null,
          formula_sheet: null,
          cheat_sheet: null,
          flashcards: null,
          daily_quiz: null,
        });
      }
      try {
        const bc = new BroadcastChannel('smaran_study_pack_bus');
        bc.postMessage({ type: 'run_started', nodeId, runId: res?.run?.id });
        bc.close();
      } catch {}
      await fetchAiUsage();
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      setIsRunActive(false);
      const honestMsg = getHonestErrorMessage(err?.code, err?.status, err?.message);
      setAiError({ title: 'Retry Failed', message: honestMsg });
    }
  };

  // Retry individual row within run (retry does not charge quota again)
  const handleRetryRow = async (k: StudyPackKind) => {
    if (retryCooldown > 0) return;
    const runId = currentRunId || activeRunId || ('run_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));
    if (!currentRunId) setCurrentRunId(runId);
    setRunRowStatus((prev) => ({ ...prev, [k]: 'making' }));
    setRunRowErrors((prev) => ({ ...prev, [k]: null }));
    const selectedIdsArray = selectedNoteIds.size > 0 ? Array.from(selectedNoteIds) : undefined;
    try {
      // Pass isRetry = true so 0 quota is charged
      const generated = await api.studyPack.generate(nodeId, k, runId, selectedIdsArray, undefined, undefined, undefined, true);
      setPacksMap((prev) => ({
        ...prev,
        [k]: generated,
      }));
      if (k === activeKind) {
        setActivePack(generated);
      }
      setRunRowStatus((prev) => ({ ...prev, [k]: 'done' }));
      setRunRowErrors((prev) => ({ ...prev, [k]: null }));
      await loadPacksForScope(nodeId, runId);
      await fetchAiUsage();
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error(`Retry generation error for ${k}:`, err);
      const honestMsg = getHonestErrorMessage(err.code, err.status, err.message);
      setRunRowStatus((prev) => ({ ...prev, [k]: 'failed' }));
      setRunRowErrors((prev) => ({ ...prev, [k]: honestMsg }));
      if (
        err.status === 429 ||
        err.code === 'AI_RATE_LIMIT' ||
        err.code === 'RESOURCE_EXHAUSTED' ||
        honestMsg.includes('AI limit reached')
      ) {
        setRetryCooldown(60);
      }
      if (err.code === 'AI_DAILY_LIMIT' || honestMsg.includes("Today's limit")) {
        setIsLimitReached(true);
      }
    }
  };

  // Retry ONLY failed parts of partial mind map (zero quota deduction)
  const handleRetryFailedParts = async (packId: string) => {
    try {
      setAiError(null);
      const res = await api.studyPack.retryFailedParts(packId);
      if (res?.pack) {
        setPacksMap((prev) => ({
          ...prev,
          [res.pack.kind || 'mind_map']: res.pack,
        }));
        setActivePack(res.pack);
        showToast(res.message || 'Updated study pack with newly generated items');
      }
    } catch (err: any) {
      console.error('Failed to retry failed parts:', err);
      showToast(err.message || 'Retry failed, please try again');
    }
  };

  // Generate / Regenerate Handler
  const handleGenerate = async (kindToGen: StudyPackKind = activeKind) => {
    if (scopeLines.length === 0 || isGenerating) return;

    try {
      setIsGenerating(true);
      setAiError(null);
      setIsLimitReached(false);
      setSelectedSourceLine(null);

      const generated = await api.studyPack.generate(nodeId, kindToGen);

      setPacksMap((prev) => ({
        ...prev,
        [kindToGen]: generated,
      }));
      setActivePack(generated);

      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error('Study pack generation error:', err);
      if (err.code === 'AI_DAILY_LIMIT' || err.status === 429) {
        setIsLimitReached(true);
      } else if (err.code === 'SCOPE_TOO_LARGE' || err.status === 413) {
        setAiError({
          title: 'Scope too large',
          message: AI_COPY.SCOPE_TOO_LARGE,
          code: 'SCOPE_TOO_LARGE',
        });
      } else {
        setAiError({
          title: err.data?.error || AI_COPY.ERROR_TITLE,
          message: err.data?.message || AI_COPY.ERROR_MESSAGE,
          code: err.code || 'AI_SERVICE_ERROR',
        });
      }
    } finally {
      setIsGenerating(false);
    }
  };

  // Approve Handler
  const handleApprove = async () => {
    if (!activePack || isApproving || activePack.status === 'approved') return;

    try {
      setIsApproving(true);
      const approved = await api.studyPack.approve(activePack.id);
      setActivePack(approved);
      setPacksMap((prev) => ({
        ...prev,
        [activePack.kind]: approved,
      }));
      showToast('Study pack approved and saved.');
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error('Failed to approve study pack:', err);
      showToast(err.message || 'Failed to approve');
    } finally {
      setIsApproving(false);
    }
  };

  // Report Whole Pack or Single Item
  const handleReport = async (item_n?: number) => {
    if (!activePack || isReporting) return;

    try {
      setIsReporting(true);
      await api.studyPack.report(activePack.id, 'This looks wrong', item_n);

      if (item_n !== undefined) {
        setActivePack((prev) => {
          if (!prev) return prev;
          const updatedItems = [...prev.items];
          if (updatedItems[item_n]) {
            updatedItems[item_n] = { ...updatedItems[item_n], reported: true };
          }
          return {
            ...prev,
            items: updatedItems,
          };
        });
        showToast('Item reported and removed.');
      } else {
        setActivePack(null);
        setPacksMap((prev) => {
          const next = { ...prev };
          delete next[activePack.kind];
          return next;
        });
        showToast('Study pack reported and removed.');
      }
    } catch (err: any) {
      console.error('Failed to report study pack:', err);
      showToast(err.message || 'Failed to report');
    } finally {
      setIsReporting(false);
    }
  };

  // AI Explain Language Change Handler
  const handleExplainLanguage = async (lang: 'english' | 'hindi' | 'hinglish') => {
    setExplainLanguage(lang);
    if (!activePack) return;
    const isZeroChat = (aiUsage?.chat_calls_remaining ?? CHAT_DAILY_CALLS) === 0;
    if (isZeroChat) return;

    try {
      setIsExplaining(true);
      const res = await api.ai.explain(activePack.id, 0, lang);
      if (res?.explanation) {
        setExplanationText(res.explanation);
      }
      await fetchAiUsage();
      window.dispatchEvent(new CustomEvent('smaran:ai-usage-updated'));
    } catch (err: any) {
      console.error('Failed to get AI explanation:', err);
      showToast(err?.data?.message || err?.message || 'Failed to update AI explanation.');
      await fetchAiUsage().catch(() => {});
      window.dispatchEvent(new CustomEvent('smaran:ai-usage-updated'));
    } finally {
      setIsExplaining(false);
    }
  };

  // "Not yet" re-explains concept
  const handleExplainNotYet = async () => {
    setExplainUnderstood(false);
    if (!activePack) return;
    const isZeroChat = (aiUsage?.chat_calls_remaining ?? CHAT_DAILY_CALLS) === 0;
    if (isZeroChat) return;

    try {
      setIsExplaining(true);
      const res = await api.ai.explain(activePack.id, 0, explainLanguage);
      if (res?.explanation) {
        setExplanationText(res.explanation);
      }
      await fetchAiUsage();
      window.dispatchEvent(new CustomEvent('smaran:ai-usage-updated'));
    } catch (err: any) {
      console.error('Failed to get alternate AI explanation:', err);
      showToast(err?.data?.message || err?.message || 'Failed to get alternate explanation.');
      await fetchAiUsage().catch(() => {});
      window.dispatchEvent(new CustomEvent('smaran:ai-usage-updated'));
    } finally {
      setIsExplaining(false);
    }
  };

  // Chat follow-up handler
  const handleSendChat = async () => {
    const isZeroChat = (aiUsage?.chat_calls_remaining ?? CHAT_DAILY_CALLS) === 0;
    if (!chatInput.trim() || isChatSending || isZeroChat) return;
    const msg = chatInput.trim();
    setChatInput('');
    setIsChatSending(true);
    try {
      const res = await api.ai.chat(nodeId, msg);
      if (res?.reply) {
        setExplanationText(res.reply);
      }
      await fetchAiUsage();
      window.dispatchEvent(new CustomEvent('smaran:ai-usage-updated'));
    } catch (err: any) {
      console.error('Failed to send chat message:', err);
      showToast(err?.data?.message || err?.message || 'Failed to send chat');
      await fetchAiUsage().catch(() => {});
      window.dispatchEvent(new CustomEvent('smaran:ai-usage-updated'));
    } finally {
      setIsChatSending(false);
    }
  };

  // "Save to my notes" saves explanation as note
  const handleSaveExplainToNotes = async () => {
    if (!explanationText || isSavingExplain) return;

    try {
      setIsSavingExplain(true);
      const noteBody = `AI explanation, not from your notes\n\n${explanationText}`;
      await api.notes.saveTextNote(nodeId, noteBody);
      showToast('Saved explanation to your notes.');
      await loadScopeAndPacks();
      window.dispatchEvent(new CustomEvent('smaran:notes-updated', { detail: { nodeId } }));
      try {
        const bc = new BroadcastChannel('smaran_notes_bus');
        bc.postMessage({ type: 'note_created', nodeId });
        bc.close();
      } catch {}
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error('Failed to save explanation to notes:', err);
      showToast(err.message || 'Failed to save');
    } finally {
      setIsSavingExplain(false);
    }
  };

  // Save Direct Note from Empty State
  const handleSaveDirectNote = async () => {
    const trimmed = directNoteText.trim();
    if (!trimmed || isSavingDirectNote) return;

    try {
      setIsSavingDirectNote(true);
      await api.notes.saveTextNote(nodeId, trimmed);
      setDirectNoteText('');
      await loadScopeAndPacks();
      window.dispatchEvent(new CustomEvent('smaran:notes-updated', { detail: { nodeId } }));
      try {
        const bc = new BroadcastChannel('smaran_notes_bus');
        bc.postMessage({ type: 'note_created', nodeId });
        bc.close();
      } catch {}
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error('Save direct note failed:', err);
      showToast(err.message || 'Failed to save note');
    } finally {
      setIsSavingDirectNote(false);
    }
  };

  // Poll OCR note until not in 'reading'
  const pollOcrNote = (noteId: string) => {
    if (ocrPollIntervalRef.current) {
      clearInterval(ocrPollIntervalRef.current);
    }

    let pollCount = 0;
    ocrPollIntervalRef.current = setInterval(async () => {
      pollCount++;
      try {
        const res = await api.notes.getNote(noteId);
        if (res?.note) {
          setActiveFileNote(res.note);
          setScopeNotes((prev) => prev.map((n) => (n.id === res.note.id ? { ...n, ...res.note } : n)));
          setUnreadFiles((prev) => prev.map((f) => (f.id === res.note.id ? { ...f, ...res.note } : f)));
          const status = res.note.ocr_status;
          if (status !== 'reading') {
            clearInterval(ocrPollIntervalRef.current);
            ocrPollIntervalRef.current = null;
            setOcrStatus(status);
            await loadScopeAndPacks();
            if (onActivityHappened) {
              onActivityHappened();
            }
          }
        }
      } catch (err) {
        console.error('OCR polling error:', err);
      }

      if (pollCount > 60) {
        if (ocrPollIntervalRef.current) {
          clearInterval(ocrPollIntervalRef.current);
          ocrPollIntervalRef.current = null;
        }
      }
    }, 1500);
  };

  // Upload file from Empty State or Header
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    e.target.value = '';

    const maxScanned = aiUsage?.ocr_max_pages_per_file ?? 6;
    if (files.length > maxScanned) {
      showToast(AI_COPY.formatScannedFilePagesLimit(files.length, maxScanned));
      return;
    }

    const file = files[0];
    const maxFileMb = aiUsage?.ocr_max_file_size_mb ?? 5;
    if (file.size > maxFileMb * 1024 * 1024) {
      showToast(`File exceeds ${maxFileMb} MB limit`);
      return;
    }

    // Set estimate before OCR starts
    const estPages = files.length;
    const estCalls = Math.max(1, Math.ceil(estPages / maxScanned));
    setOcrEstimate({ pages: estPages, calls: estCalls });

    // Upload progress state matching frame 91:42286
    setUploadProgress({ fileName: file.name, percent: 64 });
    try {
      const uploadRes = await api.notes.uploadNote(nodeId, file);
      setUploadProgress({ fileName: file.name, percent: 100 });

      const newNote = uploadRes.note;
      setActiveFileNote(newNote);
      setOcrStatus('reading');
      setTimeout(() => {
        setUploadProgress(null);
      }, 500);

      // Start polling
      pollOcrNote(newNote.id);
      await fetchAiUsage();
    } catch (err: any) {
      setUploadProgress(null);
      setOcrEstimate(null);
      console.error('Upload note file failed:', err);
      if (err.status === 429) {
        setIsLimitReached(true);
      }
      showToast(err.message || 'Failed to upload note');
      await fetchAiUsage();
    }
  };

  // Retry or start OCR reading for a file note
  const handleRetryOcr = async (noteId?: string) => {
    const targetId = noteId || activeFileNote?.id;
    if (!targetId) return;

    try {
      setOcrStatus('reading');
      const res = await api.notes.readNote(targetId);
      if (res?.note) {
        setActiveFileNote(res.note);
        setOcrStatus(res.note.ocr_status);
        await loadScopeAndPacks();
        if (onActivityHappened) {
          onActivityHappened();
        }
      }
    } catch (err: any) {
      console.error('Retry OCR error:', err);
      const code = err.data?.error || err.code || 'AI_ERROR';
      setActiveFileNote((prev: any) => ({
        ...(prev || {}),
        ocr_status: 'failed',
        ocr_error_code: code,
      }));
      setOcrStatus('failed');
      if (err.status === 429 && code === 'OCR_DAILY_LIMIT') {
        setIsLimitReached(true);
      }
      showToast(err.data?.message || err.message || 'Failed to read note');
    }
  };

  // Save recognized note text edit (PUT /api/notes/:id/text)
  const handleSaveNoteTextEdit = async () => {
    if (!editingNoteId || isSavingEdit) return;

    try {
      setIsSavingEdit(true);
      await api.notes.updateNoteText(editingNoteId, editingNoteBody);
      setEditingNoteId(null);
      setEditingNoteBody('');
      showToast('Note updated.');
      await loadScopeAndPacks();
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error('Failed to update note text:', err);
      showToast(err.message || 'Failed to update note');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Format Date for notes
  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    } catch {
      return dateStr;
    }
  };

  // Format Day Header ("Today", "Yesterday", "16 Oct") (Item 4)
  const getDayHeader = (dateStr?: string): { dayLabel: string; dateKey: string } => {
    if (!dateStr) return { dayLabel: 'Earlier', dateKey: '1970-01-01' };
    const d = new Date(dateStr);
    const now = new Date();

    const isToday =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (isToday) {
      return {
        dayLabel: 'Today',
        dateKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      };
    }

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
      d.getFullYear() === yesterday.getFullYear() &&
      d.getMonth() === yesterday.getMonth() &&
      d.getDate() === yesterday.getDate();
    if (isYesterday) {
      return {
        dayLabel: 'Yesterday',
        dateKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      };
    }

    const day = d.getDate();
    const month = d.toLocaleDateString('en-GB', { month: 'short' });
    return {
      dayLabel: `${day} ${month}`,
      dateKey: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    };
  };

  const formatDateTime = (dateStr?: string) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      const day = d.getDate();
      const month = d.toLocaleDateString('en-GB', { month: 'short' });
      const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
      return `${day} ${month}, ${time}`;
    } catch {
      return dateStr;
    }
  };

  // Merged Scope Notes (readable notes + unread file notes) (Item 4)
  const allScopeNotes = React.useMemo(() => {
    const map = new Map<string, any>();
    for (const n of scopeNotes) {
      map.set(n.id, n);
    }
    for (const f of unreadFiles) {
      if (!map.has(f.id)) {
        map.set(f.id, f);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [scopeNotes, unreadFiles]);

  // Group notes under headers "Today", "Yesterday", and then dates (Item 4)
  const groupedNotesByDay = React.useMemo(() => {
    interface DayGroup {
      dayLabel: string;
      dateKey: string;
      notes: any[];
    }
    const groups: DayGroup[] = [];
    const groupMap = new Map<string, DayGroup>();

    for (const note of allScopeNotes) {
      const { dayLabel, dateKey } = getDayHeader(note.created_at);
      let group = groupMap.get(dateKey);
      if (!group) {
        group = { dayLabel, dateKey, notes: [] };
        groupMap.set(dateKey, group);
        groups.push(group);
      }
      group.notes.push(note);
    }

    return groups;
  }, [allScopeNotes]);

  // Render note type icon (file, photo, typed) (Item 4)
  const renderNoteTypeIcon = (note: any) => {
    if (note.kind === 'text') {
      return <PenLine className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5] shrink-0" />;
    }
    const isImage =
      note.file_mime?.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif)$/i.test(note.file_original_name || '');
    if (isImage) {
      return <Image className="w-3.5 h-3.5 text-[#7B3F57] dark:text-[#FFB7C5] shrink-0" />;
    }
    return <FileText className="w-3.5 h-3.5 text-[#B3261E] dark:text-[#F87171] shrink-0" />;
  };

  // Get Note Title (file name or first 40 chars of typed text) (Item 4)
  const getNoteTitle = (note: any) => {
    if (note.kind === 'file') {
      return note.file_original_name || note.title || 'Uploaded file';
    }
    const body = (note.body || '').trim();
    if (body) {
      return body.length > 40 ? body.slice(0, 40) + '...' : body;
    }
    return note.title || 'Typed note';
  };

  const latestNoteDate = scopeNotes[0]?.created_at ? formatDate(scopeNotes[0].created_at) : '';
  const savedPacksList = Object.values(packsMap);
  const hasSavedPacks = savedPacksList.some((p) => p && p.status);

  // Active Set (newest set first by default) (Item 2)
  const activeSet = React.useMemo(() => {
    if (activeRunId) {
      const found = sets.find((s) => s.run_id === activeRunId);
      if (found) return found;
    }
    return sets.length > 0 ? sets[0] : null;
  }, [sets, activeRunId]);

  // "Notes changed since this was made" appears ONLY on the newest set (Item 3)
  const hasScopeChanged = !!(activeSet && activeSet.is_newest && activeSet.changed_since_generated);

  return (
    <div
      id="study-workspace-pipeline"
      data-testid="study-workspace-pipeline"
      className="max-w-[1440px] mx-auto w-full flex flex-col gap-4 text-[#241B1D] dark:text-[#F3EDEE] relative"
    >
      <input
        type="file"
        id="input-upload-file"
        data-testid="input-upload-file"
        ref={fileInputRef}
        onChange={handleFileUpload}
        accept=".pdf,.png,.jpg,.jpeg,.webp"
        multiple
        className="hidden"
      />

      {/* 1. Study Tabs & Breadcrumb Header (91:42256 / 91:42459) */}
      <div className="flex items-center justify-between py-1 border-b border-[#E8DDE0] dark:border-[#3E2730]">
        <div className="flex items-center gap-2 text-[13px] font-normal text-[#6B5A5C] dark:text-[#B09FA3]">
          {onBackToSubjects ? (
            <button
              type="button"
              id="tab-study-subjects-nav"
              onClick={onBackToSubjects}
              className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
            >
              Subjects
            </button>
          ) : (
            <span className="min-h-[44px] inline-flex items-center px-1.5">Subjects</span>
          )}
          <span>·</span>
          <span className="min-h-[44px] inline-flex items-center px-1.5 opacity-60 cursor-not-allowed">Daily planner</span>
          <span>·</span>
          <span className="min-h-[44px] inline-flex items-center px-1.5 font-semibold text-[#7B3F57] dark:text-[#FFB7C5] cursor-default">
            Notes & study pack
          </span>
          <span>·</span>
          {onNavigateToChat ? (
            <button
              type="button"
              id="tab-study-chat-from-notes"
              data-testid="tab-study-chat-from-notes"
              onClick={onNavigateToChat}
              className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
            >
              AI chat
            </button>
          ) : (
            <span className="min-h-[44px] inline-flex items-center px-1.5 opacity-60 cursor-not-allowed">AI chat</span>
          )}
        </div>
        <span className="text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
          Notes selected
        </span>
      </div>

      {/* 2. Topic Context Bar (91:42259 / 91:42462) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-bold text-[#7B3F57] dark:text-[#D48B9D]">
            {hierarchyBreadcrumb} › {nodeName}
          </span>
          <h1
            id="heading-notes-study-pack"
            className="font-display font-bold text-2xl sm:text-[24px] text-[#241B1D] dark:text-white"
          >
            Notes and study pack
          </h1>
        </div>
      </div>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          id="banner-study-pack-toast"
          data-testid="toast-notification"
          role="status"
          className="fixed bottom-6 right-6 z-50 bg-[#241B1D] text-white px-4 py-2.5 rounded-[10px] shadow-lg text-xs font-medium flex items-center gap-2 animate-fadeIn"
        >
          <Check className="w-4 h-4 text-[#4ADE80]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* 3. Main Two-Column Workspace (Saved raw note + Process panel) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ========================================================= */}
        {/* LEFT COLUMN: Saved Raw Note (91:42469) - width ~430px */}
        {/* ========================================================= */}
        <section
          id="panel-saved-raw-note"
          data-testid="panel-saved-raw-note"
          className="lg:col-span-5 bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] p-4 shadow-[0px_10px_28px_0px_rgba(123,63,87,0.08)] flex flex-col gap-3 min-h-[560px]"
        >
          {/* Note Header: Date, Source, and Status Badge */}
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#E8DDE0] dark:border-[#3E2730]">
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="text-[12px] font-bold text-[#241B1D] dark:text-white">
                {latestNoteDate || 'No saved note'}
              </span>
              <span className="text-[10px] text-[#6B5A5C] dark:text-[#B09FA3] truncate">
                {nodeName}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                id="badge-saved-raw-text"
                className="px-2 py-0.5 rounded-full bg-[#D5F3D8] dark:bg-[#1B3522] border border-[#B6E6BC] dark:border-[#2C5237] text-[10px] font-bold text-[#2F6B3B] dark:text-[#4ADE80]"
              >
                Saved raw text
              </span>
            </div>
          </div>

          {/* L6: Today Panel */}
          <TodayAiUsagePanel usage={aiUsage} className="shrink-0" />

          {/* ONE Place to Add Notes: One Upload button (PDF or photo) + One Write box */}
          <div
            id="section-add-notes"
            data-testid="section-add-notes"
            className="p-3 rounded-[12px] bg-[#FAF7F8] dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-2 shrink-0"
          >
            {/* L5: Dynamic Upload Hint */}
            <p
              id="hint-upload-rules"
              data-testid="hint-upload-rules"
              className="text-[10px] text-[#7A6B6F] dark:text-[#A8989C] leading-snug"
            >
              Scanned PDF or photos: up to {aiUsage?.ocr_max_pages_per_file ?? 6} pages per upload. Typed PDF: up to {aiUsage?.ocr_max_pages_typed ?? 60} pages. Max {aiUsage?.ocr_max_file_size_mb ?? 5} MB.
            </p>

            {/* C9: Pre-OCR Estimate */}
            {(ocrEstimate || activeFileNote?.ocr_status === 'reading') && (
              <div
                id="text-ocr-estimate"
                data-testid="text-ocr-estimate"
                className="p-1.5 rounded-[6px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[10px] font-medium text-[#7B3F57] dark:text-[#FFB7C5]"
              >
                {(() => {
                  const estPages = ocrEstimate?.pages || activeFileNote?.pages_total || 1;
                  const estCalls = ocrEstimate?.calls || Math.max(1, Math.ceil((activeFileNote?.pages_total || 1) / (aiUsage?.ocr_max_pages_per_file || 6)));
                  return `Reading ${estPages} ${pluralize(estPages, 'page', 'pages')} uses about ${estCalls} ${pluralize(estCalls, 'call', 'calls')}.`;
                })()}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                Add notes
              </span>
              <div className="flex flex-col items-end gap-1">
                <button
                  type="button"
                  id="btn-upload-file"
                  data-testid="btn-upload-file"
                  disabled={uploadProgress !== null || isZeroCalls || pagesRemaining === 0}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#7B3F57] hover:bg-[#683348] text-white text-[12px] font-bold transition-colors cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload</span>
                </button>
                {isZeroCalls ? (
                  <span id="text-ai-disabled-reason-upload" className="text-[10px] text-red-600 dark:text-red-400 font-medium text-right max-w-[180px]">
                    Today's AI calls are finished. Resets at {resetsAtTime}.
                  </span>
                ) : pagesRemaining === 0 ? (
                  <span id="text-ai-disabled-reason-upload" className="text-[10px] text-red-600 dark:text-red-400 font-medium text-right max-w-[180px]">
                    Today's reading pages are finished. Resets at {resetsAtTime}.
                  </span>
                ) : (
                  <span id="text-ocr-pages-left" className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C]">
                    Reading pages left today: {pagesRemaining} of {pagesLimit}
                  </span>
                )}
              </div>
            </div>

            {/* Upload progress if uploading */}
            {uploadProgress && (
              <div className="flex flex-col gap-1 p-2 rounded-[8px] bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730]">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="truncate max-w-[200px] text-[#241B1D] dark:text-white font-medium">{uploadProgress.fileName}</span>
                  <span className="text-[#7B3F57] dark:text-[#FFB7C5] font-bold">{uploadProgress.percent}%</span>
                </div>
                <div className="w-full bg-[#E8DDE0] dark:bg-[#3E2730] rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-[#7B3F57] dark:bg-[#FFB7C5] h-full transition-all duration-300 rounded-full"
                    style={{ width: `${uploadProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <textarea
                id="input-write-note"
                data-testid="input-write-note"
                rows={2}
                value={directNoteText}
                onChange={(e) => setDirectNoteText(e.target.value)}
                placeholder="Write a note (or paste text)..."
                className="w-full p-2 rounded-[8px] border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#1E1418] text-xs text-[#241B1D] dark:text-white placeholder-[#8C7A7E] resize-none focus:outline-none focus:ring-1 focus:ring-[#7B3F57]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  id="btn-save-write-note"
                  data-testid="btn-save-write-note"
                  disabled={isSavingDirectNote || directNoteText.trim().length === 0}
                  onClick={handleSaveDirectNote}
                  className="min-h-[44px] px-4 py-2 rounded-[6px] bg-[#7B3F57] text-white text-xs font-bold hover:bg-[#683348] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm inline-flex items-center justify-center"
                >
                  {isSavingDirectNote ? 'Saving...' : 'Save note'}
                </button>
              </div>
            </div>
                    {/* Notes Area: grouped by Today / Yesterday / Date headers (Item 4 & 5) */}
          <div
            id="container-raw-note-lines"
            data-testid="container-raw-note-lines"
            className="flex-1 flex flex-col gap-3 overflow-y-auto max-h-[380px] pr-1 py-1 font-sans text-[11px] leading-[1.65em] text-[#241B1D] dark:text-[#E8DDE0]"
          >
            {isLoadingScope ? (
              <div className="py-12 text-center text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                Loading notes...
              </div>
            ) : allScopeNotes.length === 0 ? (
              <div
                id="empty-scope-note-message"
                className="py-12 text-center text-xs text-[#6B5A5C] dark:text-[#B09FA3] italic"
              >
                No notes in this scope yet.
              </div>
            ) : (
              groupedNotesByDay.map((group) => (
                <div key={group.dateKey} className="flex flex-col gap-2">
                  {/* Day Header (Today, Yesterday, 16 Oct) */}
                  <div className="flex items-center gap-2 pt-1 pb-1 border-b border-[#E8DDE0] dark:border-[#38232B]">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#7B3F57] dark:text-[#FFB7C5]">
                      {group.dayLabel}
                    </span>
                    <span className="text-[10px] text-[#8C7A7E]">
                      ({group.notes.length} {group.notes.length === 1 ? 'note' : 'notes'})
                    </span>
                  </div>

                  {/* Note cards for this day */}
                  <div className="flex flex-col gap-2">
                    {group.notes.map((note) => {
                      const isEditingThisNote = editingNoteId === note.id;
                      const isTextExpanded = !!expandedNoteTextIds[note.id];
                      const isReady = note.ocr_status === 'read' || note.kind === 'text' || note.ocr_status === 'partial';
                      const isReading = note.ocr_status === 'reading';
                      const isFailed = note.ocr_status === 'failed';
                      const isSubtopicNote = note.node_id && note.node_id !== nodeId;
                      const isSelected = selectedNoteIds.has(note.id);
                      const noteTitle = getNoteTitle(note);
                      const noteTime = formatDateTime(note.created_at);

                      return (
                        <div
                          key={note.id}
                          id={`note-card-${note.id}`}
                          data-testid="note-card-scope"
                          data-note-id={note.id}
                          className={`p-3 rounded-[12px] border transition-all flex flex-col gap-2 ${
                            isSelected
                              ? 'bg-white dark:bg-[#25181D] border-[#7B3F57]/50 dark:border-[#D48B9D]/50 shadow-sm'
                              : 'bg-[#FAF7F8] dark:bg-[#1E1418] border-[#E8DDE0] dark:border-[#3E2730] opacity-80'
                          }`}
                        >
                          {/* Top row: Checkbox, Type icon, Title, Subtopic tag */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <label
                                htmlFor={`checkbox-note-${note.id}`}
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <input
                                  type="checkbox"
                                  id={`checkbox-note-${note.id}`}
                                  data-testid={`checkbox-note-${note.id}`}
                                  disabled={!isReady}
                                  checked={isSelected}
                                  onChange={() => handleToggleNoteSelect(note.id)}
                                  className="w-4 h-4 rounded text-[#7B3F57] focus:ring-[#7B3F57] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                                />
                              </label>
                              {renderNoteTypeIcon(note)}
                              <div className="flex flex-col min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-semibold text-[#241B1D] dark:text-white truncate max-w-[200px]" title={noteTitle}>
                                    {noteTitle}
                                  </span>
                                  {isChapterScope && (
                                    isSubtopicNote ? (
                                      <button
                                        type="button"
                                        id={`tag-subtopic-note-${note.id}`}
                                        data-testid={`tag-subtopic-note-${note.id}`}
                                        onClick={() => handleOpenSubtopic(note.node_id)}
                                        className="min-h-[44px] inline-flex items-center px-2 py-1 rounded-[4px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline cursor-pointer"
                                        title="Open subtopic"
                                      >
                                        {note.label}
                                      </button>
                                    ) : (
                                      <span
                                        id={`tag-chapter-note-${note.id}`}
                                        data-testid={`tag-chapter-note-${note.id}`}
                                        className="min-h-[44px] inline-flex items-center px-2 py-1 rounded-[4px] bg-[#F4E9EA] dark:bg-[#2A1E22] border border-[#E8DDE0] dark:border-[#3E2730] text-[10px] font-bold text-[#6B5A5C] dark:text-[#B09FA3]"
                                        title="Chapter-level note"
                                      >
                                        Chapter
                                      </span>
                                    )
                                  )}
                                </div>
                                <span className="text-[10px] text-[#8C7A7E]">{noteTime}</span>
                              </div>
                            </div>

                            {/* Reading Status Badge */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              {note.kind === 'file' ? (
                                isReading ? (
                                  <span id={`note-status-${note.id}`} className="px-1.5 py-0.5 rounded-[4px] bg-[#FFF0F4] dark:bg-[#321B24] text-[9px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] inline-flex items-center gap-1">
                                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                    <span>{note.waiting_reason ? 'Waiting for a free AI slot' : `Reading page ${Math.min(note.pages_total || 1, (note.pages_done || 0) + 1)} of ${note.pages_total || 1}`}</span>
                                  </span>
                                ) : isFailed ? (
                                  <span id={`note-status-${note.id}`} className="px-1.5 py-0.5 rounded-[4px] bg-[#FEE2E2] dark:bg-[#4C1D24] text-[9px] font-bold text-[#B3261E] dark:text-[#FCA5A5]">
                                    Couldn't read
                                  </span>
                                ) : note.ocr_status === 'partial' ? (
                                  <span id={`note-status-${note.id}`} className="px-1.5 py-0.5 rounded-[4px] bg-[#FEF3C7] dark:bg-[#3A2E1A] text-[9px] font-bold text-[#D97706] dark:text-[#FCD34D]">
                                    Partly read
                                  </span>
                                ) : (
                                  <span id={`note-status-${note.id}`} className="px-1.5 py-0.5 rounded-[4px] bg-[#EBF7EE] dark:bg-[#1B2F21] text-[9px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
                                    Read {note.pages_total || note.pages_done || 1} pages
                                  </span>
                                )
                              ) : (
                                <span id={`note-status-${note.id}`} className="px-1.5 py-0.5 rounded-[4px] bg-[#EBF7EE] dark:bg-[#1B2F21] text-[9px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
                                  Read
                                </span>
                              )}

                              {/* Retry button if failed or partial */}
                              {note.kind === 'file' && (isFailed || note.ocr_status === 'partial') && (
                                <button
                                  type="button"
                                  id={`btn-retry-note-${note.id}`}
                                  data-testid={`btn-retry-note-${note.id}`}
                                  onClick={() => handleRetryOcr(note.id)}
                                  className="min-h-[44px] inline-flex items-center px-2 py-1 rounded-[4px] bg-[#FDE8E6] text-[#B3261E] text-[10px] font-bold hover:underline cursor-pointer"
                                >
                                  Retry
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Live Honest Status Line (Step 5) */}
                          {note.kind === 'file' && (
                            <div className="pl-6 text-[10px]">
                              {isReading && (
                                <span className="text-[#7B3F57] dark:text-[#FFB7C5] font-medium">
                                  {note.waiting_reason ? 'Waiting for a free AI slot' : `Reading page ${Math.min(note.pages_total || 1, (note.pages_done || 0) + 1)} of ${note.pages_total || 1}`}
                                </span>
                              )}
                              {note.ocr_status === 'read' && (
                                <span className="text-[#16A34A] dark:text-[#4ADE80]">
                                  Read {note.pages_total || note.pages_done || 1} pages
                                </span>
                              )}
                              {note.ocr_status === 'partial' && (
                                <span className="text-[#D97706] dark:text-[#FCD34D]">
                                  Read {note.pages_done || 0} of {note.pages_total || 1} pages. The rest could not be read. Retry continues from page {(note.pages_done || 0) + 1}.
                                </span>
                              )}
                              {isFailed && (
                                <span className="text-[#B3261E] dark:text-[#FCA5A5]">
                                  {note.ocr_error_code === 'UNREADABLE'
                                    ? 'This file could not be read. Try a clearer photo or PDF.'
                                    : (note.ocr_error_message && (note.ocr_error_message.includes('reading limit') || note.ocr_error_message.includes('pages left') || note.ocr_error_message.includes('page limit')))
                                    ? note.ocr_error_message
                                    : note.ocr_error_code === 'AI_RATE_LIMIT'
                                    ? 'The AI is busy right now. Your pages so far are saved. Retry in a few minutes.'
                                    : note.ocr_error_code === 'AI_ERROR'
                                    ? 'Something went wrong while reading. Your pages so far are saved. Retry.'
                                    : note.ocr_error_code === 'SAVE_ERROR'
                                    ? 'Something went wrong saving the read text. Retry.'
                                    : note.ocr_error_code === 'TOO_LARGE'
                                    ? (note.ocr_error_message || 'This file is over the size or page limit.')
                                    : (note.ocr_error_message || 'Something went wrong while reading. Your pages so far are saved. Retry.')}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Actions Bar: View text, Edit, Delete */}
                          <div className="flex items-center justify-between pt-1 border-t border-[#F2EAEC] dark:border-[#38232B] text-xs">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                id={`btn-view-note-text-${note.id}`}
                                data-testid={`btn-view-note-text-${note.id}`}
                                onClick={() => handleToggleViewText(note.id)}
                                className="min-h-[44px] inline-flex items-center gap-1.5 px-2 py-1 font-semibold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline cursor-pointer"
                              >
                                {isTextExpanded ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                <span>{isTextExpanded ? 'Hide text' : 'View text'}</span>
                              </button>
                              {note.body && !isEditingThisNote && (
                                <button
                                  type="button"
                                  id={`btn-edit-note-${note.id}`}
                                  data-testid={`btn-edit-note-${note.id}`}
                                  onClick={() => {
                                    setEditingNoteId(note.id);
                                    setEditingNoteBody(note.body || '');
                                  }}
                                  className="min-h-[44px] inline-flex items-center gap-1.5 px-2 py-1 font-semibold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline cursor-pointer"
                                >
                                  <Edit2 className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                              )}
                            </div>

                            <button
                              type="button"
                              id={`btn-delete-note-${note.id}`}
                              data-testid={`btn-delete-note-${note.id}`}
                              onClick={() => setNoteToDelete(note)}
                              className="min-h-[44px] inline-flex items-center gap-1.5 px-2 py-1 text-[#8C7A7E] hover:text-[#B3261E] dark:hover:text-[#F87171] cursor-pointer"
                              title="Delete note"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>

                          {/* Inline Editing Area */}
                          {isEditingThisNote && (
                            <div className="flex flex-col gap-2 pt-1 border-t border-[#F2EAEC] dark:border-[#38232B]">
                              <textarea
                                id={`textarea-edit-note-${note.id}`}
                                data-testid={`textarea-edit-note-${note.id}`}
                                rows={4}
                                value={editingNoteBody}
                                onChange={(e) => setEditingNoteBody(e.target.value)}
                                className="w-full p-2 rounded-[8px] border border-[#7B3F57] dark:border-[#D48B9D] bg-white dark:bg-[#1E1418] text-xs font-mono text-[#241B1D] dark:text-white resize-y focus:outline-none"
                                placeholder="Edit note text..."
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  id={`btn-cancel-note-edit-${note.id}`}
                                  data-testid={`btn-cancel-note-edit-${note.id}`}
                                  onClick={() => {
                                    setEditingNoteId(null);
                                    setEditingNoteBody('');
                                  }}
                                  className="min-h-[44px] inline-flex items-center px-3 py-1.5 rounded-[6px] text-xs text-[#8C7A7E] hover:underline cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  id={`btn-save-note-edit-${note.id}`}
                                  data-testid={`btn-save-note-edit-${note.id}`}
                                  disabled={isSavingEdit || !editingNoteBody.trim()}
                                  onClick={handleSaveNoteTextEdit}
                                  className="min-h-[44px] inline-flex items-center px-3.5 py-1.5 rounded-[6px] bg-[#7B3F57] text-white text-xs font-bold hover:bg-[#683348] disabled:opacity-50 cursor-pointer shadow-sm"
                                >
                                  {isSavingEdit ? 'Saving...' : 'Save changes'}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* View Text Expanded Area */}
                          {isTextExpanded && !isEditingThisNote && (
                            <div
                              id={`container-note-text-${note.id}`}
                              className="mt-1 p-2 rounded-[8px] bg-[#FAF7F8] dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] text-xs font-sans text-[#241B1D] dark:text-[#E8DDE0] whitespace-pre-wrap max-h-[180px] overflow-y-auto leading-relaxed"
                            >
                              {note.body ? (
                                note.body
                              ) : (
                                <span className="text-[#8C7A7E] italic">No readable text in this note yet.</span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Sets List (Item 2 & 3): below the notes, list of sets newest first */}
          <div
            id="section-study-pack-sets"
            data-testid="section-study-pack-sets"
            className="pt-3 border-t border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-2 shrink-0"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                Study pack sets ({sets.length}/20)
              </span>
              {sets.length >= 20 && (
                <span className="text-[10px] text-[#B3261E] dark:text-[#F87171] font-semibold">
                  Cap reached (max 20)
                </span>
              )}
            </div>

            {sets.length === 0 ? (
              <div className="text-[11px] text-[#8C7A7E] italic py-1">
                No study pack sets yet.
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 max-h-[220px] overflow-y-auto pr-1">
                {sets.map((set) => {
                  const isSelected = activeSet?.run_id === set.run_id;
                  const isShowingNotes = showSetNotesRunId === set.run_id;
                  const noteCount = set.notes_count || set.scope_notes?.length || 0;

                  return (
                    <div
                      key={set.run_id}
                      id={`set-row-${set.run_id}`}
                      data-testid={`set-row-${set.run_id}`}
                      onClick={() => handleSelectSet(set)}
                      className={`p-2.5 rounded-[10px] border transition-all cursor-pointer flex flex-col gap-1.5 ${
                        isSelected
                          ? 'bg-[#FFF0F4] dark:bg-[#321B24] border-[#7B3F57] dark:border-[#FFB7C5] shadow-sm'
                          : 'bg-[#FAF7F8] dark:bg-[#25181D] border-[#E8DDE0] dark:border-[#3E2730] hover:border-[#7B3F57]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-bold text-[#241B1D] dark:text-white truncate">
                            {formatDateTime(set.created_at)}
                          </span>
                          {!set.is_newest && (
                            <span
                              id={`badge-older-set-${set.run_id}`}
                              data-testid={`badge-older-set-${set.run_id}`}
                              className="px-1.5 py-0.2 rounded-[4px] bg-[#E8DDE0] dark:bg-[#3E2730] text-[9px] font-bold text-[#6B5A5C] dark:text-[#B09FA3]"
                            >
                              Older
                            </span>
                          )}
                          {set.is_newest && (
                            <span
                              id={`badge-newest-set-${set.run_id}`}
                              className="px-1.5 py-0.2 rounded-[4px] bg-[#D5F3D8] dark:bg-[#1B3522] text-[9px] font-bold text-[#2F6B3B] dark:text-[#4ADE80]"
                            >
                              Newest
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            id={`status-set-${set.run_id}`}
                            className="text-[10px] font-semibold text-[#16A34A] dark:text-[#4ADE80]"
                          >
                            {set.status === 'complete' ? '6/6 done' : 'partial'}
                          </span>
                          <button
                            type="button"
                            id={`btn-delete-set-${set.run_id}`}
                            data-testid={`btn-delete-set-${set.run_id}`}
                            title="Delete study pack set"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSetToDelete(set);
                            }}
                            className="min-h-[44px] min-w-[44px] p-2 inline-flex items-center justify-center rounded text-[#8C7A7E] hover:text-[#B3261E] dark:hover:text-[#F87171] hover:bg-[#F2EAED] dark:hover:bg-[#38232B] transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px] text-[#6B5A5C] dark:text-[#B09FA3]">
                        <button
                          type="button"
                          id={`btn-set-notes-${set.run_id}`}
                          data-testid={`btn-set-notes-${set.run_id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowSetNotesRunId(isShowingNotes ? null : set.run_id);
                          }}
                          className="min-h-[44px] inline-flex items-center underline hover:text-[#7B3F57] dark:hover:text-[#FFB7C5] font-medium cursor-pointer"
                        >
                          Made from {noteCount} {noteCount === 1 ? 'note' : 'notes'}
                        </button>
                        {isSelected && (
                          <span className="font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                            Active set
                          </span>
                        )}
                      </div>

                      {/* Expanded list of notes used in this set */}
                      {isShowingNotes && (
                        <div
                          id={`container-set-notes-${set.run_id}`}
                          className="mt-1 p-2 rounded-[8px] bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-1 text-[10px]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="font-bold text-[#7B3F57] dark:text-[#FFB7C5] pb-1 border-b border-[#F2EAEC] dark:border-[#38232B]">
                            Notes in this set:
                          </span>
                          {set.scope_notes && set.scope_notes.length > 0 ? (
                            set.scope_notes.map((sn, snIdx) => {
                              const matchedNote = allScopeNotes.find((n) => n.id === sn.note_id);
                              return (
                                <div key={snIdx} className="flex items-center justify-between py-0.5">
                                  <span className="truncate max-w-[220px] font-medium text-[#241B1D] dark:text-white">
                                    {matchedNote ? getNoteTitle(matchedNote) : `Note ${sn.note_id.slice(0, 8)}...`}
                                  </span>
                                  <span className="text-[#8C7A7E] shrink-0">v{sn.version}</span>
                                </div>
                              );
                            })
                          ) : (
                            <span className="text-[#8C7A7E] italic">Snapshot not available</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>   </div>

          {/* Privacy Disclaimer (91:42284 / 91:42479) */}
          <div className="pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730] text-[10px] text-[#6B5A5C] dark:text-[#B09FA3] leading-[1.4em]">
            <span>Your notes are used only to build your own study material. </span>
            <span className="text-[#7B3F57] dark:text-[#FFB7C5] underline cursor-pointer">Learn more</span>
          </div>
        </section>

        {/* ========================================================= */}
        {/* RIGHT COLUMN: Process Panel (91:42270 / 91:42480) */}
        {/* ========================================================= */}
        <section
          id="panel-process-output"
          data-testid="panel-process-output"
          className="lg:col-span-7 bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] p-5 shadow-[0px_10px_28px_0px_rgba(123,63,87,0.08)] flex flex-col gap-4 min-h-[560px]"
        >
          {/* 6-Output Tabs Strip (91:42271 / 91:42481) */}
          <div
            id="strip-six-output-tabs"
            data-testid="strip-six-output-tabs"
            className="flex flex-wrap items-center justify-between gap-1.5 p-2 bg-[#F7F1F3] dark:bg-[#25181D] rounded-[10px] border border-[#E8DDE0] dark:border-[#3E2730]"
          >
            <div className="flex flex-wrap items-center gap-1 sm:gap-2">
              {STUDY_PACK_KINDS.map((k) => {
                const isActive = activeKind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    id={`tab-kind-${k}`}
                    data-testid={`tab-kind-${k}`}
                    onClick={() => setActiveKind(k)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-[8px] text-[11px] font-bold transition-all cursor-pointer inline-flex items-center justify-center ${
                      isActive
                        ? 'bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#241B1D] shadow-sm'
                        : 'text-[#6B5A5C] dark:text-[#B09FA3] hover:text-[#241B1D] dark:hover:text-white'
                    }`}
                  >
                    {KIND_LABELS[k]}
                  </button>
                );
              })}
            </div>
            <span className="text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hidden sm:inline">
              {KIND_LABELS[activeKind]} selected
            </span>
          </div>

          {/* Cap reached warning (Item 3) */}
          {sets.length >= 20 && (
            <div
              id="banner-set-cap-reached"
              data-testid="banner-set-cap-reached"
              className="p-3 rounded-[10px] bg-[#FFF1CB] dark:bg-[#3A2E1A] border border-[#F59E0B] text-[#8A5A12] dark:text-[#FCD34D] text-xs font-semibold"
            >
              You have reached the maximum limit of 20 study pack sets for this topic. Please delete an older set before creating a new one.
            </div>
          )}

          {/* Notes changed banner when packs already exist and scope changed (Item 3: only on newest set) */}
          {hasScopeChanged && !isRunActive && (
            <div
              id="banner-notes-changed"
              data-testid="banner-notes-changed"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-xs"
            >
              <div className="flex flex-col">
                <span className="font-semibold text-[#7B3F57] dark:text-[#FFB7C5]">
                  Notes changed since this was made
                </span>
                {selectedNoteIds.size === 0 ? (
                  <span className="text-[10px] text-[#B3261E] dark:text-[#F87171]">
                    Select at least 1 note to update study pack
                  </span>
                ) : sets.length >= 20 ? (
                  <span className="text-[10px] text-[#B3261E] dark:text-[#F87171]">
                    Maximum of 20 sets reached. Delete an older set first.
                  </span>
                ) : null}
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <UsageNote variant="call_cost" neededCalls={6} id="label-uses-left-update" />
                <button
                  type="button"
                  id="btn-update-study-pack"
                  data-testid="btn-update-study-pack"
                  disabled={selectedNoteIds.size === 0 || sets.length >= 20 || isRunActive || isZeroCalls}
                  onClick={handleStartRun}
                  className="min-h-[44px] px-4 py-2 rounded-[8px] bg-[#7B3F57] hover:bg-[#683348] text-white font-bold transition-colors cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap inline-flex items-center justify-center"
                >
                  Update study pack from {selectedNoteIds.size} selected {selectedNoteIds.size === 1 ? 'note' : 'notes'}
                </button>
              </div>
            </div>
          )}

          {/* CASE 1: 6-Pack Run in progress or displaying run rows */}
          {(isRunActive || showRunRows) && (() => {
            const doneCount = STUDY_PACK_KINDS.filter((k) => runRowStatus[k] === 'done').length;
            const isAllDone = doneCount === 6;
            const isAllFailed = doneCount === 0;

            let runTitle = 'Making study pack...';
            let runSubtitle = 'Generating all 6 study materials for this scope';
            if (!isRunActive) {
              if (isAllDone) {
                runTitle = 'Study pack ready';
                runSubtitle = 'All 6 study materials generated successfully';
              } else if (isAllFailed) {
                runTitle = "Couldn't make the study pack";
                runSubtitle = 'All 6 study materials failed to generate';
              } else {
                runTitle = `Made ${doneCount} of 6`;
                runSubtitle = `${doneCount} of 6 study materials generated`;
              }
            }

            return (
              <div
                id="container-study-pack-run"
                data-testid={isAllFailed ? "card-failed-run" : "container-study-pack-run"}
                className="p-6 rounded-[16px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-4 animate-fadeIn"
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#E8DDE0] dark:border-[#3E2730]">
                  <div className="flex flex-col gap-0.5">
                    <h2
                      id="title-study-pack-run"
                      data-testid="title-study-pack-run"
                      className="font-display font-bold text-lg text-[#241B1D] dark:text-white"
                    >
                      {runTitle}
                    </h2>
                    <span id="subtitle-study-pack-run" className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                      {runSubtitle}
                    </span>
                  </div>
                  {!isRunActive && (
                    <div className="flex items-center gap-2">
                      {(isAllFailed || aiError) && (
                        <button
                          type="button"
                          id="btn-retry-failed-run"
                          data-testid="btn-retry-failed-run"
                          disabled={retryCooldown > 0 || isZeroCalls}
                          onClick={handleRetryRun}
                          className="min-h-[44px] px-3.5 py-2 rounded-[8px] bg-[#7B3F57] text-white text-xs font-bold hover:bg-[#683348] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center"
                        >
                          {retryCooldown > 0 ? `Retry (${retryCooldown}s)` : 'Retry'}
                        </button>
                      )}
                      {!isAllFailed && (
                        <button
                          type="button"
                          id="btn-view-study-pack"
                          onClick={() => setShowRunRows(false)}
                          className="min-h-[44px] px-3.5 py-2 rounded-[8px] bg-[#7B3F57] text-white text-xs font-bold hover:bg-[#683348] cursor-pointer inline-flex items-center justify-center"
                        >
                          View results
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isLimitReached && (
                  <div id="banner-limit-reached" className="p-3 rounded-[10px] bg-[#FFF1CB] dark:bg-[#3A2E1A] border border-[#F59E0B] text-[#8A5A12] dark:text-[#FCD34D] text-xs font-semibold">
                    {AI_COPY.LIMIT_TITLE}: {AI_COPY.LIMIT_MESSAGE}
                  </div>
                )}
                {aiError && (
                  <div id="banner-ai-error" data-testid="text-failed-run-reason" className="p-3 rounded-[10px] bg-[#FDE8E6] dark:bg-[#3A1E20] border border-[#F87171] text-[#B3261E] dark:text-[#FCA5A5] text-xs font-semibold">
                    {aiError.message || `${aiError.title}: ${aiError.message}`}
                  </div>
                )}

                {/* 6 small rows */}
                <div className="flex flex-col gap-2">
                  {STUDY_PACK_KINDS.map((k) => {
                    const rowStatus = runRowStatus[k];
                    const packForKind = packsMap[k];
                    const isNoProcess = k === 'flowchart' && packForKind?.status === 'NO_PROCESS';
                    return (
                      <div
                        key={k}
                        id={`row-kind-${k}`}
                        data-testid={`row-kind-${k}`}
                        className="p-2.5 rounded-[10px] bg-[#FAF7F8] dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="font-semibold text-[#241B1D] dark:text-white">
                          {KIND_LABELS[k]}
                        </span>
                        <div className="flex items-center gap-2">
                          {rowStatus === 'waiting' && (
                            <span id={`status-kind-${k}`} className="text-[#8C7A7E] font-medium">
                              waiting
                            </span>
                          )}
                          {rowStatus === 'making' && (
                            <span id={`status-kind-${k}`} className="inline-flex items-center gap-1.5 text-[#7B3F57] dark:text-[#FFB7C5] font-semibold">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>making</span>
                            </span>
                          )}
                          {rowStatus === 'done' && (
                            <div className="flex items-center gap-1.5">
                              <span id={`status-kind-${k}`} className="inline-flex items-center gap-1 text-[#16A34A] dark:text-[#4ADE80] font-semibold">
                                <Check className="w-3.5 h-3.5" />
                                <span>done</span>
                              </span>
                              {isNoProcess && (
                                <span className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]">
                                  · No process found in these notes
                                </span>
                              )}
                            </div>
                          )}
                          {rowStatus === 'failed' && (
                            <div className="flex items-center gap-2">
                              <span
                                id={`error-message-kind-${k}`}
                                data-testid={`error-message-kind-${k}`}
                                className="text-[#B3261E] dark:text-[#F87171] font-medium text-[11px]"
                              >
                                {runRowErrors[k] || 'Something went wrong on our side.'}
                              </span>
                              <button
                                type="button"
                                id={`btn-retry-kind-${k}`}
                                data-testid={`btn-retry-kind-${k}`}
                                disabled={retryCooldown > 0 || isZeroCalls}
                                onClick={() => handleRetryRow(k)}
                                className="min-h-[44px] px-3 py-1.5 rounded-[4px] bg-[#FDE8E6] dark:bg-[#3A1E20] text-[#B3261E] dark:text-[#FCA5A5] font-bold hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center"
                              >
                                {retryCooldown > 0 ? `Retry (${retryCooldown}s)` : 'Retry'}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* CASE 2: No run active, and no notes in scope */}
          {!isRunActive && !showRunRows && scopeLines.length === 0 && (
            <div
              id="state-empty-scope"
              data-testid="state-empty-scope"
              className="p-8 rounded-[16px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col items-center justify-center gap-3 text-center min-h-[340px]"
            >
              <Inbox className="w-8 h-8 text-[#7B3F57] dark:text-[#FFB7C5]" />
              <h2 className="font-display font-bold text-xl text-[#241B1D] dark:text-white">
                Add notes to generate study pack
              </h2>
              <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3] max-w-sm">
                Use the Upload button or Write box on the left to add notes for this topic.
              </p>
            </div>
          )}

          {/* CASE 3: No run active, notes exist, but NO saved packs exist yet */}
          {!isRunActive && !showRunRows && allScopeNotes.length > 0 && sets.length === 0 && (
            <div
              id="state-offer-make-pack"
              data-testid="state-offer-make-pack"
              className="p-8 rounded-[16px] bg-white dark:bg-[#25181D] border border-dashed border-[#E8DDE0] dark:border-[#3E2730] flex flex-col items-center justify-center gap-4 text-center min-h-[320px]"
            >
              <Sparkles className="w-8 h-8 text-[#7B3F57] dark:text-[#FFB7C5]" />
              <div className="flex flex-col gap-1 max-w-md">
                <h3 className="font-display font-bold text-xl text-[#241B1D] dark:text-white">
                  Make study pack
                </h3>
                <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                  Generate all six study materials (Mind map, Flowchart, Formula sheet, Cheat sheet, Flashcards, Daily quiz) from your notes in one click.
                </p>
                {selectedNoteIds.size === 0 && (
                  <span className="text-xs text-[#B3261E] dark:text-[#F87171] font-medium pt-1">
                    Select at least 1 note to make a study pack
                  </span>
                )}
                {sets.length >= 20 && (
                  <span className="text-xs text-[#B3261E] dark:text-[#F87171] font-medium pt-1">
                    Maximum of 20 sets reached. Delete an older set before creating a new one.
                  </span>
                )}
              </div>
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <button
                  type="button"
                  id="btn-make-study-pack"
                  data-testid="btn-make-study-pack"
                  disabled={selectedNoteIds.size === 0 || sets.length >= 20 || isRunActive || isZeroCalls}
                  onClick={handleStartRun}
                  className="min-h-[44px] px-6 py-3 rounded-[10px] bg-[#7B3F57] hover:bg-[#683348] text-white text-xs font-bold transition-colors cursor-pointer shadow-sm inline-flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed justify-center"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Make study pack from {selectedNoteIds.size} selected {selectedNoteIds.size === 1 ? 'note' : 'notes'}</span>
                </button>
                <UsageNote variant="call_cost" neededCalls={6} id="label-uses-left" />
              </div>
            </div>
          )}

          {/* CASE 4: Saved packs exist - open directly */}
          {!isRunActive && !showRunRows && hasSavedPacks && (
            <>
              {/* Subcase 4A: Flowchart has NO_PROCESS */}
              {activeKind === 'flowchart' && activePack?.status === 'NO_PROCESS' && (
                <div
                  id="state-no-process"
                  data-testid="state-no-process"
                  className="p-7 rounded-[16px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col items-center justify-center gap-3 text-center min-h-[260px] animate-fadeIn"
                >
                  <Inbox className="w-7 h-7 text-[#7B3F57] dark:text-[#FFB7C5]" />
                  <h2 className="font-display font-bold text-lg text-[#241B1D] dark:text-white">
                    No process found in these notes
                  </h2>
                  <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3] max-w-md">
                    {AI_COPY.NO_PROCESS_MESSAGE}
                  </p>
                </div>
              )}

              {/* Subcase 4B: Selected kind was never made or failed -> show ONLY retry */}
              {!activePack && (
                <div
                  id="state-kind-not-made"
                  data-testid="state-kind-not-made"
                  className="p-7 rounded-[16px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col items-center justify-center gap-3 text-center min-h-[260px]"
                >
                  <AlertCircle className="w-7 h-7 text-[#B3261E] dark:text-[#FCA5A5]" />
                  <h2 className="font-display font-bold text-lg text-[#241B1D] dark:text-white">
                    {KIND_LABELS[activeKind]} was not generated or failed
                  </h2>
                  <button
                    type="button"
                    id={`btn-retry-kind-${activeKind}`}
                    data-testid={`btn-retry-kind-${activeKind}`}
                    onClick={() => handleRetryRow(activeKind)}
                    className="mt-1 min-h-[44px] px-4 py-2 rounded-[10px] bg-[#7B3F57] text-white text-xs font-bold hover:bg-[#683348] cursor-pointer inline-flex items-center justify-center"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Subcase 4C: Regular pack view */}
              {activePack && activePack.status !== 'NO_PROCESS' && (
                <div className="flex flex-col gap-4 flex-1">
                  {/* Top Bar: Review before saving OR Approved study pack */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[#E8DDE0] dark:border-[#3E2730]">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          id="text-pack-status-title"
                          className="text-[13px] font-bold text-[#241B1D] dark:text-white"
                        >
                          {activePack.status === 'approved' ? 'Approved study pack' : 'Review before saving'}
                        </span>
                        {activePack.changed_since_generated && (
                          <span
                            id="label-note-changed"
                            data-testid="label-note-changed"
                            className="text-[10px] text-[#B3261E] dark:text-[#F87171] font-medium"
                          >
                            note changed since this was generated
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]">
                        Covers {activePack.covers_lines} of {activePack.total_lines} lines of your note
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {activePack.status === 'approved' ? (
                        <span
                          id="badge-saved-date"
                          data-testid="badge-saved-date"
                          className="px-3 py-1.5 rounded-[10px] bg-[#D5F3D8] dark:bg-[#1B3522] border border-[#B6E6BC] dark:border-[#2C5237] text-[11px] font-bold text-[#2F6B3B] dark:text-[#4ADE80]"
                        >
                          Saved on {formatDate(activePack.approved_at || activePack.created_at)}
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            id="btn-approve-and-save"
                            data-testid="btn-approve-and-save"
                            disabled={isApproving}
                            onClick={handleApprove}
                            className="w-[150px] h-[44px] rounded-[10px] bg-[#7B3F57] text-white text-[12px] font-bold hover:bg-[#683348] transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{isApproving ? 'Saving...' : 'Approve and save'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Items Area Based on Kind */}
                  <div
                    id={`container-items-${activeKind}`}
                    data-testid={`container-items-${activeKind}`}
                    className={`flex flex-col gap-2.5 ${activeKind === 'mind_map' || activeKind === 'flowchart' || activeKind === 'cheat_sheet' || activeKind === 'formula_sheet' || activeKind === 'flashcards' ? 'overflow-visible' : 'overflow-y-auto max-h-[420px] pr-1'}`}
                  >
                    {/* 1. Mind Map View (Redesigned hierarchical two-sided tree) */}
                    {activeKind === 'mind_map' && (
                      <MindMapTreeView
                        treeData={activePack.items}
                        status={activePack.status}
                        partialMessage={(activePack as any).message}
                        scopeLines={scopeLines}
                        packId={activePack.id}
                        runId={activePack.run_id}
                        onRetry={() => handleRetryRow('mind_map')}
                        onRetryFailedParts={() => handleRetryFailedParts(activePack.id)}
                      />
                    )}

                {/* 2. Flowchart View */}
                {activeKind === 'flowchart' && (
                  <FlowchartView
                    data={activePack.items}
                    status={activePack.status}
                    partialMessage={(activePack as any).message}
                    scopeLines={scopeLines}
                    packId={activePack.id}
                    runId={activePack.run_id}
                    onRetry={() => handleRetryRow('flowchart')}
                    onRetryFailedParts={() => handleRetryFailedParts(activePack.id)}
                  />
                )}

                {/* 3. Formula Sheet View (Redesigned with Typeset KaTeX, Full Coverage, Zoom & Export) */}
                {activeKind === 'formula_sheet' && (
                  <FormulaSheetView
                    data={activePack.items}
                    status={activePack.status}
                    partialMessage={(activePack as any).message}
                    scopeLines={scopeLines}
                    packId={activePack.id}
                    runId={activePack.run_id}
                    onRetry={() => handleRetryRow('formula_sheet')}
                    onRetryFailedParts={() => handleRetryFailedParts(activePack.id)}
                  />
                )}

                {/* 4. Cheat Sheet View (Redesigned with Masonry, Zoom & Full Coverage) */}
                {activeKind === 'cheat_sheet' && (
                  <CheatSheetView
                    data={activePack.items}
                    status={activePack.status}
                    partialMessage={(activePack as any).message}
                    scopeLines={scopeLines}
                    packId={activePack.id}
                    runId={activePack.run_id}
                    onRetry={() => handleRetryRow('cheat_sheet')}
                    onRetryFailedParts={() => handleRetryFailedParts(activePack.id)}
                  />
                )}

                {/* 5. Flashcards View */}
                {activeKind === 'flashcards' && (
                  <FlashcardsView
                    data={activePack.items}
                    status={activePack.status}
                    partialMessage={(activePack as any).message}
                    scopeLines={scopeLines}
                    packId={activePack.id}
                    runId={activePack.run_id}
                    onRetry={() => handleRetryRow('flashcards')}
                    onRetryFailedParts={() => handleRetryFailedParts(activePack.id)}
                  />
                )}

                {/* 6. Daily Quiz View (91:43090, P5-Q Colourful Quiz) */}
                {activeKind === 'daily_quiz' && (
                  <QuizView
                    pack={activePack}
                    nodeId={nodeId}
                    scopeLinesCount={scopeLines.length}
                  />
                )}
              </div>

              {/* Bottom Actions: Report & AI Explanation */}
              <div className="flex items-center justify-between pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                <button
                  type="button"
                  id="btn-report-pack"
                  data-testid="btn-report-pack"
                  disabled={isReporting}
                  onClick={() => handleReport()}
                  className="min-h-[44px] inline-flex items-center text-[11px] font-bold text-[#B3261E] dark:text-[#F87171] hover:underline cursor-pointer disabled:opacity-50"
                >
                  Report issue with pack
                </button>

                <div className="flex items-center gap-2">
                  <UsageNote variant="call_cost" neededCalls={1} id="label-uses-left-regenerate" />
                  <button
                    type="button"
                    id="btn-regenerate-pack"
                    data-testid="btn-regenerate-pack"
                    disabled={isGenerating || scopeLines.length === 0 || isZeroCalls}
                    onClick={() => handleGenerate(activeKind)}
                    className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] border border-[#7B3F57] dark:border-[#D48B9D] text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] cursor-pointer disabled:opacity-50 inline-flex items-center justify-center"
                  >
                    Regenerate
                  </button>
                </div>
              </div>

              {/* AI Explanation Card (91:42828) */}
              <div
                id="card-ai-explanation"
                data-testid="card-ai-explanation"
                className="p-4 rounded-[12px] bg-[#FFF0F4] dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col gap-2.5 mt-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                    AI explanation, not from your notes
                  </span>
                  <div className="flex items-center gap-1.5">
                    {(['english', 'hindi', 'hinglish'] as const).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        id={`btn-lang-${lang}`}
                        data-testid={`btn-lang-${lang}`}
                        disabled={isZeroChat || isExplaining}
                        onClick={() => handleExplainLanguage(lang)}
                        className={`min-h-[44px] px-2.5 py-1.5 rounded-[4px] text-[10px] font-bold capitalize transition-colors inline-flex items-center justify-center ${
                          isZeroChat
                            ? 'opacity-50 cursor-not-allowed text-[#6B5A5C]'
                            : explainLanguage === lang
                            ? 'bg-[#7B3F57] text-white cursor-pointer'
                            : 'text-[#6B5A5C] dark:text-[#B09FA3] hover:underline cursor-pointer'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>

                {isZeroChat ? (
                  <UsageNote variant="chat_line" id="text-chat-disabled-banner" />
                ) : (
                  <UsageNote variant="chat_line" id="text-chat-line-explain" />
                )}

                <p
                  id="text-ai-explanation"
                  className="text-xs text-[#241B1D] dark:text-[#E8DDE0] leading-relaxed"
                >
                  {isExplaining ? 'Generating simple explanation...' : explanationText}
                </p>

                <div className="flex items-center justify-between pt-1 border-t border-[#F2EAEC] dark:border-[#38232B]">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-[#6B5A5C] dark:text-[#B09FA3]">Did you understand?</span>
                    <button
                      type="button"
                      id="btn-explain-understood"
                      onClick={() => setExplainUnderstood(true)}
                      className={`min-h-[44px] px-2.5 py-1 rounded-[4px] font-bold cursor-pointer inline-flex items-center justify-center ${
                        explainUnderstood === true
                          ? 'bg-[#D5F3D8] text-[#2F6B3B]'
                          : 'text-[#7B3F57] dark:text-[#FFB7C5] hover:underline'
                      }`}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      id="btn-explain-not-yet"
                      data-testid="btn-explain-not-yet"
                      disabled={isZeroChat || isExplaining}
                      onClick={handleExplainNotYet}
                      className={`min-h-[44px] px-2.5 py-1 rounded-[4px] font-bold transition-colors inline-flex items-center justify-center ${
                        isZeroChat
                          ? 'opacity-50 cursor-not-allowed text-[#6B5A5C]'
                          : explainUnderstood === false
                          ? 'bg-[#FDE8E6] text-[#B3261E] cursor-pointer'
                          : 'text-[#7B3F57] dark:text-[#FFB7C5] hover:underline cursor-pointer'
                      }`}
                    >
                      Not yet
                    </button>
                  </div>

                  <button
                    type="button"
                    id="btn-save-explain-to-notes"
                    disabled={isSavingExplain}
                    onClick={handleSaveExplainToNotes}
                    className="min-h-[44px] inline-flex items-center text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline cursor-pointer"
                  >
                    Save to my notes
                  </button>
                </div>

                {/* AI Chat Follow-up Input */}
                <div className="flex flex-col gap-1.5 pt-2 border-t border-[#F2EAEC] dark:border-[#38232B]">
                  <UsageNote variant="chat_line" id="text-chat-line-input" />
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      id="input-chat"
                      data-testid="input-chat"
                      placeholder={
                        isZeroChat
                          ? `You have used your ${chatLimit} chat messages for today. They reset at ${resetsAtTime}. Study packs still work.`
                          : 'Ask AI a question about these notes...'
                      }
                      disabled={isZeroChat || isChatSending}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendChat();
                        }
                      }}
                      className="flex-1 px-3 py-1.5 min-h-[44px] text-xs rounded-[6px] border border-[#E8DDE0] dark:border-[#4A353D] bg-white dark:bg-[#1A1215] text-[#241B1D] dark:text-white placeholder:text-[#A8989C] disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-1 focus:ring-[#7B3F57]"
                    />
                    <button
                      type="button"
                      id="btn-chat-send"
                      data-testid="btn-chat-send"
                      disabled={isZeroChat || isChatSending || !chatInput.trim()}
                      onClick={handleSendChat}
                      className="min-h-[44px] px-3.5 py-1.5 rounded-[6px] bg-[#7B3F57] hover:bg-[#683348] text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer inline-flex items-center justify-center gap-1"
                    >
                      {isChatSending ? 'Sending...' : 'Send'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
            </>
          )}
        </section>
      </div>

      {/* ========================================================= */}
      {/* FLOATING CARD: Source-line Reveal (Frame 91:43270) */}
      {/* Shows real note label, real line in note, and line text */}
      {/* ========================================================= */}
      {selectedSourceLine && (
        <div
          id="card-source-line-reveal"
          data-testid="card-source-line-reveal"
          className="fixed bottom-8 right-8 z-50 w-[360px] p-4 rounded-[16px] bg-[#241B1D] text-[#F4E9EA] shadow-2xl border border-[#4A353D] flex flex-col gap-2 animate-fadeIn"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#3D2C32] pb-1.5">
            <span
              id="header-source-reveal"
              className="text-[11px] font-bold text-[#FFB7C5]"
            >
              {selectedSourceLine.note_label
                ? `${selectedSourceLine.note_label} · Line ${selectedSourceLine.line_in_note || ''}`
                : `From your notes · ${selectedSourceLine.source_line}`}
            </span>
            <button
              type="button"
              id="btn-close-source-reveal"
              onClick={() => setSelectedSourceLine(null)}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 text-[#B09FA3] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            id="body-source-reveal-text"
            className="text-[11px] leading-relaxed text-[#F4E9EA] font-sans pt-1 whitespace-pre-wrap max-h-[180px] overflow-y-auto"
          >
            {parseSourceLines(selectedSourceLine.source_line)
              .map((lineNum) => {
                const found = scopeLines.find((l) => l.n === lineNum);
                return found
                  ? `${found.note_label} · Line ${found.line_in_note} (L${lineNum}):\n${found.text}`
                  : `L${lineNum}`;
              })
              .join('\n\n') || 'Source line not found in notes.'}
          </div>
        </div>
      )}

      {/* Modal: Delete Set Confirmation (Item 3 & V7) */}
      {setToDelete && (
        <div
          id="modal-delete-set-confirm"
          data-testid="modal-delete-set-confirm"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fadeIn"
        >
          <div className="bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] p-6 max-w-md w-full shadow-2xl flex flex-col gap-4">
            <h3 className="text-base font-bold text-[#241B1D] dark:text-white">
              Delete study pack set?
            </h3>
            <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3] leading-relaxed">
              Are you sure you want to delete the set &ldquo;{setToDelete.set_label}&rdquo;? The 6 packs in this set will be removed. Deleting does not refund AI usage.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                id="btn-cancel-delete-set"
                data-testid="btn-cancel-delete-set"
                onClick={() => setSetToDelete(null)}
                className="min-h-[44px] px-4 py-2 rounded-[8px] text-xs font-semibold text-[#6B5A5C] dark:text-[#B09FA3] hover:bg-[#FAF7F8] dark:hover:bg-[#25181D] cursor-pointer inline-flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-delete-set"
                data-testid="btn-confirm-delete-set"
                onClick={handleConfirmDeleteSet}
                className="min-h-[44px] px-4 py-2 rounded-[8px] bg-[#B3261E] hover:bg-[#992019] text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center justify-center"
              >
                Delete set
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Delete Note Confirmation (Item 4) */}
      {noteToDelete && (
        <div
          id="modal-delete-note-confirm"
          data-testid="modal-delete-note-confirm"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fadeIn"
        >
          <div className="bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] p-6 max-w-md w-full shadow-2xl flex flex-col gap-4">
            <h3 className="text-base font-bold text-[#241B1D] dark:text-white">
              Delete note?
            </h3>
            <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3] leading-relaxed">
              Are you sure you want to delete this note? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                id="btn-cancel-delete-note"
                data-testid="btn-cancel-delete-note"
                onClick={() => setNoteToDelete(null)}
                className="min-h-[44px] px-4 py-2 rounded-[8px] text-xs font-semibold text-[#6B5A5C] dark:text-[#B09FA3] hover:bg-[#FAF7F8] dark:hover:bg-[#25181D] cursor-pointer inline-flex items-center justify-center"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-delete-note"
                data-testid="btn-confirm-delete-note"
                onClick={handleConfirmDeleteNote}
                className="min-h-[44px] px-4 py-2 rounded-[8px] bg-[#B3261E] hover:bg-[#992019] text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center justify-center"
              >
                Delete note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
