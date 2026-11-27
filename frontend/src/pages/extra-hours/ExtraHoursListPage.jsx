// Reqs 84-87, 97: extra-hours requests for the Coordinator (all), Advisors (their own) and advising students (their own).
// Same list layout as the other request types (components/requests/RequestList.jsx). The Coordinator's list opens on Pending.
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';
import useExtraHours from '../../hooks/useExtraHours';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import PageShell from '../../components/PageShell';
import { primaryButtonClass } from '../../components/ui/oxford';
import { FilterBar, FilterSelect, Pager, RequestTable, StatusFilter } from '../../components/requests/RequestList';
import { SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES, optionsFor, statusLabel, money, dateTime } from '../../constants/extraHours';
import { DECISION_STATUS_OPTIONS } from '../../constants/requestLists';
import { ALL_STATUSES, listQuery, statusFromParams, emptyText } from '../../utils/requestStatus';
import { AllSettlementRecords } from '../../components/extra-hours/StudentSettlement';

export default function ExtraHoursListPage() {
  const { user } = useAuth();
  const location = useLocation();
  const coordinator = user.role === 'coordinator';
  const advisor = user.role === 'advisor';
  const student = user.role === 'student';
  const defaultStatus = ALL_STATUSES; // every list opens on All: a decided request stays in view with its new status
  const [params, setParams] = useSearchParams();
  const report = useExtraHours('list', listQuery(params, 'decision', defaultStatus));
  useAutoRefresh(report.reload); // no Refresh button: new requests and decisions show up on their own
  const get = (key) => params.get(key) || '';
  const setFilter = (key, value) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    return next;
  }, { replace: key !== 'page' });

  const status = statusFromParams(params, 'decision', defaultStatus);
  const filtered = Boolean(get('search') || get('advisor') || get('settlementOption') || get('settlementStatus'));
  const data = report.data;
  const totalPages = data ? Math.ceil(data.total / data.pageSize) : 0;

  const rows = (data?.requests || []).map((request) => {
    const settle = student && request.decision.status === 'approved' && ['awaiting_payment_choice', 'failed', 'cancelled'].includes(request.settlement.status);
    return {
      id: request._id,
      to: `/extra-hours/${request._id}`,
      state: { listSearch: location.search },
      student: { name: request.studentSnapshot?.fullName || 'Student', studentId: request.studentSnapshot?.studentId },
      request: [{
        // Hours and Cost are separate columns; the settlement state sits under the cost it is about.
        title: <span className="tabular-nums">{request.requestedHours} hours</span>,
      }, {
        title: <span className="tabular-nums">{money(request.totalCost)}</span>,
        detail: request.settlement.status !== 'not_applicable' ? `Settlement: ${statusLabel(request.settlement.status)}` : '',
      }],
      advisor: request.requestedBy?.fullName,
      submitted: dateTime(request.createdAt),
      status: { value: request.decision.status, label: statusLabel(request.decision.status) === 'Pending review' ? 'Pending' : statusLabel(request.decision.status) },
      openLabel: settle ? 'open the request to settle it' : 'open the request',
    };
  });

  return (
    <PageShell
      title="Extra-hours requests"
      backTo={advisor || coordinator ? '/students' : null}
      backLabel="Back to students"
      description={coordinator ? 'Advisors asking for extra credit hours for a student, with eligibility and cost.' : advisor ? undefined : 'Your requests. Open an approved request to pay or confirm an installment.'}
      actions={<>
        {advisor && canWorkInAdvising(user) && <Link to="/students" className={primaryButtonClass}>Request extra hours</Link>}
      </>}
    >
      <FilterBar
        stretch
        status={<StatusFilter label="Coordinator decision" options={DECISION_STATUS_OPTIONS} value={status} onChange={(value) => setFilter('decision', value)} />}
        search={(advisor || coordinator) ? {
          label: 'Search',
          placeholder: advisor ? 'Student name or ID' : 'Student ID, e.g. 64-12345',
          value: get('search'),
          onChange: (value) => setFilter('search', value),
          maxLength: 50,
        } : null}
        advisor={coordinator ? {
          value: get('advisor'),
          onChange: (value) => setFilter('advisor', value),
          options: data?.advisors.map((option) => ({ value: option._id, label: option.fullName })) || (get('advisor') ? [{ value: get('advisor'), label: 'Selected advisor' }] : []),
        } : null}
        fields={<>
          <FilterSelect label="Settlement option" placeholder="All options" options={optionsFor(SETTLEMENT_OPTIONS)} value={get('settlementOption')} onChange={(value) => setFilter('settlementOption', value)} />
          <FilterSelect label="Settlement status" placeholder="All statuses" options={optionsFor(SETTLEMENT_STATUSES)} value={get('settlementStatus')} onChange={(value) => setFilter('settlementStatus', value)} />
        </>}
        canClear={filtered}
        onClear={() => setParams(get('decision') ? { decision: get('decision') } : {}, { replace: true })}
      />
      <div className="space-y-3">
        <RequestTable
          caption="Extra-hours requests, newest first. Open a student's name to see the request."
          rows={rows}
          loading={report.loading}
          error={report.error}
          onRetry={report.reload}
          requestHeading={['Hours', 'Cost']}
          widths={advisor
            ? ['w-[26%]', 'w-[14%]', 'w-[22%]', 'w-[22%]', 'w-[16%]']
            : ['w-[22%]', 'w-[11%]', 'w-[17%]', 'w-[19%]', 'w-[18%]', 'w-[13%]']}
          showAdvisor={!advisor}
          count={data?.total ?? 0}
          empty={emptyText(DECISION_STATUS_OPTIONS, status, filtered, 'extra-hours requests')}
        />
        <Pager page={data?.page || 1} totalPages={totalPages} disabled={report.loading} onPage={(page) => setFilter('page', String(page))} />
      </div>
      {/* R97: the student's payment attempts and deferred charges across all requests. */}
      {student && <div className="border-t border-rule pt-6"><AllSettlementRecords /></div>}
    </PageShell>
  );
}
