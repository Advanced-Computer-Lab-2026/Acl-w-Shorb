// How many requests wait for the Coordinator's decision, per request type.
// Used by the coordinator Dashboard and by the tabs of the Requests page.
import { useEffect, useState } from 'react';
import { listStaffSlotChangeRequests } from '../api/slotChangeApi';
import { mandatoryRemovalApi } from '../api/mandatoryRemovalApi';
import { extraHoursApi } from '../api/extraHoursApi';
import { exitExamApi } from '../api/exitExamApi';
import { graduationPlanApi } from '../api/graduationPlanApi';
import { COORDINATOR_REQUEST_TYPES } from '../constants/coordinatorRequests';

// One small request per type; each returns the number still waiting for a decision.
const COUNTERS = {
  'slot-changes': () => listStaffSlotChangeRequests({ status: 'pending', pageSize: 1 }).then((d) => d.total ?? 0),
  'mandatory-removals': () => mandatoryRemovalApi.list({ status: 'pending', pageSize: 1 }).then((d) => d.total ?? 0),
  'extra-hours': () => extraHoursApi.list({ decision: 'pending', pageSize: 1 }).then((d) => d.total ?? 0),
  'exit-exams': () => exitExamApi.listAll({ status: 'pending' }).then((d) => (Array.isArray(d) ? d.length : d.total ?? 0)),
  'graduation-plans': () => graduationPlanApi.listForReview({ status: 'submitted', pageSize: 1 }).then((d) => d.total ?? 0),
};

/** Returns { counts: { [type]: number | null }, loading }. A type whose count failed to load stays null. */
export default function useCoordinatorRequestCounts(refreshKey = 0) {
  const [state, setState] = useState({ counts: {}, loading: true });

  useEffect(() => {
    let active = true;
    Promise.allSettled(COORDINATOR_REQUEST_TYPES.map((type) => COUNTERS[type.key]()))
      .then((results) => {
        if (!active) return;
        const counts = Object.fromEntries(COORDINATOR_REQUEST_TYPES.map((type, i) => [
          type.key, results[i].status === 'fulfilled' ? results[i].value : null,
        ]));
        setState({ counts, loading: false });
      });
    return () => { active = false; };
  }, [refreshKey]);

  return state;
}
