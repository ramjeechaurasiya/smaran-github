import React, { useState, useEffect, useRef } from 'react';
import { X, Loader2, RotateCcw } from 'lucide-react';
import { needsClassQuestion, ChapterClassInfo } from '@smaran/shared';

export interface AddChapterFormProps {
  mode: 'modal' | 'inline';
  subjects?: Array<{ id: string; name: string }>;
  selectedSubjectId?: string;
  onSubjectChange?: (subjectId: string) => void;
  parentSubjectName?: string;
  getClassesForSubject: (subjectId: string) => ChapterClassInfo[];
  onSubmit: (data: { subjectId: string; name: string; classId?: string }) => Promise<void> | void;
  onClose?: () => void;
  isSubmitting?: boolean;
  externalError?: string | null;
  archivedSuggestion?: { id: string; name: string } | null;
  onRestore?: (id: string) => void;
}

/**
 * ONE shared chapter creation form component used across Screen 8 (Study Workspace)
 * and Home Page (Manage Subjects & Chapters modal).
 *
 * Enforces the universal class selection rule:
 * - When the selected parent subject has 2+ classes, renders the required "Class" dropdown.
 * - Changing the parent subject immediately re-evaluates the classes and resets the chosen class.
 * - Validation error "Choose a class" appears strictly under the Class dropdown when required.
 */
