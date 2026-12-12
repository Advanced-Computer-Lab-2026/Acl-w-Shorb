// Req 23: one course offering with all of its details and lecture / tutorial / lab groups.
// Req 25: each part links to its setup step to edit it. Req 26: delete the offering. Req 27: publish / unpublish.
// Laid out like the financial record page: title, term and status, the main action (Publish / Unpublish /
// Continue setup) beside the status, then one record sheet. Delete sits at the bottom, away from Publish.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import ButtonWithBlockers from '../../components/ui/ButtonWithBlockers';
import TransientStatus from '../../components/ui/TransientStatus';
import { ProblemText } from '../../components/ui/ProblemAlert';
import OfferingRecord from '../../components/offerings/OfferingRecord';
import {
  Fact, Facts, RecordRow, ReviewHeader,
} from '../../components/requests/RequestReview';
import { nextOpenStep, publishBlockers, setupPath } from '../../components/offerings/offeringSteps';
import useBackLink from '../../hooks/useBackLink';
import useOfferingDetails from '../../hooks/useOfferingDetails';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import { OFFERING_STATUS, SLOT_TYPES, SLOT_TYPE_LABELS } from '../../constants/courseOfferings';
import {
  primaryButtonClass, secondaryButtonClass, textLinkClass,
} from '../../components/ui/oxford';

const formatDate = (value) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));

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
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: { from: location.state.from, back: location.state.back } });
  }, [location, navigate]);

  const listTo = `/admin/offerings${from ?? (offering ? `?term=${offering.term._id}` : '')}`;
  const { backTo, backLabel, backState, back: cameFrom } = useBackLink(listTo, 'Back to course offerings');
  const origin = cameFrom && { back: cameFrom }; // kept while the offering is set up
  const back = <Link to={backTo} state={backState} className={textLinkClass}><ArrowLeft aria-hidden="true" className="h-4 w-4" />{backLabel}</Link>;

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
      navigate(listTo, { state: { flash: message } });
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
    mainAction = <Link to={setupPath(id, nextOpenStep(offering))} state={origin} className={primaryButtonClass}>Continue setup</Link>;
  }

  // Published offerings show when they were published; drafts when the draft was started.
  const since = published
    ? offering.publishedAt && `Published ${formatDate(offering.publishedAt)}`
    : offering.createdAt && `Draft started ${formatDate(offering.createdAt)}`;
  const weekly = SLOT_TYPES.filter((t) => course.contactHours?.[t]).map((t) => `${SLOT_TYPE_LABELS[t]} ${course.contactHours[t]}h`).join(' · ');

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={`${offering.courseCode} ${course?.name || ''}`}
        meta={[offering.term.name, since, readOnly && 'Read-only: the term has ended', loading && 'Refreshing…']}
        status={{ value: published ? 'published' : 'draft', label: published ? 'Published' : 'Draft' }}
        actions={mainAction}
      />

      {(success || problem || (!readOnly && blockers.length > 0) || offering.warnings.length > 0) && (
        <div className="space-y-2">
          {success && <TransientStatus message={success} onDismiss={setSuccess} />}
          {problem && <div role="alert" className="max-w-prose text-maroon"><ProblemText problem={problem} /></div>}
          {!readOnly && blockers.length > 0 && (
            <p className={published ? 'font-semibold text-maroon' : 'text-ink'}>
              {published ? `${blockers.length} problem${blockers.length === 1 ? '' : 's'} to fix.` : `${blockers.length} thing${blockers.length === 1 ? '' : 's'} left before it can be published.`}
              {' '}<Link to={setupPath(id, 'review')} state={origin} className={textLinkClass}>See what&apos;s left</Link>
            </p>
          )}
          {offering.warnings.map((w) => <p key={w} className="text-sm text-muted">{w}</p>)}
        </div>
      )}

      <OfferingRecord
        linkState={origin}
        offering={offering}
        editable={!readOnly}
        before={(
          <RecordRow label="Course">
            <Facts>
              <Fact label="Credit hours"><span className="tabular-nums">{course.creditHours}</span></Fact>
              <Fact label="Weekly hours">{weekly || 'None'}</Fact>
              <Fact label="Seats left">
                {sections.length
                  ? <span className="tabular-nums">{totals.left.toLocaleString()} <span className="text-muted">of {totals.capacity.toLocaleString()}</span></span>
                  : <span className="text-muted">No classes yet</span>}
              </Fact>
            </Facts>
          </RecordRow>
        )}
      />

      {/* Kept apart from Publish (top right) so the two are never clicked by mistake. */}
      {!readOnly && (
        <div className="flex justify-start border-t border-rule pt-4">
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
      )}

      <ConfirmDialog
        compact
        open={deleting.open}
        title={`Delete ${offering.courseCode}?`}
        confirmLabel="Delete offering"
        loading={deleting.loading}
        confirmDisabled={deleteBlockers.length > 0}
        error={deleting.problem && <ProblemText problem={deleting.problem} />}
        onConfirm={remove}
        onCancel={() => setDeleting({ open: false, loading: false, problem: null })}
      >
        {sections.length
          ? `It and its ${sections.length} class${sections.length === 1 ? '' : 'es'} will be removed from ${offering.term.name}. This can’t be undone.`
          : `It will be removed from ${offering.term.name}. This can’t be undone.`}
      </ConfirmDialog>
    </div>
  );
}
