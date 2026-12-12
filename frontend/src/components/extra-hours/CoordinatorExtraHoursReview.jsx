// Reqs 85-87: the Coordinator's page for one extra-hours request, in three steps like every request page
// (components/requests/RequestReview.jsx). The response note is required for both decisions.
// Approval rechecks eligibility and pricing on the server; the hours stay inactive until the student settles.
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import useExtraHours from '../../hooks/useExtraHours';
import { extraHoursApi } from '../../api/extraHoursApi';
import errorMessage from '../../utils/errorMessage';
import { SETTLEMENT_OPTIONS, dateTime, money, statusLabel } from '../../constants/extraHours';
import { STATUS_TEXT } from '../../constants/requestLists';
import ConfirmDialog from '../ui/ConfirmDialog';
import ExtraHoursSummary from './ExtraHoursSummary';
import {
  DecisionActions, DecisionForm, DecisionProblem, DecisionRecord, DecisionSaved, Fact, Facts, HistoryDetails, RecordRow, RecordSheet,
  ReviewBody, ReviewHeader, ReviewLoading, ReviewUnavailable, ReviewFooter, StudentLinks,
} from '../requests/RequestReview';
import useBackLink from '../../hooks/useBackLink';

const listPath = (search) => `/extra-hours${typeof search === 'string' && search.startsWith('?') ? search : ''}`;
const CLOSED = { decision: null, busy: false, error: '' };

export default function CoordinatorExtraHoursReview({ id }) {
  const location = useLocation();
  const listTo = listPath(location.state?.listSearch);
  const { backTo, backLabel, backState } = useBackLink(listTo, 'Back to requests');
  const report = useExtraHours('detail', id);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [confirm, setConfirm] = useState(CLOSED);
  const [saved, setSaved] = useState('');
  const [problem, setProblem] = useState('');
  const request = report.data;

  if (report.error && !request) return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="Couldn't load the request" message={report.error} onRetry={report.reload} />;
  if (!request) return <><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} /><ReviewLoading /></>;

  const { decision, settlement, requestedBy } = request;
  const student = request.studentSnapshot || {};
  const pending = decision.status === 'pending' && settlement.status === 'not_applicable'
    && !request.activatedAt && !request.cancellation?.cancelledAt && !request.revokedAt;
  const approving = confirm.decision === 'approved';
  const decisionText = STATUS_TEXT[decision.status] || statusLabel(decision.status);

  const ask = (value) => {
    if (!note.trim()) { setNoteError('Write a response note before deciding.'); return; }
    setProblem('');
    setConfirm({ ...CLOSED, decision: value });
  };

  const decide = async () => {
    setConfirm((value) => ({ ...value, busy: true, error: '' }));
    try {
      await extraHoursApi.decide(id, { status: confirm.decision, note });
      setSaved(approving ? 'Request approved. The hours stay inactive until the student settles.' : 'Request rejected.');
      setConfirm(CLOSED);
      setNote('');
      report.reload();
    } catch (err) {
      if (err.response?.status === 409) {
        setConfirm(CLOSED);
        setProblem(`${errorMessage(err)} Refresh to see the saved decision.`);
        return;
      }
      setConfirm((value) => ({ ...value, busy: false, error: errorMessage(err, 'The decision could not be saved.') }));
    }
  };

  const history = (request.history ?? []).map((entry, index) => ({ entry, index }))
    .sort((a, b) => (Date.parse(a.entry.at) || 0) - (Date.parse(b.entry.at) || 0) || a.index - b.index)
    .map(({ entry, index }) => ({
      key: index,
      title: statusLabel(entry.to),
      by: entry.by?.fullName || 'System',
      at: dateTime(entry.at),
      note: entry.note,
    }));

  return (
    <ReviewBody>
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={`${request.requestedHours} extra hours`}
        meta={[student.fullName, student.studentId, money(request.totalCost, request.currency)]}
        status={{ value: decision.status, label: decisionText }}
      />

      <RecordSheet alignTop>
        <RecordRow label="Request">
          <Facts>
            <Fact label="Requested by">{requestedBy?.fullName || 'Not recorded'}</Fact>
            <Fact label="Submitted"><span className="tabular-nums">{dateTime(request.createdAt)}</span></Fact>
            {settlement.status !== 'not_applicable' && <Fact label="Settlement">{statusLabel(settlement.status)}{SETTLEMENT_OPTIONS[settlement.option] ? ` · ${SETTLEMENT_OPTIONS[settlement.option]}` : ''}</Fact>}
          </Facts>
          {request.student && <StudentLinks studentId={request.student} />}
        </RecordRow>
        <RecordRow label="Courses"><ExtraHoursSummary request={request} compact quietHeadings /></RecordRow>
        <RecordRow label="Decision">
          <DecisionProblem>{problem}</DecisionProblem>
          {saved && <DecisionSaved message={saved} type="extra-hours" currentId={id} listPath={listTo} />}
          {pending ? (
            <DecisionForm
              note={note}
              onNote={(value) => { setNote(value); setNoteError(''); }}
              noteError={noteError}
              noteRequired
            />
          ) : (
            <DecisionRecord
              outcome={decision.status === 'approved' ? `Approved · settlement ${statusLabel(settlement.status).toLowerCase()}.` : decisionText}
              by={decision.status === 'withdrawn' ? undefined : decision.decidedBy?.fullName}
              at={decision.decidedAt ? dateTime(decision.decidedAt) : ''}
              note={decision.note}
            />
          )}
        </RecordRow>
      </RecordSheet>

      <ReviewFooter
        history={<HistoryDetails events={history} />}
        actions={pending && <DecisionActions onReject={() => ask('rejected')} onApprove={() => ask('approved')} approveLabel="Approve request" />}
      />

      <ConfirmDialog
        open={Boolean(confirm.decision)}
        title={approving ? 'Approve this extra-hours request?' : 'Reject this extra-hours request?'}
        confirmLabel={approving ? 'Approve' : 'Reject'}
        confirmVariant={approving ? 'primary' : 'danger'}
        loading={confirm.busy}
        error={confirm.error}
        onConfirm={decide}
        onCancel={() => setConfirm(CLOSED)}
      >
        {approving
          ? `Eligibility and pricing are checked again. ${student.fullName || 'The student'} must settle ${money(request.totalCost, request.currency)} before the ${request.requestedHours} hours can be used.`
          : 'The request is closed and the hours are not added.'}
      </ConfirmDialog>
    </ReviewBody>
  );
}
