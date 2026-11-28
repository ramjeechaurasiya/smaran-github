import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Search,
  Plus,
  Check,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../lib/api.js';
import { groupChaptersByClass, formatClassLabel } from '@smaran/shared';

interface PlanTodayPickerProps {
  isOpen: boolean;
  onClose: () => void;
  plannedNodeIds: Set<string>;
  plannedCount: number;
  onPlanAdded: () => Promise<void> | void;
}

export const PlanTodayPicker: React.FC<PlanTodayPickerProps> = ({
  isOpen,
  onClose,
  plannedNodeIds,
  plannedCount,
  onPlanAdded,
}) => {
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chapters, setChapters] = useState<any[]>([]);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Target minutes option
  const [showTargetOptions, setShowTargetOptions] = useState<boolean>(false);
  const [selectedTargetMinutes, setSelectedTargetMinutes] = useState<number | null>(null);

  // Collapsed subjects set
  const [collapsedSubjects, setCollapsedSubjects] = useState<Set<string>>(() => new Set());

  // Action state
  const [addingId, setAddingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success' | 'warning'; message: string } | null>(null);

  const loadAvailable = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const res = await api.plan.getAvailableChapters();
      if (!res.chapters || res.chapters.length === 0) {
        setChapters([]);
        setLoadError('No chapters found for your active syllabus.');
      } else {
        setChapters(res.chapters);
      }
    } catch (err: any) {
      console.error('Failed to load available chapters for plan picker:', err);
      setLoadError(err.message || 'Unable to load chapters from server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadAvailable();
      setSearchQuery('');
      setFeedback(null);
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
    }
  }, [isOpen]);

  // Status helper
  const getStatusDisplay = (status: string) => {
    switch (status) {
      case 'done':
        return 'Done';
      case 'in_progress':
        return 'In progress';
      case 'untouched':
      default:
        return 'Not started';
    }
  };

  const getStatusChipStyle = (status: string) => {
    switch (status) {
      case 'done':
        return 'bg-[#D5F3D8] text-[#1B3820] dark:bg-[#1B3522] dark:text-[#D1F2D6]';
      case 'in_progress':
        return 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#452B0E] dark:text-[#FDE68A]';
      case 'untouched':
      default:
        return 'bg-[#F3F4F6] text-[#4B5563] dark:bg-[#2F272B] dark:text-[#B09FA3]';
    }
  };

  // Suggestions groups (when not searching)
  const suggestions = useMemo(() => {
    if (searchQuery.trim().length > 0) return null;

    const inProgress = chapters
      .filter((c) => c.status === 'in_progress' && !plannedNodeIds.has(c.id))
      .slice(0, 3);

    const untouched = chapters
      .filter((c) => (c.status === 'untouched' || !c.status) && !plannedNodeIds.has(c.id))
      .slice(0, 3);

    return {
      inProgress,
      untouched,
    };
  }, [chapters, plannedNodeIds, searchQuery]);

  // Filtered search results
  const searchResults = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return [];
    return chapters.filter((c) => {
      const matchName = (c.name || '').toLowerCase().includes(q);
      const matchSubject = (c.subjectName || '').toLowerCase().includes(q);
      const matchClass = (c.className || '').toLowerCase().includes(q);
      return matchName || matchSubject || matchClass;
    });
  }, [chapters, searchQuery]);

  // Chapters grouped by subject for the main list
  const subjectGroups = useMemo(() => {
    const grouped = new Map<string, any[]>();
    for (const ch of chapters) {
      const subName = ch.subjectName || 'General';
      if (!grouped.has(subName)) {
        grouped.set(subName, []);
      }
      grouped.get(subName)!.push(ch);
    }
    return Array.from(grouped.entries()).map(([subjectName, chaps]) => {
      const groupingResult = groupChaptersByClass(chaps);
      return {
        subjectName,
        groupingResult,
        totalChapters: chaps.length,
      };
    });
  }, [chapters]);

  // Add chapter to plan
  const handleAddPlan = async (chapter: any) => {
    if (plannedNodeIds.has(chapter.id)) {
      setFeedback({
        type: 'warning',
        message: 'This chapter is already planned for this day',
      });
      return;
    }

    try {
      setAddingId(chapter.id);
      setFeedback(null);
      await api.plan.create({
        node_id: chapter.id,
        target_minutes: selectedTargetMinutes || undefined,
      });
      await onPlanAdded();
    } catch (err: any) {
      console.error('Failed to add plan item:', err);
      if (err.message && err.message.toLowerCase().includes('already')) {
        setFeedback({
          type: 'warning',
          message: 'This chapter is already planned for this day',
        });
      } else {
        setFeedback({
          type: 'error',
          message: err.message || 'Could not add chapter to plan',
        });
      }
    } finally {
      setAddingId(null);
    }
  };

  const toggleSubject = (subName: string) => {
    setCollapsedSubjects((prev) => {
      const next = new Set(prev);
      if (next.has(subName)) {
        next.delete(subName);
      } else {
        next.add(subName);
      }
      return next;
    });
  };

  if (!isOpen) return null;

  return (
    <div
      id="plan-today-picker-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] bg-white dark:bg-[#1E1719] rounded-2xl border border-[#E8DDE0] dark:border-[#4A383C] shadow-2xl flex flex-col overflow-hidden text-[#241B1D] dark:text-[#F3EDEE]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-picker-title"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E8DDE0] dark:border-[#4A383C] flex items-center justify-between shrink-0">
          <div>
            <h2 id="plan-picker-title" className="font-display font-bold text-lg sm:text-xl text-[#241B1D] dark:text-white">
              Plan today
            </h2>
            <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5">
              Pick chapters to study today. Planning is optional.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-lg inline-flex items-center justify-center text-[#6B5A5C] dark:text-[#C9B7B9] hover:bg-[#F3EDEE] dark:hover:bg-[#2E2325] transition-colors cursor-pointer"
            aria-label="Close picker"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Soft warning banner when >= 5 planned chapters */}
        {plannedCount >= 5 && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-[#FEF3C7] dark:bg-[#3D2C15] text-[#92400E] dark:text-[#FDE68A] text-xs flex items-center gap-2 border border-[#FDE68A] dark:border-[#6B4B1B]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>A small plan is still a useful plan.</span>
          </div>
        )}

        {/* Feedback message banner */}
        {feedback && (
          <div
            className={`mx-5 mt-3 p-3 rounded-xl text-xs flex items-center justify-between border ${
              feedback.type === 'error'
                ? 'bg-[#FDF2F2] dark:bg-[#381B1F] text-[#B91C1C] dark:text-[#FCA5A5] border-[#FCA5A5]'
                : feedback.type === 'warning'
                ? 'bg-[#FEF3C7] dark:bg-[#3D2C15] text-[#92400E] dark:text-[#FDE68A] border-[#FDE68A]'
                : 'bg-[#F0FDF4] dark:bg-[#193221] text-[#166534] dark:text-[#BBF7D0] border-[#BBF7D0]'
            }`}
          >
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="hover:opacity-75 cursor-pointer ml-2"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Search input bar */}
        <div className="px-5 pt-4 pb-2 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6B5A5C] dark:text-[#C9B7B9] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              id="plan-picker-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chapter, subject or class"
              className="w-full h-11 pl-10 pr-9 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#25181D] text-sm text-[#241B1D] dark:text-white placeholder-[#8B7C7E] dark:placeholder-[#9C8B8E] focus:outline-none focus:ring-2 focus:ring-[#7B3F57] dark:focus:ring-[#D48B9D]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D] dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Optional Target Minutes Selector under "More" link */}
          <div className="mt-2 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => setShowTargetOptions(!showTargetOptions)}
              className="text-[#7B3F57] dark:text-[#D48B9D] font-semibold hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>{showTargetOptions ? 'Hide options' : 'More options (target time)'}</span>
              {showTargetOptions ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
            {selectedTargetMinutes && (
              <span className="text-[#6B5A5C] dark:text-[#C9B7B9]">
                Target: <strong>{selectedTargetMinutes} min</strong>
              </span>
            )}
          </div>

          {showTargetOptions && (
            <div className="mt-2.5 p-3 rounded-xl bg-[#FAF4F6] dark:bg-[#2A1B22] border border-[#E8DDE0] dark:border-[#3E2730] flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#6B5A5C] dark:text-[#C9B7B9] mr-1">
                Target minutes:
              </span>
              {[
                { label: 'None', val: null },
                { label: '15 min', val: 15 },
                { label: '30 min', val: 30 },
                { label: '45 min', val: 45 },
                { label: '60 min', val: 60 },
              ].map((chip) => {
                const isSelected = selectedTargetMinutes === chip.val;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setSelectedTargetMinutes(chip.val)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D]'
                        : 'bg-white dark:bg-[#1E1719] border border-[#E8DDE0] dark:border-[#4A383C] text-[#241B1D] dark:text-[#E8DDE0] hover:bg-[#F3EDEE]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable Chapter Body */}
        <div className="flex-1 overflow-y-auto px-5 py-3 divide-y divide-[#E8DDE0] dark:divide-[#3E2730]">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#6B5A5C] dark:text-[#C9B7B9]">
              <RefreshCw className="w-6 h-6 animate-spin text-[#7B3F57] dark:text-[#D48B9D]" />
              <p className="text-xs">Loading your chapters...</p>
            </div>
          ) : loadError ? (
            <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
              <AlertCircle className="w-8 h-8 text-[#B91C1C] dark:text-[#FCA5A5]" />
              <p className="text-sm font-semibold text-[#B91C1C] dark:text-[#FCA5A5] max-w-sm">
                {loadError}
              </p>
              <button
                type="button"
                onClick={loadAvailable}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 gap-1.5 cursor-pointer shadow-sm"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : searchQuery.trim().length > 0 ? (
            /* Search Results */
            <div className="py-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#B09FA3] mb-3">
                Search Results ({searchResults.length})
              </h3>
              {searchResults.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#6B5A5C] dark:text-[#C9B7B9]">
                  No chapters match "{searchQuery}".
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {searchResults.map((ch) => {
                    const isPlanned = plannedNodeIds.has(ch.id);
                    return (
                      <div
                        key={ch.id}
                        className="p-3 rounded-xl border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#25181D] flex items-center justify-between gap-3 hover:border-[#7B3F57] transition-colors"
                      >
                        <div className="flex flex-col gap-1 min-w-0 flex-1">
                          <span className="font-bold text-sm text-[#241B1D] dark:text-white truncate">
                            {ch.name}
                          </span>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                            <span>{ch.subjectName || 'Subject'}</span>
                            {formatClassLabel(ch.className || ch.classId) && (
                              <>
                                <span>·</span>
                                <span className="px-1.5 py-0.5 rounded-md bg-[#FAF4F6] dark:bg-[#321B24] font-medium">
                                  {formatClassLabel(ch.className || ch.classId)}
                                </span>
                              </>
                            )}
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getStatusChipStyle(ch.status)}`}>
                              {getStatusDisplay(ch.status)}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isPlanned || addingId === ch.id}
                          onClick={() => handleAddPlan(ch)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0 transition-colors ${
                            isPlanned
                              ? 'bg-[#E8DDE0] dark:bg-[#3E2730] text-[#6B5A5C] dark:text-[#B09FA3] cursor-default'
                              : 'bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 cursor-pointer shadow-xs'
                          }`}
                        >
                          {isPlanned ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              Added
                            </>
                          ) : addingId === ch.id ? (
                            'Adding...'
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              Plan
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Normal Suggestions & Grouped Subject List */
            <div className="flex flex-col gap-6 py-2">
              {/* 1. Suggestions Order: Continue (in progress) -> Not started */}
              {suggestions && (suggestions.inProgress.length > 0 || suggestions.untouched.length > 0) && (
                <div className="flex flex-col gap-4">
                  {suggestions.inProgress.length > 0 && (
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#7B3F57] dark:text-[#D48B9D] mb-2">
                        Continue studying (In progress)
                      </h3>
                      <div className="flex flex-col gap-2">
                        {suggestions.inProgress.map((ch) => (
                          <div
                            key={ch.id}
                            className="p-3 rounded-xl border border-[#E8DDE0] dark:border-[#3E2730] bg-[#FFFBF2] dark:bg-[#2B2317] flex items-center justify-between gap-3"
                          >
                            <div className="flex flex-col gap-1 min-w-0 flex-1">
                              <span className="font-bold text-sm text-[#241B1D] dark:text-white truncate">
                                {ch.name}
                              </span>
                              <div className="flex items-center gap-2 text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                                <span>{ch.subjectName}</span>
                                {formatClassLabel(ch.className || ch.classId) && (
                                  <>
                                    <span>·</span>
                                    <span className="px-1.5 py-0.5 rounded-md bg-[#F2ECEE] dark:bg-[#3D2930] font-medium">
                                      {formatClassLabel(ch.className || ch.classId)}
                                    </span>
                                  </>
                                )}
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getStatusChipStyle(ch.status)}`}>
                                  {getStatusDisplay(ch.status)}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleAddPlan(ch)}
                              disabled={addingId === ch.id}
                              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Plan
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {suggestions.untouched.length > 0 && (
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#B09FA3] mb-2">
                        Start fresh (Not started)
                      </h3>
                      <div className="flex flex-col gap-2">
                        {suggestions.untouched.map((ch) => (
                          <div
                            key={ch.id}
                            className="p-3 rounded-xl border border-[#E8DDE0] dark:border-[#3E2730] bg-white dark:bg-[#25181D] flex items-center justify-between gap-3"
                          >
                            <div className="flex flex-col gap-1 min-w-0 flex-1">
                              <span className="font-bold text-sm text-[#241B1D] dark:text-white truncate">
                                {ch.name}
                              </span>
                              <div className="flex items-center gap-2 text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
                                <span>{ch.subjectName}</span>
                                {formatClassLabel(ch.className || ch.classId) && (
                                  <>
                                    <span>·</span>
                                    <span className="px-1.5 py-0.5 rounded-md bg-[#FAF4F6] dark:bg-[#321B24] font-medium">
                                      {formatClassLabel(ch.className || ch.classId)}
                                    </span>
                                  </>
                                )}
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getStatusChipStyle(ch.status)}`}>
                                  {getStatusDisplay(ch.status)}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleAddPlan(ch)}
                              disabled={addingId === ch.id}
                              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Plan
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 2. Grouped Subjects with Class Headers */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#B09FA3] mb-3">
                  All Subjects & Chapters
                </h3>

                <div className="flex flex-col gap-4">
                  {subjectGroups.map(({ subjectName, groupingResult, totalChapters }) => {
                    const isCollapsed = collapsedSubjects.has(subjectName);
                    return (
                      <div
                        key={subjectName}
                        className="rounded-xl border border-[#E8DDE0] dark:border-[#3E2730] overflow-hidden bg-white dark:bg-[#21161B]"
                      >
                        {/* Subject Header */}
                        <button
                          type="button"
                          onClick={() => toggleSubject(subjectName)}
                          className="w-full px-4 py-3 bg-[#FAF4F6] dark:bg-[#2A1B22] flex items-center justify-between text-left hover:bg-[#F3EDEE] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            {isCollapsed ? (
                              <ChevronRight className="w-4 h-4 text-[#7B3F57] dark:text-[#D48B9D]" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-[#7B3F57] dark:text-[#D48B9D]" />
                            )}
                            <span className="font-bold text-sm text-[#241B1D] dark:text-white">
                              {subjectName}
                            </span>
                          </div>
                          <span className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
                            {totalChapters} {totalChapters === 1 ? 'chapter' : 'chapters'}
                          </span>
                        </button>

                        {/* Subject Chapters */}
                        {!isCollapsed && (
                          <div className="p-3 flex flex-col gap-3">
                            {groupingResult.groups.map((group) => (
                              <div key={group.id} className="flex flex-col gap-2">
                                {groupingResult.hasHeadings && group.heading && (
                                  <div className="text-[11px] font-bold text-[#6B5A5C] dark:text-[#B09FA3] uppercase tracking-wider pt-1 px-1">
                                    {group.heading} · {group.countLabel}
                                  </div>
                                )}

                                <div className="flex flex-col gap-1.5">
                                  {group.chapters.map((ch) => {
                                    const isPlanned = plannedNodeIds.has(ch.id);
                                    return (
                                      <div
                                        key={ch.id}
                                        className="p-2.5 rounded-lg border border-[#E8DDE0] dark:border-[#321B24] bg-white dark:bg-[#25181D] flex items-center justify-between gap-3 hover:border-[#7B3F57] transition-colors"
                                      >
                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                          <span className="text-xs text-[#6B5A5C] dark:text-[#B09FA3] w-5 text-right font-mono shrink-0">
                                            {ch.displaySerial}.
                                          </span>
                                          <div className="flex flex-col min-w-0 flex-1">
                                            <span className="text-xs font-semibold text-[#241B1D] dark:text-white truncate">
                                              {ch.name}
                                            </span>
                                            <div className="flex items-center gap-2 text-[10px] text-[#6B5A5C] dark:text-[#B09FA3]">
                                              <span>{subjectName}</span>
                                              {formatClassLabel(ch.className || ch.classId) && (
                                                <>
                                                  <span>·</span>
                                                  <span>{formatClassLabel(ch.className || ch.classId)}</span>
                                                </>
                                              )}
                                            </div>
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${getStatusChipStyle(ch.status)}`}>
                                            {getStatusDisplay(ch.status)}
                                          </span>

                                          <button
                                            type="button"
                                            disabled={isPlanned || addingId === ch.id}
                                            onClick={() => handleAddPlan(ch)}
                                            className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors ${
                                              isPlanned
                                                ? 'bg-[#E8DDE0] dark:bg-[#3E2730] text-[#6B5A5C] dark:text-[#B09FA3] cursor-default'
                                                : 'bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 cursor-pointer shadow-xs'
                                            }`}
                                          >
                                            {isPlanned ? (
                                              <>
                                                <Check className="w-3 h-3" />
                                                Added
                                              </>
                                            ) : addingId === ch.id ? (
                                              'Adding...'
                                            ) : (
                                              <>
                                                <Plus className="w-3 h-3" />
                                                Plan
                                              </>
                                            )}
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#E8DDE0] dark:border-[#4A383C] flex items-center justify-between shrink-0 bg-[#FAF4F6] dark:bg-[#25181D]">
          <span className="text-xs text-[#6B5A5C] dark:text-[#B09FA3]">
            {plannedCount} {plannedCount === 1 ? 'chapter' : 'chapters'} planned today
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57] text-white dark:bg-[#D48B9D] dark:text-[#241B1D] hover:opacity-90 cursor-pointer shadow-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
