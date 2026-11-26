// Reqs 16, 17: one academic term, laid out like a course's page: name, status and Edit, then one record sheet
// with its dates, deadlines (and whether they are still open) and the next installment.
// Ended terms are read-only (like ended course offerings), so they have no Edit.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import TransientStatus from '../../components/ui/TransientStatus';
import {
  Fact, Facts, RecordRow, RecordSheet, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import { primaryButtonClass } from '../../components/ui/oxford';
import {
  TERM_STATUS_LABELS, formatDay, formatDeadline, termStatus,
} from '../../constants/terms';

const BACK = '/admin/terms';
const weeks = (from, to) => Math.round((new Date(to) - new Date(from)) / (7 * 24 * 60 * 60 * 1000));

function Deadline({ value, open }) {
  return (
    <span className="tabular-nums">
      {formatDeadline(value)}
      <span className={open ? 'text-emerald-800' : 'text-muted'}> · {open ? 'Open' : 'Closed'}</span>
    </span>
  );
}

export default function AcademicTermDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    terms, loading, error, retry,
  } = useAcademicTerms();

  // "Winter 2026/2027 was updated." from the form, shown once.
  const [flash, setFlash] = useState(location.state?.flash || '');
  useEffect(() => {
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  if (loading) return <><ReviewHeader backTo={BACK} backLabel="Back to terms" /><ReviewLoading label="Loading the term…" /></>;
  if (error) return <ReviewUnavailable backTo={BACK} title="Could not load the term" message={error} onRetry={retry} />;
  const term = terms.find((t) => t._id === id);
  if (!term) return <ReviewUnavailable backTo={BACK} title="Term not found" message="The link may be wrong." />;

  const status = termStatus(term);
  const editable = status !== 'ended';

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={BACK}
        backLabel="Back to terms"
        title={term.name}
        meta={[`${weeks(term.termStart, term.termEnd)} weeks, ${weeks(term.teachingStart, term.teachingEnd)} of teaching`, !editable && 'Read-only: the term has ended']}
        status={{ value: status, label: TERM_STATUS_LABELS[status] }}
        actions={editable && (
          <button type="button" onClick={() => navigate(`/admin/terms/${term._id}/edit`)} className={primaryButtonClass}>Edit term</button>
        )}
      />

      {flash && <TransientStatus message={flash} onDismiss={setFlash} />}

      <RecordSheet>
        <RecordRow label="Dates">
          <Facts>
            <Fact label="Term"><span className="tabular-nums">{formatDay(term.termStart)} – {formatDay(term.termEnd)}</span></Fact>
            <Fact label="Teaching"><span className="tabular-nums">{formatDay(term.teachingStart)} – {formatDay(term.teachingEnd)}</span></Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Deadlines">
          <Facts>
            <Fact label="Advising"><Deadline value={term.advisingDeadline} open={term.advisingOpen} /></Fact>
            <Fact label="Schedule swaps"><Deadline value={term.swapDeadline} open={term.swapOpen} /></Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Installment">
          {term.installment?.label || term.installment?.dueDate ? (
            <Facts>
              <Fact label="Name">{term.installment.label || <span className="text-muted">Not set</span>}</Fact>
              <Fact label="Due">{term.installment.dueDate ? <span className="tabular-nums">{formatDay(term.installment.dueDate)}</span> : <span className="text-muted">Not set</span>}</Fact>
            </Facts>
          ) : <p className="text-muted">None set</p>}
        </RecordRow>
      </RecordSheet>
    </div>
  );
}
