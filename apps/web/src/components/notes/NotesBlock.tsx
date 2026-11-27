import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  Upload,
  Trash2,
  ExternalLink,
  AlertCircle,
  File,
  Image as ImageIcon,
  Check,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Loader2,
} from 'lucide-react';
import { MAX_NOTE_FILE_BYTES, MAX_STUDENT_NOTES_BYTES, AI_COPY } from '@smaran/shared';
import { api } from '../../lib/api';
import { useAiUsage, notifyAiUsageUpdated } from '../../lib/useAiUsage.js';
import { UsageNote } from '../studyPack/UsageNote.js';

export interface NoteItem {
  id: string;
  user_id: string;
  enrollment_id: string;
  node_id: string;
  kind: 'text' | 'file';
  body?: string | null;
  file_original_name?: string | null;
  file_mime?: string | null;
  file_size_bytes?: number | string | null;
  ocr_status?: string | null;
  ocr_unread?: any;
  ocr_engine?: string | null;
  ocr_error_code?: string | null;
  ocr_error_message?: string | null;
  pages_done?: number | null;
  pages_total?: number | null;
  waiting_reason?: string | null;
  ocr_at?: string | null;
  created_at: string;
  updated_at: string;
  subtopic_id?: string;
  subtopic_name?: string;
}

interface NotesBlockProps {
  nodeId: string;
  nodeName: string;
  level: 'chapter' | 'subtopic';
  textareaRef?: React.RefObject<HTMLTextAreaElement>;
  onActivityHappened?: () => void;
  onSubtopicClick?: (subtopicId: string) => void;
}

