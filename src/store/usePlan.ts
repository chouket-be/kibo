import { useEffect, useMemo, useState } from 'react';
import { buildPlan, StudyPlan } from '../utils/planner';
import { useCourseCatalog } from './courseStore';
import { useStudyStore } from './useStudyStore';

/** The study plan, computed again when the results or catalog change and every five minutes. */
export function usePlan(): StudyPlan {
  const { courses, termConfig } = useCourseCatalog();
  const { state, syncStatus, freezeDay } = useStudyStore();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5 * 60_000);
    return () => window.clearInterval(id);
  }, []);

  const { readSections, quizResults, exercisesDone, exerciseGrades, sm2Cards, dayFeedbacks, activity, dayPlans, dayModes, pins } = state;
  const plan = useMemo(
    () =>
      buildPlan(
        courses,
        { readSections, quizResults, exercisesDone, exerciseGrades, sm2Cards, dayFeedbacks, activity, dayPlans, dayModes, pins },
        Math.max(now, Date.now()),
        termConfig
      ),
    [courses, termConfig, readSections, quizResults, exercisesDone, exerciseGrades, sm2Cards, dayFeedbacks, activity, dayPlans, dayModes, pins, now]
  );

  // Wait for the first synchronisation: the plan must use the newest results.
  const ready = syncStatus === 'synced' || syncStatus === 'local';
  useEffect(() => {
    if (ready && plan.toFreeze) freezeDay(plan.toFreeze.date, plan.toFreeze.plan);
  }, [ready, plan, freezeDay]);

  return plan;
}
