// Reqs 84-87, 97: extra-hours requests for the Coordinator (all), Advisors (their own) and advising students (their own).
// Same list layout as the other request types (components/requests/RequestList.jsx). The Coordinator's list opens on Pending.
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import useExtraHours from '../../hooks/useExtraHours';
import PageShell from '../../components/PageShell';
import { controlClass, fieldLabelClass, primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { FilterBar, Pager, RequestTable, ResultLine, StatusFilter } from '../../components/requests/RequestList';
import { SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES, optionsFor, statusLabel, money, dateTime } from '../../constants/extraHours';
import { DECISION_STATUS_OPTIONS } from '../../constants/requestLists';
import { ALL_STATUSES, listQuery, statusFromParams, emptyText } from '../../utils/requestStatus';
import { AllSettlementRecords } from '../../components/extra-hours/StudentSettlement';

function SelectFilter({ id, label, value, placeholder, options, onChange }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={fieldLabelClass}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={`${controlClass()} mt-1.5`}>
        <option value="">{placeholder}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  );
}

export default function ExtraHoursListPage() {
  const { user } = useAuth();
  const location = useLocation();
  const coordinator = user.role === 'coordinator';
  const advisor = user.role === 'advisor';
  const student = user.role === 'student';
  const defaultStatus = coordinator ? 'pending' : ALL_STATUSES;
  const [params, setParams] = useSearchParams();
  const report = useExtraHours('list', listQuery(params, 'decision', defaultStatus));
  const get = (key) => params.get(key) || '';
  const setFilter = (key, value) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    return next;
  }, { replace: key !== 'page' });

  const status = statusFromParams(params, 'decision', defaultStatus);
  const chips = [
    get('settlementOption') && { key: 'option', label: `Settlement: ${SETTLEMENT_OPTIONS[get('settlementOption')] || 'selected'}`, onRemove: () => setFilter('settlementOption', '') },
    get('settlementStatus') && { key: 'status', label: `Settlement status: ${SETTLEMENT_STATUSES[get('settlementStatus')] || 'selected'}`, onRemove: () => setFilter('settlementStatus', '') },
  ].filter(Boolean);
  const filtered = Boolean(get('search') || get('advisor') || chips.length);
  const data = report.data;
  const totalPages = data ? Math.ceil(data.total / data.pageSize) : 0;

  const rows = (data?.requests || []).map((request) => {
    const settle = student && request.decision.status === 'approved' && ['awaiting_payment_choice', 'failed', 'cancelled'].includes(request.settlement.status);
    return {
      id: request._id,
      to: `/extra-hours/${request._id}`,
      state: { listSearch: location.search },
      student: { name: request.studentSnapshot?.fullName || 'Student', studentId: request.studentSnapshot?.studentId },
      request: {
        title: <span className="tabular-nums">{request.requestedHours} hours · {money(request.totalCost)}</span>,
        detail: request.settlement.status !== 'not_applicable' ? `Settlement: ${statusLabel(request.settlement.status)}` : '',
      },
      advisor: request.requestedBy?.fullName,
      submitted: dateTime(request.createdAt),
      status: { value: request.decision.status, label: statusLabel(request.decision.status) === 'Pending review' ? 'Pending' : statusLabel(request.decision.status) },
      openLabel: settle ? 'open the request to settle it' : 'open the request',
    };
  });

  return (
    <PageShell
      title="Extra-hours requests"
      backTo={advisor || coordinator ? '/students' : '/student'}
      backLabel={advisor || coordinator ? 'Open student management' : 'Back to dashboard'}
      description={coordinator ? 'Advisors asking for extra credit hours for a student, with eligibility and cost.' : advisor ? 'Requests you submitted. You can withdraw one until it is decided.' : 'Your requests. Open an approved request to pay or confirm an installment.'}
      actions={<>
        <button type="button" onClick={report.reload} disabled={report.loading} className={textLinkClass}>Refresh</button>
        {advisor && <Link to="/extra-hours/new" className={primaryButtonClass}>Request extra hours</Link>}
      </>}
    >
      <FilterBar
        status={<StatusFilter label="Coordinator decision" options={DECISION_STATUS_OPTIONS} value={status} onChange={(value) => setFilter('decision', value)} />}
        search={coordinator ? { label: 'Student ID', value: get('search'), onChange: (value) => setFilter('search', value), maxLength: 50, placeholder: 'Student ID, e.g. 64-12345' } : null}
        advisor={coordinator ? {
          value: get('advisor'),
          onChange: (value) => setFilter('advisor', value),
          options: data?.advisors.map((option) => ({ value: option._id, label: option.fullName })) || (get('advisor') ? [{ value: get('advisor'), label: 'Selected advisor' }] : []),
        } : null}
        more={<>
          <SelectFilter id="extra-settlement-option" label="Settlement option" placeholder="All options" options={optionsFor(SETTLEMENT_OPTIONS)} value={get('settlementOption')} onChange={(value) => setFilter('settlementOption', value)} />
          <SelectFilter id="extra-settlement-status" label="Settlement status" placeholder="All statuses" options={optionsFor(SETTLEMENT_STATUSES)} value={get('settlementStatus')} onChange={(value) => setFilter('settlementStatus', value)} />
        </>}
        moreCount={chips.length}
        chips={chips}
        canClear={filtered}
        onClear={() => setParams(get('decision') ? { decision: get('decision') } : {}, { replace: true })}
      />
      <div className="space-y-3">
        <ResultLine loading={report.loading} count={data?.total ?? 0} hidden={Boolean(report.error)} />
        <RequestTable
          caption="Extra-hours requests, newest first. Open a student's name to see the request."
          rows={rows}
          loading={report.loading}
          error={report.error}
          onRetry={report.reload}
          requestHeading="Hours and cost"
          showAdvisor={!advisor}
          empty={emptyText(DECISION_STATUS_OPTIONS, status, filtered, 'extra-hours requests')}
        />
        <Pager page={data?.page || 1} totalPages={totalPages} disabled={report.loading} onPage={(page) => setFilter('page', String(page))} />
      </div>
      {/* R97: the student's payment attempts and deferred charges across all requests. */}
      {student && <div className="border-t border-rule pt-6"><AllSettlementRecords /></div>}
    </PageShell>
  );
}
