// Workflow status (Req 6, 50) as a coloured badge. Colours are keyed on the stored value, and the text comes
// from WORKFLOW_STATUS_LABELS, so "Ready for Student Review" keeps its wording and its colour.
import { WORKFLOW_STATUS_LABELS, labelFor } from '../../constants/student';

const STYLES = {
  // Normal students
  schedule_assigned: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  swap_request_open: 'bg-blue-100 text-blue-800 border-blue-200',
  swap_completed: 'bg-green-100 text-green-800 border-green-200',
  swap_withdrawn: 'bg-gray-100 text-gray-800 border-gray-200',
  swap_expired: 'bg-red-100 text-red-800 border-red-200',
  // Advising students
  not_started: 'bg-gray-100 text-gray-600 border-gray-200',
  draft: 'bg-gray-100 text-gray-600 border-gray-200',
  ready_for_student_review: 'bg-indigo-600 text-white border-indigo-700',
  change_request_pending: 'bg-indigo-600 text-white border-indigo-700',
  pending_approval: 'bg-indigo-600 text-white border-indigo-700',
  ready_to_process: 'bg-indigo-600 text-white border-indigo-700',
  awaiting_payment_choice: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  deferred_to_next_installment: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  processed: 'bg-green-100 text-green-800 border-green-200',
  reopened: 'bg-purple-100 text-purple-800 border-purple-200',
};

const StatusBadge = ({ status }) => (
  <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${STYLES[status] || 'bg-gray-100 text-gray-800 border-gray-200'}`}>
    {status ? labelFor(WORKFLOW_STATUS_LABELS, status) : 'No schedule yet'}
  </span>
);

export default StatusBadge;
