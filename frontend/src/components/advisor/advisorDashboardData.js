// Data for the Advisor dashboard: the assigned students (Req 50, 52, 121) and the request counts the Advisor
// acts on or tracks (slot changes, extra hours, graduation plans). Existing list endpoints only.
import { useEffect, useState } from 'react';
import { listStaffSlotChangeRequests } from '../../api/slotChangeApi';
import { extraHoursApi } from '../../api/extraHoursApi';
import { graduationPlanApi } from '../../api/graduationPlanApi';
import { userApi } from '../../api/userApi';
import { SLOT_CHANGE_STATUS } from '../../constants/slotChanges';
import { EXTRA_HOURS_SETTLEMENT_STATUS } from '../../constants/student';
import { DECISION_STATUS, GRADUATION_PLAN_STATUS } from '../../constants/workflow';
import errorMessage from '../../utils/errorMessage';

const total = (data) => data?.total ?? 0;

// `yours`: the Advisor acts on it (when in the advising system); the others wait on someone else.
// busy/idle: the status text when the count is above zero / zero. `viewOnly` replaces `busy` for non-members.
export const COUNTERS = [
  {
    key: 'slot-changes', label: 'Slot changes', to: `/slot-change-requests?status=${SLOT_CHANGE_STATUS.PENDING}`, yours: true,
    busy: 'Needs your decision', viewOnly: 'Pending, view only', idle: 'Nothing waiting',
    load: () => listStaffSlotChangeRequests({ status: SLOT_CHANGE_STATUS.PENDING, pageSize: 1 }).then(total),
  },
  {
    key: 'extra-hours', label: 'Extra hours pending', to: `/extra-hours?decision=${DECISION_STATUS.PENDING}`,
    busy: 'With the Coordinator', idle: 'None pending',
    load: () => extraHoursApi.list({ decision: DECISION_STATUS.PENDING, pageSize: 1 }).then(total),
  },
  {
    key: 'extra-hours-payment', label: 'Extra hours to pay', to: `/extra-hours?decision=${DECISION_STATUS.APPROVED}`,
    busy: 'Student has not paid', idle: 'Nothing outstanding',
    load: () => Promise.all([EXTRA_HOURS_SETTLEMENT_STATUS.AWAITING_PAYMENT_CHOICE, EXTRA_HOURS_SETTLEMENT_STATUS.FAILED]
      .map((settlementStatus) => extraHoursApi.list({ decision: DECISION_STATUS.APPROVED, settlementStatus, pageSize: 1 }).then(total)))
      .then((totals) => totals.reduce((sum, n) => sum + n, 0)),
  },
  {
    key: 'plan-drafts', label: 'Graduation-plan drafts', to: '/advisor/graduation-plans', yours: true, plans: GRADUATION_PLAN_STATUS.DRAFT,
    busy: 'Finish and submit', viewOnly: 'Drafts, view only', idle: 'No drafts',
  },
  {
    key: 'plans-submitted', label: 'Graduation plans submitted', to: '/advisor/graduation-plans', plans: GRADUATION_PLAN_STATUS.SUBMITTED,
    busy: 'With the Coordinator', idle: 'None waiting',
  },
];

/** One small request per count; a count that fails stays null and shows "—". */
export function useAdvisorCounts(refresh) {
  const [state, setState] = useState({ counts: {}, loading: true });
  useEffect(() => {
    let active = true;
    // Req 106: the plans list is not paged, so one call gives both plan counts.
    const plans = graduationPlanApi.list().then((list) => (Array.isArray(list) ? list : list?.plans || []));
    Promise.allSettled(COUNTERS.map((c) => (c.plans ? plans.then((list) => list.filter((p) => p.status === c.plans).length) : c.load())))
      .then((results) => {
        if (!active) return;
        setState({
          counts: Object.fromEntries(COUNTERS.map((c, i) => [c.key, results[i].status === 'fulfilled' ? results[i].value : null])),
          loading: false,
        });
      });
    return () => { active = false; };
  }, [refresh]);
  return state;
}

/** Req 52: the directory's advisor filter with the Advisor's own id = "My assigned students". */
export function useAssignedStudents(advisorId, refresh) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    userApi.fetchStudents({ advisor: advisorId }, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setResult({ students: data || [] });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ error: errorMessage(error, 'Could not load your assigned students.') });
      });
    return () => controller.abort();
  }, [advisorId, attempt, refresh]);

  const retry = () => { setResult(null); setAttempt((n) => n + 1); };
  return { students: result?.students ?? [], loading: !result, error: result?.error ?? null, retry };
}
