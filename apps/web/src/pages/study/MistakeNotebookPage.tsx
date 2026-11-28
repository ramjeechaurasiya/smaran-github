import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell.js';
import { api } from '../../lib/api.js';
import { useActiveExam } from '../../lib/examScopeStore.js';
import {
  BookOpen,
  CheckCircle2,
  Trash2,
  Play,
  Plus,
  RefreshCw,
  AlertCircle,
  X,
  FileQuestion,
} from 'lucide-react';

const PALETTE = ['#6DB8FF', '#A8E08A', '#FFC66B', '#B79CFF', '#FF9DC0', '#5FD6C8'];

interface MistakeItem {
  id: string;
  user_id: string;
  source: 'quiz' | 'flashcard' | 'manual';
  source_key: string;
  subject_id?: string | null;
  subject_name?: string | null;
  topic_id?: string | null;
  note_id?: string | null;
  question: string;
  options?: string[];
  correct_answer: string;
  user_answer?: string | null;
  explanation?: string | null;
  source_lines?: number[];
  status: 'open' | 'revising' | 'mastered';
  times_wrong: number;
  last_wrong_at: string;
  resolved_at?: string | null;
  created_at: string;
}

export interface MistakeNotebookProps {
  hideAppShell?: boolean;
  onOpenRecall?: (itemId?: string) => void;
}

