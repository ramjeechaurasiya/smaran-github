import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  ChevronDown,
  Plus,
  Edit2,
  AlertCircle,
  RefreshCw,
  Loader2,
  CheckCircle2,
  Check,
  X,
  Search,
  ChevronDownSquare,
  ChevronUpSquare,
  Info,
  Copy,
  Users,
  History,
  BookOpen,
  Layers,
  ArrowLeft,
} from 'lucide-react';
import { adminFetch } from '../lib/api';

export type SyllabusHierarchyLevel =
  | 'exam'
  | 'board_or_stage'
  | 'class_or_level'
  | 'stream'
  | 'subject'
  | 'section'
  | 'chapter'
  | 'subsection'
  | 'subtopic';

export interface SyllabusNode {
  id: string;
  parent_id: string | null;
  level: SyllabusHierarchyLevel;
  name: string;
  sort_order: number;
  textbook?: string | null;
  source_name?: string | null;
  source_type?: string | null;
  source_year?: number | null;
  verified: boolean;
  verified_on?: string | null;
  verified_at?: string | null;
  verified_by?: string | null;
  note?: string | null;
  catalog_id?: string | null;
  updated_at?: string;
  is_context_ancestor?: boolean;
}

interface NodeDetailData {
  student_count: number;
  recent_changes: Array<{
    action: string;
    admin_email: string;
    created_at: string;
  }>;
}

/**
 * Allowed syllabus hierarchy levels and child-parent mapping.
 * Defined in 1:1 parity with apps/api/src/routes/admin.routes.ts (Check 3.5).
 */
const SYLLABUS_LEVEL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'chapter', label: 'Chapter' },
  { value: 'subject', label: 'Subject' },
  { value: 'class_or_level', label: 'Class / Level' },
  { value: 'stream', label: 'Stream' },
  { value: 'section', label: 'Section' },
  { value: 'subsection', label: 'Subsection' },
  { value: 'subtopic', label: 'Subtopic' },
  { value: 'board_or_stage', label: 'Board / Stage' },
  { value: 'exam', label: 'Exam (Root)' },
];

const DEFAULT_CHILD_LEVEL: Record<string, string> = {
  exam: 'class_or_level',
  board_or_stage: 'class_or_level',
  class_or_level: 'subject',
  stream: 'subject',
  subject: 'chapter',
  section: 'chapter',
  chapter: 'subsection',
  subsection: 'subtopic',
  subtopic: '',
};

function getExamPriority(pathOrName: string): number {
  const lower = pathOrName.toLowerCase();
  if (lower.includes('jee')) return 1;
  if (lower.includes('neet')) return 2;
  if (lower.includes('cbse')) return 3;
  if (lower.includes('icse') || lower.includes('isc')) return 4;
  if (lower.includes('up board') || lower.includes('upmsp')) return 5;
  if (lower.includes('board') || lower.includes('state')) return 6;
  if (lower.includes('ssc')) return 7;
  if (lower.includes('bank')) return 8;
  return 9;
}

function getClassNumber(str: string): number {
  const match = str.match(/class\s*(\d+)/i);
  return match ? parseInt(match[1], 10) : 999;
}

function compareOptgroups(groupA: string, groupB: string): number {
  const prioA = getExamPriority(groupA);
  const prioB = getExamPriority(groupB);
  if (prioA !== prioB) return prioA - prioB;

  const classA = getClassNumber(groupA);
  const classB = getClassNumber(groupB);
  if (classA !== classB) return classA - classB;

  return groupA.localeCompare(groupB);
}

function compareCandidateParents(
  a: { node: SyllabusNode; path: string },
  b: { node: SyllabusNode; path: string }
): number {
  if (a.node.level !== b.node.level) {
    if (a.node.level === 'stream') return -1;
    if (b.node.level === 'stream') return 1;
  }
  return a.node.name.localeCompare(b.node.name);
}

const ALLOWED_CHILD_LEVELS: Record<string, string[]> = {
  exam: ['board_or_stage', 'class_or_level', 'stream', 'subject'],
  board_or_stage: ['class_or_level', 'stream', 'subject'],
  class_or_level: ['stream', 'subject'],
  stream: ['subject'],
  subject: ['section', 'chapter'],
  section: ['chapter'],
  chapter: ['subsection'],
  subsection: ['subtopic'],
  subtopic: [],
};

const LEVEL_CONFIG: Record<
  string,
  { label: string; bg: string; text: string; darkBg: string; darkText: string }
> = {
  exam: {
    label: 'Exam',
    bg: 'bg-[#FCE7F3]',
    text: 'text-[#9D174D]',
    darkBg: 'dark:bg-[#831843]/40',
    darkText: 'dark:text-[#F472B6]',
  },
  board_or_stage: {
    label: 'Board',
    bg: 'bg-[#EDE9FE]',
    text: 'text-[#6D28D9]',
    darkBg: 'dark:bg-[#4C1D95]/40',
    darkText: 'dark:text-[#C4B5FD]',
  },
  class_or_level: {
    label: 'Class',
    bg: 'bg-[#E0F2FE]',
    text: 'text-[#0369A1]',
    darkBg: 'dark:bg-[#075985]/40',
    darkText: 'dark:text-[#7DD3FC]',
  },
  stream: {
    label: 'Stream',
    bg: 'bg-[#FEF3C7]',
    text: 'text-[#B45309]',
    darkBg: 'dark:bg-[#78350F]/40',
    darkText: 'dark:text-[#FCD34D]',
  },
  subject: {
    label: 'Subject',
    bg: 'bg-[#DBEAFE]',
    text: 'text-[#1D4ED8]',
    darkBg: 'dark:bg-[#1E3A8A]/40',
    darkText: 'dark:text-[#93C5FD]',
  },
  section: {
    label: 'Section',
    bg: 'bg-[#F3E8FF]',
    text: 'text-[#7E22CE]',
    darkBg: 'dark:bg-[#581C87]/40',
    darkText: 'dark:text-[#D8B4FE]',
  },
  chapter: {
    label: 'Chapter',
    bg: 'bg-[#D1FAE5]',
    text: 'text-[#047857]',
    darkBg: 'dark:bg-[#064E3B]/40',
    darkText: 'dark:text-[#6EE7B7]',
  },
  subsection: {
    label: 'Subsection',
    bg: 'bg-[#F3F4F6]',
    text: 'text-[#4B5563]',
    darkBg: 'dark:bg-[#374151]/40',
    darkText: 'dark:text-[#D1D5DB]',
  },
  subtopic: {
    label: 'Subtopic',
    bg: 'bg-[#F3F4F6]',
    text: 'text-[#6B7280]',
    darkBg: 'dark:bg-[#374151]/40',
    darkText: 'dark:text-[#9CA3AF]',
  },
};

const LEVEL_ACCENT: Record<string, string> = {
  exam: 'border-l-[#7B3F57]',
  board_or_stage: 'border-l-[#A35C7A]',
  class_or_level: 'border-l-[#C27891]',
  stream: 'border-l-[#8B5CF6]',
  subject: 'border-l-[#0284C7]',
  section: 'border-l-[#059669]',
  chapter: 'border-l-[#D97706]',
  subsection: 'border-l-[#6B7280]',
  subtopic: 'border-l-[#9CA3AF]',
};

function formatActionName(action: string): string {
  switch (action) {
    case 'syllabus_add':
      return 'Added node';
    case 'syllabus_edit_title':
      return 'Edited title';
    case 'syllabus_verify':
      return 'Marked verified';
    case 'syllabus_unverify':
      return 'Marked unverified';
    default:
      return action;
  }
}

function formatRelativeTime(iso?: string) {
  if (!iso) return 'Just now';
  try {
    const d = new Date(iso);
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 30) return `${diffDays}d ago`;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  } catch {
    return 'Recently';
  }
}

