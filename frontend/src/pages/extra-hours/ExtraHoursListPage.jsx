// Reqs 84-87, 97: extra-hours requests for the Coordinator (all), Advisors (their own) and advising students (their own).
// Every list opens on All. Students see a status-first list of their own requests.
import { ArrowRight } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import useExtraHours from '../../hooks/useExtraHours';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import PageShell from '../../components/PageShell';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { FilterBar, FilterSelect, Pager, RequestTable, StatusFilter } from '../../components/requests/RequestList';
import { SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES, optionsFor, statusLabel, money, dateTime } from '../../constants/extraHours';
import { DECISION_STATUS_OPTIONS } from '../../constants/requestLists';
import { EXTRA_HOURS_SETTLEMENT_STATUS as SETTLEMENT, STUDENT_TYPES } from '../../constants/student';
import { formatDate, settlementSteps } from '../../utils/extraHoursSettlement';
import { ALL_STATUSES, listQuery, statusFromParams, emptyText } from '../../utils/requestStatus';
import { AllSettlementRecords } from '../../components/extra-hours/StudentSettlement';
import './ExtraHoursListPage.css';

const studentSections = [
  { id: 'action', title: 'Action needed' },
  { id: 'pending', title: 'Awaiting approval' },
  { id: 'history', title: 'History' },
];

function studentRequestStatus(request, approval) {
  const { status } = request.decision;
  const settlement = request.settlement?.status;
  const isApproved = status === 'approved';
  const cancelled = Boolean(request.revokedAt || request.cancellation?.cancelledAt);
  const canSettle = isApproved && !cancelled && approval?.settlement?.status === settlement
    && settlementSteps(approval?.settlement).canChoose;
  const group = canSettle ? 'action' : status === 'pending' ? 'pending' : 'history';
  const shownStatus = isApproved && settlement && settlement !== 'not_applicable' ? settlement : status;
  const labels = {
    pending: 'Under review',
    [SETTLEMENT.AWAITING_PAYMENT_CHOICE]: 'Awaiting payment choice',
    [SETTLEMENT.FAILED]: 'Payment failed',
    [SETTLEMENT.CANCELLED]: cancelled ? 'Request cancelled' : 'Payment attempt cancelled',
    [SETTLEMENT.DEFERRED]: 'Deferred to installment',
    [SETTLEMENT.REFUNDED]: 'Refunded to wallet',
  };
  const dateLabels = {
    approved: 'Approved',
    rejected: 'Rejected',
    withdrawn: 'Withdrawn',
    [SETTLEMENT.AWAITING_PAYMENT_CHOICE]: 'Approved',
    [SETTLEMENT.FAILED]: 'Last attempt',
    [SETTLEMENT.CANCELLED]: cancelled ? 'Cancelled' : 'Last attempt',
    [SETTLEMENT.PAID]: 'Paid',
    [SETTLEMENT.DEFERRED]: 'Confirmed',
    [SETTLEMENT.REFUNDED]: 'Refunded',
  };
  const event = request.history?.findLast((entry) => entry.to === shownStatus);
  const eventDate = event?.at ?? (shownStatus === status ? request.decision.decidedAt : null);
  return {
    group,
    label: labels[shownStatus] ?? statusLabel(shownStatus),
    date: eventDate && dateLabels[shownStatus]
      ? `${dateLabels[shownStatus]} ${formatDate(eventDate)}`
      : request.createdAt && `Submitted ${formatDate(request.createdAt)}`,
    action: canSettle ? 'Review & settle' : 'View request',
  };
}

function StudentRequestRow({ request, status, termName, listSearch }) {
  const courses = request.courses ?? [];
  const title = courses.map((course) => course.courseName || course.courseCode).join(' / ');
  const codes = courses.filter((course) => course.courseName).map((course) => course.courseCode);
  const hours = Number.isFinite(request.requestedHours)
    ? `${request.requestedHours} credit ${request.requestedHours === 1 ? 'hour' : 'hours'}` : null;
  const metadata = [codes.join(', '), hours, termName, status.date].filter(Boolean).join(' · ');

  return (
    <li className="extra-hours-docket__row border-t border-rule" data-group={status.group}>
      <span className="extra-hours-docket__status">{status.label}</span>
      <div className="extra-hours-docket__course min-w-0">
        {title && <p className="break-words font-semibold leading-snug text-indigo-600">{title}</p>}
        {metadata && <p className="mt-1 text-xs leading-relaxed text-muted">{metadata}</p>}
      </div>
      <p className="extra-hours-docket__amount whitespace-nowrap text-sm font-semibold tabular-nums text-ink">
        {Number.isFinite(request.totalCost) ? money(request.totalCost, request.currency) : 'Not recorded'}
      </p>
      <Link
        to={`/extra-hours/${request._id}${status.group === 'action' ? '?settle=1' : ''}`}
        state={{ listSearch, fromExtraHoursList: status.group !== 'action' }}
        aria-haspopup={status.group === 'action' ? undefined : 'dialog'}
        className={`extra-hours-docket__link ${status.group === 'action' ? 'extra-hours-docket__link--primary' : ''}`}
      >
        {status.action}{title && <span className="sr-only"> for {title}</span>}
        <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      </Link>
    </li>
  );
}

