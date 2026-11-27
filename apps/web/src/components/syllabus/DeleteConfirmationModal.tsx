import React, { useEffect, useRef } from 'react';
import { Trash2, Loader2 } from 'lucide-react';

export interface DeleteItemInfo {
  id: string;
  name: string;
  level: 'chapter' | 'subject' | 'section' | 'subtopic';
  childCount?: number;
}

interface DeleteConfirmationModalProps {
  item: DeleteItemInfo;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  isDeleting: boolean;
}

/**
 * P4 Delete Confirmation Modal (Figma 91:44265 chapter, 235:1851 subject, 235:1924 section, 235:1997 subtopic)
 * Matches layout, danger border/icon/button color (#B3261E), notes alert strip, and cancel default focus.
 */
export const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
  item,
  onClose,
  onConfirm,
  isDeleting,
}) => {
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const deleteBtnRef = useRef<HTMLButtonElement>(null);

  // Focus trap & Escape listener
  useEffect(() => {
    // Default focus to Cancel button per requirement 5
    cancelBtnRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = [cancelBtnRef.current, deleteBtnRef.current].filter(Boolean) as HTMLElement[];
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isDeleting]);

  // Specific body text per level (exact spec wording)
  const renderBodyText = () => {
    if (item.level === 'subject') {
      return (
        <p>
          This removes the subject and its items from your syllabus structure.{' '}
          {item.childCount !== undefined && item.childCount > 0
            ? `This will also remove ${item.childCount} chapter${item.childCount === 1 ? '' : 's'} you added. `
            : ''}
          This action is destructive. No undo guarantee is available.
        </p>
      );
    }
    if (item.level === 'section') {
      return (
        <p>
          This removes the section only. The chapters inside it stay in your list without a section.
        </p>
      );
    }
    if (item.level === 'subtopic') {
      return (
        <p>
          This removes the subtopic from your chapter. This action is destructive. No undo guarantee is available.
        </p>
      );
    }
    // Default chapter (91:44265)
    return (
      <div className="flex flex-col gap-1">
        <p>
          This removes the chapter and child items from your syllabus structure. This action is destructive. No undo guarantee is available.
        </p>
        {item.childCount !== undefined && item.childCount > 0 && (
          <p className="font-semibold text-[#241B1D] dark:text-white pt-0.5">
            {item.childCount} subtopic{item.childCount === 1 ? '' : 's'} will also be removed.
          </p>
        )}
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-delete-title"
      className="fixed inset-0 z-50 bg-[#241B1D]/45 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) onClose();
      }}
    >
      <div
        id="modal-delete-confirmation"
        data-testid="modal-delete-confirmation"
        className="w-full max-w-[560px] bg-white dark:bg-[#241B1D] border border-[#B3261E] rounded-[16px] p-6 shadow-[0px_12px_32px_0px_rgba(36,27,29,0.18)] flex flex-col gap-4 animate-scaleUp"
      >
        {/* Danger Icon 28x28 (raw Figma 91:44423: unwrapped trash-2 28x28) */}
        <Trash2 className="w-7 h-7 text-[#B3261E] dark:text-[#F87171] shrink-0" />

        {/* Title (Baloo 2 Bold 24px) */}
        <h2
          id="modal-delete-title"
          className="font-display font-bold text-[24px] leading-tight text-[#241B1D] dark:text-white"
        >
          Delete “{item.name}”?
        </h2>

        {/* Body Text (Inter 12px Regular line-height 1.5em) */}
        <div className="flex flex-col gap-1.5 font-sans text-[12px] text-[#6B5A5C] dark:text-[#C9B7B9] leading-[1.5em]">
          {renderBodyText()}
        </div>

        {/* Warning Note Box (padding 14px, radius 10px, fill #FDE8E6, text Inter Bold 11px #B3261E) */}
        <div className="rounded-[10px] bg-[#FDE8E6] dark:bg-[#3A1E20] p-[14px]">
          <p className="text-[11px] font-bold text-[#B3261E] dark:text-[#F87171] leading-normal">
            Notes and saved study material are not deleted by this syllabus change.
          </p>
        </div>

        {/* Actions (gap 10px, justify flex-end) */}
        <div className="flex items-center justify-end gap-[10px] pt-1">
          <button
            ref={cancelBtnRef}
            type="button"
            id="btn-cancel-delete"
            data-testid="btn-cancel-delete"
            onClick={onClose}
            disabled={isDeleting}
            className="px-[16px] py-[12px] rounded-[10px] border border-[#7B3F57] dark:border-[#FFB7C5] bg-white dark:bg-[#241B1D] text-[#7B3F57] dark:text-[#FFB7C5] text-[12px] font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            ref={deleteBtnRef}
            type="button"
            id="btn-confirm-delete"
            data-testid="btn-confirm-delete"
            onClick={onConfirm}
            disabled={isDeleting}
            className="px-[18px] py-[13px] rounded-[10px] bg-[#B3261E] hover:bg-[#961F18] text-white text-[12px] font-bold transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-sm"
          >
            {isDeleting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <span>Delete {item.level}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
