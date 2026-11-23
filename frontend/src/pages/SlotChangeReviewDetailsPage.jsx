import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import BackLink from '../components/ui/BackLink';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import AssignedSlot from '../components/student/AssignedSlot';
import StudentIdentityBanner from '../components/student/StudentIdentityBanner';
import SlotChangeReviewOutcome from '../components/student/SlotChangeReviewOutcome';
import SlotChangeDecisionPanel from '../components/student/SlotChangeDecisionPanel';
import { getStaffSlotChangeRequest } from '../api/slotChangeApi';
import { userApi } from '../api/userApi';
import { COMPONENT_LABELS, STUDENT_TYPES, labelFor } from '../constants/student';
import { SLOT_CHANGE_STATUS, SLOT_CHANGE_STATUS_COLORS, SLOT_CHANGE_STATUS_LABELS } from '../constants/slotChanges';
import { formatReviewDate, reviewBackLink } from '../utils/slotChangeReview';
import errorMessage from '../utils/errorMessage';
import useAuth from '../context/useAuth';
import { canWorkInAdvising } from '../utils/advising';

const linkClass = 'rounded font-semibold text-indigo-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500';
const emptyResult = (id = null) => ({ id, request: null, student: null, studentLoading: false, studentError: '', error: '', unavailable: false });

