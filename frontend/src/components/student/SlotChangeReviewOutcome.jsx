import { SLOT_CHANGE_STATUS } from '../../constants/slotChanges';
import { labelFor } from '../../constants/student';
import { formatReviewDate } from '../../utils/slotChangeReview';

const OUTCOMES = {
  [SLOT_CHANGE_STATUS.PENDING]: { title: 'Awaiting review', description: 'An advisor or coordinator has not decided this request yet.', tone: 'bg-amber-50 text-amber-900' },
  [SLOT_CHANGE_STATUS.APPROVED]: { title: 'Slot change approved', description: 'The approved replacement is shown beside the original slot.', tone: 'bg-green-50 text-green-900' },
  [SLOT_CHANGE_STATUS.REJECTED]: { title: 'Slot change rejected', description: 'No replacement was approved for this request.', tone: 'bg-red-50 text-red-900' },
  [SLOT_CHANGE_STATUS.WITHDRAWN]: { title: 'Request withdrawn', description: 'The student withdrew this request from review.', tone: 'bg-gray-100 text-gray-800' },
};

export default function SlotChangeReviewOutcome({ request }) {
  const response = request.response;
  const outcome = OUTCOMES[request.status] || { title: 'Review outcome', description: 'No outcome recorded.', tone: 'bg-gray-100 text-gray-800' };
  return (
    <section aria-labelledby="review-outcome-title" className="overflow-hidden border border-rule bg-white">
      <div className={`space-y-2 border-t-2 border-indigo-600 px-5 py-5 sm:px-6 ${outcome.tone}`}>
        <h2 id="review-outcome-title" className="font-serif text-xl font-semibold">{outcome.title}</h2>
        <p className="text-sm leading-6">{outcome.description}</p>
      </div>
      <div className="space-y-3 px-5 py-5 text-sm sm:px-6">
        <h3 className="font-semibold text-gray-900">{response?.reviewedBy?.role ? `${labelFor({}, response.reviewedBy.role)} response` : 'Reviewer response'}</h3>
        <p className="whitespace-pre-wrap break-words leading-6 text-gray-700">{response?.note || 'No response note recorded.'}</p>
        {(response?.reviewedBy || response?.reviewedAt) && <div className="space-y-1 border-t border-gray-100 pt-3 text-gray-500">
          {response.reviewedBy && <p className="font-medium text-gray-700">{response.reviewedBy.fullName || 'Reviewer'}{response.reviewedBy.role ? ` · ${labelFor({}, response.reviewedBy.role)}` : ''}</p>}
          {response.reviewedAt && <p>Reviewed {formatReviewDate(response.reviewedAt)} UTC</p>}
        </div>}
        {request.withdrawnAt && <p className="text-gray-500">Withdrawn {formatReviewDate(request.withdrawnAt)} UTC</p>}
      </div>
    </section>
  );
}
