// Sprint 3 B2 (Bachleor.md): one bachelor topic as a record sheet: supervision, description, details, skills,
// recommended courses and demand. Coordinator and Administrator act on it; which actions show (edit, publish,
// move to draft, withdraw, restore, delete) comes from the permissions the backend computes for the cycle's stage.
import { useCallback, useEffect, useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Archive, RotateCcw, Send, Trash2, Undo2 } from 'lucide-react';
import {
  Fact, Facts, Quote, RecordRow, RecordSheet, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import TransientStatus from '../../components/ui/TransientStatus';
import { controlClass, primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import useBackLink, { useCameFrom } from '../../hooks/useBackLink';
import useFlash from '../../hooks/useFlash';
import useAuth from '../../context/useAuth';
import { ROLES } from '../../constants/roles';
import { TOPIC_STATUS_LABELS, cyclePath, majorsText, seatsText } from '../../constants/bachelor';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';

function Person({ person, role }) {
  if (!person) return <span className="text-muted">None</span>;
  return (
    <span>
      {person.fullName}
      {person.email && <> · <a href={`mailto:${person.email}`} className="text-indigo-600 underline underline-offset-4">{person.email}</a></>}
      {person.isActive === false && <span className="ml-2 font-semibold text-[#9a6700]">(no longer active)</span>}
      <span className="sr-only"> ({role})</span>
    </span>
  );
}

export default function BachelorTopicPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const noteId = useId();
  const role = useAuth().user?.role;
  const [flash, setFlash] = useFlash();
  const [state, setState] = useState({ topic: null, loading: true, error: '', notFound: false });
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [dialog, setDialog] = useState(null); // 'withdraw' | 'delete'
  const [note, setNote] = useState('');

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      setState({ topic: await bachelorApi.getTopic(id), loading: false, error: '', notFound: false });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: errorMessage(err, 'Could not load the topic.'), notFound: err.response?.status === 404 }));
    }
  }, [id]);
  useEffect(() => { load({ quiet: true }); }, [load]); // starts in the loading state

  const { topic } = state;
  // Opened from the proposal it came from, Back returns to the proposal; otherwise to the cycle's topics.
  const { backTo, backLabel, backState } = useBackLink(topic && cyclePath(topic.cycle.id), topic && `Back to ${topic.cycle.term.name} topics`);
  const cameFrom = useCameFrom('Back to the topic');
  if (state.loading && !topic) return <><ReviewHeader backTo="/bachelor/cycles" backLabel="Back to bachelor cycles" /><ReviewLoading label="Loading the topic…" /></>;
  if (state.error && !topic) {
    return <ReviewUnavailable backTo="/bachelor/cycles" backLabel="Back to bachelor cycles" title={state.notFound ? 'Topic not found' : 'Could not load the topic'} message={state.notFound ? 'The link may be wrong, or the topic was deleted.' : state.error} onRetry={state.notFound ? undefined : load} />;
  }

  const p = topic.permissions;
  const released = topic.cycle.stage === 'released';
  const withdrawn = topic.status === 'withdrawn';

  // Runs one action, shows its message, and reloads the topic. Errors stay next to the buttons (or in the dialog).
  const act = async (name, call, { after } = {}) => {
    setBusy(name);
    setActionError('');
    try {
      const result = await call();
      if (after) { after(result); return; }
      setDialog(null);
      setNote('');
      setFlash(result.message);
      await load({ quiet: true });
    } catch (err) {
      setActionError(errorMessage(err, 'The action could not be completed.'));
    } finally {
      setBusy('');
    }
  };

  const actions = (
    <>
      {p.editable.length > 0 && <button type="button" onClick={() => navigate(`/bachelor/topics/${topic.id}/edit`)} disabled={Boolean(busy)} className={secondaryButtonClass}>Edit topic</button>}
      {p.statuses.includes('open') && (
        <button type="button" onClick={() => act('publish', () => bachelorApi.updateTopic(topic.id, { status: 'open' }))} disabled={Boolean(busy)} className={primaryButtonClass}>
          <Send aria-hidden="true" className="h-4 w-4" />{busy === 'publish' ? 'Publishing…' : 'Publish to students'}
        </button>
      )}
    </>
  );

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={topic.title}
        meta={[majorsText(topic.majors), topic.typeLabel, topic.locationLabel, seatsText(topic.capacity)]}
        status={{ value: topic.status, label: TOPIC_STATUS_LABELS[topic.status] }}
        actions={actions}
      />
      {flash && <TransientStatus message={flash} onDismiss={setFlash} />}
      {!dialog && actionError && <Alert>{actionError}</Alert>}
      {topic.status === 'draft' && <Alert variant="notice">Draft: students can't see this topic until it is published.</Alert>}
      {topic.flags.inactiveSupervisor && !withdrawn && (
        <Alert variant="warning">
          {topic.supervisor?.fullName || 'The supervisor'} is no longer active. Replace the supervisor
          {p.editable.includes('supervisor') && <> on the <Link to={`/bachelor/topics/${topic.id}/edit`} className="font-semibold text-indigo-600 underline underline-offset-4">edit page</Link></>}.
          Students who ranked or got this topic keep it.
        </Alert>
      )}
      {topic.cycle.permissions.topicsLocked && !withdrawn && !released && (
        <Alert variant="warning">The ranking deadline has passed: the title, supervisor, majors, type and location are locked. Capacity can only be raised.</Alert>
      )}

      <RecordSheet alignTop>
        <RecordRow label="Supervision">
          <Facts>
            <Fact label="Supervisor"><Person person={topic.supervisor} role="supervisor" /></Fact>
            <Fact label="Co-supervisor"><Person person={topic.coSupervisor} role="co-supervisor" /></Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Description">
          <Quote>{topic.description}</Quote>
        </RecordRow>
        <RecordRow label="Details">
          <Facts>
            <Fact label="Majors">{majorsText(topic.majors)}</Fact>
            <Fact label="Type">{topic.typeLabel}</Fact>
            <Fact label="Location">{topic.locationLabel}</Fact>
            {topic.partner && <Fact label="Partner">{topic.partner}</Fact>}
            <Fact label="Capacity">{seatsText(topic.capacity)}{released && <span className="text-muted"> · {topic.assignedCount} assigned</span>}</Fact>
            {topic.reservedFor && (
              <Fact label="Reserved for">
                {topic.reservedFor.fullName} ({topic.reservedFor.studentId})
                {topic.proposalId && role === ROLES.COORDINATOR && <> · <Link to={`/bachelor/proposals/${topic.proposalId}`} state={cameFrom} className="text-indigo-600 underline underline-offset-4">their proposal</Link></>}
              </Fact>
            )}
          </Facts>
        </RecordRow>
        <RecordRow label="Skills">
          {topic.skills.length ? (
            <ul className="flex flex-wrap gap-2" aria-label="Skills">
              {topic.skills.map((skill) => <li key={skill} className="rounded-sm border border-rule px-2 py-0.5 text-sm text-ink">{skill}</li>)}
            </ul>
          ) : <p className="text-muted">None listed</p>}
        </RecordRow>
        <RecordRow label="Courses">
          {topic.recommendedCourses.length ? (
            <ul className="space-y-1">
              {topic.recommendedCourses.map((c) => <li key={c.id}><span className="font-semibold text-ink">{c.code}</span> <span className="text-muted">{c.name}</span></li>)}
            </ul>
          ) : <p className="text-muted">No recommended courses</p>}
        </RecordRow>
        <RecordRow label="Demand">
          <Facts>
            <Fact label="Ranked first"><span className="tabular-nums">{topic.demand.firstChoice}</span> {topic.demand.firstChoice === 1 ? 'student' : 'students'}</Fact>
            <Fact label="Ranked anywhere"><span className="tabular-nums">{topic.demand.anywhere}</span> {topic.demand.anywhere === 1 ? 'student' : 'students'}</Fact>
          </Facts>
        </RecordRow>
        {topic.withdrawal && (
          <RecordRow label="Withdrawn">
            <p className="text-ink">{formatDeadline(topic.withdrawal.at)}{topic.withdrawal.by && ` by ${topic.withdrawal.by}`}</p>
            {topic.withdrawal.note && <Quote>{topic.withdrawal.note}</Quote>}
          </RecordRow>
        )}
        <RecordRow label="Record">
          <Facts>
            <Fact label="Created">{formatDeadline(topic.createdAt)}{topic.createdBy && ` by ${topic.createdBy}`}</Fact>
            <Fact label="Last changed">{formatDeadline(topic.updatedAt)}{topic.updatedBy && ` by ${topic.updatedBy}`}</Fact>
          </Facts>
        </RecordRow>
      </RecordSheet>

      {(p.statuses.includes('draft') || p.canWithdraw || p.canRestore || p.canDelete) && (
        <div className="flex flex-wrap justify-end gap-x-6 gap-y-2">
          {p.statuses.includes('draft') && (
            <button type="button" onClick={() => act('draft', () => bachelorApi.updateTopic(topic.id, { status: 'draft' }))} disabled={Boolean(busy)} className={textLinkClass}>
              <Undo2 aria-hidden="true" className="h-4 w-4" />{busy === 'draft' ? 'Moving…' : 'Move back to draft'}
            </button>
          )}
          {p.canRestore && (
            <button type="button" onClick={() => act('restore', () => bachelorApi.restoreTopic(topic.id))} disabled={Boolean(busy)} className={textLinkClass}>
              <RotateCcw aria-hidden="true" className="h-4 w-4" />{busy === 'restore' ? 'Restoring…' : 'Restore as draft'}
            </button>
          )}
          {p.canWithdraw && (
            <button type="button" onClick={() => { setActionError(''); setDialog('withdraw'); }} disabled={Boolean(busy)} className={`${textLinkClass} !text-maroon`}>
              <Archive aria-hidden="true" className="h-4 w-4" />Withdraw topic
            </button>
          )}
          {p.canDelete && (
            <button type="button" onClick={() => { setActionError(''); setDialog('delete'); }} disabled={Boolean(busy)} className={`${textLinkClass} !text-maroon`}>
              <Trash2 aria-hidden="true" className="h-4 w-4" />Delete draft
            </button>
          )}
        </div>
      )}

      <ConfirmDialog
        open={dialog === 'withdraw'}
        title={`Withdraw "${topic.title}"?`}
        confirmLabel="Withdraw topic"
        loading={busy === 'withdraw'}
        error={actionError}
        onConfirm={() => act('withdraw', () => bachelorApi.withdrawTopic(topic.id, note))}
        onCancel={() => { setDialog(null); setActionError(''); }}
      >
        <p>
          Students will no longer see it.
          {topic.demand.anywhere > 0
            ? ` It is in ${topic.demand.anywhere} student ${topic.demand.anywhere === 1 ? 'ranking' : 'rankings'}; it will be removed from them and the topics below it move up.`
            : ' Nobody has ranked it yet.'}
        </p>
        <label htmlFor={noteId} className="mt-4 block text-sm font-semibold text-ink">Reason <span className="font-normal text-muted">(optional)</span></label>
        <textarea id={noteId} rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={`${controlClass()} mt-1.5 resize-y py-2.5 leading-6`} />
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'delete'}
        title={`Delete "${topic.title}"?`}
        confirmLabel="Delete topic"
        loading={busy === 'delete'}
        error={actionError}
        onConfirm={() => act('delete', () => bachelorApi.deleteTopic(topic.id), {
          after: (result) => navigate(cyclePath(topic.cycle.id), { replace: true, state: { flash: result.message } }),
        })}
        onCancel={() => { setDialog(null); setActionError(''); }}
      >
        <p>No student has ranked this draft. Deleting it can't be undone.</p>
      </ConfirmDialog>
    </div>
  );
}
