import { useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import Button from '../ui/Button';
import Badge from '../ui/Badge';
import AssignedSlot from './AssignedSlot';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { SLOT_CHANGE_STATUS, SLOT_CHANGE_STATUS_COLORS, SLOT_CHANGE_STATUS_LABELS } from '../../constants/slotChanges';
import { entityId } from '../../utils/schedule';
import { formatRequestDate } from '../../utils/slotChanges';

export default function SlotChangeHistory({ history, submitting, onWithdrawn }) {
  const [confirmId, setConfirmId] = useState('');
  const titleRef = useRef(null);
  const { requests, loading, error, refresh, withdraw, withdrawingId, withdrawError, clearWithdrawError } = history;

  async function confirmWithdrawal(id) {
    if (await withdraw(id)) {
      setConfirmId('');
      onWithdrawn();
      titleRef.current?.focus({ preventScroll: true });
    }
  }

  return (
    <section aria-labelledby="slot-history-title" className="min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 px-5 py-5 sm:px-6">
        <div>
          <h2 ref={titleRef} tabIndex={-1} id="slot-history-title" className="rounded text-lg font-semibold text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">My slot-change requests</h2>
          <p className="mt-1 text-sm text-gray-500">Track decisions and any approved replacement slot.</p>
        </div>
        <Button variant="secondary" icon={RefreshCw} onClick={refresh} loading={loading} loadingText="Loading…" disabled={Boolean(withdrawingId) || submitting}>Refresh</Button>
      </div>
      {error && <p role="alert" className="mx-5 my-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-6">{error}</p>}
      {withdrawError && <p role="alert" className="mx-5 my-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-6">{withdrawError}</p>}
      {loading && <p role="status" className="px-5 py-8 text-sm text-gray-500 sm:px-6">Loading your slot-change requests…</p>}
      {!loading && !error && !requests.length && (
        <div className="space-y-2 px-6 py-12 text-center">
          <p className="font-semibold text-gray-900">No slot-change requests yet</p>
          <p className="mx-auto max-w-prose text-sm leading-6 text-gray-500">Requests you send will appear here with your advisor or coordinator’s response.</p>
        </div>
      )}
      <ol className="divide-y divide-gray-200" aria-busy={loading}>
        {requests.map((request) => {
          const id = entityId(request);
          const response = request.response;
          const pending = request.status === SLOT_CHANGE_STATUS.PENDING;
          const reviewer = response?.reviewedBy;
          return (
            <li key={id} className="space-y-5 px-5 py-6 text-sm sm:px-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <h3 className="break-words text-base font-semibold text-gray-900">{request.course?.code || 'Course'}{request.course?.name ? ` · ${request.course.name}` : ''}</h3>
                  <p className="font-medium text-gray-700">{labelFor(COMPONENT_LABELS, request.componentType)}</p>
                  <p className="text-gray-500">Requested {formatRequestDate(request.createdAt)}{(request.term?.name || request.term?.academicYear) ? ` · ${request.term.name || `${request.term.academicYear} ${labelFor({}, request.term.season)}`}` : ''}</p>
                </div>
                <Badge color={SLOT_CHANGE_STATUS_COLORS[request.status]}>{labelFor(SLOT_CHANGE_STATUS_LABELS, request.status)}</Badge>
              </div>
              <div className="grid gap-5 lg:grid-cols-2 lg:gap-8">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="space-y-2">
                    <h4 className="font-medium text-gray-500">Original slot</h4>
                    <AssignedSlot slot={request.currentSlot} />
                  </div>
                  {request.status === SLOT_CHANGE_STATUS.APPROVED && (
                    <div className="space-y-2">
                      <h4 className="font-medium text-green-700">Approved replacement</h4>
                      <AssignedSlot slot={response?.approvedSlot} />
                    </div>
                  )}
                </div>
                {request.preferenceNote && <div className="space-y-2"><h4 className="font-medium text-gray-500">Your preference</h4><p className="whitespace-pre-wrap break-words leading-6 text-gray-700">{request.preferenceNote}</p></div>}
              </div>
              {(response?.note || reviewer || response?.reviewedAt) && (
                <div className="space-y-2 border-t border-gray-100 pt-4">
                  <h4 className="font-semibold text-gray-900">{reviewer?.role ? `${labelFor({}, reviewer.role)} response` : 'Reviewer response'}</h4>
                  {response.note && <p className="whitespace-pre-wrap break-words leading-6 text-gray-700">{response.note}</p>}
                  <p className="text-gray-500">{reviewer?.fullName || 'Reviewer'}{response.reviewedAt ? ` · ${formatRequestDate(response.reviewedAt)}` : ''}</p>
                </div>
              )}
              {request.withdrawnAt && <p className="text-gray-500">Withdrawn {formatRequestDate(request.withdrawnAt)}</p>}
              {pending && (confirmId === id ? (
                <div className="space-y-3 border-t border-gray-100 pt-4">
                  <p className="text-gray-900">Withdraw this {COMPONENT_LABELS[request.componentType]?.toLowerCase()} request? Your assigned slot will stay the same.</p>
                  <div className="flex flex-wrap gap-3">
                    <Button variant="secondary" autoFocus onClick={() => confirmWithdrawal(id)} loading={withdrawingId === id} loadingText="Withdrawing…" disabled={loading || submitting}>Confirm withdrawal</Button>
                    <Button variant="secondary" onClick={() => setConfirmId('')} disabled={Boolean(withdrawingId)}>Keep request</Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col justify-between gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center">
                  <p className="text-gray-500">Awaiting an advisor or coordinator decision.</p>
                  <Button variant="secondary" disabled={Boolean(withdrawingId) || loading || submitting} onClick={() => { clearWithdrawError(); setConfirmId(id); }}>Withdraw request<span className="sr-only"> for {request.course?.code} {COMPONENT_LABELS[request.componentType]}</span></Button>
                </div>
              ))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