export const MistakeNotebookPage: React.FC<MistakeNotebookProps> = ({
  hideAppShell = false,
  onOpenRecall,
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { examVersion } = useActiveExam();

  const [mistakes, setMistakes] = useState<MistakeItem[]>([]);
  const [counts, setCounts] = useState({ all: 0, open: 0, revising: 0, mastered: 0 });
  const [subjects, setSubjects] = useState<Array<{ id: string; name: string }>>([]);
  const [activeExam, setActiveExam] = useState<string>('JEE');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const currentStatus = searchParams.get('status') || 'all';
  const currentSubject = searchParams.get('subject_id') || '';

  // Manual Add Form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [formQuestion, setFormQuestion] = useState('');
  const [formCorrect, setFormCorrect] = useState('');
  const [formUserAnswer, setFormUserAnswer] = useState('');
  const [formExplanation, setFormExplanation] = useState('');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submittingForm, setSubmittingForm] = useState(false);

  // Delete modal state
  const [deletingItem, setDeletingItem] = useState<MistakeItem | null>(null);
  const [deletingInProgress, setDeletingInProgress] = useState(false);

  // Action status message
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const fetchMistakes = useCallback(async () => {
    setMistakes([]);
    setCounts({ all: 0, open: 0, revising: 0, mastered: 0 });
    setLoading(true);
    setError(null);
    try {
      // Force test error if requested
      const forceFail = searchParams.get('forceFail') === 'true';
      if (forceFail) {
        throw new Error('Forced network error for testing');
      }

      const res = await api.mistakes.list({
        status: currentStatus,
        subject_id: currentSubject,
      });

      setMistakes(res.mistakes || []);
      setCounts(res.counts || { all: 0, open: 0, revising: 0, mastered: 0 });

      // Also fetch subjects list and active exam target for filtering if not yet fetched
      try {
        const dashRes = await api.dashboard.getSummary();
        if (dashRes?.subjects) {
          setSubjects(dashRes.subjects.map((s: any) => ({ id: s.id, name: s.name })));
        }
        const examType = (dashRes as any)?.greeting?.examType || (dashRes as any)?.exam_target?.exam_type;
        if (examType) {
          const raw = String(examType).toUpperCase();
          if (raw.includes('NEET')) setActiveExam('NEET');
          else if (raw.includes('JEE')) setActiveExam('JEE');
          else setActiveExam(String(examType));
        }
      } catch {}
    } catch (err: any) {
      console.error('[MistakeNotebook] Fetch error:', err);
      setError(err.message || 'Failed to load mistakes');
    } finally {
      setLoading(false);
    }
  }, [currentStatus, currentSubject, searchParams]);

  useEffect(() => {
    fetchMistakes();
    const handleExamChange = () => {
      fetchMistakes();
    };
    window.addEventListener('smaran:exam-changed', handleExamChange);
    return () => window.removeEventListener('smaran:exam-changed', handleExamChange);
  }, [fetchMistakes, examVersion]);

  const setStatusFilter = (status: string) => {
    const next = new URLSearchParams(searchParams);
    if (status === 'all') {
      next.delete('status');
    } else {
      next.set('status', status);
    }
    setSearchParams(next);
  };

  const setSubjectFilter = (subjId: string) => {
    const next = new URLSearchParams(searchParams);
    if (!subjId) {
      next.delete('subject_id');
    } else {
      next.set('subject_id', subjId);
    }
    setSearchParams(next);
  };

  // Form Validation
  const validateForm = () => {
    const errors: Record<string, string> = {};
    if (!formQuestion.trim()) {
      errors.question = 'Question is required';
    }
    if (!formCorrect.trim()) {
      errors.correct = 'Correct answer is required';
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCreateMistake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmittingForm(true);
    try {
      await api.mistakes.create({
        question: formQuestion.trim(),
        correct_answer: formCorrect.trim(),
        user_answer: formUserAnswer.trim() || undefined,
        explanation: formExplanation.trim() || undefined,
        subject_id: formSubjectId || undefined,
      });

      setFormQuestion('');
      setFormCorrect('');
      setFormUserAnswer('');
      setFormExplanation('');
      setFormSubjectId('');
      setFormErrors({});
      setShowAddForm(false);
      setActionMessage('Mistake added and scheduled for Quick Recall!');
      setTimeout(() => setActionMessage(null), 3500);

      await fetchMistakes();
    } catch (err: any) {
      setFormErrors({ submit: err.message || 'Failed to save mistake' });
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleMarkMastered = async (m: MistakeItem) => {
    try {
      await api.mistakes.markMastered(m.id);
      setActionMessage('Marked as mastered!');
      setTimeout(() => setActionMessage(null), 3000);
      await fetchMistakes();
    } catch (err: any) {
      console.error('Failed to mark mastered:', err);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingItem) return;
    setDeletingInProgress(true);
    try {
      await api.mistakes.delete(deletingItem.id);
      setDeletingItem(null);
      setActionMessage('Mistake removed');
      setTimeout(() => setActionMessage(null), 3000);
      await fetchMistakes();
    } catch (err: any) {
      console.error('Failed to delete mistake:', err);
    } finally {
      setDeletingInProgress(false);
    }
  };

  const formatDate = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch {
      return isoStr;
    }
  };

  const pageContent = (
    <div
      id="mistake-notebook-page"
      data-testid="mistake-notebook-page"
      className="w-full max-w-5xl mx-auto px-3 sm:px-6 py-6 flex flex-col gap-6 overflow-x-hidden"
    >
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#241B1D] dark:text-white flex items-center gap-2">
              <BookOpen className="w-7 h-7 text-[#F43F5E] shrink-0" />
              <span>Mistake Notebook</span>
            </h1>
            <p className="text-sm text-[#6B5A5C] dark:text-[#C9B7B9] mt-1">
              Every wrong answer is a question waiting to be mastered.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              id="btn-add-mistake"
              data-testid="btn-add-mistake"
              onClick={() => setShowAddForm(!showAddForm)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-[#25181D] border border-[#E8DDE0] dark:border-[#4A353D] text-[#241B1D] dark:text-white font-semibold text-sm hover:bg-neutral-50 dark:hover:bg-[#321B24] transition-colors flex items-center gap-2 cursor-pointer shadow-xs shrink-0"
            >
              <Plus className="w-4 h-4 text-[#F43F5E]" />
              <span>{showAddForm ? 'Close Form' : 'Add mistake'}</span>
            </button>

            <button
              type="button"
              id="btn-quick-recall"
              data-testid="btn-quick-recall"
              onClick={() => onOpenRecall ? onOpenRecall() : navigate('/recall')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#6366F1] text-white font-bold text-sm hover:bg-[#4F46E5] transition-colors flex items-center gap-2 cursor-pointer shadow-xs shrink-0"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Quick Recall</span>
            </button>
          </div>
        </div>

        {/* Action feedback toast */}
        {actionMessage && (
          <div
            data-testid="action-message"
            className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm font-semibold flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{actionMessage}</span>
          </div>
        )}

        {/* Manual Add Form (Inline) */}
        {showAddForm && (
          <form
            id="form-add-mistake"
            data-testid="form-add-mistake"
            onSubmit={handleCreateMistake}
            className="p-5 rounded-2xl bg-white dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] shadow-sm flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#E8DDE0] dark:border-[#3E2730]">
              <h3 className="text-base font-bold text-[#241B1D] dark:text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#F43F5E]" />
                <span>Add a Mistake Manually</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-neutral-400 hover:text-neutral-600 p-1 min-h-[44px] flex items-center"
                aria-label="Close add mistake form"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {/* Question */}
              <div>
                <label
                  htmlFor="input-mistake-question"
                  className="block text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9] mb-1"
                >
                  Question / Concept <span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="input-mistake-question"
                  data-testid="input-mistake-question"
                  rows={2}
                  value={formQuestion}
                  onChange={(e) => setFormQuestion(e.target.value)}
                  placeholder="What was the question you got wrong?"
                  className={`w-full p-2.5 rounded-xl border ${
                    formErrors.question ? 'border-rose-500' : 'border-[#E8DDE0] dark:border-[#4A353D]'
                  } bg-[#FAF5F6] dark:bg-[#2E1F24] text-[#241B1D] dark:text-white text-sm focus:outline-hidden focus:ring-2 focus:ring-[#F43F5E]`}
                />
                {formErrors.question && (
                  <p
                    id="form-error-question"
                    data-testid="error-question"
                    className="text-xs text-rose-500 mt-1"
                  >
                    {formErrors.question}
                  </p>
                )}
              </div>

              {/* Correct Answer & Wrong Answer Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="input-mistake-correct"
                    className="block text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9] mb-1"
                  >
                    Correct Answer <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="input-mistake-correct"
                    data-testid="input-mistake-correct"
                    value={formCorrect}
                    onChange={(e) => setFormCorrect(e.target.value)}
                    placeholder="The right answer"
                    className={`w-full min-h-[44px] px-3 py-2 rounded-xl border ${
                      formErrors.correct ? 'border-rose-500' : 'border-[#E8DDE0] dark:border-[#4A353D]'
                    } bg-[#FAF5F6] dark:bg-[#2E1F24] text-[#241B1D] dark:text-white text-sm focus:outline-hidden focus:ring-2 focus:ring-[#F43F5E]`}
                  />
                  {formErrors.correct && (
                    <p data-testid="error-correct" className="text-xs text-rose-500 mt-1">
                      {formErrors.correct}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="input-mistake-user-answer"
                    className="block text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9] mb-1"
                  >
                    Your Answer (Optional)
                  </label>
                  <input
                    type="text"
                    id="input-mistake-user-answer"
                    data-testid="input-mistake-user-answer"
                    value={formUserAnswer}
                    onChange={(e) => setFormUserAnswer(e.target.value)}
                    placeholder="What you chose or answered"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E8DDE0] dark:border-[#4A353D] bg-[#FAF5F6] dark:bg-[#2E1F24] text-[#241B1D] dark:text-white text-sm focus:outline-hidden focus:ring-2 focus:ring-[#F43F5E]"
                  />
                </div>
              </div>

              {/* Explanation */}
              <div>
                <label
                  htmlFor="input-mistake-explanation"
                  className="block text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9] mb-1"
                >
                  Explanation (Optional)
                </label>
                <textarea
                  id="input-mistake-explanation"
                  data-testid="input-mistake-explanation"
                  rows={2}
                  value={formExplanation}
                  onChange={(e) => setFormExplanation(e.target.value)}
                  placeholder="Why is the correct answer right?"
                  className="w-full p-2.5 rounded-xl border border-[#E8DDE0] dark:border-[#4A353D] bg-[#FAF5F6] dark:bg-[#2E1F24] text-[#241B1D] dark:text-white text-sm focus:outline-hidden focus:ring-2 focus:ring-[#F43F5E]"
                />
              </div>

              {/* Subject selector */}
              {subjects.length > 0 && (
                <div>
                  <label
                    htmlFor="select-mistake-subject"
                    className="block text-xs font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9] mb-1"
                  >
                    Subject
                  </label>
                  <select
                    id="select-mistake-subject"
                    data-testid="select-mistake-subject"
                    value={formSubjectId}
                    onChange={(e) => setFormSubjectId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#E8DDE0] dark:border-[#4A353D] bg-[#FAF5F6] dark:bg-[#2E1F24] text-[#241B1D] dark:text-white text-sm"
                  >
                    <option value="">General (No specific subject)</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {formErrors.submit && (
              <p className="text-sm text-rose-600 dark:text-rose-400">{formErrors.submit}</p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-neutral-600 dark:text-neutral-300 font-semibold text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                id="btn-submit-mistake"
                data-testid="btn-submit-mistake"
                disabled={submittingForm}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#F43F5E] text-white font-bold text-sm hover:bg-[#E11D48] transition-colors disabled:opacity-50"
              >
                {submittingForm ? 'Saving...' : 'Save mistake'}
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar: Status Tabs + Subject Dropdown */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#E8DDE0] dark:border-[#3E2730] max-w-full">
          {/* Status Tabs */}
          <div
            role="tablist"
            className="flex items-center gap-1.5 p-1 rounded-xl bg-[#FAF5F6] dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] overflow-x-auto max-w-full"
          >
            {[
              { key: 'all', label: 'All', count: counts.all, testId: 'filter-status-all' },
              { key: 'open', label: 'Open', count: counts.open, testId: 'filter-status-open' },
              { key: 'revising', label: 'Revising', count: counts.revising, testId: 'filter-status-revising' },
              { key: 'mastered', label: 'Mastered', count: counts.mastered, testId: 'filter-status-mastered' },
            ].map((tab) => {
              const active = currentStatus === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  id={tab.testId}
                  data-testid={tab.testId}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    active
                      ? 'bg-white dark:bg-[#321B24] text-[#241B1D] dark:text-white shadow-xs'
                      : 'text-[#6B5A5C] dark:text-[#C9B7B9] hover:text-[#241B1D] dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    data-testid={`mistakes-count-${tab.key}`}
                    className={`px-1.5 py-0.5 rounded-full text-[11px] ${
                      active
                        ? 'bg-[#F43F5E] text-white'
                        : 'bg-[#E8DDE0] dark:bg-[#3E2730] text-[#6B5A5C] dark:text-[#C9B7B9]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Subject Filter Dropdown */}
          {subjects.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="filter-subject" className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] font-medium">
                Subject:
              </label>
              <select
                id="filter-subject"
                data-testid="filter-subject"
                value={currentSubject}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="min-h-[44px] px-3 py-1.5 rounded-xl border border-[#E8DDE0] dark:border-[#4A353D] bg-white dark:bg-[#201519] text-[#241B1D] dark:text-white text-xs font-medium cursor-pointer"
              >
                <option value="">All Subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Content Area: Loading / Error / Empty / List */}
        {loading ? (
          /* Loading Skeletons */
          <div
            id="mistakes-loading-skeleton"
            data-testid="mistakes-loading-skeleton"
            className="flex flex-col gap-4 animate-pulse"
          >
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="p-5 rounded-2xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex flex-col gap-3 min-h-[140px]"
              >
                <div className="h-4 w-1/4 bg-neutral-200 dark:bg-neutral-800 rounded-md" />
                <div className="h-5 w-3/4 bg-neutral-200 dark:bg-neutral-800 rounded-md" />
                <div className="h-4 w-1/2 bg-neutral-200 dark:bg-neutral-800 rounded-md" />
              </div>
            ))}
          </div>
        ) : error ? (
          /* Error State with Retry */
          <div
            id="mistakes-error-state"
            data-testid="mistakes-error-state"
            className="p-8 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-center flex flex-col items-center justify-center gap-3"
          >
            <AlertCircle className="w-10 h-10 text-rose-500" />
            <h3 className="text-base font-bold text-rose-800 dark:text-rose-200">Unable to load mistakes</h3>
            <p className="text-xs text-rose-700 dark:text-rose-300 max-w-sm">{error}</p>
            <button
              type="button"
              id="btn-retry"
              data-testid="btn-retry"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                next.delete('forceFail');
                setSearchParams(next);
                fetchMistakes();
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : mistakes.length === 0 ? (
          /* Empty State */
          <div
            id="mistakes-empty-state"
            data-testid="mistakes-empty-state"
            className="p-10 rounded-2xl bg-[#FAF5F6] dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] text-center flex flex-col items-center justify-center gap-4"
          >
            <div className="w-16 h-16 rounded-2xl bg-white dark:bg-[#2A1820] border border-[#E8DDE0] dark:border-[#4A353D] flex items-center justify-center shadow-xs">
              <FileQuestion className="w-8 h-8 text-[#F43F5E]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#241B1D] dark:text-white">
                {currentStatus === 'all'
                  ? `No ${activeExam} mistakes yet. Take a quiz.`
                  : `No ${currentStatus} ${activeExam} mistakes found.`}
              </h3>
              <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] mt-1 max-w-sm">
                As you take quizzes and study flashcards, mistakes are automatically collected here so you can master them.
              </p>
            </div>
            <button
              type="button"
              id="btn-empty-take-quiz"
              data-testid="btn-empty-take-quiz"
              onClick={() => navigate('/study')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#F43F5E] text-white font-bold text-sm hover:bg-[#E11D48] transition-colors cursor-pointer shadow-xs"
            >
              Go to Study & Quizzes
            </button>
          </div>
        ) : (
          /* List of Mistake Cards */
          <div className="flex flex-col gap-4" data-testid="mistakes-list">
            {mistakes.map((m, idx) => {
              const bandColor = PALETTE[idx % PALETTE.length];
              const sourceLabel =
                m.source === 'quiz'
                  ? 'Quiz'
                  : m.source === 'flashcard'
                  ? 'Flashcard'
                  : 'Manual';

              return (
                <div
                  key={m.id}
                  id={`mistake-card-${m.id}`}
                  data-testid="mistake-card"
                  data-card-id={m.id}
                  className="rounded-2xl bg-white dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#3E2730] shadow-xs overflow-hidden flex flex-col transition-all hover:shadow-md"
                >
                  {/* Top Header Band with Palette Cycling & Dark Ink Text #1A1A1A */}
                  <div
                    style={{ backgroundColor: bandColor }}
                    className="p-3 sm:px-4 text-[#1A1A1A] font-bold text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-white/80 text-[#1A1A1A] text-[11px] font-bold uppercase tracking-wide">
                        {sourceLabel}
                      </span>
                      {m.subject_name && (
                        <span className="font-semibold text-xs text-[#1A1A1A]">
                          · {m.subject_name}
                        </span>
                      )}
                      {m.source_lines && m.source_lines.length > 0 && (
                        <span className="text-[11px] font-mono text-[#1A1A1A]/80">
                          (L{m.source_lines.join(', ')})
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <span className="px-2 py-0.5 rounded-full bg-black/10 text-[#1A1A1A]">
                        Wrong {m.times_wrong}x
                      </span>
                      <span>Last: {formatDate(m.last_wrong_at)}</span>
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="p-4 sm:p-5 flex flex-col gap-3">
                    {/* Question */}
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#6B5A5C] dark:text-[#C9B7B9] block mb-0.5">
                        Question
                      </span>
                      <p className="text-base font-semibold text-[#241B1D] dark:text-white leading-snug">
                        {m.question}
                      </p>
                    </div>

                    {/* Answers Side-by-Side or Stacked */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {/* Correct Answer */}
                      <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-col">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Correct Answer
                        </span>
                        <p className="text-sm font-bold text-emerald-900 dark:text-emerald-100 mt-1">
                          {m.correct_answer}
                        </p>
                      </div>

                      {/* Your Answer */}
                      <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex flex-col">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-rose-800 dark:text-rose-300 flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                          Your Answer
                        </span>
                        <p className="text-sm font-semibold text-rose-900 dark:text-rose-100 mt-1">
                          {m.user_answer || '(None recorded)'}
                        </p>
                      </div>
                    </div>

                    {/* Explanation if present */}
                    {m.explanation && (
                      <div className="p-3 rounded-xl bg-[#FAF5F6] dark:bg-[#2E1F24] border border-[#E8DDE0] dark:border-[#4A353D] text-xs text-[#4A3B3E] dark:text-[#E8DDE0]">
                        <span className="font-bold text-[#241B1D] dark:text-white block mb-0.5">
                          Explanation:
                        </span>
                        {m.explanation}
                      </div>
                    )}

                    {/* Actions Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E8DDE0] dark:border-[#3E2730]">
                      <div className="flex items-center gap-2">
                        {/* Status Chip */}
                        <span
                          className={`px-2.5 py-1 rounded-md text-xs font-bold capitalize ${
                            m.status === 'mastered'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : m.status === 'revising'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {m.status}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Practice Now */}
                        <button
                          type="button"
                          id={`btn-practice-${m.id}`}
                          data-testid="btn-practice-now"
                          onClick={() => onOpenRecall ? onOpenRecall(m.id) : navigate(`/recall?item=${m.id}`)}
                          className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-[#6366F1] text-white text-xs font-bold hover:bg-[#4F46E5] transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                          <span>Practice now</span>
                        </button>

                        {/* Mark Mastered */}
                        {m.status !== 'mastered' && (
                          <button
                            type="button"
                            id={`btn-master-${m.id}`}
                            data-testid="btn-mark-mastered"
                            onClick={() => handleMarkMastered(m)}
                            className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-white dark:bg-[#25181D] border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Mark mastered</span>
                          </button>
                        )}

                        {/* Delete */}
                        <button
                          type="button"
                          id={`btn-delete-${m.id}`}
                          data-testid="btn-delete-mistake"
                          onClick={() => setDeletingItem(m)}
                          className="min-h-[44px] min-w-[44px] px-2.5 py-1.5 rounded-xl text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer flex items-center justify-center"
                          aria-label="Delete mistake"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deletingItem && (
          <div
            id="modal-confirm-delete"
            data-testid="modal-confirm-delete"
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="bg-white dark:bg-[#201519] border border-[#E8DDE0] dark:border-[#4A353D] rounded-2xl max-w-md w-full p-6 shadow-xl flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#241B1D] dark:text-white">
                    Delete this mistake?
                  </h3>
                  <p className="text-xs text-[#6B5A5C] dark:text-[#C9B7B9] mt-0.5">
                    This will remove it from your notebook and Quick Recall queue.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#FAF5F6] dark:bg-[#2E1F24] text-xs text-[#241B1D] dark:text-white font-medium line-clamp-3">
                "{deletingItem.question}"
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  id="btn-cancel-delete"
                  data-testid="btn-cancel-delete"
                  onClick={() => setDeletingItem(null)}
                  disabled={deletingInProgress}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-neutral-600 dark:text-neutral-300 font-semibold text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  id="btn-confirm-delete"
                  data-testid="btn-confirm-delete"
                  onClick={handleDeleteConfirm}
                  disabled={deletingInProgress}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 text-white font-bold text-sm hover:bg-rose-700 transition-colors disabled:opacity-50"
                >
                  {deletingInProgress ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  );

  return hideAppShell ? pageContent : <AppShell pageTitle="Mistake Notebook">{pageContent}</AppShell>;
};

export default MistakeNotebookPage;