export const NotesBlock: React.FC<NotesBlockProps> = ({
  nodeId,
  nodeName,
  level,
  textareaRef: externalTextareaRef,
  onActivityHappened,
  onSubtopicClick,
}) => {
  const [ownNotes, setOwnNotes] = useState<NoteItem[]>([]);
  const [collectedNotes, setCollectedNotes] = useState<NoteItem[]>([]);
  const [useOwnNotes, setUseOwnNotes] = useState<boolean>(false);
  const [quickNoteText, setQuickNoteText] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [expandedTextNoteId, setExpandedTextNoteId] = useState<string | null>(null);

  // Delete modal state
  const [noteToDelete, setNoteToDelete] = useState<NoteItem | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const localTextareaRef = useRef<HTMLTextAreaElement>(null);
  const effectiveTextareaRef = externalTextareaRef || localTextareaRef;
  const fileInputRef = useRef<HTMLInputElement>(null);

    const maxFileMb = Math.round(MAX_NOTE_FILE_BYTES / (1024 * 1024));
    const maxQuotaMb = Math.round(MAX_STUDENT_NOTES_BYTES / (1024 * 1024));

  const {
    usage: aiUsage,
    pagesRemaining,
    pagesLimit,
    resetsAtTime,
    isZeroCalls,
  } = useAiUsage();

  // Load notes
  const loadNotes = async () => {
    try {
      setIsLoading(true);
      setErrorMessage(null);
      const res = await api.notes.getNotes(nodeId);
      setOwnNotes((res.notes || []) as NoteItem[]);
      if (level === 'chapter') {
        setCollectedNotes((res.collected || []) as NoteItem[]);
        setUseOwnNotes(!!res.use_own_notes);
      }
      notifyAiUsageUpdated();
    } catch (err: any) {
      console.error('Failed to load notes:', err);
      setErrorMessage(err.message || 'Failed to load notes');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadNotes();
  }, [nodeId, level]);

  // Live polling while any note is in reading state
  useEffect(() => {
    const hasReadingNote = ownNotes.some((n) => n.ocr_status === 'reading');
    if (!hasReadingNote) return;

    const interval = setInterval(async () => {
      try {
        const res = await api.notes.getNotes(nodeId);
        if (res?.notes) {
          setOwnNotes(res.notes as NoteItem[]);
        }
        notifyAiUsageUpdated();
      } catch {}
    }, 1500);

    return () => clearInterval(interval);
  }, [ownNotes, nodeId]);

  // Handle Save Quick Note
  const handleSaveNote = async () => {
    const trimmed = quickNoteText.trim();
    if (!trimmed || isSaving) return;

    try {
      setIsSaving(true);
      setErrorMessage(null);
      await api.notes.saveTextNote(nodeId, trimmed);
      setQuickNoteText('');
      await loadNotes();
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error('Save note error:', err);
      setErrorMessage(err.message || 'Failed to save note');
    } finally {
      setIsSaving(false);
    }
  };

  // Handle File Upload
  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    // Reset input value so same file can be re-selected if needed
    e.target.value = '';

    const maxScanned = aiUsage?.ocr_max_pages_per_file ?? 6;
    if (files.length > maxScanned) {
      setErrorMessage(AI_COPY.formatScannedFilePagesLimit(files.length, maxScanned));
      return;
    }

    const file = files[0];
    // Fast client-side size check before sending
    if (file.size > MAX_NOTE_FILE_BYTES) {
      setErrorMessage(`File exceeds ${maxFileMb} MB limit`);
      return;
    }

    try {
      setIsUploading(true);
      setErrorMessage(null);
      await api.notes.uploadNote(nodeId, file);
      await loadNotes();
      if (onActivityHappened) {
        onActivityHappened();
      }
    } catch (err: any) {
      console.error('Upload note error:', err);
      if (err.code === 'FILE_TOO_LARGE') {
        setErrorMessage(`File exceeds ${maxFileMb} MB limit`);
      } else if (err.code === 'QUOTA_EXCEEDED') {
        setErrorMessage(`Student total storage quota exceeded (max ${maxQuotaMb} MB).`);
      } else if (err.code === 'UNSUPPORTED_TYPE') {
        setErrorMessage('Unsupported file type. Only PDF, JPG, PNG, and WEBP files are allowed.');
      } else {
        setErrorMessage(err.message || 'Failed to upload note file');
      }
    } finally {
      setIsUploading(false);
    }
  };

  // Handle Toggle "Use my own complete notes for this chapter"
  const handleToggleOwnNotes = async (newValue: boolean) => {
    try {
      setUseOwnNotes(newValue);
      await api.notes.updateSettings(nodeId, newValue);
    } catch (err: any) {
      console.error('Toggle settings error:', err);
      setUseOwnNotes(!newValue); // rollback on error
      setErrorMessage(err.message || 'Failed to update note settings');
    }
  };

  // Handle Confirm Delete
  const handleConfirmDelete = async () => {
    if (!noteToDelete) return;
    try {
      setIsDeleting(true);
      await api.notes.deleteNote(noteToDelete.id);
      setNoteToDelete(null);
      await loadNotes();
    } catch (err: any) {
      console.error('Delete note error:', err);
      setErrorMessage(err.message || 'Failed to delete note');
    } finally {
      setIsDeleting(false);
    }
  };

  const formatDate = (dateString: string) => {
    try {
      const d = new Date(dateString);
      return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return dateString;
    }
  };

  const formatFileSize = (bytes?: number | string | null) => {
    if (!bytes) return '';
    const num = typeof bytes === 'string' ? parseInt(bytes, 10) : bytes;
    if (isNaN(num)) return '';
    if (num < 1024) return `${num} B`;
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(0)} KB`;
    return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleRetryOcr = async (noteId: string) => {
    try {
      await api.notes.readNote(noteId);
      await loadNotes();
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to retry reading note');
    }
  };

  return (
    <div
      id={`notes-block-${nodeId}`}
      data-testid={`notes-block-${level}`}
      className="flex flex-col gap-3 pt-3 border-t border-[#E8DDE0] dark:border-[#3E2730]"
    >
      {/* Block Title and Owner Decision Toggle for Chapter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="text-[13px] font-bold text-[#241B1D] dark:text-white flex items-center gap-1.5">
          <FileText className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
          <span>Notes</span>
        </span>

        {level === 'chapter' && (
          <label className="flex items-center gap-2 cursor-pointer select-none text-[11px] font-medium text-[#6B5A5C] dark:text-[#C9B7B9]">
            <input
              type="checkbox"
              id="toggle-own-notes"
              data-testid="toggle-own-notes"
              checked={useOwnNotes}
              onChange={(e) => handleToggleOwnNotes(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-[#C4B2B6] text-[#7B3F57] focus:ring-[#7B3F57] dark:bg-[#25181D] cursor-pointer"
            />
            <span>Use my own complete notes for this chapter</span>
          </label>
        )}
      </div>

      {/* Error alert banner */}
      {errorMessage && (
        <div
          id={`banner-note-error-${nodeId}`}
          role="alert"
          className="p-2.5 rounded-[8px] bg-[#FDE8E6] dark:bg-[#3A1E20] border border-[#F87171] dark:border-[#991B1B] text-[#B3261E] dark:text-[#FCA5A5] text-xs flex items-center justify-between gap-2 animate-fadeIn"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-[11px] font-bold underline hover:opacity-80 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* CHAPTER ONLY: Section "Collected from subtopics" (hidden when useOwnNotes is ON) */}
      {level === 'chapter' && !useOwnNotes && (
        <div
          id="section-collected-notes"
          data-testid="section-collected-notes"
          className="rounded-[10px] bg-[#F9F5F6] dark:bg-[#1E1417] border border-[#E8DDE0] dark:border-[#38232B] p-3 flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#7B3F57] dark:text-[#FFB7C5]">
              Collected from subtopics {collectedNotes.length > 0 && `(${collectedNotes.length})`}
            </span>
            <span className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C]">
              Read-only live view
            </span>
          </div>

          {collectedNotes.length === 0 ? (
            <p className="text-[11px] text-[#8C7A7E] dark:text-[#A8989C] italic">
              No notes in subtopics yet. Notes added to any subtopic will automatically appear here.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {collectedNotes.map((item) => (
                <div
                  key={item.id}
                  className="rounded-[8px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] p-2.5 flex flex-col gap-1.5 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSubtopicClick && item.subtopic_id && onSubtopicClick(item.subtopic_id)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#FFF0F4] dark:bg-[#321B24] border border-[#E8DDE0] dark:border-[#4A353D] text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline cursor-pointer"
                      title="Click to expand this subtopic"
                    >
                      <span>{item.subtopic_name || 'Subtopic'}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </button>
                    <span className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C]">
                      {formatDate(item.created_at)}
                    </span>
                  </div>

                  {item.kind === 'text' ? (
                    <p className="text-xs text-[#241B1D] dark:text-[#E8DDE0] whitespace-pre-wrap line-clamp-3">
                      {item.body}
                    </p>
                  ) : (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {item.file_mime === 'application/pdf' ? (
                          <File className="w-3.5 h-3.5 text-[#B3261E] shrink-0" />
                        ) : (
                          <ImageIcon className="w-3.5 h-3.5 text-[#7B3F57] shrink-0" />
                        )}
                        <span className="text-xs font-medium text-[#241B1D] dark:text-white truncate">
                          {item.file_original_name || 'Attached file'}
                        </span>
                        <span className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C] shrink-0">
                          {formatFileSize(item.file_size_bytes)}
                        </span>
                      </div>
                      <a
                        href={`/api/notes/${item.id}/file`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline flex items-center gap-1 shrink-0"
                      >
                        <span>Open</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Chapter Notes / Node Notes Header */}
      <div className="flex items-center justify-between pt-1">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#7B3F57] dark:text-[#FFB7C5]">
          {level === 'chapter' && !useOwnNotes ? 'Chapter notes' : 'Notes'}
        </span>
        <UsageNote variant="note_status" id="text-notes-reading-pages-status" />
      </div>

      {/* Quick Note Textarea */}
      <div className="flex flex-col gap-1.5">
        <textarea
          ref={effectiveTextareaRef}
          id={`input-quick-note-${nodeId}`}
          data-testid="input-quick-note"
          rows={3}
          maxLength={20000}
          value={quickNoteText}
          onChange={(e) => setQuickNoteText(e.target.value)}
          placeholder="Write a quick note..."
          className="w-full px-3 py-2 rounded-[10px] border border-[#E8DDE0] dark:border-[#3E2730] bg-[#F7F1F3] dark:bg-[#25181D] text-xs text-[#241B1D] dark:text-white placeholder-[#8C7A7E] dark:placeholder-[#7A6B6F] focus:outline-none focus:ring-1 focus:ring-[#7B3F57] resize-none leading-relaxed transition-all"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Upload Button with hidden file input */}
          <div className="flex flex-col items-start gap-1">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelected}
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              multiple
              className="hidden"
            />
            {/* L5 Upload Hint */}
            <p
              id="hint-upload-rules"
              data-testid="hint-upload-rules"
              className="text-[10px] text-[#7A6B6F] dark:text-[#A8989C] leading-snug"
            >
              Scanned PDF or photos: up to {aiUsage?.ocr_max_pages_per_file ?? 6} pages per upload. Typed PDF: up to {aiUsage?.ocr_max_pages_typed ?? 60} pages. Max {aiUsage?.ocr_max_file_size_mb ?? maxFileMb} MB.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                id={`btn-upload-notes-${nodeId}`}
                data-testid="btn-upload-notes"
                disabled={isUploading || isZeroCalls || pagesRemaining === 0}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-[8px] border border-[#7B3F57] dark:border-[#D48B9D] bg-white dark:bg-[#25181D] text-[11px] font-bold text-[#7B3F57] dark:text-[#D48B9D] hover:bg-[#FFF0F4] dark:hover:bg-[#321B24] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3 h-3" />
                <span>{isUploading ? 'Uploading...' : 'Upload notes'}</span>
              </button>
              {isZeroCalls ? (
                <span id="text-ai-disabled-reason-notes" className="text-[10px] text-red-600 dark:text-red-400 font-medium">
                  Today's AI calls are finished. Resets at {resetsAtTime}.
                </span>
              ) : pagesRemaining === 0 ? (
                <span id="text-ai-disabled-reason-notes" className="text-[10px] text-red-600 dark:text-red-400 font-medium">
                  Today's reading pages are finished. Resets at {resetsAtTime}.
                </span>
              ) : (
                <span id="text-ocr-pages-left-block" className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C]">
                  Reading pages left today: {pagesRemaining} of {pagesLimit}
                </span>
              )}
            </div>
          </div>

          {/* Save Note Button (disabled while empty) */}
          <button
            type="button"
            id={`btn-save-note-${nodeId}`}
            data-testid="btn-save-note"
            disabled={!quickNoteText.trim() || isSaving}
            onClick={handleSaveNote}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3.5 py-1.5 rounded-[8px] bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#241B1D] text-[11px] font-bold hover:bg-[#683247] dark:hover:bg-[#FFA5B8] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer gap-1.5"
          >
            <Check className="w-3 h-3" />
            <span>{isSaving ? 'Saving...' : 'Save note'}</span>
          </button>
        </div>
      </div>

      {/* Notes List */}
      <div className="flex flex-col gap-2 pt-1">
        {isLoading ? (
          <div className="py-3 text-center text-xs text-[#8C7A7E] dark:text-[#A8989C]">
            Loading notes...
          </div>
        ) : ownNotes.length === 0 ? (
          <div
            id={`empty-notes-${nodeId}`}
            data-testid="empty-notes"
            className="py-3 text-center text-xs text-[#8C7A7E] dark:text-[#A8989C] italic bg-[#FAF7F8] dark:bg-[#201519] rounded-[8px] border border-[#E8DDE0] dark:border-[#38232B]"
          >
            No notes yet. Add a quick note or upload.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {ownNotes.map((note) => {
              const isExpanded = expandedTextNoteId === note.id;
              return (
                <div
                  key={note.id}
                  id={`note-item-${note.id}`}
                  data-testid="note-item"
                  className="rounded-[8px] bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#3E2730] p-2.5 flex flex-col gap-1.5 shadow-sm"
                >
                  {/* Note header: Date & Type Badge */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {note.kind === 'text' ? (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#FFF0F4] dark:bg-[#321B24] text-[10px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                          <FileText className="w-2.5 h-2.5" />
                          <span>Text note</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#EBF3FE] dark:bg-[#1B293C] text-[10px] font-bold text-[#2563EB] dark:text-[#60A5FA]">
                          {note.file_mime === 'application/pdf' ? (
                            <File className="w-2.5 h-2.5" />
                          ) : (
                            <ImageIcon className="w-2.5 h-2.5" />
                          )}
                          <span>{note.file_mime === 'application/pdf' ? 'PDF' : 'Image'}</span>
                        </span>
                      )}
                      {note.kind === 'file' && note.ocr_status && (
                        <span className="inline-flex items-center gap-1">
                          {note.ocr_status === 'reading' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#FFF0F4] dark:bg-[#321B24] text-[9px] font-bold text-[#7B3F57] dark:text-[#FFB7C5]">
                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                              <span>{note.waiting_reason ? 'Waiting for a free AI slot' : `Reading page ${Math.min(note.pages_total || 1, (note.pages_done || 0) + 1)} of ${note.pages_total || 1}`}</span>
                            </span>
                          )}
                          {note.ocr_status === 'failed' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#FDE8E6] dark:bg-[#3A1E20] text-[9px] font-bold text-[#B3261E] dark:text-[#F87171]">
                              <span>Couldn't read</span>
                              <button
                                type="button"
                                onClick={() => handleRetryOcr(note.id)}
                                className="inline-flex items-center gap-0.5 underline hover:text-red-700 cursor-pointer"
                                title="Retry OCR"
                              >
                                <RotateCcw className="w-2 h-2" />
                                <span>Retry</span>
                              </button>
                            </span>
                          )}
                          {note.ocr_status === 'partial' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#FEF3C7] dark:bg-[#3A2E1A] text-[9px] font-bold text-[#D97706] dark:text-[#FCD34D]">
                              <span>Partly read</span>
                              <button
                                type="button"
                                onClick={() => handleRetryOcr(note.id)}
                                className="inline-flex items-center gap-0.5 underline cursor-pointer"
                                title="Retry OCR"
                              >
                                <RotateCcw className="w-2 h-2" />
                                <span>Retry</span>
                              </button>
                            </span>
                          )}
                          {note.ocr_status === 'read' && (
                            <span className="px-1.5 py-0.5 rounded-[4px] bg-[#EBF7EE] dark:bg-[#1B2F21] text-[9px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
                              Read {note.pages_total || note.pages_done || 1} pages
                            </span>
                          )}
                        </span>
                      )}
                      <span className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C]">
                        {formatDate(note.created_at)}
                      </span>
                    </div>

                    {/* Actions: Open and Delete */}
                    <div className="flex items-center gap-2">
                      {note.kind === 'file' ? (
                        <a
                          href={`/api/notes/${note.id}/file`}
                          target="_blank"
                          rel="noopener noreferrer"
                          id={`btn-open-note-${note.id}`}
                          data-testid="btn-open-note"
                          className="text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>Open</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          id={`btn-open-note-${note.id}`}
                          data-testid="btn-open-note"
                          onClick={() => setExpandedTextNoteId(isExpanded ? null : note.id)}
                          className="text-[11px] font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>{isExpanded ? 'Collapse' : 'Open'}</span>
                          {isExpanded ? <ChevronUp className="w-2.5 h-2.5" /> : <ChevronDown className="w-2.5 h-2.5" />}
                        </button>
                      )}

                      <button
                        type="button"
                        id={`btn-delete-note-${note.id}`}
                        data-testid="btn-delete-note"
                        onClick={() => setNoteToDelete(note)}
                        className="text-[11px] font-bold text-[#B3261E] dark:text-[#F87171] hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {/* Note Body or File Info */}
                  {note.kind === 'text' ? (
                    <p
                      className={`text-xs text-[#241B1D] dark:text-[#E8DDE0] whitespace-pre-wrap leading-relaxed ${
                        isExpanded ? '' : 'line-clamp-3'
                      }`}
                    >
                      {note.body}
                    </p>
                  ) : (
                    <div className="flex flex-col gap-1 pt-0.5">
                      <div className="flex items-center gap-2 text-xs text-[#241B1D] dark:text-white">
                        <span className="font-medium truncate">{note.file_original_name || 'Uploaded file'}</span>
                        <span className="text-[10px] text-[#8C7A7E] dark:text-[#A8989C] shrink-0">
                          {formatFileSize(note.file_size_bytes)}
                        </span>
                      </div>
                      {note.ocr_status === 'reading' && (
                        <p className="text-[11px] text-[#7B3F57] dark:text-[#FFB7C5]">
                          {note.waiting_reason ? 'Waiting for a free AI slot' : `Reading page ${Math.min(note.pages_total || 1, (note.pages_done || 0) + 1)} of ${note.pages_total || 1}`}
                        </p>
                      )}
                      {note.ocr_status === 'read' && (
                        <p className="text-[11px] text-[#16A34A] dark:text-[#4ADE80]">
                          Read {note.pages_total || note.pages_done || 1} pages
                        </p>
                      )}
                      {note.ocr_status === 'partial' && (
                        <p className="text-[11px] text-[#D97706] dark:text-[#FCD34D]">
                          Read {note.pages_done || 0} of {note.pages_total || 1} pages. The rest could not be read. Retry continues from page {(note.pages_done || 0) + 1}.
                        </p>
                      )}
                      {note.ocr_status === 'failed' && (
                        <p className="text-[11px] text-[#B3261E] dark:text-[#FCA5A5]">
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
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal (matching Smaran Delete Modal style) */}
      {noteToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-delete-note-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fadeIn"
        >
          <div className="w-full max-w-[400px] rounded-[14px] bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#3E2730] p-5 shadow-xl flex flex-col gap-3.5">
            <h3
              id="modal-delete-note-title"
              className="text-base font-bold text-[#241B1D] dark:text-white"
            >
              Delete note?
            </h3>
            <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] leading-relaxed">
              Are you sure you want to delete this {noteToDelete.kind === 'file' ? 'uploaded file' : 'quick note'} from "{nodeName}"?
              {noteToDelete.kind === 'file' && noteToDelete.file_original_name
                ? ` ("${noteToDelete.file_original_name}")`
                : ''}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E8DDE0] dark:border-[#3E2730]">
              <button
                type="button"
                id="btn-cancel-delete-note"
                data-testid="btn-cancel-delete-note"
                disabled={isDeleting}
                onClick={() => setNoteToDelete(null)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3 py-1.5 rounded-[8px] border border-[#7B3F57] dark:border-[#FFB7C5] bg-white dark:bg-[#241B1D] text-[#7B3F57] dark:text-[#FFB7C5] text-xs font-bold hover:bg-[#FFF0F4] dark:hover:bg-[#3D2930] transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-delete-note"
                data-testid="btn-confirm-delete-note"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center px-3.5 py-1.5 rounded-[8px] bg-[#B3261E] dark:bg-[#EF4444] text-white text-xs font-bold hover:bg-[#991B1B] transition-colors cursor-pointer disabled:opacity-50 gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