function StudentDocketSection({ section, rows, paged, listSearch }) {
  const headingId = `extra-hours-${section.id}`;
  const termGroups = new Map();
  for (const row of rows) {
    const key = section.id === 'history' && row.termName ? row.request.term : null;
    if (!termGroups.has(key)) termGroups.set(key, []);
    termGroups.get(key).push(row);
  }

  return (
    <section aria-labelledby={headingId} className="py-6">
      <header className="mb-3.5 flex items-baseline justify-between gap-x-3">
        <div>
          <h2 id={headingId} className="font-serif text-[25px] font-semibold leading-tight text-indigo-600">{section.title}</h2>
        </div>
        <p className="shrink-0 text-right text-xs text-muted">
          {rows.length} {rows.length === 1 ? 'request' : 'requests'}
          {paged && <span className="block">on this page</span>}
        </p>
      </header>
      {[...termGroups].map(([termId, items]) => (
        <div key={termId ?? 'ungrouped'}>
          {termId && <h3 className="border-t border-rule pb-2 pt-3 text-xs font-semibold text-muted">{items[0].termName}</h3>}
          <ul>
            {items.map(({ request, status, termName }) => (
              <StudentRequestRow key={request._id} request={request} status={status} termName={termId ? null : termName} listSearch={listSearch} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function StudentDocket({ report, pager, paged, empty, listSearch }) {
  // The existing approved-request API provides the server's settlement availability.
  const approval = useExtraHours('listApproved', null);
  const { terms, reload: reloadTerms } = useAcademicTerms();
  const approvalsById = new Map(approval.data?.map((item) => [item.id, item]));
  const termsById = new Map(terms.map((term) => [term._id, term.name]));
  const groups = { action: [], pending: [], history: [] };
  for (const request of report.data?.requests ?? []) {
    const approved = approvalsById.get(request._id);
    const status = studentRequestStatus(request, approved);
    groups[status.group].push({ request, status, termName: termsById.get(request.term) ?? approved?.term?.name });
  }
  const reload = () => {
    report.reload();
    approval.reload();
    void reloadTerms();
  };

  return (
    <div className="extra-hours-docket mx-auto max-w-[1100px]">
      <header className="mb-6">
        <h1 className="font-serif text-[30px] font-semibold leading-tight tracking-tight text-indigo-600 sm:text-[40px]">Extra-hours requests</h1>
      </header>
      <div className="extra-hours-docket__sheet bg-white px-5 pb-2 sm:px-8">
        {report.error ? (
          <div role="alert" className="flex flex-wrap items-center gap-x-4 py-3">
            <p className="text-sm font-semibold text-maroon">{report.error}</p>
            <button type="button" onClick={reload} className={textLinkClass}>Try again</button>
          </div>
        ) : report.loading || (approval.loading && report.data?.requests.some((request) => request.decision.status === 'approved')) ? (
          <p role="status" className="py-9 text-sm text-muted">Loading extra-hours requests…</p>
        ) : (
          <div className="divide-y divide-rule">
            {!report.data?.requests.length && <p className="py-4 text-sm text-muted">{empty}</p>}
            {studentSections.filter(({ id }) => id !== 'history' || groups[id].length).map((section) => (
              <StudentDocketSection key={section.id} section={section} rows={groups[section.id]} paged={paged} listSearch={listSearch} />
            ))}
          </div>
        )}
        {paged && <div className="border-t border-rule py-1">{pager}</div>}
      </div>
    </div>
  );
}

export default function ExtraHoursListPage({ backgroundSearch }) {
  const { user } = useAuth();
  const location = useLocation();
  const coordinator = user.role === 'coordinator';
  const advisor = user.role === 'advisor';
  const student = user.role === 'student';
  const advisingStudent = student && user.studentType === STUDENT_TYPES.ADVISING;
  const defaultStatus = ALL_STATUSES; // every list opens on All: a decided request stays in view with its new status
  const [liveParams, setParams] = useSearchParams();
  const params = backgroundSearch === undefined ? liveParams : new URLSearchParams(backgroundSearch);
  const query = advisingStudent ? (params.get('page') ? { page: params.get('page') } : {}) : listQuery(params, 'decision', defaultStatus);
  const report = useExtraHours('list', query);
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

  const filters = (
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
  );
  const pager = <Pager page={data?.page || 1} totalPages={totalPages} disabled={report.loading} onPage={(page) => setFilter('page', String(page))} />;
  const empty = emptyText(DECISION_STATUS_OPTIONS, advisingStudent ? ALL_STATUSES : status, advisingStudent ? false : filtered, 'extra-hours requests');

  if (advisingStudent) {
    return (
      <StudentDocket
        report={report}
        pager={pager}
        paged={totalPages > 1}
        empty={empty}
        listSearch={params.get('page') ? `?page=${encodeURIComponent(params.get('page'))}` : ''}
      />
    );
  }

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
      {filters}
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
          empty={empty}
        />
        {pager}
      </div>
      {/* R97: the student's payment attempts and deferred charges across all requests. */}
      {student && <div className="border-t border-rule pt-6"><AllSettlementRecords /></div>}
    </PageShell>
  );
}
