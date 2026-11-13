// Status badges for graduation plans (Reqs 103-107) and exit-exam requests (Reqs 108, 109, 115).
import Badge from '../ui/Badge';
import {
  DECISION_COLORS, DECISION_LABELS, PLAN_STATUS_COLORS, PLAN_STATUS_LABELS,
} from '../../constants/graduationPlans';

export function PlanStatusBadge({ status }) {
  return <Badge color={PLAN_STATUS_COLORS[status] ?? 'gray'}>{PLAN_STATUS_LABELS[status] ?? status}</Badge>;
}

export function DecisionBadge({ status }) {
  return <Badge color={DECISION_COLORS[status] ?? 'gray'}>{DECISION_LABELS[status] ?? status}</Badge>;
}
