import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PanelDrawer } from './PanelDrawer.js';
import { Calendar, Check, GripVertical, CalendarCheck } from 'lucide-react';
import { api } from '../../lib/api.js';

export interface PlannedTopic {
  id: string;
  name: string;
  subject: string;
  completed: boolean;
}

interface TodaysPlanPanelProps {
  isOpen: boolean;
  onClose: () => void;
  plannedTopics?: PlannedTopic[];
  onToggleTopic?: (id: string) => void;
}

export const TodaysPlanPanel: React.FC<TodaysPlanPanelProps> = ({
  isOpen,
  onClose,
  plannedTopics = [],
  onToggleTopic,
}) => {
  const navigate = useNavigate();
  // Local state for toggling checkboxes
  const [topics, setTopics] = useState<PlannedTopic[]>(plannedTopics);

  // Sync with prop when it changes
  useEffect(() => {
    if (plannedTopics && plannedTopics.length > 0) {
      setTopics(plannedTopics);
    }
  }, [plannedTopics]);

  // Fetch live from API whenever opened if no topics or to ensure freshness
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    api.planner
      .getToday()
      .then((res) => {
        if (!isMounted) return;
        if (res.items) {
          setTopics(
            res.items.map((i) => ({
              id: i.id,
              name: i.chapter_name,
              subject: i.subject_name,
              completed: i.completed,
            }))
          );
        }
      })
      .catch((err) => {
        console.warn('Could not refresh planner topics in TodaysPlanPanel:', err);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  const handleToggle = async (id: string) => {
    const target = topics.find((t) => t.id === id);
    const newStatus = target ? !target.completed : true;

    // Optimistic local update
    setTopics((prev) =>
      prev.map((t) => (t.id === id ? { ...t, completed: newStatus } : t))
    );

    if (onToggleTopic) {
      onToggleTopic(id);
    }

    try {
      await api.planner.updateItem(id, { completed: newStatus });
    } catch (err) {
      console.error('Failed to toggle planned item status:', err);
    }
  };

  const handleOpenPlanner = () => {
    onClose();
    navigate('/study?tab=planner');
  };

  // Formatted date (e.g. "Tuesday, 28 September")
  const todayFormatted = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <PanelDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Today's plan"
      subtitle="A short plan for today's study loop."
      panelId="todays-plan-panel"
      triggerId="topbar-todays-plan-btn"
    >
      {/* 1. Date Header Card (#88:12286) */}
      <div
        id="todays-plan-date-card"
        className="p-4 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex items-center justify-between shadow-xs"
      >
        <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
          {todayFormatted}
        </span>
        <Calendar className="w-4 h-4 text-[#7B3F57] dark:text-[#FFB7C5]" />
      </div>

      {/* 2. Planned Topics Section (#88:12285 default / #88:12449 empty) */}
      <div className="flex flex-col gap-3">
        <h3 className="font-bold text-xs text-[var(--primitive-ink)] dark:text-white">
          Planned topics
        </h3>

        {topics && topics.length > 0 ? (
          <div id="planned-topics-list" className="flex flex-col gap-2.5">
            {topics.map((t) => (
              <div
                key={t.id}
                id={`planned-topic-${t.id}`}
                data-testid={`planned-topic-${t.id}`}
                className="p-3.5 rounded-2xl bg-white dark:bg-[#241B1D] border border-[#E8DDE0] dark:border-[#4A383C] flex items-center justify-between gap-3 shadow-xs transition-colors hover:border-[#7B3F57]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleToggle(t.id)}
                    aria-label={t.completed ? `Mark ${t.name} as incomplete` : `Mark ${t.name} as complete`}
                    className={`w-5 h-5 rounded-md flex items-center justify-center border transition-all ${
                      t.completed
                        ? 'bg-[#7B3F57] border-[#7B3F57] text-white dark:bg-[#FFB7C5] dark:border-[#FFB7C5] dark:text-[#241B1D]'
                        : 'border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#1E1719]'
                    }`}
                  >
                    {t.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </button>
                  <div className="flex flex-col min-w-0">
                    <span
                      className={`font-bold text-xs sm:text-sm text-[var(--primitive-ink)] dark:text-white truncate ${
                        t.completed ? 'line-through opacity-60' : ''
                      }`}
                    >
                      {t.name}
                    </span>
                    <span className="text-[11px] text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] truncate">
                      {t.subject}
                    </span>
                  </div>
                </div>
                <div className="text-[#C9B7B9] cursor-grab shrink-0">
                  <GripVertical className="w-4 h-4" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Empty State matching Figma #88:12449 */
          <div
            id="todays-plan-empty-state"
            data-testid="todays-plan-empty-state"
            className="p-6 rounded-2xl bg-[#FAF6F7] dark:bg-[#261C1F] border border-[#E8DDE0] dark:border-[#4A383C] flex flex-col items-center text-center gap-3"
          >
            <div className="w-10 h-10 rounded-xl bg-[#FFF0F4] dark:bg-[#3D2930] flex items-center justify-center text-[#7B3F57] dark:text-[#FFB7C5]">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <h4 className="font-bold text-sm sm:text-base text-[var(--primitive-ink)] dark:text-white">
              Give today a gentle starting point
            </h4>
            <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed max-w-xs">
              Choose a few chapters in the planner. They will appear here as part of your study loop — not as a separate to-do list.
            </p>
          </div>
        )}
      </div>

      {/* 3. Open full planner (Active navigation to Daily Planner) */}
      <button
        id="btn-open-full-planner"
        data-testid="btn-open-full-planner"
        type="button"
        onClick={handleOpenPlanner}
        title="Open Daily Planner"
        className="self-start min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-xs font-bold text-[#7B3F57] dark:text-[#FFB7C5] hover:underline gap-1 cursor-pointer transition-colors"
      >
        <span>Open full planner</span>
        <span>→</span>
      </button>

      {/* 4. Daily Loop Note Card (#88:12285 footer) */}
      <div
        id="todays-plan-note-card"
        className="p-4 rounded-2xl bg-[#FDF1F3] dark:bg-[#2D2124] border border-[#F4DFE4] dark:border-[#4A383C] flex flex-col gap-1.5"
      >
        <span className="font-bold text-xs text-[#7B3F57] dark:text-[#FFB7C5]">
          Plan → Study → Revise → Quiz
        </span>
        <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] leading-relaxed">
          Today's plan only chooses the starting points. Smaran keeps revision visible as the next priority.
        </p>
      </div>
    </PanelDrawer>
  );
};
