import { useEffect, useRef, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import Button from '../ui/Button';
import Dialog from '../ui/Dialog';
import Badge from '../ui/Badge';
import AssignedSlot from './AssignedSlot';
import { COMPONENT_LABELS, labelFor } from '../../constants/student';
import { SLOT_CHANGE_STATUS, SLOT_CHANGE_STATUS_COLORS, SLOT_CHANGE_STATUS_LABELS } from '../../constants/slotChanges';
import { entityId } from '../../utils/schedule';
import { formatRequestDate } from '../../utils/slotChanges';

export default function SlotChangeHistory({ history, submitting, onWithdrawn, tab, onTabChange, feedback }) {
  const [confirmId, setConfirmId] = useState('');
  const titleRef = useRef(null);
  const confirmationRequest = history.requests.find((request) => entityId(request) === confirmId);
  const canWithdraw = confirmationRequest?.status === SLOT_CHANGE_STATUS.PENDING;
  const closeConfirmation = () => { if (!history.withdrawingId) { setConfirmId(''); history.clearWithdrawError(); } };
  const rowRefs = useRef(new Map());
  const { requests, loading, error, refresh, withdraw, withdrawingId, withdrawError, clearWithdrawError } = history;
  const pendingRequests = requests.filter((request) => request.status === SLOT_CHANGE_STATUS.PENDING);
  const pastRequests = requests.filter((request) => request.status !== SLOT_CHANGE_STATUS.PENDING);
  const visibleRequests = tab === 'pending' ? pendingRequests : pastRequests;

  useEffect(() => {
    if (!feedback) return;
    const row = rowRefs.current.get(feedback.id);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [feedback]);

  async function confirmWithdrawal(id) {
    if (await withdraw(id)) {
      setConfirmId('');
      onWithdrawn(id);
      titleRef.current?.focus({ preventScroll: true });
    }
  }

  return (
    <section aria-labelledby="slot-history-title" className="min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 px-5 py-4 sm:px-6">
        <div>
          <h2 ref={titleRef} tabIndex={-1} id="slot-history-title" className="rounded text-lg font-semibold text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">My slot-change requests</h2>
          <p className="mt-1 text-sm text-gray-500">Track decisions and any approved replacement slot.</p>
        </div>
        <Button variant="secondary" icon={RefreshCw} onClick={refresh} loading={loading} loadingText="Loading…" disabled={Boolean(withdrawingId) || submitting}>Refresh</Button>
      </div>
      <div role="tablist" aria-label="Request status" className="flex gap-6 border-b border-gray-200 px-5 sm:px-6">
        {[{ id: 'pending', label: 'Pending', count: pendingRequests.length }, { id: 'history', label: 'History', count: pastRequests.length }].map((item) => (
          <button key={item.id} type="button" role="tab" id={`slot-tab-${item.id}`} aria-selected={tab === item.id} aria-controls="slot-request-panel" tabIndex={tab === item.id ? 0 : -1}
            onClick={() => onTabChange(item.id)}
            onKeyDown={(event) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === 'Home' ? 'pending' : event.key === 'End' ? 'history' : tab === 'pending' ? 'history' : 'pending';
              onTabChange(next);
              document.getElementById(`slot-tab-${next}`)?.focus();
            }}
            className={`border-b-2 py-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 ${tab === item.id ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-gray-500 hover:text-gray-900'}`}>
            {item.label} <span className="ml-1 tabular-nums">({item.count})</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id="slot-request-panel" aria-labelledby={`slot-tab-${tab}`} tabIndex={0} className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">
      {error && <p role="alert" className="mx-5 my-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-6">{error}</p>}
      {withdrawError && !visibleRequests.some((request) => entityId(request) === withdrawError.id) && <p role="alert" className="mx-5 my-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-6">{withdrawError.message}</p>}
      {loading && <p role="status" className="px-5 py-8 text-sm text-gray-500 sm:px-6">Loading your slot-change requests…</p>}
      {!loading && !error && !visibleRequests.length && (
        <div className="space-y-2 px-6 py-12 text-center">
          <p className="font-semibold text-gray-900">{tab === 'pending' ? 'No pending requests' : 'No request history yet'}</p>
          <p className="mx-auto max-w-prose text-sm leading-6 text-gray-500">{tab === 'pending' ? 'New requests will appear here while they await a decision.' : 'Approved, rejected, and withdrawn requests will appear here.'}</p>
        </div>
      )}
      <ol className="divide-y divide-gray-200" aria-busy={loading}>
        {visibleRequests.map((request) => {
          const id = entityId(request);
          const response = request.response;
          const pending = request.status === SLOT_CHANGE_STATUS.PENDING;
          const reviewer = response?.reviewedBy;
          return (
            <li key={id} ref={(node) => { if (node) rowRefs.current.set(id, node); else rowRefs.current.delete(id); }} tabIndex={-1} className="text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-indigo-500">
              <div className="flex flex-wrap items-start justify-between gap-3 bg-gray-50 px-5 py-4 sm:px-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h3 className="break-words text-base font-semibold text-gray-950">{request.course?.code || 'Course'}</h3>
                    <span className="font-semibold text-indigo-700">{labelFor(COMPONENT_LABELS, request.componentType)}</span>
                    {request.course?.name && <p className="break-words text-gray-700">{request.course.name}</p>}
                  </div>
                  <p className="mt-1 text-gray-500">Requested {formatRequestDate(request.createdAt)}{(request.term?.name || request.term?.academicYear) ? ` \u00b7 ${request.term.name || `${request.term.academicYear} ${labelFor({}, request.term.season)}`}` : ''}</p>
                </div>
                <Badge color={SLOT_CHANGE_STATUS_COLORS[request.status]}>{labelFor(SLOT_CHANGE_STATUS_LABELS, request.status)}</Badge>
              </div>
              {feedback?.id === id && <p role="status" className="mx-5 mt-4 rounded-xl bg-green-50 px-4 py-3 text-green-800 sm:mx-6">{feedback.message}</p>}
              {withdrawError?.id === id && <p role="alert" className="mx-5 mt-4 rounded-xl bg-red-50 px-4 py-3 text-red-700 sm:mx-6">{withdrawError.message}</p>}
              <div className="grid gap-5 px-5 py-5 sm:px-6 lg:grid-cols-2 lg:gap-6">
                <section aria-label="Requested slot details" className="min-w-0">
                  <h4 className="mb-3 font-semibold text-gray-900">Slot details</h4>
                  <div className={`grid gap-3 ${request.status === SLOT_CHANGE_STATUS.APPROVED ? 'sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]' : ''}`}>
                    <div className="min-w-0 space-y-1">
                      <p className="text-gray-500">Original slot</p>
                      <AssignedSlot slot={request.currentSlot} />
                    </div>
                    {request.status === SLOT_CHANGE_STATUS.APPROVED && <>
                      <ArrowRight aria-hidden="true" className="h-4 w-4 rotate-90 self-center text-gray-400 sm:rotate-0" />
                      <div className="min-w-0 space-y-1">
                        <p className="font-medium text-green-700">Approved replacement</p>
                        <AssignedSlot slot={response?.approvedSlot} />
                      </div>
                    </>}
                  </div>
                </section>
                <div className="min-w-0 space-y-4 border-t border-gray-200 pt-4 lg:border-t-0 lg:border-l lg:pl-6 lg:pt-0">
                  {request.preferenceNote && <section aria-label="Your preference" className="space-y-1">
                    <h4 className="font-semibold text-gray-900">Your preference</h4>
                    <p className="whitespace-pre-wrap break-words leading-6 text-gray-600">{request.preferenceNote}</p>
                  </section>}
                  <section aria-label="Request outcome" className={request.preferenceNote ? 'space-y-2 border-t border-gray-100 pt-3' : 'space-y-2'}>
                    <h4 className="font-semibold text-gray-900">{pending ? 'Review status' : reviewer?.role ? `${labelFor({}, reviewer.role)} response` : request.status === SLOT_CHANGE_STATUS.WITHDRAWN ? 'Request withdrawn' : 'Review outcome'}</h4>
                    {pending ? <>
                      <p className="text-gray-600">Awaiting an advisor or coordinator decision.</p>
                      <div className="pt-1">
                        <Button variant="secondary" disabled={Boolean(withdrawingId) || loading || submitting} onClick={() => { clearWithdrawError(); setConfirmId(id); }}>Withdraw request<span className="sr-only"> for {request.course?.code} {COMPONENT_LABELS[request.componentType]}</span></Button>
                      </div>
                    </> : <>
                      {response?.note && <p className="whitespace-pre-wrap break-words leading-6 text-gray-700">{response.note}</p>}
                      {(reviewer || response?.reviewedAt) && <p className="text-gray-500">{reviewer?.fullName || 'Reviewer'}{response.reviewedAt ? ` \u00b7 ${formatRequestDate(response.reviewedAt)}` : ''}</p>}
                      {request.withdrawnAt && <p className="text-gray-500">Withdrawn {formatRequestDate(request.withdrawnAt)}</p>}
                      {!response?.note && !reviewer && !response?.reviewedAt && !request.withdrawnAt && <p className="text-gray-500">No reviewer response recorded.</p>}
                    </>}
                  </section>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      </div>
      <Dialog open={Boolean(confirmId)} title="Withdraw slot-change request?" size="md" busy={Boolean(withdrawingId)} onClose={closeConfirmation}
        footer={<>
          <Button variant="secondary" onClick={closeConfirmation} disabled={Boolean(withdrawingId)}>Keep request</Button>
          <Button variant="danger" onClick={() => confirmWithdrawal(confirmId)} disabled={!canWithdraw || loading || submitting} loading={Boolean(withdrawingId)} loadingText="Withdrawing...">Withdraw request</Button>
        </>}>
        <div className="space-y-3 text-sm leading-6 text-gray-600">
          <p className="font-semibold text-gray-900">{confirmationRequest?.course?.code} {labelFor(COMPONENT_LABELS, confirmationRequest?.componentType)}</p>
          <p>Your request will be withdrawn from advisor or coordinator review. Your assigned slot will stay the same.</p>
          {!canWithdraw && <p role="status">This request is no longer pending and cannot be withdrawn. Close this dialog to view its current status.</p>}
          {withdrawError?.id === confirmId && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-700">{withdrawError.message}</p>}
        </div>
      </Dialog>
    </section>
  );
}