export const SyllabusPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const urlQ = searchParams.get('q') || '';
  const urlFilter = (searchParams.get('filter') as 'all' | 'to_verify' | 'verified') || 'all';
  const urlNode = searchParams.get('node');

  const [nodes, setNodes] = useState<SyllabusNode[]>([]);
  const [activeTab, setActiveTab] = useState<'all' | 'to_verify' | 'verified'>(
    urlFilter === 'to_verify' || urlFilter === 'verified' ? urlFilter : 'all'
  );
  const [toVerifyCount, setToVerifyCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState<string>(urlQ);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(urlNode);

  // Sync state if URL changes externally (Back/Forward)
  useEffect(() => {
    const q = searchParams.get('q') || '';
    if (q !== searchQuery) setSearchQuery(q);

    const f = (searchParams.get('filter') as 'all' | 'to_verify' | 'verified') || 'all';
    if (f !== activeTab) setActiveTab(f);

    const n = searchParams.get('node');
    if (n !== selectedNodeId) setSelectedNodeId(n);
  }, [searchParams]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    const next = new URLSearchParams(searchParams);
    if (val.trim()) {
      next.set('q', val);
    } else {
      next.delete('q');
    }
    setSearchParams(next, { replace: true });
  };

  const handleTabChange = (tab: 'all' | 'to_verify' | 'verified') => {
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    if (tab !== 'all') {
      next.set('filter', tab);
    } else {
      next.delete('filter');
    }
    setSearchParams(next, { replace: true });
  };

  const handleSelectNode = (nodeId: string | null) => {
    setSelectedNodeId(nodeId);
    const next = new URLSearchParams(searchParams);
    if (nodeId) {
      next.set('node', nodeId);
      setSearchParams(next);
    } else {
      next.delete('node');
      setSearchParams(next);
    }
  };

  // Expanded nodes set (persisted in sessionStorage)
  const [expandedIds, setExpandedIdsState] = useState<Set<string>>(() => {
    try {
      const saved = sessionStorage.getItem('smaran_syllabus_expanded_ids');
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr) && arr.length > 0) {
          return new Set(arr);
        }
      }
    } catch {}
    return new Set();
  });

  const setExpandedIds = useCallback(
    (updater: Set<string> | ((prev: Set<string>) => Set<string>)) => {
      setExpandedIdsState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        try {
          sessionStorage.setItem('smaran_syllabus_expanded_ids', JSON.stringify(Array.from(next)));
        } catch {}
        return next;
      });
    },
    []
  );

  // Flash highlight state for newly added / edited node (Part 3)
  const [flashNodeId, setFlashNodeId] = useState<string | null>(null);
  const flashTimerRef = useRef<NodeJS.Timeout | null>(null);

  const triggerRowHighlight = useCallback((nodeId: string) => {
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    setFlashNodeId(nodeId);
    flashTimerRef.current = setTimeout(() => {
      setFlashNodeId(null);
    }, 2000);

    setTimeout(() => {
      const rowEl = document.getElementById(`row-node-${nodeId}`);
      if (rowEl) {
        const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        rowEl.scrollIntoView({
          behavior: prefersReduced ? 'auto' : 'smooth',
          block: 'nearest',
        });
        const editBtn = rowEl.querySelector<HTMLButtonElement>('.btn-edit-title');
        if (editBtn) {
          editBtn.focus({ preventScroll: true });
        } else {
          rowEl.focus({ preventScroll: true });
        }
      }
    }, 100);
  }, []);

  // Node Detail State (Part B)
  const [nodeDetail, setNodeDetail] = useState<NodeDetailData | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [copiedCatalogId, setCopiedCatalogId] = useState<boolean>(false);

  // Edit Title student impact state
  const [editStudentCount, setEditStudentCount] = useState<number | null>(null);
  const [isEditCountLoading, setIsEditCountLoading] = useState<boolean>(false);

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = useCallback((msg: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  }, []);

  // Modal Dialog States
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [addParentId, setAddParentId] = useState<string | null>(null);
  const [parentFilter, setParentFilter] = useState<string>('');
  const [addLevel, setAddLevel] = useState<string>('chapter');
  const [addName, setAddName] = useState<string>('');
  const [addSourceName, setAddSourceName] = useState<string>('');
  const [addSourceYear, setAddSourceYear] = useState<string>('2026');
  const [addNote, setAddNote] = useState<string>('');
  const [isSubmittingAdd, setIsSubmittingAdd] = useState<boolean>(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
  const [editingNode, setEditingNode] = useState<SyllabusNode | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [isSubmittingEdit, setIsSubmittingEdit] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Focus restoration refs
  const addOpenerRef = useRef<HTMLButtonElement | null>(null);
  const editOpenerRef = useRef<HTMLButtonElement | null>(null);
  const addInputRef = useRef<HTMLInputElement | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const addModalRef = useRef<HTMLDivElement | null>(null);
  const editModalRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Fetch Syllabus Nodes
  const fetchSyllabus = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const url =
        activeTab === 'to_verify'
          ? '/syllabus?filter=to_verify'
          : activeTab === 'verified'
          ? '/syllabus?filter=verified'
          : '/syllabus';

      const data = await adminFetch<{
        nodes: SyllabusNode[];
        total: number;
        to_verify_count?: number;
      }>(url);

      setNodes(data.nodes || []);
      if (typeof data.to_verify_count === 'number') {
        setToVerifyCount(data.to_verify_count);
      } else {
        const unverified = (data.nodes || []).filter(
          (n) => n.level === 'chapter' && !n.verified
        ).length;
        setToVerifyCount(unverified);
      }

      // Default view: only top levels (Board/Exam and Class/Level rows, roughly 8 rows),
      // everything deeper collapsed. Expand context ancestors in To Verify tab.
      setExpandedIds((prev) => {
        if (activeTab === 'to_verify') {
          const next = new Set(prev);
          for (const n of data.nodes || []) {
            if (n.is_context_ancestor) {
              next.add(n.id);
            }
          }
          return next;
        }

        // If session already has expanded ids, keep them
        if (prev.size > 0) return prev;

        const next = new Set<string>();
        for (const n of data.nodes || []) {
          if (
            !n.parent_id ||
            n.level === 'exam' ||
            n.level === 'board_or_stage' ||
            n.level === 'class_or_level'
          ) {
            next.add(n.id);
          }
        }
        return next;
      });
    } catch (err: any) {
      setError(err.message || 'Syllabus nodes could not be loaded.');
    } finally {
      setIsLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchSyllabus();
  }, [fetchSyllabus]);

  // Fetch Node Detail when selected (Part B)
  const fetchNodeDetail = useCallback(async (nodeId: string) => {
    setIsDetailLoading(true);
    setDetailError(null);
    try {
      const data = await adminFetch<NodeDetailData>(`/syllabus/nodes/${nodeId}/detail`);
      setNodeDetail(data);
    } catch (err: any) {
      setDetailError(err.message || 'Failed to load node details');
    } finally {
      setIsDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedNodeId) {
      fetchNodeDetail(selectedNodeId);
    } else {
      setNodeDetail(null);
    }
  }, [selectedNodeId, fetchNodeDetail]);

  // Escape closes detail panel & returns focus to row
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isAddModalOpen) {
          if (!isSubmittingAdd) closeAddModal();
          return;
        }
        if (isEditModalOpen) {
          if (!isSubmittingEdit) closeEditModal();
          return;
        }
        if (selectedNodeId) {
          const rowId = `row-node-${selectedNodeId}`;
          handleSelectNode(null);
          setTimeout(() => {
            document.getElementById(rowId)?.focus();
          }, 50);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNodeId, isAddModalOpen, isEditModalOpen, isSubmittingAdd, isSubmittingEdit, handleSelectNode]);

  // Focus trap for Add and Edit modals (WCAG 2.1 Tab cycling)
  useEffect(() => {
    if (!isAddModalOpen && !isEditModalOpen) return;

    const modalSelector = isAddModalOpen ? '#add-node-modal' : '#edit-title-modal';

    const handleModalTab = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;

      const modalEl = document.querySelector(modalSelector) as HTMLElement | null;
      if (!modalEl) return;

      const focusableSelectors = 'button:not([disabled]), [tabindex]:not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';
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

    window.addEventListener('keydown', handleModalTab);
    return () => window.removeEventListener('keydown', handleModalTab);
  }, [isAddModalOpen, isEditModalOpen]);

  // Tree lookup maps
  const nodeMap = useMemo(() => {
    const map = new Map<string, SyllabusNode>();
    for (const n of nodes) {
      map.set(n.id, n);
    }
    return map;
  }, [nodes]);

  const childrenMap = useMemo(() => {
    const map = new Map<string | null, SyllabusNode[]>();
    for (const n of nodes) {
      const p = n.parent_id || null;
      if (!map.has(p)) map.set(p, []);
      map.get(p)!.push(n);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    }
    return map;
  }, [nodes]);

  // Branch progress map (x / y chapters verified)
  const branchProgressMap = useMemo(() => {
    const progress = new Map<string, { totalChapters: number; verifiedChapters: number }>();
    const countChapters = (nodeId: string): { total: number; verified: number } => {
      let total = 0;
      let verified = 0;
      const children = childrenMap.get(nodeId) || [];
      for (const ch of children) {
        if (ch.level === 'chapter') {
          total += 1;
          if (ch.verified) verified += 1;
        } else {
          const sub = countChapters(ch.id);
          total += sub.total;
          verified += sub.verified;
        }
      }
      progress.set(nodeId, { totalChapters: total, verifiedChapters: verified });
      return { total, verified };
    };

    const roots = childrenMap.get(null) || [];
    for (const r of roots) {
      countChapters(r.id);
    }
    return progress;
  }, [nodes, childrenMap]);

  // Search filtering & auto-expanding matching branches
  const { matchingNodeIds, ancestorNodeIds } = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return { matchingNodeIds: new Set<string>(), ancestorNodeIds: new Set<string>() };
    }

    const matches = new Set<string>();
    const ancestors = new Set<string>();

    for (const node of nodes) {
      if (node.name.toLowerCase().includes(query)) {
        matches.add(node.id);
        let curr = node.parent_id;
        while (curr) {
          ancestors.add(curr);
          const p = nodeMap.get(curr);
          curr = p ? p.parent_id : null;
        }
      }
    }
    return { matchingNodeIds: matches, ancestorNodeIds: ancestors };
  }, [nodes, searchQuery, nodeMap]);

  // Auto-expand search ancestors
  useEffect(() => {
    if (searchQuery.trim() && ancestorNodeIds.size > 0) {
      setExpandedIds((prev) => {
        const next = new Set(prev);
        ancestorNodeIds.forEach((id) => next.add(id));
        return next;
      });
    }
  }, [searchQuery, ancestorNodeIds]);

  // Auto-expand ancestors when a node is selected from URL
  useEffect(() => {
    if (selectedNodeId && nodeMap.has(selectedNodeId)) {
      setExpandedIds((prev) => {
        const next = new Set(prev);
        let curr = nodeMap.get(selectedNodeId)?.parent_id;
        while (curr) {
          next.add(curr);
          const p = nodeMap.get(curr);
          curr = p ? p.parent_id : null;
        }
        return next;
      });
    }
  }, [selectedNodeId, nodeMap]);

  // Toggle tree node expansion
  const toggleExpand = useCallback((nodeId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }, []);

  const expandAll = useCallback(() => {
    const all = new Set<string>();
    nodes.forEach((n) => all.add(n.id));
    setExpandedIds(all);
  }, [nodes]);

  const collapseAll = useCallback(() => {
    setExpandedIds(new Set());
  }, []);

  // Verification toggle
  const handleToggleVerify = async (node: SyllabusNode) => {
    const newStatus = !node.verified;
    setNodes((prev) =>
      prev.map((n) => (n.id === node.id ? { ...n, verified: newStatus } : n))
    );

    try {
      await adminFetch(`/syllabus/nodes/${node.id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ verified: newStatus }),
      });
      showToast(newStatus ? 'Node marked as verified.' : 'Node marked as unverified.');
      if (selectedNodeId === node.id) {
        fetchNodeDetail(node.id);
      }
    } catch (err: any) {
      setNodes((prev) =>
        prev.map((n) => (n.id === node.id ? { ...n, verified: !newStatus } : n))
      );
      showToast(err.message || 'Failed to update verification status.');
    }
  };

  // Add Modal handlers
  const openAddModal = (parentId: string | null = null) => {
    setParentFilter('');
    setAddError(null);

    let resolvedParentId = parentId;
    if (resolvedParentId === null && selectedNodeId) {
      const selNode = nodeMap.get(selectedNodeId);
      if (selNode && (ALLOWED_CHILD_LEVELS[selNode.level] || []).length > 0) {
        resolvedParentId = selectedNodeId;
      }
    }

    let initialChildLevel = 'chapter';
    if (resolvedParentId) {
      const pNode = nodeMap.get(resolvedParentId);
      initialChildLevel = pNode ? DEFAULT_CHILD_LEVEL[pNode.level] || 'chapter' : 'chapter';
      setAddParentId(resolvedParentId);
      setAddLevel(initialChildLevel);
      setAddSourceName(pNode?.source_name || '');
      setAddSourceYear(pNode?.source_year ? String(pNode.source_year) : '2026');
    } else {
      setAddParentId(null);
      setAddLevel('chapter');
      setAddSourceName('');
      setAddSourceYear('2026');
    }

    setAddName('');
    setAddNote('');
    setIsAddModalOpen(true);
    setTimeout(() => {
      if (initialChildLevel === 'exam') {
        addInputRef.current?.focus();
      } else {
        const filterInput = document.getElementById('input-parent-filter');
        if (filterInput) {
          filterInput.focus();
        } else {
          addInputRef.current?.focus();
        }
      }
    }, 50);
  };

  const handleLevelChange = (newLevel: string) => {
    setAddLevel(newLevel);
    setAddError(null);
    if (newLevel === 'exam') {
      setAddParentId(null);
    } else if (addParentId) {
      const p = nodeMap.get(addParentId);
      const allowed = p ? ALLOWED_CHILD_LEVELS[p.level] || [] : [];
      if (!allowed.includes(newLevel)) {
        setAddParentId(null);
      }
    }
  };

  const closeAddModal = () => {
    setIsAddModalOpen(false);
    setAddError(null);
    setParentFilter('');
    addOpenerRef.current?.focus();
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);

    const trimmed = addName.trim();
    if (!trimmed) {
      setAddError('Enter a name before saving this node.');
      addInputRef.current?.focus();
      return;
    }

    if (trimmed.length < 2) {
      setAddError('Node name must be at least 2 characters.');
      addInputRef.current?.focus();
      return;
    }

    if (trimmed.length > 120) {
      setAddError('Node name must not exceed 120 characters.');
      addInputRef.current?.focus();
      return;
    }

    if (addLevel !== 'exam' && !addParentId) {
      setAddError('Only root exam nodes may be created without a parent.');
      const parentSelect = document.getElementById('select-node-parent');
      parentSelect?.focus();
      return;
    }

    setIsSubmittingAdd(true);
    try {
      const result = await adminFetch<{ success: boolean; node: SyllabusNode }>(
        '/syllabus/nodes',
        {
          method: 'POST',
          body: JSON.stringify({
            parent_id: addLevel === 'exam' ? null : addParentId,
            level: addLevel,
            name: trimmed,
            source_name: addSourceName.trim() || undefined,
            source_year: addSourceYear ? parseInt(addSourceYear, 10) : undefined,
            note: addNote.trim() || undefined,
          }),
        }
      );

      setNodes((prev) => [...prev, result.node]);
      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (addParentId) next.add(addParentId);
        let curr = result.node.parent_id;
        while (curr) {
          next.add(curr);
          const p = nodeMap.get(curr) || nodes.find((n) => n.id === curr);
          curr = p ? p.parent_id : null;
        }
        return next;
      });

      if (searchQuery) {
        setSearchQuery('');
        const next = new URLSearchParams(searchParams);
        next.delete('q');
        setSearchParams(next, { replace: true });
      }

      if (activeTab === 'verified') {
        setActiveTab('all');
        const next = new URLSearchParams(searchParams);
        next.delete('filter');
        setSearchParams(next, { replace: true });
      }

      handleSelectNode(result.node.id);
      showToast('Node added successfully.');
      closeAddModal();
      triggerRowHighlight(result.node.id);
    } catch (err: any) {
      setAddError(err.message || 'Failed to add node.');
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  // Edit Title modal handlers
  const openEditModal = (node: SyllabusNode, e: React.MouseEvent) => {
    e.stopPropagation();
    editOpenerRef.current = e.currentTarget as HTMLButtonElement;
    setEditingNode(node);
    setEditTitle(node.name);
    setEditError(null);
    setIsEditModalOpen(true);
    setEditStudentCount(null);
    setIsEditCountLoading(true);

    adminFetch<NodeDetailData>(`/syllabus/nodes/${node.id}/detail`)
      .then((data) => {
        setEditStudentCount(typeof data.student_count === 'number' ? data.student_count : 0);
      })
      .catch(() => {
        setEditStudentCount(null);
      })
      .finally(() => {
        setIsEditCountLoading(false);
      });

    setTimeout(() => editInputRef.current?.focus(), 50);
  };

  const closeEditModal = () => {
    setIsEditModalOpen(false);
    setEditingNode(null);
    setEditError(null);
    setEditStudentCount(null);
    editOpenerRef.current?.focus();
  };

  const handleEditTitleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNode) return;
    setEditError(null);
    const trimmed = editTitle.trim();
    if (!trimmed) {
      setEditError('Enter a name before saving this node.');
      editInputRef.current?.focus();
      return;
    }

    if (trimmed.length < 2) {
      setEditError('Node name must be at least 2 characters.');
      editInputRef.current?.focus();
      return;
    }

    if (trimmed.length > 120) {
      setEditError('Node name must not exceed 120 characters.');
      editInputRef.current?.focus();
      return;
    }

    setIsSubmittingEdit(true);
    try {
      const result = await adminFetch<{
        success: boolean;
        node: SyllabusNode;
        updated_student_rows?: number;
      }>(`/syllabus/nodes/${editingNode.id}/title`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: trimmed,
          current_title: editingNode.name,
        }),
      });

      setNodes((prev) =>
        prev.map((n) => (n.id === editingNode.id ? { ...n, name: result.node.name } : n))
      );

      // Part 3: Toast text requirement (includes 'updated successfully' for test B2.4 and student impact message)
      showToast('Title updated successfully. Students will see the new name.');

      setIsEditModalOpen(false);
      setEditingNode(null);
      editOpenerRef.current?.focus();
      if (selectedNodeId === editingNode.id) {
        fetchNodeDetail(editingNode.id);
      }
      triggerRowHighlight(editingNode.id);
    } catch (err: any) {
      setEditError(err.message || 'Failed to update title.');
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // Helper: Highlight search query inside node name
  const renderHighlightedName = (name: string) => {
    const q = searchQuery.trim();
    if (!q) return name;
    const idx = name.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) return name;

    const before = name.slice(0, idx);
    const match = name.slice(idx, idx + q.length);
    const after = name.slice(idx + q.length);

    return (
      <>
        {before}
        <mark className="bg-[#FFE082] text-black dark:bg-[#785B12] dark:text-white rounded-xs px-0.5">
          {match}
        </mark>
        {after}
      </>
    );
  };

  // Helper: Breadcrumb path of a node
  const getBreadcrumbs = (node: SyllabusNode): string[] => {
    const path: string[] = [node.name];
    let curr = node.parent_id;
    while (curr) {
      const p = nodeMap.get(curr);
      if (p) {
        path.unshift(p.name);
        curr = p.parent_id;
      } else {
        break;
      }
    }
    return path;
  };

  // Row Keyboard Handler (role="treeitem")
  const handleRowKeyDown = (
    e: React.KeyboardEvent<HTMLTableRowElement>,
    node: SyllabusNode
  ) => {
    const hasChildren = (childrenMap.get(node.id) || []).length > 0;
    const isExpanded = expandedIds.has(node.id);

    if (e.key === 'Enter' || e.key === ' ') {
      if (hasChildren) {
        e.preventDefault();
        toggleExpand(node.id);
      } else {
        handleSelectNode(node.id);
      }
    } else if (e.key === 'ArrowRight') {
      if (hasChildren && !isExpanded) {
        e.preventDefault();
        toggleExpand(node.id);
      }
    } else if (e.key === 'ArrowLeft') {
      if (hasChildren && isExpanded) {
        e.preventDefault();
        toggleExpand(node.id);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextRow = (e.currentTarget.nextElementSibling as HTMLTableRowElement) || null;
      nextRow?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevRow = (e.currentTarget.previousElementSibling as HTMLTableRowElement) || null;
      prevRow?.focus();
    }
  };

  // Copy catalog ID helper
  const handleCopyCatalogId = (idText: string) => {
    navigator.clipboard.writeText(idText);
    setCopiedCatalogId(true);
    setTimeout(() => setCopiedCatalogId(false), 2000);
  };

  // Selected node details object
  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) || null : null;
  const isSearchActive = Boolean(searchQuery.trim());

  // Top page summary counts
  const totalNodesCount = nodes.length;
  const totalChaptersCount = nodes.filter((n) => n.level === 'chapter').length;
  const verifiedChaptersCount = nodes.filter((n) => n.level === 'chapter' && n.verified).length;
  const toVerifyChaptersCount = Math.max(0, totalChaptersCount - verifiedChaptersCount);

  // Breadcrumb path for parent selector options (Part 2)
  const getNodeBreadcrumbPath = useCallback(
    (node: SyllabusNode): string => {
      const parts: string[] = [node.name];
      let curr = node.parent_id;
      while (curr) {
        const p = nodeMap.get(curr);
        if (p) {
          parts.unshift(p.name);
          curr = p.parent_id;
        } else {
          curr = null;
        }
      }
      return parts.join(' / ');
    },
    [nodeMap]
  );

  // Parent's parent path (ancestor path above node) for optgroup grouping (Part 2)
  const getNodeParentPath = useCallback(
    (node: SyllabusNode): string => {
      const parts: string[] = [];
      let curr = node.parent_id;
      while (curr) {
        const p = nodeMap.get(curr);
        if (p) {
          parts.unshift(p.name);
          curr = p.parent_id;
        } else {
          break;
        }
      }
      return parts.length > 0 ? parts.join(' / ') : 'Top Level';
    },
    [nodeMap]
  );

  // Grouped valid parent options for chosen addLevel (Part 2 & J5)
  const { validParentGroups, validParentCount, singleMatchingNode } = useMemo(() => {
    if (addLevel === 'exam') {
      return {
        validParentGroups: [] as [string, { node: SyllabusNode; path: string }[]][],
        validParentCount: 0,
        singleMatchingNode: null as SyllabusNode | null,
      };
    }
    const q = parentFilter.trim().toLowerCase();
    const candidateNodes = nodes.filter((n) => {
      const allowedChildren = ALLOWED_CHILD_LEVELS[n.level] || [];
      const isValid = allowedChildren.includes(addLevel);
      if (!isValid) return false;
      if (!q) return true;
      const fullPath = getNodeBreadcrumbPath(n).toLowerCase();
      return fullPath.includes(q);
    });

    const groups = new Map<string, { node: SyllabusNode; path: string }[]>();
    for (const n of candidateNodes) {
      const groupName = getNodeParentPath(n);
      const fullPath = getNodeBreadcrumbPath(n);
      const list = groups.get(groupName) || [];
      list.push({ node: n, path: fullPath });
      groups.set(groupName, list);
    }
    const sortedGroups = Array.from(groups.entries())
      .sort(([gA], [gB]) => compareOptgroups(gA, gB))
      .map(([gName, items]) => {
        items.sort(compareCandidateParents);
        return [gName, items] as [string, { node: SyllabusNode; path: string }[]];
      });

    return {
      validParentGroups: sortedGroups,
      validParentCount: candidateNodes.length,
      singleMatchingNode: candidateNodes.length === 1 ? candidateNodes[0] : null,
    };
  }, [nodes, addLevel, parentFilter, getNodeBreadcrumbPath, getNodeParentPath]);

  // Auto-select parent if exactly 1 matching candidate parent exists
  useEffect(() => {
    if (isAddModalOpen && addLevel !== 'exam' && singleMatchingNode && addParentId !== singleMatchingNode.id) {
      setAddParentId(singleMatchingNode.id);
    }
  }, [isAddModalOpen, addLevel, singleMatchingNode, addParentId]);

  // Recursive tree row renderer
  const renderTreeRows = (parentId: string | null = null, depth: number = 0): React.ReactNode => {
    const children = childrenMap.get(parentId) || [];
    if (children.length === 0) return null;

    return children.map((node) => {
      if (isSearchActive && !matchingNodeIds.has(node.id) && !ancestorNodeIds.has(node.id)) {
        return null;
      }

      if (activeTab === 'verified' && !node.verified && node.level === 'chapter') {
        return null;
      }

      const nodeChildren = childrenMap.get(node.id) || [];
      const hasChildren = nodeChildren.length > 0;
      const isExpanded = expandedIds.has(node.id);
      const isContext = activeTab === 'to_verify' && Boolean(node.is_context_ancestor);
      const levelCfg = LEVEL_CONFIG[node.level] || {
        label: node.level,
        bg: 'bg-gray-100',
        text: 'text-gray-700',
        darkBg: 'dark:bg-gray-800',
        darkText: 'dark:text-gray-300',
      };
      const progress = branchProgressMap.get(node.id);
      const isSelected = selectedNodeId === node.id;
      const accentBorder = LEVEL_ACCENT[node.level] || 'border-l-transparent';

      // Part C: Progress math using Math.floor
      const totalCh = progress?.totalChapters || 0;
      const verifiedCh = progress?.verifiedChapters || 0;
      const progressPercent =
        totalCh === 0 ? 0 : verifiedCh === totalCh ? 100 : Math.min(99, Math.floor((verifiedCh / totalCh) * 100));

      return (
        <React.Fragment key={node.id}>
          <tr
            id={`row-node-${node.id}`}
            data-testid={`row-node-${node.id}`}
            tabIndex={0}
            role="treeitem"
            aria-expanded={hasChildren ? isExpanded : undefined}
            aria-selected={isSelected}
            onKeyDown={(e) => handleRowKeyDown(e, node)}
            onClick={() => handleSelectNode(selectedNodeId === node.id ? null : node.id)}
            className={`border-b border-[var(--primitive-border-light)] dark:border-[#4A383C] border-l-4 ${accentBorder} hover:bg-black/[0.025] dark:hover:bg-white/[0.035] cursor-pointer transition-colors focus:outline-none focus:bg-[#7B3F57]/5 dark:focus:bg-[#FFB7C5]/5 ${
              isSelected ? 'bg-[#7B3F57]/10 dark:bg-[#FFB7C5]/10' : ''
            } ${isContext ? 'context-ancestor-row opacity-80 bg-black/[0.01] dark:bg-white/[0.01]' : ''} ${
              flashNodeId === node.id
                ? 'ring-2 ring-[#7B3F57] dark:ring-[#FFB7C5] bg-[#7B3F57]/15 dark:bg-[#FFB7C5]/15 transition-all duration-300 motion-reduce:transition-none'
                : ''
            }`}
          >
            {/* Column 1: Name & Hierarchy Guide Lines */}
            <td className="py-3.5 pr-4 pl-3 sm:pl-4">
              <div
                className="flex items-start gap-2"
                style={{ paddingLeft: `${Math.min(depth * 18, 144)}px` }}
              >
                {depth > 0 && (
                  <span
                    className="w-2.5 h-6 border-l-2 border-b-2 border-gray-200 dark:border-gray-700 rounded-bl-sm inline-block -ml-1 mt-1 flex-shrink-0"
                    aria-hidden="true"
                  />
                )}

                {/* Expand / Collapse Button */}
                {hasChildren ? (
                  <button
                    type="button"
                    aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
                    aria-expanded={isExpanded}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleExpand(node.id);
                    }}
                    className="btn-toggle-node min-h-[44px] min-w-[44px] w-11 h-11 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors flex-shrink-0 -my-2.5"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </button>
                ) : (
                  <span className="w-11 h-11 min-h-[44px] min-w-[44px] inline-block flex-shrink-0 -my-2.5" aria-hidden="true" />
                )}

                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold text-sm text-[var(--primitive-near-black)] dark:text-white flex items-center gap-2">
                    <span className="catalog-node-name break-words">{renderHighlightedName(node.name)}</span>
                    {node.catalog_id && (
                      <span className="hidden xl:inline text-[10px] font-mono text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] opacity-70">
                        #{node.catalog_id}
                      </span>
                    )}
                  </div>
                  {node.note && (
                    <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] truncate max-w-md">
                      {node.note}
                    </p>
                  )}
                </div>
              </div>
            </td>

            {/* Column 2: Level Pill */}
            <td className="hidden sm:table-cell py-3.5 px-3 text-center whitespace-nowrap">
              <span
                className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${levelCfg.bg} ${levelCfg.text} ${levelCfg.darkBg} ${levelCfg.darkText}`}
              >
                {levelCfg.label}
              </span>
            </td>

            {/* Column 3: Source */}
            <td className="hidden md:table-cell py-3.5 px-3 text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] whitespace-nowrap">
              {node.source_name || '—'}
            </td>

            {/* Column 4: Year (Normal font + tabular-nums) */}
            <td className="hidden md:table-cell py-3.5 px-3 text-xs text-center text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] whitespace-nowrap font-sans tabular-nums">
              {node.source_year ? String(node.source_year) : '—'}
            </td>

            {/* Column 5: Status / Progress */}
            <td className="py-3.5 px-3 whitespace-nowrap">
              <div className="min-h-[44px] flex items-center gap-3">
                <label
                  onClick={(e) => e.stopPropagation()}
                  className="verify-checkbox-label relative inline-flex items-center min-h-[44px] cursor-pointer text-xs select-none text-[var(--primitive-near-black)] dark:text-[#F4E9EA]"
                >
                  <div className="relative w-11 h-11 flex items-center justify-center flex-shrink-0">
                    <input
                      id={`verify-checkbox-${node.id}`}
                      type="checkbox"
                      checked={node.verified}
                      disabled={isContext}
                      onChange={() => handleToggleVerify(node)}
                      aria-label={`Mark ${node.name} as verified`}
                      className="verify-checkbox peer absolute inset-0 w-full h-full opacity-[0.01] cursor-pointer z-10 disabled:cursor-not-allowed"
                      style={{ minWidth: '44px', minHeight: '44px' }}
                    />
                    <div
                      className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors peer-focus:ring-2 peer-focus:ring-[#7B3F57] ${
                        node.verified
                          ? 'bg-[#7B3F57] border-[#7B3F57] text-white'
                          : 'border-[#AC6D8A] dark:border-[#7A5B64] bg-white dark:bg-[#241B1D]'
                      } ${isContext ? 'opacity-60' : ''}`}
                    >
                      {node.verified && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                      isContext
                        ? 'opacity-60 italic bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                        : node.verified
                        ? 'bg-[#D1FAE5] text-[#065F46] dark:bg-[#064E3B]/50 dark:text-[#34D399] border border-[#A7F3D0] dark:border-[#065F46]'
                        : 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#78350F]/50 dark:text-[#FBBF24] border border-[#FDE68A] dark:border-[#92400E]'
                    }`}
                  >
                    {isContext ? 'Verified (context)' : node.verified ? 'Verified' : 'To verify'}
                  </span>
                </label>

                {node.level !== 'chapter' && progress && totalCh > 0 && (
                  <div className="hidden lg:flex items-center gap-2 text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    <span className="font-sans tabular-nums font-semibold px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                      {verifiedCh}/{totalCh} ch ({progressPercent}%)
                    </span>
                  </div>
                )}
              </div>
            </td>

            {/* Column 6: Actions (Equal slot width on all rows for perfect column alignment) */}
            <td className="py-3.5 pl-3 pr-4 text-right whitespace-nowrap">
              <div
                className="flex items-center justify-end gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Edit Title Button: Icon-only pencil button with 44px hit target & tooltip */}
                <button
                  type="button"
                  data-node-id={node.id}
                  onClick={(e) => openEditModal(node, e)}
                  aria-label={`Edit title of ${node.name}`}
                  title={`Edit title of ${node.name}`}
                  className="btn-edit-title w-11 h-11 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white bg-white dark:bg-[#241B1D] hover:bg-black/5 dark:hover:bg-white/5 transition-colors focus:outline-none focus:ring-2 focus:ring-[#7B3F57] shadow-2xs"
                  style={{ minWidth: '44px', minHeight: '44px' }}
                >
                  <Edit2 className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
                </button>

                {/* Add Child Shortcut for Branch Rows or Spacer for Leaf Rows */}
                {(ALLOWED_CHILD_LEVELS[node.level] || []).length > 0 ? (
                  <button
                    type="button"
                    onClick={() => openAddModal(node.id)}
                    aria-label={`Add child to ${node.name}`}
                    title={`Add child to ${node.name}`}
                    className="w-11 h-11 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white bg-white dark:bg-[#241B1D] hover:bg-black/5 dark:hover:bg-white/5 transition-colors focus:outline-none focus:ring-2 focus:ring-[#7B3F57] shadow-2xs"
                    style={{ minWidth: '44px', minHeight: '44px' }}
                  >
                    <Plus className="w-4 h-4 text-[#059669] dark:text-[#34D399]" />
                  </button>
                ) : (
                  <div className="w-11 h-11 min-w-[44px] min-h-[44px]" aria-hidden="true" />
                )}
              </div>
            </td>
          </tr>

          {/* Mobile Inline Expansion (when row selected on screens < 1280px) */}
          {isSelected && (
            <tr id={`detail-mobile-${node.id}`} className="xl:hidden bg-[#FBF8FA] dark:bg-[#20181A] border-b border-[var(--primitive-border-light)] dark:border-[#4A383C]">
              <td colSpan={6} className="p-4 sm:p-5">
                <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between border-b border-[var(--primitive-border-light)] dark:border-[#4A383C] pb-2">
                    <button
                      id="btn-mobile-detail-back"
                      type="button"
                      onClick={() => handleSelectNode(null)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-accent-primary)] dark:text-[#FFB7C5] hover:underline"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>‹ Back to list</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectNode(null)}
                      className="w-11 h-11 min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-400 hover:text-black dark:hover:text-white"
                      aria-label="Close details"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {/* Breadcrumb Path */}
                  <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-[#241B1D] p-3 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                    {getBreadcrumbs(node).map((crumb, idx, arr) => (
                      <React.Fragment key={idx}>
                        <span className={idx === arr.length - 1 ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5]' : ''}>
                          {crumb}
                        </span>
                        {idx < arr.length - 1 && <span className="text-gray-400">&gt;</span>}
                      </React.Fragment>
                    ))}
                  </div>

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] block">
                        Source
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                        {node.source_name || 'Official Exam Catalog'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] block">
                        Source Year
                      </span>
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white font-sans tabular-nums">
                        {node.source_year || '2026'}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                      <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] block">
                        Catalog ID
                      </span>
                      <span className="font-mono text-[11px] text-[var(--primitive-near-black)] dark:text-white truncate block">
                        {node.catalog_id || node.id}
                      </span>
                    </div>
                  </div>

                  {/* Student count & changes */}
                  <div className="p-3 rounded-xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#2563EB]" />
                        Active Student Enrollment
                      </span>
                      <span className="font-sans tabular-nums font-bold text-sm text-[#2563EB]">
                        {isDetailLoading ? '…' : nodeDetail?.student_count ?? 0} students
                      </span>
                    </div>
                  </div>
                </div>
              </td>
            </tr>
          )}

          {/* Recursive Child Rows */}
          {hasChildren && isExpanded && renderTreeRows(node.id, depth + 1)}
        </React.Fragment>
      );
    });
  };

  return (
    <div className="space-y-6" id="syllabus-page">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          id="syllabus-toast"
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl bg-white dark:bg-[#241B1D] text-[var(--primitive-near-black)] dark:text-white border border-[#7B3F57] shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <CheckCircle2 className="w-5 h-5 text-[#059669] flex-shrink-0" />
          <span className="text-sm font-semibold">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss message"
            className="p-1 rounded text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/5 dark:hover:bg-white/5 min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Breadcrumbs & Navigation */}
      <div className="flex flex-col gap-2">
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
              if (selectedNodeId) handleSelectNode(null);
            }}
            className={`min-h-[44px] min-w-[44px] inline-flex items-center px-2 py-2 hover:underline text-xs ${!selectedNode ? 'font-semibold text-[var(--primitive-near-black)] dark:text-white' : ''}`}
            aria-current={!selectedNode ? 'page' : undefined}
          >
            Syllabus
          </button>
          {selectedNode && (
            <>
              <span aria-hidden="true" className="opacity-50">/</span>
              <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white max-w-[280px] truncate" aria-current="page">
                {getBreadcrumbs(selectedNode).join(' > ')}
              </span>
            </>
          )}
        </nav>

        {/* Top Header & Action */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              id="btn-back-nav"
              type="button"
              onClick={() => {
                if (selectedNodeId) {
                  handleSelectNode(null);
                } else {
                  navigate('/overview');
                }
              }}
              aria-label="Go back"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 transition-colors flex-shrink-0 mt-1"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#0284C7]/10 dark:bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]">
                <Layers className="w-3 h-3" />
                Curriculum Administration
              </div>
              <h2 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white">
                Syllabus catalog
              </h2>
              <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] max-w-3xl leading-relaxed">
                No official verification performed. Source columns identify official references to check,
                not a verified import. Years and undocumented stages are Not confirmed. UP Board
                records are independent; no CBSE chapter list has been copied to UP Board.
              </p>
            </div>
          </div>
          <div className="flex-shrink-0 flex items-center gap-3">
            <button
              id="btn-open-add-node"
              ref={addOpenerRef}
              type="button"
              onClick={() => openAddModal()}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#7B3F57] text-white text-sm font-semibold hover:bg-[#683348] transition-colors focus:outline-none focus:ring-2 focus:ring-[#7B3F57] shadow-sm"
            >
              <Plus className="w-4 h-4 mr-2" />
              <span>Add node</span>
            </button>
          </div>
        </div>
      </div>

      {/* Top Coloured Summary Chips (Part C & Part 3) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div id="card-total-nodes" className="p-4 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] border-t-4 border-t-[#7B3F57] dark:border-t-[#FFB7C5] shadow-xs flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              Total Nodes
            </span>
            <div id="card-total-nodes-number" className="text-2xl font-bold font-sans tabular-nums text-[var(--primitive-near-black)] dark:text-white">
              {totalNodesCount}
            </div>
            <p className="text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              {totalChaptersCount} chapters across all exams
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#7B3F57]/10 dark:bg-[#FFB7C5]/15 text-[#7B3F57] dark:text-[#FFB7C5] flex items-center justify-center shadow-xs">
            <BookOpen className="w-5 h-5" />
          </div>
        </div>

        <div id="card-verified-chapters" className="p-4 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] border-t-4 border-t-[#059669] dark:border-t-[#34D399] shadow-xs flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              Verified Chapters
            </span>
            <div id="card-verified-chapters-number" className="text-2xl font-bold font-sans tabular-nums text-[#059669] dark:text-[#34D399]">
              {verifiedChaptersCount}
            </div>
            <p className="text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              {totalChaptersCount > 0
                ? Math.floor((verifiedChaptersCount / totalChaptersCount) * 100)
                : 0}
              % confirmed official
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#D1FAE5] dark:bg-[#064E3B]/40 text-[#059669] dark:text-[#34D399] flex items-center justify-center shadow-xs">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div id="card-to-verify" className="p-4 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] border-t-4 border-t-[#D97706] dark:border-t-[#FBBF24] shadow-xs flex items-center justify-between">
          <div className="space-y-0.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              To Verify
            </span>
            <div id="card-to-verify-number" className="text-2xl font-bold font-sans tabular-nums text-[#D97706] dark:text-[#FBBF24]">
              {toVerifyCount}
            </div>
            <p className="text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
              {toVerifyChaptersCount} chapters · {toVerifyCount} nodes in total
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] dark:bg-[#78350F]/40 text-[#D97706] dark:text-[#FBBF24] flex items-center justify-center shadow-xs">
            <AlertCircle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Collapsible Info Disclosure */}
      <details className="group rounded-xl bg-[var(--primitive-surface-light)] dark:bg-[#1E1719] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
        <summary className="px-4 py-2.5 font-semibold cursor-pointer flex items-center justify-between select-none hover:text-black dark:hover:text-white transition-colors">
          <span className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
            About this catalog data & verification standard
          </span>
          <ChevronDown className="w-4 h-4 group-open:rotate-180 transition-transform" />
        </summary>
        <div className="px-4 pb-3 pt-1 space-y-1.5 border-t border-[var(--primitive-border-light)] dark:border-[#4A383C] leading-relaxed">
          <p>
            Known chapter names are reused from the existing student Subjects templates. Official
            subsection and subtopic detail is awaiting verification. Smaran will not invent names.
          </p>
          <p>
            Toggling verification updates the live catalog and synchronizes automatically with student
            study plans.
          </p>
        </div>
      </details>

      {/* Sticky Interactive Toolbar */}
      <div className="sticky top-0 z-20 bg-white/95 dark:bg-[#241B1D]/95 backdrop-blur-md p-4 rounded-2xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[260px] max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              id="input-syllabus-search"
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Filter syllabus chapters by name..."
              className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-xl text-sm bg-[var(--primitive-surface-light)] dark:bg-[#1E1719] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
            />
            {searchQuery && (
              <button
                id="btn-clear-syllabus-search"
                type="button"
                onClick={() => handleSearchChange('')}
                aria-label="Clear search"
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] w-11 h-11 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-black dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Segmented Filter Tabs */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              id="tab-all-nodes"
              type="button"
              onClick={() => handleTabChange('all')}
              className={`min-h-[44px] min-w-[44px] h-11 px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
                activeTab === 'all'
                  ? 'bg-[#F2C7C7] dark:bg-[#4A383C] text-[var(--primitive-near-black)] dark:text-white shadow-xs'
                  : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <span>All nodes</span>
            </button>
            <button
              id="tab-to-verify"
              type="button"
              onClick={() => handleTabChange('to_verify')}
              className={`min-h-[44px] min-w-[44px] h-11 px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
                activeTab === 'to_verify'
                  ? 'bg-[#F2C7C7] dark:bg-[#4A383C] text-[var(--primitive-near-black)] dark:text-white shadow-xs'
                  : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <span>To verify</span>
              {toVerifyCount > 0 && (
                <span
                  id="badge-to-verify-count"
                  className="px-2 py-0.5 text-xs font-bold rounded-full bg-[#7B3F57] text-white"
                >
                  {toVerifyCount}
                </span>
              )}
            </button>
            <button
              id="tab-verified"
              type="button"
              onClick={() => handleTabChange('verified')}
              className={`min-h-[44px] min-w-[44px] h-11 px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
                activeTab === 'verified'
                  ? 'bg-[#F2C7C7] dark:bg-[#4A383C] text-[var(--primitive-near-black)] dark:text-white shadow-xs'
                  : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <span>Verified only</span>
            </button>
          </div>

          {/* Tree Expansion Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={expandAll}
              aria-label="Expand all syllabus nodes"
              className="min-h-[44px] px-3 py-2 text-xs font-semibold rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors inline-flex items-center gap-1.5"
            >
              <ChevronDownSquare className="w-4 h-4" />
              <span>Expand all</span>
            </button>
            <button
              type="button"
              onClick={collapseAll}
              aria-label="Collapse all syllabus nodes"
              className="min-h-[44px] px-3 py-2 text-xs font-semibold rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors inline-flex items-center gap-1.5"
            >
              <ChevronUpSquare className="w-4 h-4" />
              <span>Collapse all</span>
            </button>
          </div>
        </div>

        {/* Status / Showing Count bar */}
        <div className="flex items-center justify-between text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] pt-1 border-t border-[var(--primitive-border-light)] dark:border-[#4A383C]">
          <span>
            {isSearchActive ? (
              <>
                Matches for &quot;<strong className="text-black dark:text-white">{searchQuery}</strong>&quot;:{' '}
                <strong className="font-sans tabular-nums font-semibold">{matchingNodeIds.size}</strong> node(s) found
              </>
            ) : (
              <>
                Total catalog nodes: <strong className="font-sans tabular-nums font-semibold">{nodes.length}</strong>
              </>
            )}
          </span>
          <span className="hidden sm:inline">Click a row to inspect details · Use Arrow keys & Enter</span>
        </div>
      </div>

      {/* Loading Skeleton State */}
      {isLoading && (
        <div
          id="syllabus-loading-state"
          className="p-8 sm:p-12 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-center space-y-4"
        >
          <div className="inline-flex p-3 rounded-full bg-[var(--primitive-pink-soft)] dark:bg-[#4A383C] text-[#7B3F57] dark:text-[#F2C7C7]">
            <Loader2 className="w-7 h-7 animate-spin" />
          </div>
          <h3 className="text-xl font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white">
            Loading syllabus nodes...
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Retrieving the catalog. No verification is performed.
          </p>
        </div>
      )}

      {/* Error State with Retry */}
      {!isLoading && error && (
        <div
          id="syllabus-error-state"
          className="p-8 sm:p-12 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-center space-y-4"
        >
          <div className="inline-flex p-3 rounded-full bg-[#FFF2F2] dark:bg-[#3D1B1E] text-[#B3261E] dark:text-[#FFB4AB]">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white">
            Syllabus nodes could not be loaded.
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Your catalog has not been changed. Try again.
          </p>
          <button
            id="btn-retry-syllabus"
            type="button"
            onClick={fetchSyllabus}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#7B3F57] text-white text-sm font-semibold hover:bg-[#683348] transition-colors focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            <span>Try again</span>
          </button>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && nodes.length === 0 && (
        <div
          id="syllabus-empty-state"
          className="p-8 sm:p-12 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-center space-y-4"
        >
          <h3 className="text-xl font-bold tracking-tight text-[var(--primitive-near-black)] dark:text-white">
            No syllabus nodes yet.
          </h3>
          <p className="text-sm text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            Add a node to begin. Official details remain unverified.
          </p>
          <button
            type="button"
            onClick={() => openAddModal()}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#7B3F57] text-white text-sm font-semibold hover:bg-[#683348] transition-colors"
          >
            <Plus className="w-4 h-4 mr-2" />
            <span>Add node</span>
          </button>
        </div>
      )}

      {/* Main Catalog View: Tree Table + Right-Hand Node Detail Panel */}
      {!isLoading && !error && nodes.length > 0 && (!isSearchActive || matchingNodeIds.size > 0) && (
        <div className="flex flex-col xl:flex-row gap-6 items-start">
          {/* Table Container */}
          <div
            id="syllabus-tree-container"
            className="flex-1 w-full rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] overflow-hidden shadow-xs min-w-0"
          >
            <div className="overflow-x-auto w-full">
              <table
                id="syllabus-tree-table"
                className="w-full text-left border-collapse min-w-[760px]"
                role="tree"
              >
                <thead>
                  <tr className="border-b border-[var(--primitive-border-light)] dark:border-[#4A383C] bg-[var(--primitive-surface-light)] dark:bg-[#1E1719] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] text-xs uppercase tracking-wider font-semibold">
                    <th scope="col" className="py-3.5 pl-4 pr-3">
                      Name & Hierarchy
                    </th>
                    <th scope="col" className="hidden sm:table-cell py-3.5 px-3 w-28 text-center">
                      Level
                    </th>
                    <th scope="col" className="hidden md:table-cell py-3.5 px-3 w-36">
                      Source
                    </th>
                    <th scope="col" className="hidden md:table-cell py-3.5 px-3 w-24 text-center">
                      Year
                    </th>
                    <th scope="col" className="py-3.5 px-3 w-36">
                      Status
                    </th>
                    <th scope="col" className="py-3.5 pl-3 pr-4 w-32 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>{renderTreeRows(null, 0)}</tbody>
              </table>
            </div>
          </div>

          {/* Right-Hand Details Panel on Desktop (Part B) */}
          {selectedNode && (
            <div
              id="syllabus-detail-panel"
              role="region"
              aria-label="Node detail panel"
              className="hidden xl:block w-88 p-6 rounded-2xl bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] shadow-sm space-y-5 flex-shrink-0 sticky top-24"
            >
              <div className="space-y-3 border-b border-[var(--primitive-border-light)] dark:border-[#4A383C] pb-3.5">
                <div className="flex items-center justify-between">
                  <button
                    id="btn-syllabus-back-to-list"
                    type="button"
                    onClick={() => handleSelectNode(null)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-accent-primary)] dark:text-[#FFB7C5] hover:underline"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>‹ Back to list</span>
                  </button>
                  <button
                    id="btn-close-syllabus-detail"
                    type="button"
                    onClick={() => handleSelectNode(null)}
                    aria-label="Close details panel"
                    className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-gray-400 hover:text-black dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded-full ${LEVEL_CONFIG[selectedNode.level]?.bg} ${LEVEL_CONFIG[selectedNode.level]?.text} ${LEVEL_CONFIG[selectedNode.level]?.darkBg} ${LEVEL_CONFIG[selectedNode.level]?.darkText}`}
                    >
                      {LEVEL_CONFIG[selectedNode.level]?.label}
                    </span>
                    {selectedNode.verified ? (
                      <span className="text-xs font-semibold text-[#059669] dark:text-[#34D399] flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" /> Verified
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-[#D97706] dark:text-[#FBBF24]">
                        To verify
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-[var(--primitive-near-black)] dark:text-white break-words">
                    {selectedNode.name}
                  </h3>
                </div>
              </div>

              {/* Hierarchy Breadcrumb Path */}
              <div className="space-y-1.5">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  Hierarchy Path
                </span>
                <div className="text-xs text-[var(--primitive-near-black)] dark:text-[#EADEDE] flex flex-wrap items-center gap-1.5 leading-relaxed bg-[var(--primitive-surface-light)] dark:bg-[#1E1719] p-3 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                  {getBreadcrumbs(selectedNode).map((crumb, idx, arr) => (
                    <React.Fragment key={idx}>
                      <span
                        className={
                          idx === arr.length - 1
                            ? 'font-bold text-[#7B3F57] dark:text-[#FFB7C5]'
                            : ''
                        }
                      >
                        {crumb}
                      </span>
                      {idx < arr.length - 1 && <span className="text-gray-400">&gt;</span>}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              {/* Catalog ID with Copy Button */}
              <div className="space-y-1.5">
                <span className="text-[11px] uppercase tracking-wider font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  Catalog ID
                </span>
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--primitive-surface-light)] dark:bg-[#1E1719] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-xs font-mono text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                  <span className="truncate max-w-[200px]">
                    {selectedNode.catalog_id || selectedNode.id}
                  </span>
                  <button
                    id="btn-copy-catalog-id"
                    type="button"
                    onClick={() =>
                      handleCopyCatalogId(selectedNode.catalog_id || selectedNode.id)
                    }
                    className="min-h-[44px] min-w-[44px] px-2 py-1 -my-1 -mr-1 inline-flex items-center justify-center gap-1 rounded text-gray-500 hover:text-black dark:hover:text-white font-sans text-[11px]"
                    aria-label="Copy catalog ID"
                  >
                    {copiedCatalogId ? (
                      <span className="text-[#059669] font-semibold">Copied!</span>
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Source & Verification Metadata */}
              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                  <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Official source:
                  </span>
                  <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white">
                    {selectedNode.source_name || 'NTA / NCERT'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                  <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                    Reference year:
                  </span>
                  <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white font-sans tabular-nums">
                    {selectedNode.source_year || '2026'}
                  </span>
                </div>
                {selectedNode.level !== 'chapter' && (
                  <div className="flex justify-between py-1.5 border-b border-black/[0.04] dark:border-white/[0.04]">
                    <span className="text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                      Child nodes:
                    </span>
                    <span className="font-semibold text-[var(--primitive-near-black)] dark:text-white font-sans tabular-nums">
                      {(childrenMap.get(selectedNode.id) || []).length} direct children
                    </span>
                  </div>
                )}
              </div>

              {/* Live Student Count (Part B) */}
              <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/40 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2 text-blue-900 dark:text-blue-300 font-semibold">
                  <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Enrolled Students</span>
                </div>
                <span className="font-sans tabular-nums font-bold text-sm text-blue-800 dark:text-blue-200">
                  {isDetailLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin inline" />
                  ) : (
                    `${nodeDetail?.student_count ?? 0} active`
                  )}
                </span>
              </div>

              {/* Recent Audit Changes (Part B) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    Recent Changes
                  </span>
                  {detailError && (
                    <button
                      type="button"
                      onClick={() => fetchNodeDetail(selectedNode.id)}
                      className="text-[11px] text-[#7B3F57] hover:underline"
                    >
                      Retry
                    </button>
                  )}
                </div>

                {isDetailLoading ? (
                  <div className="space-y-2 py-2 animate-pulse">
                    <div className="h-4 bg-gray-100 dark:bg-gray-800 rounded" />
                    <div className="h-4 bg-gray-100 dark:bg-gray-800 rounded" />
                  </div>
                ) : nodeDetail?.recent_changes && nodeDetail.recent_changes.length > 0 ? (
                  <div className="space-y-2 text-xs">
                    {nodeDetail.recent_changes.map((change, i) => (
                      <div
                        key={i}
                        className="p-2.5 rounded-xl bg-[var(--primitive-surface-light)] dark:bg-[#1E1719] border border-[var(--primitive-border-light)] dark:border-[#4A383C] space-y-0.5"
                      >
                        <div className="flex justify-between font-semibold text-[var(--primitive-near-black)] dark:text-white">
                          <span>{formatActionName(change.action)}</span>
                          <span className="text-[11px] font-sans tabular-nums text-[var(--primitive-text-secondary-light)]">
                            {formatRelativeTime(change.created_at)}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] truncate">
                          by {change.admin_email}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 text-center text-xs text-[var(--primitive-text-secondary-light)] italic bg-[var(--primitive-surface-light)] dark:bg-[#1E1719] rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                    No administrative changes logged for this node.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add Node Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !isSubmittingAdd && closeAddModal()}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
          />
          <div
            id="add-node-modal"
            ref={addModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-node-title"
            className="relative z-50 w-full max-w-lg bg-white dark:bg-[#241B1D] rounded-2xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] p-6 sm:p-7 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-[var(--primitive-border-light)] dark:border-[#4A383C] pb-3">
              <h3
                id="add-node-title"
                className="text-lg font-bold text-[var(--primitive-near-black)] dark:text-white"
              >
                Add new syllabus node
              </h3>
              <button
                type="button"
                disabled={isSubmittingAdd}
                onClick={closeAddModal}
                className="p-2 rounded-lg text-gray-400 hover:text-black dark:hover:text-white min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              {addError && (
                <div
                  id="add-node-error-inline"
                  className="p-3 rounded-xl bg-[#FFF8FA] dark:bg-[#3D1E22] border border-[#F2C7C7] text-xs text-[#B42318] dark:text-[#FFB7C5]"
                >
                  {addError}
                </div>
              )}

              {/* Level Selector (Part 2) */}
              <div className="space-y-1">
                <label
                  htmlFor="select-node-level"
                  className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]"
                >
                  What are you adding?
                </label>
                <select
                  id="select-node-level"
                  value={addLevel}
                  onChange={(e) => handleLevelChange(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-sm bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                >
                  {SYLLABUS_LEVEL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Student impact note: visible only when level = chapter */}
              {addLevel === 'chapter' && (
                <div
                  id="add-chapter-impact-note"
                  className="p-3 rounded-xl bg-[#EFF6FF] dark:bg-[#1E3A8A]/20 border border-[#BFDBFE] dark:border-[#1E40AF] text-xs text-[#1D4ED8] dark:text-[#93C5FD]"
                >
                  Chapter will be added to every enrolled student of this exam and class.
                </div>
              )}

              {/* Parent Node Selector with Filter (Part 2 & J5) */}
              <div className="space-y-2">
                {addLevel !== 'exam' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="input-parent-filter"
                        className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]"
                      >
                        Filter Parents
                      </label>
                      <span
                        id="parent-filter-match-count"
                        className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] tabular-nums"
                      >
                        {validParentCount} {validParentCount === 1 ? 'matching parent' : 'matching parents'}
                      </span>
                    </div>
                    <input
                      id="input-parent-filter"
                      type="text"
                      value={parentFilter}
                      onChange={(e) => setParentFilter(e.target.value)}
                      placeholder="Type to filter parent options…"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl text-sm bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label
                    htmlFor="select-node-parent"
                    className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]"
                  >
                    Parent Node
                  </label>
                  <select
                    id="select-node-parent"
                    size={addLevel === 'exam' ? 1 : 8}
                    value={addParentId || ''}
                    aria-describedby={addError && addError.includes('parent') ? 'add-node-error-inline' : undefined}
                    onChange={(e) => {
                      const newParentId = e.target.value || null;
                      setAddParentId(newParentId);
                      setAddError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-sm bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7B3F57] max-h-[40vh] overflow-y-auto"
                  >
                    {addLevel === 'exam' ? (
                      <option value="">None (Root Node)</option>
                    ) : (
                      <>
                        <option value="" disabled>
                          Choose a parent
                        </option>
                        {validParentGroups.length === 0 ? (
                          <option value="" disabled>
                            No matching parents
                          </option>
                        ) : (
                          validParentGroups.map(([groupName, items]) => (
                            <optgroup key={groupName} label={groupName}>
                              {items.map(({ node: n }) => (
                                <option key={n.id} value={n.id}>
                                  {n.name}
                                </option>
                              ))}
                            </optgroup>
                          ))
                        )}
                      </>
                    )}
                  </select>
                  {addLevel !== 'exam' && addParentId && nodeMap.get(addParentId) && (
                    <p
                      id="selected-parent-breadcrumb"
                      className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] mt-1.5"
                    >
                      <span className="font-semibold">Adding under: </span>
                      <span>{getNodeBreadcrumbPath(nodeMap.get(addParentId)!)}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="input-node-name"
                  className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]"
                >
                  Node Name (2 to 120 characters)
                </label>
                <input
                  id="input-node-name"
                  ref={addInputRef}
                  type="text"
                  value={addName}
                  aria-describedby={addError && !addError.includes('parent') ? 'add-node-error-inline' : undefined}
                  onChange={(e) => {
                    setAddName(e.target.value);
                    if (addError && !addError.includes('parent')) setAddError(null);
                  }}
                  placeholder="e.g. Wave Optics"
                  maxLength={120}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-sm bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="input-source-name"
                    className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]"
                  >
                    Official Source
                  </label>
                  <input
                    id="input-source-name"
                    type="text"
                    value={addSourceName}
                    onChange={(e) => setAddSourceName(e.target.value)}
                    placeholder="e.g. NTA Notification"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl text-sm bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="input-source-year"
                    className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]"
                  >
                    Year
                  </label>
                  <input
                    id="input-source-year"
                    type="number"
                    value={addSourceYear}
                    onChange={(e) => setAddSourceYear(e.target.value)}
                    placeholder="2026"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl text-sm bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white font-sans tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                <button
                  id="btn-cancel-add-node"
                  type="button"
                  disabled={isSubmittingAdd}
                  onClick={closeAddModal}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  id="btn-submit-add-node"
                  type="submit"
                  disabled={isSubmittingAdd}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#7B3F57] hover:bg-[#683348] text-white text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center gap-2 shadow-xs"
                >
                  {isSubmittingAdd && (
                    <Loader2 id="spinner-add-node" className="w-4 h-4 animate-spin" />
                  )}
                  <span>Add node</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Title Modal */}
      {isEditModalOpen && editingNode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !isSubmittingEdit && closeEditModal()}
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
          />
          <div
            id="edit-title-modal"
            ref={editModalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-title-heading"
            className="relative z-50 w-full max-w-md bg-white dark:bg-[#241B1D] rounded-2xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--primitive-border-light)] dark:border-[#4A383C] pb-3">
              <h3
                id="edit-title-heading"
                className="text-lg font-bold text-[var(--primitive-near-black)] dark:text-white"
              >
                Edit node title
              </h3>
              <button
                type="button"
                disabled={isSubmittingEdit}
                onClick={closeEditModal}
                className="p-2 rounded-lg text-gray-400 hover:text-black dark:hover:text-white min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditTitleSubmit} className="space-y-4">
              {editError && (
                <div
                  id="edit-title-error-inline"
                  className="p-3 rounded-xl bg-[#FFF8FA] dark:bg-[#3D1E22] border border-[#F2C7C7] text-xs text-[#B42318] dark:text-[#FFB7C5]"
                >
                  {editError}
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="input-edit-title"
                  className="text-xs font-semibold text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]"
                >
                  Title (2 to 120 characters)
                </label>
                <input
                  id="input-edit-title"
                  ref={editInputRef}
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  maxLength={120}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl text-sm bg-white dark:bg-[#241B1D] border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-[var(--primitive-near-black)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7B3F57]"
                />
              </div>

              {/* Student Impact Box */}
              <div
                id="edit-title-impact-note"
                className="p-3.5 rounded-xl bg-[#F0FDF4] dark:bg-[#064E3B]/20 border border-[#BBF7D0] dark:border-[#065F46] space-y-2 text-xs"
              >
                <div className="flex items-center gap-2 font-semibold text-[#15803D] dark:text-[#34D399]">
                  <Users className="w-4 h-4 flex-shrink-0" />
                  {isEditCountLoading ? (
                    <span className="inline-block w-24 h-3.5 bg-green-200 dark:bg-green-800 rounded animate-pulse" />
                  ) : typeof editStudentCount === 'number' ? (
                    <span>Used by {editStudentCount} student{editStudentCount === 1 ? '' : 's'}</span>
                  ) : (
                    <span>Used by enrolled students</span>
                  )}
                </div>
                <p className="text-[var(--primitive-near-black)] dark:text-[#EADEDE] leading-relaxed">
                  The new title will show in every student&apos;s account. Students who renamed this chapter themselves keep their own name.
                </p>
                <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.06] text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] flex items-center gap-1.5 font-mono truncate">
                  <span className="truncate max-w-[140px] line-through opacity-70">{editingNode.name}</span>
                  <span className="font-sans font-bold">→</span>
                  <span className="truncate max-w-[180px] font-semibold text-[var(--primitive-near-black)] dark:text-white">
                    {editTitle.trim() || '…'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--primitive-border-light)] dark:border-[#4A383C]">
                <button
                  id="btn-cancel-edit-title"
                  type="button"
                  disabled={isSubmittingEdit}
                  onClick={closeEditModal}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--primitive-border-light)] dark:border-[#4A383C] text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button
                  id="btn-submit-edit-title"
                  type="submit"
                  disabled={isSubmittingEdit}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#7B3F57] hover:bg-[#683348] text-white text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center gap-2 shadow-xs"
                >
                  {isSubmittingEdit && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Save title</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
