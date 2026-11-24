// After a decision, the Coordinator usually wants the next request of the same type. This finds the newest request
// still waiting (other than the one just decided) and returns its page, or null when nothing else is waiting.
import { useEffect, useState } from 'react';
import { listStaffSlotChangeRequests } from '../api/slotChangeApi';
import { mandatoryRemovalApi } from '../api/mandatoryRemovalApi';
import { extraHoursApi } from '../api/extraHoursApi';
import { exitExamApi } from '../api/exitExamApi';
import { graduationPlanApi } from '../api/graduationPlanApi';

const FINDERS = {
  'slot-changes': async (signal) => (await listStaffSlotChangeRequests({ status: 'pending', pageSize: 25 }, { signal })).requests
    .map((request) => [request.id, `/slot-change-requests/${request.id}`]),
  'mandatory-removals': async (signal) => (await mandatoryRemovalApi.list({ status: 'pending' }, { signal })).requests
    .map((request) => [request.id, `/coordinator/mandatory-removal-requests/${request.id}`]),
  'extra-hours': async (signal) => (await extraHoursApi.list({ decision: 'pending' }, signal)).requests
    .map((request) => [request._id, `/extra-hours/${request._id}`]),
  'exit-exams': async () => (await exitExamApi.listAll({ status: 'pending' }))
    .map((request) => [request._id, `/coordinator/exit-exams/${request._id}`]),
  'graduation-plans': async (signal) => (await graduationPlanApi.listForReview({ status: 'submitted' }, { signal })).plans
    .map((plan) => [plan.id, `/coordinator/graduation-plans/${plan.id}`]),
};

// enabled: only look once the decision is saved. Returns { loading, path }.
export default function useNextPending(type, currentId, enabled) {
  const [result, setResult] = useState({ key: null, path: null });
  const key = `${type}:${currentId}`;

  useEffect(() => {
    if (!enabled || !FINDERS[type]) return undefined;
    const controller = new AbortController();
    FINDERS[type](controller.signal)
      .then((items) => {
        if (controller.signal.aborted) return;
        const next = items.find(([id]) => String(id) !== String(currentId));
        setResult({ key, path: next ? next[1] : null });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, path: null }); }); // the link is a shortcut; Back still works
    return () => controller.abort();
  }, [type, currentId, enabled, key]);

  return { loading: enabled && result.key !== key, path: result.key === key ? result.path : null };
}
