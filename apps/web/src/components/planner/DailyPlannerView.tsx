import React from 'react';
import { TodayView } from './TodayView.js';

export interface DailyPlannerViewProps {
  onSelectTab?: (tab: 'subjects' | 'planner' | 'today' | 'revise') => void;
  onOpenTimer?: (chapterId?: string) => void;
}

/**
 * DailyPlannerView wraps TodayView to provide backward compatibility while
 * presenting the single-screen Today experience per docs/phase4/planner-spec.md.
 */
export const DailyPlannerView: React.FC<DailyPlannerViewProps> = ({ onSelectTab, onOpenTimer }) => {
  return <TodayView onSelectTab={onSelectTab} onOpenTimer={onOpenTimer} />;
};