export default function SlotChangeReviewDetailsPage() {
  const { user } = useAuth();
  const { id } = useParams();
  const location = useLocation();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(emptyResult);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setResult(emptyResult(id));
      let request;
      try {
        // Request authorization must succeed before requesting additional student information.
        request = await getStaffSlotChangeRequest(id, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setResult({ ...emptyResult(id), request, studentLoading: true });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ ...emptyResult(id), error: errorMessage(error, 'Could not load this request. Try again.'), unavailable: [400, 403, 404].includes(error.response?.status) });
        return;
      }
      try {
        const response = await userApi.fetchStudentById(request.student.id, { signal: controller.signal });
        if (!controller.signal.aborted) setResult((current) => ({ ...current, student: response.data, studentLoading: false }));
      } catch {
        // Identity enrichment is optional: keep the authorized request and its student identity usable.
        if (!controller.signal.aborted) setResult((current) => ({ ...current, studentLoading: false, studentError: 'Additional student information could not be loaded. Request details remain available.' }));
      }
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [id, revision]);

  const request = result.id === id ? result.request : null;
  const error = result.id === id ? result.error : '';
  const backTo = reviewBackLink(location.state?.listSearch);
  const response = request?.response;
  const history = [...(request?.history || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
  const approved = request?.status === SLOT_CHANGE_STATUS.APPROVED;
  const student = request ? { studentType: STUDENT_TYPES.ADVISING, ...result.student, ...request.student } : null;
  const termLabel = request?.term?.name || `${request?.term?.academicYear || ''} ${request?.term?.season || ''}`.trim() || 'Not recorded';

  return (
    <div className="min-w-0 space-y-6">
      <nav aria-label="Request navigation" className="flex flex-wrap items-center justify-between gap-4">
        <BackLink to={backTo}>Back to requests</BackLink>
        <Button variant="secondary" onClick={() => setRevision((value) => value + 1)} loading={!request && !error}>Refresh</Button>
      </nav>
      {error ? (
        <div role="alert" className="space-y-3 rounded-xl border border-gray-200 bg-white p-6">
          <h1 className="text-xl font-semibold text-gray-900">{result.unavailable ? 'Request unavailable' : 'Could not load request'}</h1>
          <p className="text-gray-600">{result.unavailable ? 'This request was removed or is outside your current access.' : error}</p>
          {!result.unavailable && <Button variant="secondary" onClick={() => setRevision((value) => value + 1)}>Try again</Button>}
        </div>
      ) : !request ? <p role="status" className="py-8 text-gray-600">Loading request details...</p> : <>
        <StudentIdentityBanner student={student} headingAs="h2" />
        {result.studentLoading && <p role="status" className="text-sm text-gray-500">Loading additional student information...</p>}
        {result.studentError && <p role="status" className="text-sm text-gray-600">{result.studentError} Use Refresh to try again.</p>}

        <div className="min-w-0 space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
        <section aria-labelledby="request-title" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 id="request-title" className="break-words text-2xl font-bold text-gray-950">{request.course.code} - {labelFor(COMPONENT_LABELS, request.componentType)} change request</h1>
              <p className="mt-1 text-gray-600">{request.course.name || 'Course name unavailable'}</p>
            </div>
            <Badge color={SLOT_CHANGE_STATUS_COLORS[request.status]}>{labelFor(SLOT_CHANGE_STATUS_LABELS, request.status)}</Badge>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
            {[['Submitted (UTC)', formatReviewDate(request.createdAt)], ['Term', termLabel], ['Current advisor', request.advisor?.fullName || 'Unassigned']].map(([label, value]) => (
              <div key={label}><dt className="text-gray-500">{label}</dt><dd className="mt-1 font-medium text-gray-900">{value}</dd></div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-5 text-sm">
            <Link className={linkClass} to={`/students/${request.student.id}`}>Student overview</Link>
            <Link className={linkClass} to={`/students/${request.student.id}/schedule`}>Student schedule</Link>
          </div>
        </section>

        <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            <section aria-labelledby="slot-comparison-title" className="overflow-hidden rounded-xl border border-gray-200 bg-white">
              <div className="border-b border-gray-200 px-5 py-4 sm:px-6">
                <h2 id="slot-comparison-title" className="text-lg font-semibold text-gray-900">{approved ? 'Approved slot change' : 'Requested slot'}</h2>
                <p className="mt-1 text-sm leading-6 text-gray-500">{approved ? 'Compare the original assignment with the approved replacement.' : 'The assigned component identified when the student submitted this request.'}</p>
              </div>
              <dl className={`grid gap-4 px-5 py-5 text-base sm:px-6 ${approved ? 'sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]' : ''}`}>
                <div className="min-w-0 space-y-2"><dt className="text-sm font-semibold text-gray-500">Original slot</dt><dd><AssignedSlot slot={request.currentSlot} /></dd></div>
                {approved && <>
                  <div aria-hidden="true" className="self-center"><ArrowRight className="h-5 w-5 rotate-90 text-gray-400 sm:rotate-0" /></div>
                  <div className="min-w-0 space-y-2"><dt className="text-sm font-semibold text-green-700">Approved replacement</dt><dd><AssignedSlot slot={response?.approvedSlot} /></dd></div>
                </>}
              </dl>
            </section>
            <section aria-labelledby="student-preference-title" className="space-y-2 rounded-xl bg-gray-100 px-5 py-5 sm:px-6">
              <h2 id="student-preference-title" className="text-lg font-semibold text-gray-900">Student preference</h2>
              <p className="whitespace-pre-wrap break-words leading-6 text-gray-700">{request.preferenceNote || 'No preference note provided.'}</p>
            </section>
          </div>
          <SlotChangeReviewOutcome request={request} />
        </div>

        {/* Approving and rejecting need the advising system; a removed Advisor only sees the request. */}
        {request.status === SLOT_CHANGE_STATUS.PENDING && canWorkInAdvising(user) && (
          <SlotChangeDecisionPanel key={request.id} request={request} onDecided={() => setRevision((value) => value + 1)} />
        )}

        <section aria-labelledby="staff-request-history" className="border-t border-gray-200 pt-5">
          <h2 id="staff-request-history" className="text-lg font-semibold text-gray-700">Status history</h2>
          {history.length ? <ol className="mt-3 divide-y divide-gray-200">{history.map((event, index) => (
            <li key={index} className="grid gap-x-6 gap-y-2 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <p className="font-medium text-gray-700">{event.from ? `${labelFor(SLOT_CHANGE_STATUS_LABELS, event.from)} to ` : ''}{labelFor(SLOT_CHANGE_STATUS_LABELS, event.to)}</p>
              <p className="text-gray-600">{event.by?.fullName || 'System'}{event.by?.role ? ` (${labelFor({}, event.by.role)})` : ''}</p>
              <p className="tabular-nums text-gray-500">{formatReviewDate(event.at)} UTC</p>
              {event.note && event.note.trim() !== response?.note?.trim() && <p className="whitespace-pre-wrap break-words leading-6 text-gray-600 sm:col-span-3">{event.note}</p>}
            </li>
          ))}</ol> : <p className="mt-3 text-sm text-gray-500">No status history recorded.</p>}
        </section>
        </div>
      </>}
    </div>
  );
}
