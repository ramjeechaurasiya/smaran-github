export interface LoopProgressInput {
  hasPlannedTopicToday: boolean;
  hasCompletedStudyToday: boolean;
  hasCompletedRevisionToday: boolean;
  hasCompletedQuizToday: boolean;
}

export type StepStatus = 'Done' | 'Next' | 'Later';

export interface LoopStepResult {
  key: 'plan' | 'study' | 'revise' | 'quiz';
  label: 'Plan' | 'Study' | 'Revise' | 'Quiz';
  stepNumber: '01' | '02' | '03' | '04';
  status: StepStatus;
  done: boolean;
}

/**
 * STRICT ORDER RULE for Today's Loop:
 * 1. Plan = Done when >= 1 topic in today's plan.
 * 2. Study = Done when >= 1 real study action today (finished focus session).
 * 3. Revise = Done when all revision items due today are completed (or if none due today, done once Study is Done per DEC-26).
 * 4. Quiz = Done when student completed a quiz today.
 *
 * Strict order:
 * A step can show Done ONLY if it is met AND every step before it is Done.
 * The first step that is not Done shows "Next" (highlighted #F2C7C7).
 * Every step after that shows "Later".
 */
export function computeTodaysLoopStatuses(progress: LoopProgressInput): {
  currentStep: 'plan' | 'study' | 'revise' | 'quiz' | 'all_done';
  steps: LoopStepResult[];
} {
  const rawConditions = [
    { key: 'plan' as const, label: 'Plan' as const, stepNumber: '01' as const, met: !!progress.hasPlannedTopicToday },
    { key: 'study' as const, label: 'Study' as const, stepNumber: '02' as const, met: !!progress.hasCompletedStudyToday },
    { key: 'revise' as const, label: 'Revise' as const, stepNumber: '03' as const, met: !!progress.hasCompletedRevisionToday },
    { key: 'quiz' as const, label: 'Quiz' as const, stepNumber: '04' as const, met: !!progress.hasCompletedQuizToday },
  ];

  let allPreviousDone = true;
  let nextAssigned = false;
  let currentStepKey: 'plan' | 'study' | 'revise' | 'quiz' | 'all_done' = 'all_done';

  const steps: LoopStepResult[] = rawConditions.map((step) => {
    let status: StepStatus;

    if (allPreviousDone && step.met) {
      status = 'Done';
    } else {
      allPreviousDone = false;
      if (!nextAssigned) {
        status = 'Next';
        nextAssigned = true;
        currentStepKey = step.key;
      } else {
        status = 'Later';
      }
    }

    return {
      key: step.key,
      label: step.label,
      stepNumber: step.stepNumber,
      status,
      done: status === 'Done',
    };
  });

  return {
    currentStep: currentStepKey,
    steps,
  };
}
