import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  MessageSquare,
  Plus,
  Trash2,
  Send,
  Loader2,
  AlertCircle,
  ArrowLeft,
  X,
  FileText,
  Sparkles,
  Check,
  Lock,
  Calculator,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAiUsage, updateAiUsageDirect, notifyAiUsageUpdated } from '../../lib/useAiUsage.js';
import { UsageNote } from '../studyPack/UsageNote.js';
import { ChatFormula } from '../ui/FormulaBlock.js';

export interface ChatThread {
  id: string;
  user_id: string;
  enrollment_id: string;
  node_id: string;
  title: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChatSection {
  title: string;
  explanation: string;
  formulas?: Array<{ formula: string; meaning: string }>;
  example?: string;
}

export interface ChatMessage {
  id: string;
  thread_id?: string;
  sender: 'student' | 'ai';
  mode?: 'notes' | 'explain' | 'numerical' | 'alternate';
  language?: string;
  question_text?: string | null;
  question?: string | null;
  answer_text?: string | null;
  answer?: any;
  summary?: string;
  sections?: ChatSection[];
  explanation?: string;
  example?: string;
  label?: string;
  citations?: Array<{ line: string; quote: string; line_text: string }> | null;
  parent_message_id?: string | null;
  ladder_unlocked?: string[];
  ladder_state?: string;
  attempt_text?: string | null;
  understood?: boolean | null;
  saved_to_note_id?: string | null;
  is_saved?: boolean;
  hint?: string;
  steps?: string[];
  full_solution?: string;
  solved_example?: string;
  formulas?: Array<{ formula: string; meaning: string }>;
  kind?: string;
  message?: string;
  suggestion?: string;
  original_question?: string;
  found?: boolean;
  status?: 'complete' | 'failed';
  reason_code?: string | null;
  flagged?: boolean;
  created_at?: string;
  alternate_limit_reached?: boolean;
}

export interface ChatViewProps {
  nodeId: string;
  nodeName: string;
  hierarchyBreadcrumb: string;
  initialThreadId?: string;
  onBackToSubjects?: () => void;
  onNavigateToNotes?: () => void;
}

export function formatRelativeTime(dateString?: string): string {
  if (!dateString) return 'Just now';
  const date = new Date(dateString);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function extractAnswerText(answer: any): string {
  if (!answer) return '';
  if (typeof answer === 'string') {
    try {
      const parsed = JSON.parse(answer);
      if (typeof parsed === 'object' && parsed !== null) {
        return String(parsed.summary || parsed.explanation || parsed.answer || parsed.reply || parsed.message || answer);
      }
    } catch {
      return answer;
    }
    return answer;
  }
  if (typeof answer === 'object') {
    return String(answer.summary || answer.explanation || answer.answer || answer.reply || answer.message || '');
  }
  return String(answer);
}

export function parseDbMessages(rows: any[]): ChatMessage[] {
  const result: ChatMessage[] = [];
  for (const row of rows) {
    if (row.status === 'failed') continue;
    const mode = (row.mode || 'notes') as 'notes' | 'explain' | 'numerical' | 'alternate';

    // 1. Student question message
    if (row.question) {
      result.push({
        id: `q_${row.id}`,
        thread_id: row.thread_id,
        sender: 'student',
        mode,
        question_text: row.question,
        question: row.question,
        created_at: row.created_at,
      });
    }

    // 2. AI answer message
    let parsedAnswerObj: any = {};
    if (typeof row.answer === 'string') {
      try {
        parsedAnswerObj = JSON.parse(row.answer);
      } catch {
        parsedAnswerObj = { answer: row.answer };
      }
    } else if (typeof row.answer === 'object' && row.answer !== null) {
      parsedAnswerObj = row.answer;
    }

    let answerText = extractAnswerText(row.answer);
    const found = parsedAnswerObj.found !== undefined ? parsedAnswerObj.found : true;
    const isNotFound = mode === 'notes' && (found === false || answerText === 'I could not find this in your notes.');

    if (mode === 'notes' && !isNotFound && (!answerText || !answerText.trim())) {
      console.error('Could not display chat message shape:', row.answer);
      answerText = 'This answer could not be displayed';
    }

    const citations = Array.isArray(row.citations)
      ? row.citations
      : (row.citations && Array.isArray(row.citations.citations) ? row.citations.citations : null);

    const unlocked: string[] = Array.isArray(row.ladder_unlocked)
      ? row.ladder_unlocked
      : (Array.isArray(parsedAnswerObj.ladder_unlocked) ? parsedAnswerObj.ladder_unlocked : []);

    const summary = parsedAnswerObj.summary || row.summary;
    const rawSections = Array.isArray(parsedAnswerObj.sections)
      ? parsedAnswerObj.sections
      : (Array.isArray(row.sections) ? row.sections : undefined);
    const sections: ChatSection[] | undefined = rawSections
      ? rawSections.map((s: any) => ({
          title: s.title || 'Explanation',
          explanation: s.explanation || '',
          formulas: Array.isArray(s.formulas)
            ? s.formulas.filter((f: any) => f && typeof f.formula === 'string' && f.formula.trim().length > 0)
            : undefined,
          example: s.example || undefined,
        }))
      : undefined;

    const explanation = parsedAnswerObj.explanation || (mode === 'explain' || mode === 'alternate' ? (parsedAnswerObj.reply || parsedAnswerObj.message || answerText) : undefined);
    const example = parsedAnswerObj.example;
    const hint = parsedAnswerObj.hint;
    const steps = Array.isArray(parsedAnswerObj.steps) ? parsedAnswerObj.steps : undefined;
    const full_solution = parsedAnswerObj.full_solution;
    const solved_example = parsedAnswerObj.solved_example;
    const is_saved = Boolean(parsedAnswerObj.saved_to_note_id);
    const rawFormulas = Array.isArray(parsedAnswerObj.formulas)
      ? parsedAnswerObj.formulas
      : (Array.isArray(row.formulas) ? row.formulas : []);
    const formulas = rawFormulas.filter((f: any) => f && typeof f.formula === 'string' && f.formula.trim().length > 0);

    result.push({
      id: row.id,
      thread_id: row.thread_id,
      sender: 'ai',
      mode,
      language: row.language,
      question_text: row.question || null,
      question: row.question || null,
      answer_text: answerText,
      answer: row.answer,
      summary,
      sections,
      explanation,
      example,
      formulas: formulas.length > 0 ? formulas : undefined,
      label: (mode === 'explain' || mode === 'alternate') ? 'AI explanation, not from your notes' : undefined,
      citations,
      parent_message_id: row.parent_message_id,
      ladder_unlocked: unlocked,
      ladder_state: parsedAnswerObj.ladder_state || (unlocked.length > 0 ? unlocked[unlocked.length - 1] : 'attempt'),
      attempt_text: row.attempt_text || parsedAnswerObj.attempt_text || null,
      understood: row.understood !== undefined ? row.understood : null,
      saved_to_note_id: parsedAnswerObj.saved_to_note_id || null,
      is_saved,
      hint,
      steps,
      full_solution,
      solved_example,
      found: Boolean(found),
      status: row.status || 'complete',
      flagged: Boolean(row.flagged),
      created_at: row.created_at,
    });
  }
  return result;
}

export const ChatView: React.FC<ChatViewProps> = ({
  nodeId,
  nodeName,
  hierarchyBreadcrumb,
  initialThreadId,
  onBackToSubjects,
  onNavigateToNotes,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { chatLimit, isZeroChat, resetsAtTime } = useAiUsage();

  // Mode and Language choices
  const [activeMode, setActiveMode] = useState<'notes' | 'explain' | 'numerical'>('notes');
  const [explainLanguage, setExplainLanguage] = useState<'en' | 'hi' | 'hinglish'>(() => {
    try {
      const saved = localStorage.getItem('smaran_explain_lang');
      if (saved === 'hi' || saved === 'hinglish' || saved === 'en') return saved;
    } catch {}
    return 'en';
  });

  const handleSetExplainLang = (lang: 'en' | 'hi' | 'hinglish') => {
    setExplainLanguage(lang);
    try {
      localStorage.setItem('smaran_explain_lang', lang);
    } catch {}
  };

  // Threads & Active thread state
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [loadingThreads, setLoadingThreads] = useState<boolean>(true);

  // Messages in active conversation
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(false);

  // In-flight sending state
  const [input, setInput] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [slowTimerActive, setSlowTimerActive] = useState<boolean>(false);
  const [failedCallError, setFailedCallError] = useState<string | null>(null);
  const [failedErrorCode, setFailedErrorCode] = useState<string | null>(null);
  const [failedResetTime, setFailedResetTime] = useState<string | null>(null);
  const [lastFailedQuestion, setLastFailedQuestion] = useState<string | null>(null);
  const [lastClientRequestId, setLastClientRequestId] = useState<string | null>(null);

  // Scope status
  const [noNotesScope, setNoNotesScope] = useState<boolean>(false);

  // Citation expansion map: messageId -> { line: boolean }
  const [expandedCitations, setExpandedCitations] = useState<Record<string, Record<string, boolean>>>({});

  // Flagged messages map: messageId -> true
  const [flaggedMessages, setFlaggedMessages] = useState<Record<string, boolean>>({});

  // Feedback & Numerical state maps
  const [understoodMap, setUnderstoodMap] = useState<Record<string, boolean>>({});
  const [savedNotesMap, setSavedNotesMap] = useState<Record<string, boolean>>({});
  const [alternateLimitReachedMap, setAlternateLimitReachedMap] = useState<Record<string, boolean>>({});
  const [unlockedLadderMap, setUnlockedLadderMap] = useState<Record<string, string[]>>({});
  const [ladderContentMap, setLadderContentMap] = useState<
    Record<string, { hint?: string; steps?: string[]; full_solution?: string; solved_example?: string }>
  >({});
  const [attemptInputs, setAttemptInputs] = useState<Record<string, string>>({});

  // Confirmation modal for deleting thread
  const [threadToDelete, setThreadToDelete] = useState<ChatThread | null>(null);
  const [isDeletingThread, setIsDeletingThread] = useState<boolean>(false);

  // Mobile / Tablet drawer state
  const [showMobileChats, setShowMobileChats] = useState<boolean>(false);

  // Toast / Status notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const skipThreadFetchRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  }, []);

  // Auto-scroll to bottom of conversation
  const scrollToBottom = useCallback((smooth = true) => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    }
  }, []);

  // Fetch threads for the topic
  const loadThreads = useCallback(
    async (selectNewestIfNone = false) => {
      if (!nodeId) return;
      try {
        const res = await api.ai.getChatThreads(nodeId);
        const list = res.threads || [];
        setThreads(list);
        if (selectNewestIfNone && !activeThreadId && list.length > 0) {
          setActiveThreadId(list[0].id);
        }
      } catch (err: any) {
        console.error('Failed to load chat threads:', err);
      } finally {
        setLoadingThreads(false);
      }
    },
    [nodeId, activeThreadId]
  );

  // Initial load: fetch threads and honor ?chat= URL param
  useEffect(() => {
    let isMounted = true;
    (async () => {
      setLoadingThreads(true);
      try {
        const res = await api.ai.getChatThreads(nodeId);
        if (!isMounted) return;
        const list = res.threads || [];
        setThreads(list);

        const chatParam = searchParams.get('chat') || initialThreadId;

        if (chatParam === 'new') {
          // Explicit empty new chat
          setActiveThreadId(null);
        } else if (chatParam && list.some((t) => t.id === chatParam)) {
          // Explicit existing chat ID found
          setActiveThreadId(chatParam);
        } else if (list.length > 0) {
          // No param OR unknown/deleted/other student's ID: fall back to most recent chat
          setActiveThreadId(list[0].id);
          // Replace URL address without adding history entry
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set('chat', list[0].id);
              return next;
            },
            { replace: true }
          );
        } else {
          // No threads exist at all: empty new chat
          setActiveThreadId(null);
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set('chat', 'new');
              return next;
            },
            { replace: true }
          );
        }

        // Check if topic has notes
        try {
          const notesRes = await api.notes.getNotes(nodeId);
          const totalNotes = (notesRes.notes?.length || 0) + (notesRes.collected?.length || 0);
          if (isMounted && totalNotes === 0) {
            setNoNotesScope(true);
          }
        } catch {
          // ignore
        }
      } catch (err) {
        console.error('Failed to init threads:', err);
      } finally {
        if (isMounted) setLoadingThreads(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [nodeId, initialThreadId]);

  // Back and Forward browser button support: sync activeThreadId when ?chat= changes
  useEffect(() => {
    const currentChatParam = searchParams.get('chat');
    if (!currentChatParam) return;
    if (currentChatParam === 'new') {
      if (activeThreadId !== null) {
        setActiveThreadId(null);
        setMessages([]);
      }
    } else if (currentChatParam !== activeThreadId) {
      if (threads.some((t) => t.id === currentChatParam)) {
        setActiveThreadId(currentChatParam);
      }
    }
  }, [searchParams, threads, activeThreadId]);

  // Load conversation messages when activeThreadId changes
  useEffect(() => {
    if (!activeThreadId) {
      setMessages([]);
      setLoadingMessages(false);
      setFailedCallError(null);
      api.notes
        .getNotes(nodeId)
        .then((notesRes) => {
          const totalNotes = (notesRes.notes?.length || 0) + (notesRes.collected?.length || 0);
          if (totalNotes === 0) {
            setNoNotesScope(true);
          }
        })
        .catch(() => {});
      return;
    }

    if (skipThreadFetchRef.current === activeThreadId) {
      skipThreadFetchRef.current = null;
      return;
    }

    let isMounted = true;
    setLoadingMessages(true);
    setFailedCallError(null);

    (async () => {
      try {
        const res = await api.ai.getThreadMessages(activeThreadId);
        if (!isMounted) return;
        const parsed = parseDbMessages(res.messages || []);
        setMessages(parsed);

        // Populate local states so reload keeps ladder, attempt, understood, and saved state
        parsed.forEach((m) => {
          if (m.ladder_unlocked && m.ladder_unlocked.length > 0) {
            setUnlockedLadderMap((prev) => ({ ...prev, [m.id]: m.ladder_unlocked! }));
          }
          if (m.hint || m.steps || m.full_solution || m.solved_example) {
            setLadderContentMap((prev) => ({
              ...prev,
              [m.id]: {
                hint: m.hint,
                steps: m.steps,
                full_solution: m.full_solution,
                solved_example: m.solved_example,
              },
            }));
          }
          if (m.attempt_text) {
            setAttemptInputs((prev) => ({ ...prev, [m.id]: m.attempt_text! }));
          }
          if (typeof m.understood === 'boolean') {
            setUnderstoodMap((prev) => ({ ...prev, [m.id]: m.understood! }));
          }
          if (m.is_saved) {
            setSavedNotesMap((prev) => ({ ...prev, [m.id]: true }));
          }
        });

        setTimeout(() => scrollToBottom(false), 50);
      } catch (err: any) {
        console.error('Failed to load thread messages:', err);
        showToast(err.message || 'Could not load chat messages');
      } finally {
        if (isMounted) setLoadingMessages(false);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [activeThreadId, nodeId, scrollToBottom, showToast]);

  // Toggle citation expansion
  const toggleCitation = (msgId: string, line: string) => {
    setExpandedCitations((prev) => ({
      ...prev,
      [msgId]: {
        ...prev[msgId],
        [line]: !prev[msgId]?.[line],
      },
    }));
  };

  // Flag message
  const handleFlagMessage = async (msgId: string) => {
    try {
      await api.ai.flagChatMessage(msgId, 'This looks wrong');
      setFlaggedMessages((prev) => ({ ...prev, [msgId]: true }));
      showToast('Thanks, we have flagged this.');
    } catch (err: any) {
      showToast(err.message || 'Failed to flag message');
    }
  };

  // "New chat" button: normal history entry with ?chat=new
  const handleNewChat = () => {
    skipThreadFetchRef.current = null;
    setActiveThreadId(null);
    setMessages([]);
    setNoNotesScope(false);
    setFailedCallError(null);
    setFailedErrorCode(null);
    setFailedResetTime(null);
    setLastFailedQuestion(null);
    setShowMobileChats(false);
    setTimeout(() => textareaRef.current?.focus(), 50);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('chat', 'new');
        return next;
      },
      { replace: false }
    );
  };

  // Select a thread from the list: normal history entry with ?chat=<id>
  const handleSelectThread = (threadId: string) => {
    skipThreadFetchRef.current = null;
    setActiveThreadId(threadId);
    setShowMobileChats(false);
    setNoNotesScope(false);
    setFailedCallError(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('chat', threadId);
        return next;
      },
      { replace: false }
    );
  };

  // Delete thread
  const handleConfirmDeleteThread = async () => {
    if (!threadToDelete) return;
    setIsDeletingThread(true);
    try {
      await api.ai.deleteChatThread(threadToDelete.id);
      const remaining = threads.filter((t) => t.id !== threadToDelete.id);
      setThreads(remaining);
      if (activeThreadId === threadToDelete.id) {
        if (remaining.length > 0) {
          setActiveThreadId(remaining[0].id);
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set('chat', remaining[0].id);
              return next;
            },
            { replace: true }
          );
        } else {
          setActiveThreadId(null);
          setMessages([]);
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set('chat', 'new');
              return next;
            },
            { replace: true }
          );
        }
      }
      showToast('Chat deleted.');
    } catch (err: any) {
      showToast(err.message || 'Failed to delete chat');
    } finally {
      setIsDeletingThread(false);
      setThreadToDelete(null);
    }
  };

  // Mark understood (Yes / Not yet)
  const handleMarkUnderstood = async (messageId: string, understood: boolean) => {
    try {
      await api.ai.markChatUnderstood(messageId, understood);
      setUnderstoodMap((prev) => ({ ...prev, [messageId]: understood }));
      if (understood) {
        showToast('Glad that helped!');
      } else {
        // "Not yet" starts alternate mode with parent_message_id
        const targetMsg = messages.find((m) => m.id === messageId);
        const originalQ = targetMsg?.question_text || targetMsg?.question || '';
        if (originalQ) {
          handleSend(originalQ, undefined, 'alternate', messageId);
        }
      }
    } catch (err: any) {
      if (err?.code === 'ALTERNATE_LIMIT' || err?.data?.code === 'ALTERNATE_LIMIT' || err?.status === 409) {
        setAlternateLimitReachedMap((prev) => ({ ...prev, [messageId]: true }));
        showToast(err?.data?.message || err?.message || 'You have reached the maximum of 2 alternate explanations.');
      } else {
        showToast(err.message || 'Could not update status');
      }
    }
  };

  // Save AI explanation to notes
  const handleSaveToNotes = async (messageId: string) => {
    try {
      const res = await api.ai.saveChatToNotes(messageId);
      setSavedNotesMap((prev) => ({ ...prev, [messageId]: true }));
      showToast(res.already_saved ? 'Already saved to your notes.' : 'Saved to your notes!');
    } catch (err: any) {
      showToast(err.message || 'Failed to save note');
    }
  };

  // Unlock numerical ladder level (costs 0 AI budget)
  const handleUnlockLadder = async (
    messageId: string,
    level: 'hint' | 'steps' | 'full_solution' | 'solved_example',
    attemptText?: string,
    skipped?: boolean
  ) => {
    try {
      const res = await api.ai.unlockChatMessage(messageId, { level, attempt: attemptText, skipped });
      const currentUnlocked = res.ladder_unlocked || [...(unlockedLadderMap[messageId] || []), level];
      setUnlockedLadderMap((prev) => ({
        ...prev,
        [messageId]: currentUnlocked,
      }));
      setLadderContentMap((prev) => ({
        ...prev,
        [messageId]: {
          ...(prev[messageId] || {}),
          [level]: res.content,
        },
      }));
      if (attemptText) {
        setAttemptInputs((prev) => ({ ...prev, [messageId]: attemptText }));
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to unlock');
    }
  };

  // Send message
  const handleSend = async (
    overrideMessage?: string,
    retryClientRequestId?: string,
    overrideMode?: 'notes' | 'explain' | 'numerical' | 'alternate',
    overrideParentId?: string,
    overrideWorkedExample?: boolean
  ) => {
    const questionText = (overrideMessage ?? input).trim();
    if (!questionText || isSending || isZeroChat) return;

    const modeToSend = overrideMode || activeMode;

    const clientRequestId =
      retryClientRequestId ||
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          }));

    setLastClientRequestId(clientRequestId);

    if (!overrideMessage) {
      setInput('');
    }
    setFailedCallError(null);
    setFailedErrorCode(null);
    setFailedResetTime(null);
    setLastFailedQuestion(null);
    setIsSending(true);
    setSlowTimerActive(false);

    // Optimistically add student message if not an automated alternate re-prompt
    const tempStudentMsgId = `temp_student_${Date.now()}`;
    if (modeToSend !== 'alternate') {
      const optimisticStudentMsg: ChatMessage = {
        id: tempStudentMsgId,
        sender: 'student',
        mode: modeToSend,
        question_text: questionText,
        question: questionText,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticStudentMsg]);
      setTimeout(() => scrollToBottom(true), 50);
    }

    // 8-second slow hint timer ("Getting things ready, this can take up to a minute")
    const slowTimer = setTimeout(() => {
      setSlowTimerActive(true);
    }, 8000);

    let chatRes: any = null;
    let requestError: any = null;

    try {
      chatRes = await api.ai.chat(
        nodeId,
        questionText,
        activeThreadId || undefined,
        modeToSend,
        clientRequestId,
        modeToSend === 'explain' || modeToSend === 'alternate' ? explainLanguage : undefined,
        overrideParentId,
        overrideWorkedExample
      );
    } catch (err: any) {
      requestError = err;
    } finally {
      clearTimeout(slowTimer);
    }

    if (chatRes) {
      // Handle need_problem response (numerical mode example requests or non-problem)
      if (chatRes.kind === 'need_problem') {
        const needProblemMsg: ChatMessage = {
          id: `need_prob_${Date.now()}`,
          sender: 'ai',
          mode: modeToSend,
          kind: 'need_problem',
          message: chatRes.message || 'Numerical help works on a problem with numbers. Type your numerical, or ask for a solved example.',
          suggestion: chatRes.suggestion || 'A 5 kg block is pushed with 20 N. Find its acceleration.',
          original_question: questionText,
          status: 'complete',
          created_at: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, needProblemMsg]);
        setIsSending(false);
        setSlowTimerActive(false);
        setTimeout(() => scrollToBottom(true), 50);
        return;
      }

      // Handle Empty Scope shortcut (notes mode only)
      if (chatRes.noNotes) {
        setNoNotesScope(true);
        setMessages((prev) => prev.filter((m) => m.id !== tempStudentMsgId));
        setIsSending(false);
        setSlowTimerActive(false);
        return;
      }

      // Update active thread id and sync address ?chat=<id>
      if (chatRes.thread_id && chatRes.thread_id !== activeThreadId) {
        skipThreadFetchRef.current = chatRes.thread_id;
        setActiveThreadId(chatRes.thread_id);
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('chat', chatRes.thread_id);
            return next;
          },
          { replace: true }
        );
        await loadThreads(false);
      }

      // Update live AI usage store immediately from response
      if (typeof chatRes.chat_calls_remaining === 'number') {
        updateAiUsageDirect({
          chat_calls_remaining: chatRes.chat_calls_remaining,
          chat_calls_used: chatRes.chat_calls_used,
          calls_remaining: chatRes.calls_remaining,
          study_calls_remaining: chatRes.calls_remaining,
        });
        notifyAiUsageUpdated();
      }

      // Add AI answer message with safe plain text
      let answerStr = extractAnswerText(chatRes.answer || chatRes.reply || chatRes.message);
      if (modeToSend === 'notes' && chatRes.found !== false && (!answerStr || !answerStr.trim())) {
        console.error('ChatView: Unrecognized answer shape from chat response:', chatRes);
        answerStr = 'This answer could not be displayed';
      }

      const unlocked: string[] = Array.isArray(chatRes.ladder_unlocked) ? chatRes.ladder_unlocked : [];

      const aiMsg: ChatMessage = {
        id: chatRes.message_id || `ai_${Date.now()}`,
        thread_id: chatRes.thread_id || activeThreadId || undefined,
        sender: 'ai',
        mode: modeToSend,
        language: modeToSend === 'explain' || modeToSend === 'alternate' ? explainLanguage : undefined,
        question_text: questionText,
        question: questionText,
        answer_text: answerStr,
        answer: chatRes.answer || chatRes.reply || chatRes.message,
        summary: chatRes.summary,
        sections: Array.isArray(chatRes.sections) ? chatRes.sections : undefined,
        explanation: chatRes.explanation,
        example: chatRes.example,
        formulas: Array.isArray(chatRes.formulas) ? chatRes.formulas : undefined,
        label:
          modeToSend === 'explain' || modeToSend === 'alternate'
            ? chatRes.label || 'AI explanation, not from your notes'
            : undefined,
        citations: chatRes.citations || null,
        parent_message_id: chatRes.parent_message_id || overrideParentId || null,
        ladder_unlocked: unlocked,
        ladder_state: chatRes.ladder_state || 'attempt',
        found: chatRes.found !== false,
        status: 'complete',
        created_at: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, aiMsg]);
      setIsSending(false);
      setSlowTimerActive(false);
      setTimeout(() => scrollToBottom(true), 50);
      return;
    }

    // Check if error is ALTERNATE_LIMIT (HTTP 409)
    if (
      requestError?.code === 'ALTERNATE_LIMIT' ||
      requestError?.data?.code === 'ALTERNATE_LIMIT' ||
      requestError?.status === 409
    ) {
      if (overrideParentId) {
        setAlternateLimitReachedMap((prev) => ({ ...prev, [overrideParentId]: true }));
      }
      setIsSending(false);
      setSlowTimerActive(false);
      showToast(requestError?.data?.message || requestError?.message || 'You have reached the maximum of 2 alternate explanations.');
      return;
    }

    // If chat request threw an error (timeout or network error):
    console.error('Chat error:', requestError);

    let pollSucceeded = false;
    const isTimeoutOrNetwork =
      requestError?.code === 'AI_TIMEOUT' ||
      requestError?.status === 504 ||
      requestError?.name === 'AbortError' ||
      !navigator.onLine ||
      requestError?.message?.includes('fetch') ||
      requestError?.message?.includes('network') ||
      requestError?.message?.includes('Network') ||
      requestError?.message?.includes('timeout') ||
      requestError?.message?.includes('Timeout') ||
      requestError?.message?.includes('Took too long');

    if (isTimeoutOrNetwork) {
      setSlowTimerActive(true);
      const pollStart = Date.now();
      const MAX_POLL_MS = 45000;
      let targetThreadId = activeThreadId;

      while (Date.now() - pollStart < MAX_POLL_MS) {
        await new Promise((r) => setTimeout(r, 3000));
        try {
          if (!targetThreadId) {
            const threadListRes = await api.ai.getChatThreads(nodeId);
            if (threadListRes.threads && threadListRes.threads.length > 0) {
              targetThreadId = threadListRes.threads[0].id;
              setActiveThreadId(targetThreadId);
              setThreads(threadListRes.threads);
              setSearchParams(
                (prev) => {
                  const next = new URLSearchParams(prev);
                  next.set('chat', targetThreadId!);
                  return next;
                },
                { replace: true }
              );
            }
          }

          if (targetThreadId) {
            const messagesRes = await api.ai.getThreadMessages(targetThreadId);
            const rawMsgs = messagesRes.messages || [];
            const matchingMsg = rawMsgs.find(
              (m: any) =>
                (m.client_request_id && m.client_request_id === clientRequestId) ||
                (m.question === questionText && m.status === 'complete')
            );
            if (matchingMsg && matchingMsg.status === 'complete') {
              const parsed = parseDbMessages(rawMsgs);
              setMessages(parsed);
              pollSucceeded = true;
              try {
                const usage = await api.ai.getUsage();
                if (usage) {
                  updateAiUsageDirect(usage);
                  notifyAiUsageUpdated();
                }
              } catch {}
              break;
            }
          }
        } catch {
          // keep polling
        }
      }
    }

    if (pollSucceeded) {
      setIsSending(false);
      setSlowTimerActive(false);
      setTimeout(() => scrollToBottom(true), 50);
      return;
    }

    // Refresh live usage immediately on quota/limit responses (no page reload required)
    const errCode = requestError?.code || requestError?.data?.code || null;
    const errResetTime = requestError?.data?.resets_at_time || requestError?.resets_at_time || null;
    if (
      requestError?.status === 429 ||
      errCode === 'AI_CHAT_LIMIT' ||
      errCode === 'AI_ACTION_LIMIT' ||
      errCode === 'AI_DAILY_QUOTA_EXHAUSTED' ||
      errCode === 'AI_RATE_LIMIT'
    ) {
      try {
        const usage = await api.ai.getUsage();
        if (usage) {
          updateAiUsageDirect(usage);
          notifyAiUsageUpdated();
        }
      } catch {}
    }

    // If polling did not yield an answer, show error card with Retry or Reset hint
    if (modeToSend !== 'alternate') {
      setMessages((prev) => prev.filter((m) => m.id !== tempStudentMsgId));
    }
    setLastFailedQuestion(questionText);
    const errMsg = requestError?.data?.message || requestError?.message || 'Could not get an answer. Try again.';
    setFailedCallError(errMsg);
    setFailedErrorCode(errCode);
    setFailedResetTime(errResetTime);
    setIsSending(false);
    setSlowTimerActive(false);
    setTimeout(() => textareaRef.current?.focus(), 100);
  };

  const handleRetryFailed = () => {
    if (lastFailedQuestion) {
      handleSend(lastFailedQuestion, lastClientRequestId || undefined);
    }
  };

  return (
    <div
      id="chat-screen"
      data-testid="chat-screen"
      className="max-w-[1440px] mx-auto w-full flex flex-col gap-4 text-[#241B1D] dark:text-[#F3EDEE] relative"
    >
      {/* 1. Header Navigation Tabs Bar */}
      <div className="flex items-center justify-between py-1 border-b border-[#E8DDE0] dark:border-[#3E2730] text-xs">
        <div className="flex items-center gap-2 text-[#6B5A5C] dark:text-[#B09FA3]">
          {onBackToSubjects ? (
            <button
              type="button"
              id="tab-study-subjects-from-chat"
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
          <button
            type="button"
            id="tab-study-notes-from-chat"
            onClick={onNavigateToNotes}
            className="min-h-[44px] inline-flex items-center px-1.5 hover:text-[#241B1D] dark:hover:text-white transition-colors cursor-pointer"
          >
            Notes
          </button>
          <span>·</span>
          <span className="min-h-[44px] inline-flex items-center px-1.5 font-semibold text-[#7B3F57] dark:text-[#FFB7C5] cursor-default">AI chat</span>
        </div>
        <span className="text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]">AI chat selected</span>
      </div>

      {/* 2. Topic Context Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span
            id="text-chat-breadcrumb"
            data-testid="text-chat-breadcrumb"
            className="text-xs font-bold text-[#7B3F57] dark:text-[#D48B9D]"
          >
            {hierarchyBreadcrumb} › {nodeName}
          </span>
          <h1
            id="heading-chat-title"
            data-testid="heading-chat-title"
            className="font-display font-bold text-2xl sm:text-[24px] text-[#241B1D] dark:text-white"
          >
            Ask, understand, then try
          </h1>
        </div>

        {/* Mobile / Tablet "Chats" Drawer Toggle Button */}
        <div className="flex sm:hidden items-center justify-between">
          <button
            type="button"
            id="btn-toggle-chats"
            data-testid="btn-toggle-chats"
            onClick={() => setShowMobileChats(true)}
            className="min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] dark:border-[#D48B9D] text-[#7B3F57] dark:text-[#FFB7C5] inline-flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Chats ({threads.length})</span>
          </button>
        </div>
      </div>

      {/* 3. Main Two-Column Layout */}
      <div className="flex bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] overflow-hidden min-h-[600px] max-h-[82vh] shadow-sm">
        {/* Left Column: Threads Sidebar (Desktop) */}
        <aside
          id="chat-threads-sidebar"
          data-testid="chat-threads-sidebar"
          className="hidden md:flex flex-col w-64 lg:w-72 shrink-0 border-r border-[#E8DDE0] dark:border-[#3E2730] bg-[#FCF9FA] dark:bg-[#170E12] p-3 gap-2.5 overflow-y-auto"
        >
          <button
            type="button"
            id="btn-new-chat"
            data-testid="btn-new-chat"
            onClick={handleNewChat}
            className="w-full min-h-[44px] py-2.5 px-3.5 rounded-[10px] bg-[#7B3F57] hover:bg-[#683348] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-[#7B3F57] focus:ring-offset-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New chat</span>
          </button>

          <div className="flex flex-col gap-1 overflow-y-auto flex-1 mt-1">
            {loadingThreads ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-5 h-5 text-[#7B3F57] dark:text-[#D48B9D] animate-spin" />
              </div>
            ) : threads.length === 0 ? (
              <div id="empty-threads-note" className="text-center py-8 px-2 text-xs text-[#8C7A7E] dark:text-[#A8989C]">
                No chats in this topic yet. Start one with a question!
              </div>
            ) : (
              threads.map((thread) => {
                const isActive = thread.id === activeThreadId;
                return (
                  <div
                    key={thread.id}
                    id={`thread-item-${thread.id}`}
                    data-testid={`thread-item-${thread.id}`}
                    onClick={() => handleSelectThread(thread.id)}
                    className={`group px-3 py-2.5 rounded-[10px] text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 border ${
                      isActive
                        ? 'bg-[#FFF0F4] dark:bg-[#321B24] border-[#7B3F57] dark:border-[#D48B9D] text-[#241B1D] dark:text-white font-bold'
                        : 'bg-transparent border-transparent hover:bg-white dark:hover:bg-[#25171C] text-[#6B5A5C] dark:text-[#B09FA3]'
                    }`}
                  >
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="truncate">{thread.title || 'New conversation'}</span>
                      <span className="text-[10px] opacity-75 font-normal">
                        {formatRelativeTime(thread.updated_at || thread.created_at)}
                      </span>
                    </div>

                    <button
                      type="button"
                      id={`btn-delete-thread-${thread.id}`}
                      data-testid={`btn-delete-thread-${thread.id}`}
                      title="Delete chat"
                      aria-label="Delete chat"
                      onClick={(e) => {
                        e.stopPropagation();
                        setThreadToDelete(thread);
                      }}
                      className="min-h-[44px] min-w-[44px] p-2 rounded-[6px] text-gray-400 hover:text-[#B3261E] hover:bg-red-50 dark:hover:bg-red-950/40 opacity-0 group-hover:opacity-100 transition-opacity focus:opacity-100 cursor-pointer inline-flex items-center justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Column: Active Conversation & Composer */}
        <main
          id="chat-conversation-area"
          data-testid="chat-conversation-area"
          className="flex-1 flex flex-col min-w-0 bg-white dark:bg-[#1E1418] relative"
        >
          {/* Top Bar: Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between p-3.5 border-b border-[#E8DDE0] dark:border-[#3E2730] bg-[#FCF9FA] dark:bg-[#1A1014] gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[#6B5A5C] dark:text-[#B09FA3]">Mode:</span>
              <button
                type="button"
                id="btn-chat-mode-notes"
                data-testid="btn-chat-mode-notes"
                disabled={isZeroChat}
                onClick={() => setActiveMode('notes')}
                className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-bold transition-all focus:outline-none focus:ring-2 focus:ring-[#7B3F57] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center ${
                  activeMode === 'notes'
                    ? 'bg-[#7B3F57] text-white shadow-xs'
                    : 'bg-gray-100 dark:bg-gray-800 text-[#6B5A5C] dark:text-[#B09FA3] hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                From my notes
              </button>
              <button
                type="button"
                id="btn-chat-mode-explain"
                data-testid="btn-chat-mode-explain"
                disabled={isZeroChat}
                onClick={() => setActiveMode('explain')}
                className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-[#7B3F57] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  activeMode === 'explain'
                    ? 'bg-[#7B3F57] text-white shadow-xs'
                    : 'bg-gray-100 dark:bg-gray-800 text-[#6B5A5C] dark:text-[#B09FA3] hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Explain simply</span>
              </button>
              <button
                type="button"
                id="btn-chat-mode-numerical"
                data-testid="btn-chat-mode-numerical"
                disabled={isZeroChat}
                onClick={() => setActiveMode('numerical')}
                className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-[#7B3F57] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  activeMode === 'numerical'
                    ? 'bg-[#7B3F57] text-white shadow-xs'
                    : 'bg-gray-100 dark:bg-gray-800 text-[#6B5A5C] dark:text-[#B09FA3] hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Numerical help</span>
              </button>
            </div>

            {/* Language Selector when Explain Mode is Active */}
            {activeMode === 'explain' && (
              <div
                id="explain-language-selector"
                data-testid="explain-language-selector"
                className="flex items-center gap-1.5 text-xs font-medium"
              >
                <span className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]">Language:</span>
                <button
                  type="button"
                  id="btn-lang-en"
                  data-testid="btn-lang-en"
                  onClick={() => handleSetExplainLang('en')}
                  className={`min-h-[44px] px-3 py-1.5 rounded-[6px] text-xs font-bold transition-all inline-flex items-center justify-center ${
                    explainLanguage === 'en'
                      ? 'bg-[#7B3F57] text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-[#6B5A5C] dark:text-[#B09FA3] hover:bg-gray-200'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  id="btn-lang-hi"
                  data-testid="btn-lang-hi"
                  onClick={() => handleSetExplainLang('hi')}
                  className={`min-h-[44px] px-3 py-1.5 rounded-[6px] text-xs font-bold transition-all inline-flex items-center justify-center ${
                    explainLanguage === 'hi'
                      ? 'bg-[#7B3F57] text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-[#6B5A5C] dark:text-[#B09FA3] hover:bg-gray-200'
                  }`}
                >
                  हिन्दी
                </button>
                <button
                  type="button"
                  id="btn-lang-hinglish"
                  data-testid="btn-lang-hinglish"
                  onClick={() => handleSetExplainLang('hinglish')}
                  className={`min-h-[44px] px-3 py-1.5 rounded-[6px] text-xs font-bold transition-all inline-flex items-center justify-center ${
                    explainLanguage === 'hinglish'
                      ? 'bg-[#7B3F57] text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-[#6B5A5C] dark:text-[#B09FA3] hover:bg-gray-200'
                  }`}
                >
                  Hinglish
                </button>
              </div>
            )}
          </div>

          {/* Conversation Messages Container */}
          <div
            id="chat-messages-scroll"
            data-testid="chat-messages-scroll"
            aria-live="polite"
            className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-4"
          >
            {/* Empty Scope / No Notes State (Notes mode) */}
            {noNotesScope && activeMode === 'notes' && (
              <div
                id="card-no-notes"
                data-testid="card-no-notes"
                className="p-5 rounded-[12px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeIn"
              >
                <div className="flex items-start gap-3">
                  <FileText className="w-5 h-5 text-[#7B3F57] dark:text-[#D48B9D] shrink-0 mt-0.5" />
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-semibold text-[#241B1D] dark:text-white">
                      No notes in this topic yet. Add notes or use Explain simply.
                    </p>
                    <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                      "From my notes" answers only using what is written in your notes.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    id="btn-add-notes-shortcut"
                    data-testid="btn-add-notes-shortcut"
                    onClick={onNavigateToNotes}
                    className="min-h-[44px] px-4 py-2 rounded-[10px] bg-[#7B3F57] hover:bg-[#683348] text-white text-xs font-bold transition-all focus:outline-none focus:ring-2 focus:ring-[#7B3F57] cursor-pointer inline-flex items-center"
                  >
                    Add notes
                  </button>
                  <button
                    type="button"
                    id="btn-explain-shortcut"
                    data-testid="btn-explain-shortcut"
                    onClick={() => setActiveMode('explain')}
                    className="min-h-[44px] px-3 py-2 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#7B3F57] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold transition-all cursor-pointer inline-flex items-center"
                  >
                    Explain simply
                  </button>
                </div>
              </div>
            )}

            {/* Empty Chat Greeting when new thread without messages */}
            {!noNotesScope && messages.length === 0 && !loadingMessages && !isSending && (
              <div
                id="card-new-chat-greeting"
                className="flex flex-col items-center justify-center py-12 px-4 text-center gap-2 text-[#6B5A5C] dark:text-[#B09FA3]"
              >
                <div className="w-10 h-10 rounded-full bg-[#FFF0F4] dark:bg-[#321B24] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5] mb-2">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-[#241B1D] dark:text-white">
                  {activeMode === 'explain'
                    ? `Ask for a simple explanation on ${nodeName}`
                    : activeMode === 'numerical'
                    ? `Paste a numerical problem from ${nodeName}`
                    : `Ask anything from your notes on ${nodeName}`}
                </h3>
                <p className="text-xs max-w-sm">
                  {activeMode === 'explain'
                    ? 'Get conceptual explanations with real-world examples in English, Hindi, or Hinglish.'
                    : activeMode === 'numerical'
                    ? 'Step-by-step hint ladder. Solve step by step, or get guided help.'
                    : 'Type a question below. The AI will answer strictly from what is written in your notes and cite exact lines.'}
                </p>
              </div>
            )}

            {/* Loading existing thread messages */}
            {loadingMessages && (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 text-[#7B3F57] dark:text-[#D48B9D] animate-spin" />
              </div>
            )}

            {/* Chronological Messages */}
            {messages.map((msg, i) => {
              if (msg.sender === 'student') {
                return (
                  <div
                    key={msg.id || i}
                    id={`message-student-${msg.id}`}
                    data-testid="message-student"
                    className="flex justify-end"
                  >
                    <div className="max-w-[85%] sm:max-w-[75%] rounded-[16px] rounded-tr-[4px] px-4 py-2.5 bg-[#7B3F57] text-white text-xs sm:text-sm font-medium shadow-xs">
                      <p className="whitespace-pre-wrap">{msg.question_text}</p>
                    </div>
                  </div>
                );
              }

              // Assistant message
              const isNotFound = msg.mode === 'notes' && (msg.found === false || msg.answer_text === 'I could not find this in your notes.');
              const isFlagged = flaggedMessages[msg.id] || msg.flagged;
              const isSaved = savedNotesMap[msg.id] || msg.is_saved;
              const isUnderstood = understoodMap[msg.id] !== undefined ? understoodMap[msg.id] : msg.understood;
              const limitReached = alternateLimitReachedMap[msg.id] || msg.alternate_limit_reached;

              // Ladder status for numerical
              const unlockedLevels = unlockedLadderMap[msg.id] || msg.ladder_unlocked || [];
              const isHintUnlocked = unlockedLevels.includes('hint');
              const isStepsUnlocked = unlockedLevels.includes('steps');
              const isFullSolutionUnlocked = unlockedLevels.includes('full_solution');
              const isSolvedExampleUnlocked = unlockedLevels.includes('solved_example');

              const content = ladderContentMap[msg.id] || {
                hint: msg.hint,
                steps: msg.steps,
                full_solution: msg.full_solution,
                solved_example: msg.solved_example,
              };

              return (
                <div
                  key={msg.id || i}
                  id={`message-ai-${msg.id}`}
                  data-testid="message-ai"
                  className="flex justify-start"
                >
                  <div className="max-w-[95%] sm:max-w-[85%] rounded-[16px] rounded-tl-[4px] p-4 bg-[#FCF9FA] dark:bg-[#25171C] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col gap-3 shadow-xs w-full">
                    {/* Header: Mode Badge & Flag Button */}
                    <div className="flex items-center justify-between gap-2">
                      {msg.mode === 'explain' || msg.mode === 'alternate' ? (
                        <div className="flex items-center gap-2">
                          <span
                            id={`badge-ai-explanation-${msg.id}`}
                            data-testid="badge-ai-explanation"
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF1CB] dark:bg-[#423315] text-[#8A5A12] dark:text-[#FDE68A] border border-[#FDE68A]/50 flex items-center gap-1 shrink-0"
                          >
                            <Sparkles className="w-3 h-3 text-[#8A5A12] dark:text-[#FDE68A]" />
                            <span>AI explanation, not from your notes</span>
                          </span>
                          {msg.language && (
                            <span className="text-[10px] uppercase font-bold text-[#8C7A7E] dark:text-[#A8989C]">
                              {msg.language === 'hi' ? 'हिन्दी' : msg.language === 'hinglish' ? 'Hinglish' : 'English'}
                            </span>
                          )}
                        </div>
                      ) : msg.mode === 'numerical' ? (
                        <span
                          id={`badge-numerical-help-${msg.id}`}
                          data-testid="badge-numerical-help"
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EFF6FF] dark:bg-[#1E293B] text-[#1D4ED8] dark:text-[#93C5FD] border border-[#BFDBFE]/50 flex items-center gap-1 shrink-0"
                        >
                          <Calculator className="w-3 h-3" />
                          <span>Numerical problem help</span>
                        </span>
                      ) : (
                        <span
                          id={`badge-from-notes-${msg.id}`}
                          data-testid="badge-from-notes"
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF0F4] dark:bg-[#321B24] text-[#7B3F57] dark:text-[#FFB7C5] border border-[#E8DDE0] dark:border-[#4A353D] flex items-center gap-1 shrink-0"
                        >
                          <FileText className="w-3 h-3" />
                          <span>From your notes</span>
                        </span>
                      )}

                      {/* Flag action / Thanks text */}
                      {isFlagged ? (
                        <span
                          id={`text-flagged-thanks-${msg.id}`}
                          data-testid="text-flagged-thanks"
                          className="min-h-[44px] inline-flex items-center text-[11px] font-semibold text-[#16A34A] dark:text-[#4ADE80] gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Thanks, we have flagged this</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          id={`btn-flag-message-${msg.id}`}
                          data-testid="btn-flag-message"
                          onClick={() => handleFlagMessage(msg.id)}
                          className="min-h-[44px] inline-flex items-center text-[11px] text-[#8C7A7E] dark:text-[#A8989C] hover:text-[#B3261E] dark:hover:text-[#FCA5A5] transition-colors underline cursor-pointer"
                        >
                          This looks wrong
                        </button>
                      )}
                    </div>

                    {/* Content Section by Mode */}
                    {isNotFound ? (
                      /* Not Found Card */
                      <div className="flex flex-col gap-2">
                        <p
                          id={`text-not-found-${msg.id}`}
                          data-testid="text-not-found"
                          className="text-xs sm:text-sm text-[#241B1D] dark:text-[#F3EDEE] font-medium"
                        >
                          I could not find this in your notes.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            id={`btn-explain-simply-${msg.id}`}
                            data-testid="btn-explain-simply"
                            title="Explain simply (costs 1 message)"
                            onClick={() =>
                              handleSend(msg.question_text || msg.question || input, undefined, 'explain')
                            }
                            className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] bg-[#FFF0F4] hover:bg-[#FFE5EC] dark:bg-[#321B24] dark:hover:bg-[#432330] border border-[#7B3F57] dark:border-[#D48B9D] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Explain simply</span>
                            <span className="text-[10px] font-normal opacity-80">(costs 1 message)</span>
                          </button>
                        </div>
                      </div>
                    ) : msg.kind === 'need_problem' ? (
                      /* Need Problem Friendly Card */
                      <div
                        id={`card-need-problem-${msg.id}`}
                        data-testid="card-need-problem"
                        className="flex flex-col gap-3"
                      >
                        <p
                          id={`text-need-problem-message-${msg.id}`}
                          data-testid="text-need-problem-message"
                          className="text-xs sm:text-sm text-[#241B1D] dark:text-[#F3EDEE] leading-relaxed"
                        >
                          {msg.message || 'Numerical help works on a problem with numbers. Type your numerical, or ask for a solved example.'}
                        </p>

                        {msg.suggestion && (
                          <div
                            id={`card-need-problem-suggestion-${msg.id}`}
                            data-testid="card-need-problem-suggestion"
                            className="p-3 rounded-[10px] bg-[#FAF5F7] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col gap-1 text-xs"
                          >
                            <span className="font-bold text-[#7B3F57] dark:text-[#FFB7C5]">Try a problem like:</span>
                            <p
                              id={`text-need-problem-suggestion-${msg.id}`}
                              data-testid="text-need-problem-suggestion"
                              className="text-xs text-[#241B1D] dark:text-white"
                            >
                              {msg.suggestion}
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          <button
                            type="button"
                            id={`btn-need-problem-example-${msg.id}`}
                            data-testid="btn-need-problem-example"
                            title="Show me a solved example (costs 1 message)"
                            onClick={() => {
                              setActiveMode('explain');
                              handleSend(
                                msg.original_question || msg.question_text || msg.question || 'force ka numerical example',
                                undefined,
                                'explain',
                                undefined,
                                true
                              );
                            }}
                            className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] bg-[#7B3F57] hover:bg-[#683449] text-white text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-xs focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Show me a solved example</span>
                            <span className="text-[10px] font-normal opacity-90">(costs 1 message)</span>
                          </button>

                          <button
                            type="button"
                            id={`btn-need-problem-type-${msg.id}`}
                            data-testid="btn-need-problem-type"
                            onClick={() => {
                              setActiveMode('numerical');
                              setTimeout(() => textareaRef.current?.focus(), 50);
                            }}
                            className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] border border-[#7B3F57] dark:border-[#D48B9D] text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] text-xs font-bold transition-all cursor-pointer inline-flex items-center focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                          >
                            Type my own problem
                          </button>
                        </div>
                      </div>
                    ) : msg.mode === 'explain' || msg.mode === 'alternate' ? (
                      /* Explain / Alternate Mode Answer Card */
                      <div className="flex flex-col gap-3">
                        {msg.sections && msg.sections.length > 0 ? (
                          /* Sectioned Explanation (CHANGE 2) */
                          <div className="flex flex-col gap-3">
                            {/* Overall Summary */}
                            {msg.summary && (
                              <p
                                id={`text-explain-summary-${msg.id}`}
                                data-testid="text-explain-summary"
                                className="text-xs sm:text-sm font-medium text-[#241B1D] dark:text-[#F3EDEE] leading-relaxed break-words"
                              >
                                {msg.summary}
                              </p>
                            )}

                            {/* Section Blocks */}
                            {msg.sections.map((sec, sIdx) => (
                              <div
                                key={sIdx}
                                id={`section-block-${msg.id}-${sIdx}`}
                                data-testid="section-block"
                                className="p-3.5 rounded-[12px] bg-[#FAF5F7] dark:bg-[#251A1E] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col gap-2.5 break-words"
                              >
                                {/* Section Title */}
                                <h4
                                  id={`text-section-title-${msg.id}-${sIdx}`}
                                  data-testid="text-section-title"
                                  className="text-sm sm:text-base font-bold text-[#7B3F57] dark:text-[#FFB7C5] break-words"
                                >
                                  {sec.title}
                                </h4>

                                {/* Section Explanation */}
                                <p
                                  id={`text-section-explanation-${msg.id}-${sIdx}`}
                                  data-testid="text-section-explanation"
                                  className="text-xs sm:text-sm text-[#241B1D] dark:text-[#F3EDEE] whitespace-pre-wrap leading-relaxed font-normal break-words"
                                >
                                  <span data-testid="text-explain-explanation">{sec.explanation}</span>
                                </p>

                                {/* Section Formulas */}
                                {sec.formulas && sec.formulas.length > 0 && (
                                  <div
                                    id={`card-section-formulas-${msg.id}-${sIdx}`}
                                    data-testid="card-section-formulas"
                                    className="p-3 rounded-[10px] bg-white dark:bg-[#1A1215] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-col gap-2 break-words"
                                  >
                                    <div data-testid="card-explain-formulas" className="flex flex-col gap-2">
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#7B3F57] dark:text-[#FFB7C5]">
                                        {sec.formulas.length > 1 ? 'Formulas' : 'Formula'}
                                      </span>
                                      <div className="flex flex-col gap-2">
                                        {sec.formulas.map((item, fIdx) => (
                                          <div
                                            key={fIdx}
                                            id={`formula-item-${msg.id}-${sIdx}-${fIdx}`}
                                            data-testid="formula-item"
                                            className="flex flex-col gap-1 pb-1.5 border-b last:border-b-0 border-[#E8DDE0] dark:border-[#3E2730]"
                                          >
                                            <ChatFormula
                                              id={`text-formula-expr-${msg.id}-${sIdx}-${fIdx}`}
                                              data-testid="text-formula-expr"
                                              formula={item.formula}
                                            />
                                            {item.meaning && (
                                              <div
                                                id={`text-formula-meaning-${msg.id}-${sIdx}-${fIdx}`}
                                                data-testid="text-formula-meaning"
                                                className="text-xs text-[#6B5A5E] dark:text-[#B09FA3] leading-relaxed break-words"
                                              >
                                                {item.meaning}
                                              </div>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* Section Example */}
                                {sec.example && (
                                  <div
                                    id={`card-section-example-${msg.id}-${sIdx}`}
                                    data-testid="card-section-example"
                                    className="p-3 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col gap-1 text-xs break-words"
                                  >
                                    <div data-testid="card-explain-example" className="flex flex-col gap-1">
                                      <span className="font-bold text-[#7B3F57] dark:text-[#FFB7C5]">Example:</span>
                                      <p
                                        id={`text-section-example-${msg.id}-${sIdx}`}
                                        data-testid="text-section-example"
                                        className="whitespace-pre-wrap text-[#241B1D] dark:text-white font-normal break-words"
                                      >
                                        <span data-testid="text-explain-example">{sec.example}</span>
                                      </p>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          /* Legacy stored messages without sections render exactly as before */
                          <>
                            {/* Formula Block (above explanation) */}
                            {msg.formulas && msg.formulas.length > 0 && (
                              <div
                                id={`card-explain-formulas-${msg.id}`}
                                data-testid="card-explain-formulas"
                                className="p-3.5 rounded-[12px] bg-[#FAF5F7] dark:bg-[#251A1E] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col gap-2"
                              >
                                <span className="text-[11px] font-bold uppercase tracking-wider text-[#7B3F57] dark:text-[#FFB7C5]">
                                  {msg.formulas.length > 1 ? 'Formulas' : 'Formula'}
                                </span>
                                <div className="flex flex-col gap-2.5">
                                  {msg.formulas.map((item, idx) => (
                                    <div
                                      key={idx}
                                      id={`formula-item-${msg.id}-${idx}`}
                                      data-testid="formula-item"
                                      className="flex flex-col gap-1 pb-2 border-b last:border-b-0 border-[#E8DDE0] dark:border-[#3E2730]"
                                    >
                                      <ChatFormula
                                        id={`text-formula-expr-${msg.id}-${idx}`}
                                        data-testid="text-formula-expr"
                                        formula={item.formula}
                                      />
                                      {item.meaning && (
                                        <div
                                          id={`text-formula-meaning-${msg.id}-${idx}`}
                                          data-testid="text-formula-meaning"
                                          className="text-xs text-[#6B5A5E] dark:text-[#B09FA3] leading-relaxed break-words"
                                        >
                                          {item.meaning}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* PLAIN TEXT EXPLANATION ONLY */}
                            <p
                              id={`text-explain-explanation-${msg.id}`}
                              data-testid="text-explain-explanation"
                              className="text-xs sm:text-sm text-[#241B1D] dark:text-[#F3EDEE] whitespace-pre-wrap leading-relaxed font-normal"
                            >
                              {msg.explanation || msg.answer_text}
                            </p>

                            {/* Example Box */}
                            {msg.example && (
                              <div
                                id={`card-explain-example-${msg.id}`}
                                data-testid="card-explain-example"
                                className="p-3 rounded-[10px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col gap-1 text-xs"
                              >
                                <span className="font-bold text-[#7B3F57] dark:text-[#FFB7C5]">Example:</span>
                                <p
                                  id={`text-explain-example-${msg.id}`}
                                  data-testid="text-explain-example"
                                  className="whitespace-pre-wrap text-[#241B1D] dark:text-white font-normal"
                                >
                                  {msg.example}
                                </p>
                              </div>
                            )}
                          </>
                        )}

                        {/* Understanding Feedback & Save to Notes */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                          <div className="flex items-center gap-2">
                            {isUnderstood === true ? (
                              <span
                                id={`badge-understood-yes-${msg.id}`}
                                data-testid="badge-understood-yes"
                                className="text-xs font-semibold text-[#16A34A] dark:text-[#4ADE80] flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Understood · Glad that helped!</span>
                              </span>
                            ) : limitReached ? (
                              <span
                                id={`text-alternate-limit-${msg.id}`}
                                data-testid="text-alternate-limit"
                                className="text-xs text-[#8C7A7E] dark:text-[#A8989C]"
                              >
                                You have reached the maximum of 2 alternate explanations. Try asking a different question or review earlier steps.
                              </span>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-[#241B1D] dark:text-white">
                                  Did you understand?
                                </span>
                                <button
                                  type="button"
                                  id={`btn-understood-yes-${msg.id}`}
                                  data-testid="btn-understood-yes"
                                  onClick={() => handleMarkUnderstood(msg.id, true)}
                                  className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] bg-[#E8F5E9] hover:bg-[#C8E6C9] dark:bg-[#1B3820] text-[#1B5E20] dark:text-[#A5D6A7] text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#16A34A]"
                                >
                                  Yes
                                </button>
                                <button
                                  type="button"
                                  id={`btn-understood-not-yet-${msg.id}`}
                                  data-testid="btn-understood-not-yet"
                                  onClick={() => handleMarkUnderstood(msg.id, false)}
                                  className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] bg-[#FFF0F4] hover:bg-[#FFE5EC] dark:bg-[#321B24] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                                >
                                  Not yet
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Save to my notes button */}
                          <div>
                            {isSaved ? (
                              <span
                                id={`text-saved-to-notes-${msg.id}`}
                                data-testid="text-saved-to-notes"
                                className="min-h-[44px] inline-flex items-center text-xs font-semibold text-[#16A34A] dark:text-[#4ADE80] gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Saved</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                id={`btn-save-to-notes-${msg.id}`}
                                data-testid="btn-save-to-notes"
                                onClick={() => handleSaveToNotes(msg.id)}
                                className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] border border-[#7B3F57] dark:border-[#D48B9D] text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                              >
                                Save to my notes
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : msg.mode === 'numerical' ? (
                      /* Numerical Help Ladder Card */
                      <div className="flex flex-col gap-3">
                        {/* 1. Student tries first Card */}
                        <div
                          id={`card-student-tries-first-${msg.id}`}
                          data-testid="card-student-tries-first"
                          className="p-3.5 rounded-[12px] bg-white dark:bg-[#1A1014] border border-[#E8DDE0] dark:border-[#4A353D] flex flex-col gap-2.5"
                        >
                          <div className="flex items-center gap-2 text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                            <Calculator className="w-4 h-4" />
                            <span>Student tries first</span>
                          </div>
                          <p className="text-xs sm:text-sm text-[#241B1D] dark:text-white font-medium">
                            {msg.question_text || msg.question}
                          </p>

                          <div className="flex flex-col gap-2">
                            <textarea
                              id={`input-attempt-${msg.id}`}
                              data-testid="input-attempt"
                              rows={2}
                              value={attemptInputs[msg.id] ?? (msg.attempt_text || '')}
                              onChange={(e) =>
                                setAttemptInputs((prev) => ({ ...prev, [msg.id]: e.target.value }))
                              }
                              placeholder="Write your attempt or formula here before unlocking the hint..."
                              className="w-full p-2.5 text-xs rounded-[8px] border border-[#E8DDE0] dark:border-[#4A353D] bg-[#FCF9FA] dark:bg-[#25171C] text-[#241B1D] dark:text-white outline-none focus:border-[#7B3F57]"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                id={`btn-show-hint-${msg.id}`}
                                data-testid="btn-show-hint"
                                disabled={!(attemptInputs[msg.id]?.trim() || msg.attempt_text?.trim())}
                                onClick={() =>
                                  handleUnlockLadder(
                                    msg.id,
                                    'hint',
                                    attemptInputs[msg.id] || msg.attempt_text || ''
                                  )
                                }
                                className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] bg-[#7B3F57] hover:bg-[#683348] disabled:bg-gray-200 dark:disabled:bg-gray-800 disabled:text-gray-400 dark:disabled:text-gray-600 text-white text-xs font-bold transition-all cursor-pointer disabled:cursor-not-allowed inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                              >
                                Show hint
                              </button>
                              <button
                                type="button"
                                id={`btn-i-am-stuck-${msg.id}`}
                                data-testid="btn-i-am-stuck"
                                onClick={() => handleUnlockLadder(msg.id, 'hint', undefined, true)}
                                className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] border border-[#E8DDE0] dark:border-[#4A353D] text-[#6B5A5C] dark:text-[#B09FA3] hover:bg-gray-50 dark:hover:bg-[#25171C] text-xs font-semibold transition-all cursor-pointer inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                              >
                                I am stuck
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* 2. Numerical Ladder: Rung 1 (Hint) */}
                        {isHintUnlocked ? (
                          <div
                            id={`card-ladder-hint-${msg.id}`}
                            data-testid="card-ladder-hint"
                            className="p-3.5 rounded-[12px] bg-[#FFF1CB]/60 dark:bg-[#3D3015] border border-[#FDE68A] dark:border-[#5E481F] flex flex-col gap-1.5 text-xs"
                          >
                            <span className="font-bold text-[#8A5A12] dark:text-[#FDE68A]">1 · Hint:</span>
                            <p className="whitespace-pre-wrap text-[#241B1D] dark:text-white font-normal">
                              {content.hint}
                            </p>
                          </div>
                        ) : (
                          <div
                            id={`ladder-rung-hint-${msg.id}`}
                            data-testid="ladder-rung-hint"
                            className="p-3 rounded-[10px] bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 flex items-center justify-between text-xs text-gray-500"
                          >
                            <span className="font-semibold flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5" />
                              <span>1 · Hint (Locked - attempt or skip required)</span>
                            </span>
                          </div>
                        )}

                        {/* 3. Numerical Ladder: Rung 2 (Steps) */}
                        {isStepsUnlocked ? (
                          <div
                            id={`card-ladder-steps-${msg.id}`}
                            data-testid="card-ladder-steps"
                            className="p-3.5 rounded-[12px] bg-[#F0FDF4] dark:bg-[#142D1C] border border-[#BBF7D0] dark:border-[#235832] flex flex-col gap-1.5 text-xs"
                          >
                            <span className="font-bold text-[#166534] dark:text-[#86EFAC]">2 · Steps:</span>
                            <div className="flex flex-col gap-1 text-[#241B1D] dark:text-white">
                              {Array.isArray(content.steps) ? (
                                content.steps.map((step, sIdx) => (
                                  <div key={sIdx} className="flex gap-2 font-normal">
                                    <span className="font-bold">{sIdx + 1}.</span>
                                    <span>{step}</span>
                                  </div>
                                ))
                              ) : (
                                <p className="whitespace-pre-wrap font-normal">{content.steps}</p>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div
                            id={`ladder-rung-steps-${msg.id}`}
                            data-testid="ladder-rung-steps"
                            className="p-3 rounded-[10px] bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 flex items-center justify-between text-xs text-gray-500"
                          >
                            <span className="font-semibold flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5" />
                              <span>
                                2 · Steps {isHintUnlocked ? '(Locked - click to unlock)' : '(Locked until hint is shown)'}
                              </span>
                            </span>
                            {isHintUnlocked && (
                              <button
                                type="button"
                                id={`btn-unlock-steps-${msg.id}`}
                                data-testid="btn-unlock-steps"
                                onClick={() => handleUnlockLadder(msg.id, 'steps')}
                                className="min-h-[44px] px-3.5 py-1.5 rounded-[6px] bg-[#7B3F57] hover:bg-[#683348] text-white font-bold text-xs transition-all cursor-pointer inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                              >
                                Show steps
                              </button>
                            )}
                          </div>
                        )}

                        {/* 4. Numerical Ladder: Rung 3 (Full solution) */}
                        {isFullSolutionUnlocked ? (
                          <div
                            id={`card-ladder-solution-${msg.id}`}
                            data-testid="card-ladder-solution"
                            className="p-3.5 rounded-[12px] bg-[#EFF6FF] dark:bg-[#172554] border border-[#BFDBFE] dark:border-[#1E3A8A] flex flex-col gap-1.5 text-xs"
                          >
                            <span className="font-bold text-[#1D4ED8] dark:text-[#93C5FD]">3 · Full solution:</span>
                            <p className="whitespace-pre-wrap text-[#241B1D] dark:text-white font-normal">
                              {content.full_solution}
                            </p>
                          </div>
                        ) : (
                          <div
                            id={`ladder-rung-solution-${msg.id}`}
                            data-testid="ladder-rung-solution"
                            className="p-3 rounded-[10px] bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 flex items-center justify-between text-xs text-gray-500"
                          >
                            <span className="font-semibold flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5" />
                              <span>
                                3 · Full solution{' '}
                                {isStepsUnlocked ? '(Locked - click to unlock)' : '(Locked until steps are shown)'}
                              </span>
                            </span>
                            {isStepsUnlocked && (
                              <button
                                type="button"
                                id={`btn-unlock-solution-${msg.id}`}
                                data-testid="btn-unlock-solution"
                                onClick={() => handleUnlockLadder(msg.id, 'full_solution')}
                                className="min-h-[44px] px-3.5 py-1.5 rounded-[6px] bg-[#7B3F57] hover:bg-[#683348] text-white font-bold text-xs transition-all cursor-pointer inline-flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                              >
                                Show full solution
                              </button>
                            )}
                          </div>
                        )}

                        {/* 5. Solved Example Action & Card */}
                        {isSolvedExampleUnlocked ? (
                          <div
                            id={`card-solved-example-${msg.id}`}
                            data-testid="card-solved-example"
                            className="p-3.5 rounded-[12px] bg-[#FAF5FF] dark:bg-[#2E1065] border border-[#E9D5FF] dark:border-[#581C87] flex flex-col gap-1.5 text-xs"
                          >
                            <span className="font-bold text-[#7E22CE] dark:text-[#D8B4FE]">Solved example:</span>
                            <p className="whitespace-pre-wrap text-[#241B1D] dark:text-white font-normal">
                              {content.solved_example}
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              id={`btn-show-solved-example-${msg.id}`}
                              data-testid="btn-show-solved-example"
                              disabled={!isHintUnlocked}
                              onClick={() => handleUnlockLadder(msg.id, 'solved_example')}
                              className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] border border-[#7B3F57] dark:border-[#D48B9D] disabled:border-gray-300 dark:disabled:border-gray-800 text-[#7B3F57] dark:text-[#FFB7C5] disabled:text-gray-400 dark:disabled:text-gray-600 disabled:cursor-not-allowed text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                            >
                              {!isHintUnlocked ? <Lock className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
                              <span>Show a solved example {!isHintUnlocked && '(Unlocks after hint)'}</span>
                            </button>
                          </div>
                        )}

                        {/* 6. Textbook Note */}
                        <div className="pt-1 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                          <span
                            id={`text-textbook-note-${msg.id}`}
                            data-testid="text-textbook-note"
                            className="text-[11px] text-[#8A5A12] dark:text-[#FDE68A] font-medium"
                          >
                            Check this against your textbook
                          </span>
                        </div>
                      </div>
                    ) : (
                      /* Notes Mode Answer Card */
                      <div className="flex flex-col gap-2.5">
                        {/* PLAIN TEXT ANSWER ONLY - NEVER DANGEROUSLY SET INNER HTML */}
                        <p
                          id={`text-answer-${msg.id}`}
                          data-testid="text-answer"
                          className="text-xs sm:text-sm text-[#241B1D] dark:text-[#F3EDEE] whitespace-pre-wrap leading-relaxed font-normal"
                        >
                          {msg.answer_text || (typeof msg.answer === 'string' ? msg.answer : '')}
                        </p>

                        {/* Citation Chips */}
                        {msg.citations && msg.citations.length > 0 && (
                          <div
                            id={`citations-${msg.id}`}
                            data-testid="citations-container"
                            className="flex flex-col gap-1.5 pt-1 border-t border-[#E8DDE0] dark:border-[#3E2730]"
                          >
                            <span className="text-[10px] font-bold text-[#8C7A7E] dark:text-[#A8989C] uppercase tracking-wider">
                              Citations:
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {msg.citations.map((cit, cIdx) => {
                                const isExpanded = !!expandedCitations[msg.id]?.[cit.line];
                                return (
                                  <div key={cIdx} className="flex flex-col gap-1">
                                    <button
                                      type="button"
                                      id={`chip-citation-${msg.id}-${cit.line}`}
                                      data-testid={`chip-citation-${cit.line}`}
                                      onClick={() => toggleCitation(msg.id, cit.line)}
                                      aria-expanded={isExpanded}
                                      className={`min-h-[44px] px-3 py-1.5 rounded-[6px] text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1 focus:outline-none focus:ring-2 focus:ring-[#7B3F57] ${
                                        isExpanded
                                          ? 'bg-[#7B3F57] text-white border border-[#7B3F57]'
                                          : 'bg-[#F2C7C7]/50 dark:bg-[#4A2332] text-[#7B3F57] dark:text-[#D48B9D] border border-[#7B3F57]/30 hover:border-[#7B3F57]'
                                      }`}
                                    >
                                      <span>{cit.line}</span>
                                    </button>

                                    {/* Expanded Citation Detail */}
                                    {isExpanded && (
                                      <div
                                        id={`citation-detail-${msg.id}-${cit.line}`}
                                        data-testid={`citation-detail-${cit.line}`}
                                        className="p-2 rounded-[8px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-xs text-[#241B1D] dark:text-white font-mono animate-fadeIn"
                                      >
                                        <span className="font-bold text-[#7B3F57] dark:text-[#D48B9D]">
                                          {cit.line} ·{' '}
                                        </span>
                                        <span>{cit.line_text || cit.quote}</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Static note footer */}
                        <div className="pt-1">
                          <span className="text-[11px] text-[#8C7A7E] dark:text-[#A8989C]">
                            Check this against your textbook
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Thinking / Loading Card */}
            {isSending && (
              <div id="card-thinking" data-testid="card-thinking" className="flex justify-start animate-fadeIn">
                <div className="max-w-[90%] sm:max-w-[70%] rounded-[16px] rounded-tl-[4px] p-4 bg-[#FCF9FA] dark:bg-[#25171C] border border-[#E8DDE0] dark:border-[#4A353D] flex items-center gap-3">
                  <Loader2 className="w-4 h-4 text-[#7B3F57] dark:text-[#D48B9D] animate-spin shrink-0" />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-bold text-[#241B1D] dark:text-white">Thinking...</span>
                    {slowTimerActive && (
                      <span
                        id="text-slow-hint"
                        data-testid="text-slow-hint"
                        className="text-[11px] text-[#6B5A5C] dark:text-[#B09FA3]"
                      >
                        Getting things ready, this can take up to a minute
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Failed Call Card */}
            {failedCallError && (() => {
              const isDailyLimitError =
                failedErrorCode === 'AI_CHAT_LIMIT' ||
                failedErrorCode === 'AI_ACTION_LIMIT' ||
                failedErrorCode === 'AI_DAILY_QUOTA_EXHAUSTED';
              const needsResetHint =
                isDailyLimitError &&
                !failedCallError.toLowerCase().includes('reset') &&
                !failedCallError.toLowerCase().includes('come back');
              const resetSuffix = needsResetHint
                ? ` Come back after ${failedResetTime || resetsAtTime || 'midnight Pacific'}.`
                : '';

              return (
                <div
                  id="card-failed-call"
                  data-testid="card-failed-call"
                  role="alert"
                  className="p-3.5 rounded-[12px] bg-[#FFF8FA] dark:bg-[#2E2325] border border-[#F2C7C7] dark:border-[#4A383C] flex items-center justify-between gap-3 text-xs text-[#171214] dark:text-[#F4E9EA]"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-[#B42318] dark:text-[#F29A93]" />
                    <span>
                      {failedCallError}
                      {resetSuffix}
                    </span>
                  </div>
                  {!isDailyLimitError && lastFailedQuestion && (
                    <button
                      type="button"
                      id="btn-retry-chat"
                      data-testid="btn-retry-chat"
                      onClick={handleRetryFailed}
                      className="min-h-[44px] px-3.5 py-1.5 rounded-[8px] bg-[#B42318] hover:bg-[#911B12] text-[#FFFFFF] font-bold text-xs shrink-0 cursor-pointer inline-flex items-center"
                    >
                      Try again
                    </button>
                  )}
                </div>
              );
            })()}

            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Composer Area */}
          <div className="p-3 sm:p-4 border-t border-[#E8DDE0] dark:border-[#3E2730] bg-[#FCF9FA] dark:bg-[#1A1014] flex flex-col gap-2">
            {/* Live Usage widget */}
            <div className="flex items-center justify-between text-xs">
              <UsageNote variant="chat_line" id="usage-note-chat" testId="usage-note-chat" />
            </div>

            {/* Composer Box */}
            <div className="relative flex flex-col rounded-[12px] border border-[#E8DDE0] dark:border-[#4A353D] bg-white dark:bg-[#25171C] overflow-hidden focus-within:border-[#7B3F57] transition-all">
              <textarea
                ref={textareaRef}
                id="input-chat-message"
                data-testid="input-chat-message"
                rows={3}
                maxLength={1000}
                disabled={isSending || isZeroChat}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={
                  isZeroChat
                    ? `You have used your ${chatLimit} chat messages for today. They reset at ${resetsAtTime}.`
                    : activeMode === 'explain'
                    ? `Ask for a simple explanation in ${explainLanguage === 'hi' ? 'Hindi' : explainLanguage === 'hinglish' ? 'Hinglish' : 'English'}...`
                    : activeMode === 'numerical'
                    ? 'Type your numerical with its numbers'
                    : 'Ask a question about these notes... (Enter to send, Shift+Enter for new line)'
                }
                className="w-full p-3 text-xs sm:text-sm bg-transparent outline-none resize-none text-[#241B1D] dark:text-white placeholder:text-[#8C7A7E] dark:placeholder:text-[#A8989C] disabled:opacity-60 disabled:cursor-not-allowed"
              />

              <div className="flex items-center justify-between px-3 py-2 bg-[#FCF9FA] dark:bg-[#1E1418] border-t border-[#E8DDE0] dark:border-[#3E2730]">
                <span id="char-counter" data-testid="char-counter" className="text-[11px] text-[#8C7A7E] dark:text-[#A8989C]">
                  {input.length} / 1,000
                </span>

                <button
                  type="button"
                  id="btn-send-chat"
                  data-testid="btn-send-chat"
                  disabled={!input.trim() || isSending || isZeroChat}
                  onClick={() => handleSend()}
                  aria-label="Send message"
                  className="min-h-[44px] px-4 py-2 rounded-[8px] bg-[#7B3F57] hover:bg-[#683348] disabled:bg-gray-300 dark:disabled:bg-gray-800 text-white text-xs font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                >
                  {isSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Send</span>
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* 4. Mobile / Tablet Chats Sheet (390px / 834px) */}
      {showMobileChats && (
        <div
          id="sheet-mobile-chats"
          data-testid="sheet-mobile-chats"
          className="fixed inset-0 z-50 bg-black/60 flex md:hidden animate-fadeIn"
        >
          <div className="w-full max-w-xs sm:max-w-sm h-full bg-white dark:bg-[#1E1418] flex flex-col p-4 gap-3 shadow-2xl animate-slideRight">
            <div className="flex items-center justify-between pb-3 border-b border-[#E8DDE0] dark:border-[#3E2730]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  id="btn-close-chats"
                  data-testid="btn-close-chats"
                  onClick={() => setShowMobileChats(false)}
                  aria-label="Close chats"
                  className="min-h-[44px] min-w-[44px] p-2 rounded-[6px] hover:bg-gray-100 dark:hover:bg-gray-800 text-[#241B1D] dark:text-white inline-flex items-center justify-center"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h2 className="text-sm font-bold text-[#241B1D] dark:text-white">Chats ({threads.length})</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileChats(false)}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] p-2 rounded-[6px] text-gray-400 hover:text-gray-600 inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              id="btn-new-chat-mobile"
              data-testid="btn-new-chat-mobile"
              onClick={handleNewChat}
              className="w-full min-h-[44px] py-2.5 px-3.5 rounded-[10px] bg-[#7B3F57] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New chat</span>
            </button>

            <div className="flex flex-col gap-1 overflow-y-auto flex-1 mt-1">
              {threads.map((thread) => {
                const isActive = thread.id === activeThreadId;
                return (
                  <div
                    key={thread.id}
                    id={`thread-item-mobile-${thread.id}`}
                    data-testid={`thread-item-mobile-${thread.id}`}
                    onClick={() => handleSelectThread(thread.id)}
                    className={`px-3 py-2.5 rounded-[10px] text-xs transition-colors cursor-pointer flex items-center justify-between gap-2 border ${
                      isActive
                        ? 'bg-[#FFF0F4] dark:bg-[#321B24] border-[#7B3F57] dark:border-[#D48B9D] text-[#241B1D] dark:text-white font-bold'
                        : 'bg-transparent border-transparent hover:bg-gray-50 dark:hover:bg-[#25171C] text-[#6B5A5C] dark:text-[#B09FA3]'
                    }`}
                  >
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="truncate">{thread.title || 'New conversation'}</span>
                      <span className="text-[10px] opacity-75 font-normal">
                        {formatRelativeTime(thread.updated_at || thread.created_at)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setThreadToDelete(thread);
                      }}
                      className="p-1 text-gray-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 5. Delete Chat Confirmation Modal */}
      {threadToDelete && (
        <div
          id="modal-delete-chat"
          data-testid="modal-delete-chat"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 animate-fadeIn"
        >
          <div className="w-full max-w-sm bg-white dark:bg-[#1E1418] border border-[#E8DDE0] dark:border-[#3E2730] rounded-[16px] p-5 shadow-2xl flex flex-col gap-4 animate-scaleUp">
            <div className="flex flex-col gap-1.5">
              <h3 className="text-base font-bold text-[#241B1D] dark:text-white">Delete this chat?</h3>
              <p className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                "{threadToDelete.title || 'New conversation'}" will be deleted. This cannot be undone.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730]">
              <button
                type="button"
                id="btn-cancel-delete-thread"
                data-testid="btn-cancel-delete-thread"
                disabled={isDeletingThread}
                onClick={() => setThreadToDelete(null)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2 rounded-[10px] text-xs font-semibold border border-[#E8DDE0] dark:border-[#4A353D] hover:bg-gray-50 dark:hover:bg-[#2A1E22] text-[#241B1D] dark:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-delete-thread"
                data-testid="btn-confirm-delete-thread"
                disabled={isDeletingThread}
                onClick={handleConfirmDeleteThread}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2 rounded-[10px] text-xs font-bold bg-[#B3261E] hover:bg-[#992019] text-white gap-1.5 cursor-pointer"
              >
                {isDeletingThread ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Toast Notification */}
      {toastMessage && (
        <div
          id="chat-toast"
          className="fixed bottom-5 right-5 z-50 bg-[#241B1D] dark:bg-white text-white dark:text-[#241B1D] text-xs font-semibold px-4 py-2.5 rounded-[10px] shadow-lg animate-fadeIn"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};
