// Req 23: one course offering with all of its details and lecture / tutorial / lab groups.
// Req 25: each part links to its setup step to edit it. Req 26: delete the offering. Req 27: publish / unpublish.
// Reads like the request pages: title and status, the facts on one line, then the record. A draft has one way on:
// "Continue setup" at the first unfinished step, or "Publish" once nothing blocks it.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import ButtonWithBlockers from '../../components/ui/ButtonWithBlockers';
import TransientStatus from '../../components/ui/TransientStatus';
import { ProblemText } from '../../components/ui/ProblemAlert';
import OfferingRecord from '../../components/offerings/OfferingRecord';
import { nextOpenStep, publishBlockers, setupPath } from '../../components/offerings/offeringSteps';
import useOfferingDetails from '../../hooks/useOfferingDetails';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import { OFFERING_STATUS, SLOT_TYPES, SLOT_TYPE_LABELS } from '../../constants/courseOfferings';
import {
  primaryButtonClass, secondaryButtonClass, textLinkClass,
} from '../../components/ui/oxford';

const formatDate = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

function Status({ published }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${published ? 'bg-emerald-700' : 'bg-muted'}`} />
      <span className="sr-only">Status: </span>{published ? 'Published' : 'Draft'}
    </span>
  );
}

export default function CourseOfferingDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    offering, loading, error, notFound, reload, retry,
  } = useOfferingDetails(id);

  const [from] = useState(() => location.state?.from ?? null);
  const [success, setSuccess] = useState(() => location.state?.flash || null);
  const [problem, setProblem] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [deleting, setDeleting] = useState({ open: false, loading: false, problem: null });

  // The message passed by the previous page is shown once; where we came from is kept for the back link.
  useEffect(() => {
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: { from: location.state.from } });
  }, [location, navigate]);

  const backTo = `/admin/offerings${from ?? (offering ? `?term=${offering.term._id}` : '')}`;
  const back = <Link to={backTo} className={textLinkClass}><ArrowLeft aria-hidden="true" className="h-4 w-4" />Course offerings</Link>;

  if (!offering) {
    if (loading) return <div className="space-y-4">{back}<p role="status" className="text-muted">Loading the offering…</p></div>;
    return (
      <div role="alert" className="space-y-3">
        {back}
        <h1 className="font-serif text-4xl font-semibold text-ink">{notFound ? 'Offering not found' : "Couldn't load the offering"}</h1>
        <p className="max-w-prose text-muted">{notFound ? 'It may have been deleted.' : error}</p>
        {!notFound && <button type="button" onClick={retry} className={textLinkClass}>Try again</button>}
      </div>
    );
  }

  const { course, sections } = offering;
  const readOnly = offering.termEnded;
  const published = offering.status === OFFERING_STATUS.PUBLISHED;
  const blockers = publishBlockers(offering);
  const deleteBlockers = offering.deleteBlockers ?? (readOnly ? [`${offering.term.name} has ended`] : []);
  const unpublishBlockers = offering.unpublishBlockers ?? (readOnly ? [`${offering.term.name} has ended`] : []);
  const totals = sections.reduce((t, s) => ({ capacity: t.capacity + s.capacity, assigned: t.assigned + s.assignedCount, left: t.left + s.remainingCapacity }), { capacity: 0, assigned: 0, left: 0 });

  const setPublished = async (publish) => {
    if (publishing || readOnly || (!publish && unpublishBlockers.length)) return;
    setPublishing(true);
    setSuccess(null);
    setProblem(null);
    try {
      const { message } = await courseOfferingApi.setPublished(id, publish);
      await reload();
      setSuccess(message);
    } catch (err) {
      setProblem(toProblem(err, `Could not ${publish ? 'publish' : 'unpublish'} the offering.`));
      await reload(); // another admin may have changed it
    } finally {
      setPublishing(false);
    }
  };

  const remove = async () => {
    if (deleting.loading || deleteBlockers.length) return;
    setDeleting((d) => ({ ...d, loading: true, problem: null }));
    try {
      const { message } = await courseOfferingApi.remove(id);
      navigate(backTo, { state: { flash: message } });
    } catch (err) {
      await reload();
      setDeleting({ open: true, loading: false, problem: toProblem(err, 'Could not delete the offering.') });
    }
  };

  let mainAction = null;
  if (published) {
    mainAction = (
      <ButtonWithBlockers blockers={unpublishBlockers} blockedAction="unpublish" onClick={() => setPublished(false)} disabled={publishing} className={secondaryButtonClass} tooltipAbove>
        {publishing ? 'Unpublishing…' : 'Unpublish'}
      </ButtonWithBlockers>
    );
  } else if (!readOnly && !blockers.length) {
    mainAction = <button type="button" onClick={() => setPublished(true)} disabled={publishing} className={primaryButtonClass}>{publishing ? 'Publishing…' : 'Publish'}</button>;
  } else if (!readOnly) {
    mainAction = <Link to={setupPath(id, nextOpenStep(offering))} className={primaryButtonClass}>Continue setup</Link>;
  }

  const facts = [
    ['Credit hours', course.creditHours],
    ['Weekly hours', SLOT_TYPES.filter((t) => course.contactHours?.[t]).map((t) => `${SLOT_TYPE_LABELS[t]} ${course.contactHours[t]}h`).join(', ') || 'None'],
    ['Seats taken', sections.length ? `${totals.assigned.toLocaleString()} of ${totals.capacity.toLocaleString()} · ${totals.left.toLocaleString()} left` : 'No groups yet'],
  ];

  return (
    <div className="space-y-10">
      <header className="space-y-4">
        {back}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="break-words font-serif text-4xl font-semibold leading-tight text-ink">{offering.courseCode} {course?.name}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 text-muted">
              <Status published={published} />
              {published && offering.publishedAt && <><span aria-hidden="true">·</span><span>since {formatDate(offering.publishedAt)}</span></>}
              <span aria-hidden="true">·</span><span>{offering.term.name}</span>
              {readOnly && <><span aria-hidden="true">·</span><span>{offering.term.name} has ended, so it is read-only</span></>}
              {loading && <><span aria-hidden="true">·</span><span role="status">Refreshing…</span></>}
            </p>
          </div>
          <div className="flex flex-col items-start gap-4 sm:items-end">
            {mainAction}
            <ButtonWithBlockers
              blockers={deleteBlockers}
              blockedAction="delete"
              destructiveLink
              onClick={() => { setSuccess(null); setDeleting({ open: true, loading: false, problem: null }); }}
              className={textLinkClass.replace('text-indigo-600', 'text-maroon')}
            >
              Delete offering
            </ButtonWithBlockers>
          </div>
        </div>
      </header>

      <dl className="flex flex-wrap gap-x-12 gap-y-4 border-y border-rule py-5">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      {(success || problem || (!readOnly && blockers.length > 0) || offering.warnings.length > 0) && (
        <div className="-mt-4 space-y-2">
          {success && <TransientStatus message={success} onDismiss={setSuccess} />}
          {problem && <div role="alert" className="max-w-prose text-maroon"><ProblemText problem={problem} /></div>}
          {!readOnly && blockers.length > 0 && (
            <p className={published ? 'font-semibold text-maroon' : 'text-ink'}>
              {published ? `${blockers.length} problem${blockers.length === 1 ? '' : 's'} to fix.` : `${blockers.length} thing${blockers.length === 1 ? '' : 's'} left before it can be published.`}
              {' '}<Link to={setupPath(id, 'review')} className={textLinkClass}>See what&apos;s left</Link>
            </p>
          )}
          {offering.warnings.map((w) => <p key={w} className="text-sm text-muted">{w}</p>)}
        </div>
      )}

      <OfferingRecord offering={offering} editable={!readOnly} />

      <ConfirmDialog
        compact
        open={deleting.open}
        title={`Delete ${offering.courseCode} from ${offering.term.name}?`}
        confirmLabel="Delete offering"
        loading={deleting.loading}
        confirmDisabled={deleteBlockers.length > 0}
        error={deleting.problem && <ProblemText problem={deleting.problem} />}
        onConfirm={remove}
        onCancel={() => setDeleting({ open: false, loading: false, problem: null })}
      >
        This action is irreversible.
      </ConfirmDialog>
    </div>
  );
}