export const AddChapterForm: React.FC<AddChapterFormProps> = ({
  mode,
  subjects = [],
  selectedSubjectId = '',
  onSubjectChange,
  parentSubjectName = '',
  getClassesForSubject,
  onSubmit,
  onClose,
  isSubmitting = false,
  externalError = null,
  archivedSuggestion = null,
  onRestore,
}) => {
  const [activeSubjectId, setActiveSubjectId] = useState<string>(selectedSubjectId);
  const [chapterName, setChapterName] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [classError, setClassError] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);

  // Sync external subject changes
  useEffect(() => {
    if (selectedSubjectId !== activeSubjectId) {
      setActiveSubjectId(selectedSubjectId);
      setSelectedClassId('');
      setClassError(null);
      setLocalError(null);
    }
  }, [selectedSubjectId]);

  // Handle Escape key to close modal
  useEffect(() => {
    if (mode !== 'modal') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, isSubmitting, onClose]);

  // Derive effective classes for the currently active subject
  const currentSubjectId = activeSubjectId || selectedSubjectId;
  const availableClasses = currentSubjectId ? getClassesForSubject(currentSubjectId) : [];
  const requiresClass = needsClassQuestion(availableClasses);

  // Reset chosen class whenever the subject changes or when class question is no longer needed
  const handleSubjectSelect = (subId: string) => {
    setActiveSubjectId(subId);
    setSelectedClassId('');
    setClassError(null);
    setLocalError(null);
    if (onSubjectChange) {
      onSubjectChange(subId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setClassError(null);
    setLocalError(null);

    const cleanName = chapterName.trim().replace(/\s+/g, ' ');
    if (!cleanName) {
      return;
    }

    if (!currentSubjectId) {
      setLocalError('Please select a subject');
      return;
    }

    if (requiresClass && !selectedClassId) {
      setClassError('Choose a class');
      return;
    }

    await onSubmit({
      subjectId: currentSubjectId,
      name: cleanName,
      classId: requiresClass ? selectedClassId : undefined,
    });
  };

  // ---------------------------------------------------------------------------
  // INLINE MODE (Used in Home Page > Manage Subjects modal)
  // ---------------------------------------------------------------------------
  if (mode === 'inline') {
    return (
      <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
        {/* Parent Subject Dropdown */}
        <div className="flex flex-col gap-1">
          <select
            id="select-custom-chapter-subject"
            data-testid="select-custom-chapter-subject"
            value={currentSubjectId}
            onChange={(e) => handleSubjectSelect(e.target.value)}
            className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#1E1719] border border-[#E8DDE0] dark:border-[#4A383C] text-[var(--primitive-ink)] dark:text-white focus:outline-none focus:border-[#7B3F57]"
          >
            <option value="">Select subject...</option>
            {subjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name}
              </option>
            ))}
          </select>
        </div>

        {/* Required Class Dropdown when subject has 2+ classes */}
        {requiresClass && (
          <div className="flex flex-col gap-1 animate-fadeIn">
            <select
              id="select-chapter-class"
              data-testid="select-chapter-class"
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setClassError(null);
              }}
              className={`w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#1E1719] border text-[var(--primitive-ink)] dark:text-white focus:outline-none ${
                classError
                  ? 'border-[#B3261E] focus:ring-1 focus:ring-[#B3261E]'
                  : 'border-[#E8DDE0] dark:border-[#4A383C] focus:border-[#7B3F57]'
              }`}
            >
              <option value="">Choose class</option>
              {availableClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.displayLabel ||
                    (cls.name?.toLowerCase().startsWith('class') ? cls.name : `Class ${cls.name}`)}
                </option>
              ))}
            </select>
            {classError && (
              <span
                id="error-chapter-class"
                data-testid="error-chapter-class"
                className="text-[11px] text-[#B3261E] font-medium"
              >
                {classError}
              </span>
            )}
          </div>
        )}

        {/* Chapter Name Input and Submit Button */}
        <div className="flex gap-2">
          <input
            id="input-custom-chapter"
            data-testid="input-custom-chapter"
            type="text"
            value={chapterName}
            onChange={(e) => {
              setChapterName(e.target.value);
              setLocalError(null);
            }}
            placeholder="Chapter name (e.g. Cognitive Processes)"
            className={`flex-1 px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#1E1719] border text-[var(--primitive-ink)] dark:text-white focus:outline-none ${
              localError || externalError
                ? 'border-[#B3261E] focus:ring-1 focus:ring-[#B3261E]'
                : 'border-[#E8DDE0] dark:border-[#4A383C] focus:border-[#7B3F57]'
            }`}
          />
          <button
            id="btn-submit-custom-chapter"
            data-testid="btn-submit-custom-chapter"
            type="submit"
            disabled={!currentSubjectId || isSubmitting}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2 rounded-lg text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 disabled:opacity-50 shrink-0 cursor-pointer gap-1.5"
          >
            {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Add</span>
          </button>
        </div>

        {/* Inline Chapter Name Errors / Duplicate Suggestions */}
        {(localError || externalError) && (
          <div className="flex items-center justify-between text-xs text-red-500 font-medium animate-fadeIn">
            <span id="error-custom-chapter" data-testid="error-custom-chapter">
              {localError || externalError}
            </span>
            {archivedSuggestion && onRestore && (
              <button
                type="button"
                onClick={() => onRestore(archivedSuggestion.id)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center underline hover:opacity-80 cursor-pointer ml-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium gap-1 p-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Restore</span>
              </button>
            )}
          </div>
        )}
      </form>
    );
  }

  // ---------------------------------------------------------------------------
  // MODAL MODE (Used in Screen 8 / Study Workspace)
  // ---------------------------------------------------------------------------
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-add-chapter-title"
      className="fixed inset-0 z-50 bg-[#241B1D]/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting && onClose) onClose();
      }}
    >
      <div
        id="modal-add-chapter"
        data-testid="modal-add-chapter"
        className="w-full max-w-[560px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A353D] rounded-[16px] p-6 shadow-[0px_12px_32px_0px_rgba(36,27,29,0.18)] flex flex-col gap-4 animate-scaleUp"
      >
        <div className="flex items-start justify-between">
          <div className="flex flex-col gap-1">
            <h2
              id="modal-add-chapter-title"
              className="font-display font-bold text-2xl text-[#241B1D] dark:text-white"
            >
              Add chapter
            </h2>
            <p className="font-sans text-[11px] text-[#6B5A5C] dark:text-[#C9B7B9]">
              Choose the parent and level, then enter a name.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              id="btn-close-add-chapter"
              onClick={onClose}
              aria-label="Close"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-lg text-[#6B5A5C] dark:text-[#C9B7B9] hover:bg-[#F7F1F3] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Parent Subject */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Parent subject
            </label>
            {parentSubjectName ? (
              <div className="px-3.5 py-2.5 rounded-[10px] bg-[#F7F1F3] dark:bg-[#322328] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] text-[#241B1D] dark:text-white font-medium select-none truncate">
                {parentSubjectName}
              </div>
            ) : (
              <select
                id="select-custom-chapter-subject"
                data-testid="select-custom-chapter-subject"
                value={currentSubjectId}
                onChange={(e) => handleSubjectSelect(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-[10px] text-xs font-sans outline-none border border-[#E8DDE0] dark:border-[#4A353D] bg-white dark:bg-[#1E1719] text-[#241B1D] dark:text-white focus:border-[#7B3F57] dark:focus:border-[#FFB7C5]"
              >
                <option value="">Choose subject</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Level indicator */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-[#241B1D] dark:text-white">
              Level
            </label>
            <div className="px-3.5 py-2.5 rounded-[10px] bg-[#F7F1F3] dark:bg-[#322328] border border-[#E8DDE0] dark:border-[#4A353D] text-[12px] text-[#241B1D] dark:text-white font-medium select-none">
              Chapter
            </div>
          </div>

          {/* S1-5 / S2-1: Required Class Dropdown when subject has 2+ official classes */}
          {requiresClass && (
            <div className="flex flex-col gap-1.5 animate-fadeIn">
              <label
                htmlFor="select-chapter-class"
                className="text-[11px] font-bold text-[#241B1D] dark:text-white"
              >
                Class
              </label>
              <select
                id="select-chapter-class"
                data-testid="select-chapter-class"
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value);
                  setClassError(null);
                }}
                className={`w-full px-3.5 py-2.5 rounded-[10px] text-xs font-sans outline-none border bg-white dark:bg-[#1E1719] text-[#241B1D] dark:text-white ${
                  classError
                    ? 'border-[#B3261E] focus:ring-1 focus:ring-[#B3261E]'
                    : 'border-[#E8DDE0] dark:border-[#4A353D] focus:border-[#7B3F57] dark:focus:border-[#FFB7C5]'
                }`}
              >
                <option value="">Choose class</option>
                {availableClasses.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.displayLabel ||
                      (cls.name?.toLowerCase().startsWith('class') ? cls.name : `Class ${cls.name}`)}
                  </option>
                ))}
              </select>
              {classError && (
                <span
                  id="error-chapter-class"
                  data-testid="error-chapter-class"
                  className="text-[10px] font-bold text-[#B3261E] mt-0.5"
                >
                  {classError}
                </span>
              )}
            </div>
          )}

          {/* Chapter Name Input */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="input-chapter-name"
              className="text-[11px] font-bold text-[#241B1D] dark:text-white"
            >
              Chapter name
            </label>
            <input
              id="input-chapter-name"
              data-testid="input-chapter-name"
              ref={internalInputRef}
              type="text"
              value={chapterName}
              onChange={(e) => {
                setChapterName(e.target.value);
                setLocalError(null);
              }}
              placeholder="Enter name"
              autoFocus
              className={`w-full px-3.5 py-2.5 rounded-[10px] text-xs font-sans outline-none transition-colors dark:bg-[#1E1719] dark:text-white ${
                localError || externalError
                  ? 'border border-[#B3261E] focus:ring-1 focus:ring-[#B3261E]'
                  : 'border border-[#E8DDE0] dark:border-[#4A353D] focus:border-[#7B3F57] dark:focus:border-[#FFB7C5]'
              }`}
            />
            {(localError || externalError) && (
              <div className="flex items-center justify-between text-[10px] font-bold text-[#B3261E] mt-0.5">
                <span id="error-chapter-name" data-testid="error-chapter-name">
                  {localError || externalError}
                </span>
                {archivedSuggestion && onRestore && (
                  <button
                    type="button"
                    onClick={() => onRestore(archivedSuggestion.id)}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center underline hover:opacity-80 cursor-pointer ml-2 p-1"
                  >
                    Restore
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            {onClose && (
              <button
                type="button"
                id="btn-cancel-add-chapter"
                data-testid="btn-cancel-add-chapter"
                onClick={onClose}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-4 py-2.5 rounded-[10px] border border-[#7B3F57] dark:border-[#FFB7C5] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              id="btn-submit-add-chapter"
              data-testid="btn-submit-add-chapter"
              disabled={isSubmitting || !chapterName.trim()}
              className="w-[180px] h-11 rounded-[10px] bg-[#7B3F57] text-white text-sm font-bold hover:bg-[#683348] transition-colors disabled:opacity-50 flex items-center justify-center cursor-pointer"
            >
              {isSubmitting ? (
                <div className="flex items-center gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Adding...</span>
                </div>
              ) : (
                <span>Add chapter</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
