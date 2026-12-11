// Sprint 3 B5 (Bachleor.md): the Coordinator reviews one topic proposal, laid out like every request the
// Coordinator decides (components/requests/RequestReview.jsx): the student and their standing, the idea, the
// supervision (with the supervisor's load), the motivation, then the decision. Accepting may fix the title or
// description and creates a topic reserved for the student; rejecting needs a note; an accepted proposal can be
// revoked before release (note required). The backend refuses what isn't allowed and explains why.
import { useEffect, useId, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import useBackLink, { useCameFrom } from '../../hooks/useBackLink';
import { Undo2 } from 'lucide-react';
import {
  DecisionActions, DecisionForm, DecisionProblem, DecisionRecord, Fact, Facts, HistoryDetails, Quote, RecordRow, RecordSheet,
  ReviewHeader, ReviewLoading, ReviewUnavailable, StudentLinks,
} from '../../components/requests/RequestReview';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { TextField } from '../../components/ui/FormFields';
import { controlClass, fieldLabelClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import { formatDeadline } from '../../constants/terms';
import { gpaText } from '../../constants/bachelor';
import errorMessage from '../../utils/errorMessage';

export default function BachelorProposalReviewPage() {
  const { id } = useParams();
  const location = useLocation();
  const descriptionId = useId();
  const [state, setState] = useState({ proposal: null, loading: true, error: '', notFound: false });
  const [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState({ title: '', description: '', note: '' });
  const [noteError, setNoteError] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState('');
  const [revoke, setRevoke] = useState({ open: false, note: '', busy: false, error: '' });

  useEffect(() => {
    let cancelled = false;
    bachelorApi.getProposal(id)
      .then((proposal) => {
        if (cancelled) return;
        setState({ proposal, loading: false, error: '', notFound: false });
        setForm({ title: proposal.title, description: proposal.description, note: '' });
      })
      .catch((err) => { if (!cancelled) setState({ proposal: null, loading: false, error: errorMessage(err, 'Could not load the proposal.'), notFound: err.response?.status === 404 }); });
    return () => { cancelled = true; };
  }, [id, attempt]);

  const p = state.proposal;
  const { backTo, backLabel, backState, back } = useBackLink(p ? `/bachelor/cycles/${p.cycleId}/proposals${location.state?.listSearch || ''}` : '/bachelor/cycles', 'Back to proposals');
  const cameFrom = useCameFrom('Back to the proposal');
  if (state.loading) return <><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} /><ReviewLoading label="Loading the proposal…" /></>;
  if (state.error) {
    return <ReviewUnavailable backTo={backTo} backLabel={back ? backLabel : 'Back to bachelor cycles'} title={state.notFound ? 'Proposal not found' : 'Could not load the proposal'} message={state.notFound ? 'The link may be wrong.' : state.error} onRetry={state.notFound ? undefined : () => { setState((s) => ({ ...s, loading: true })); setAttempt((n) => n + 1); }} />;
  }

  const decide = async (decision) => {
    setProblem('');
    setSaved('');
    if (decision === 'rejected' && !form.note.trim()) { setNoteError('A note is required to reject: tell the student why.'); return; }
    setNoteError('');
    setBusy(true);
    try {
      const body = { decision, note: form.note.trim() };
      if (decision === 'accepted') { body.title = form.title; body.description = form.description; }
      const result = await bachelorApi.decideProposal(p.id, body);
      setState((s) => ({ ...s, proposal: result.proposal }));
      setSaved(result.message);
    } catch (err) {
      setProblem(errorMessage(err, 'The decision could not be saved.'));
    } finally {
      setBusy(false);
    }
  };
  const doRevoke = async () => {
    if (!revoke.note.trim()) { setRevoke((r) => ({ ...r, error: 'A note is required: tell the student why.' })); return; }
    setRevoke((r) => ({ ...r, busy: true, error: '' }));
    try {
      const result = await bachelorApi.revokeProposal(p.id, revoke.note.trim());
      setState((s) => ({ ...s, proposal: result.proposal }));
      setSaved(result.message);
      setRevoke({ open: false, note: '', busy: false, error: '' });
    } catch (err) {
      setRevoke((r) => ({ ...r, busy: false, error: errorMessage(err, 'Could not revoke the proposal.') }));
    }
  };

  const info = p.studentInfo;
  const edited = p.canDecide && (form.title.trim() !== p.title || form.description.trim() !== p.description);
  const outcome = { accepted: 'Accepted: the topic is reserved for the student', rejected: 'Rejected', withdrawn: 'Withdrawn by the student', revoked: 'Revoked after being accepted' }[p.status];

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={p.title}
        meta={[p.student.fullName, p.student.studentId, p.major, p.termName]}
        status={{ value: p.status, label: p.statusLabel }}
      />
      {saved && (
        <div role="status" className="space-y-1">
          <p className="font-semibold text-emerald-800">{saved}</p>
          <p className="flex flex-wrap gap-x-6">
            {p.topicId && p.status === 'accepted' && <Link to={`/bachelor/topics/${p.topicId}`} state={cameFrom} className={textLinkClass}>Open the reserved topic</Link>}
            <Link to={backTo} state={backState} className={textLinkClass}>{backLabel}</Link>
          </p>
        </div>
      )}

      <RecordSheet alignTop>
        <RecordRow label="Student">
          <Facts>
            <Fact label="Student">{p.student.fullName} ({p.student.studentId})</Fact>
            {info && <Fact label="Programme">{p.major}, semester {info.currentSemester}, {info.studentType} student</Fact>}
            {info && <Fact label="GPA"><span className="tabular-nums">{info.gpa == null ? 'Not recorded' : gpaText(info.gpa)}</span></Fact>}
            {info && <Fact label="Takes part">{info.eligible ? 'Yes' : <span className="text-maroon">No: {info.eligibilityReason}</span>}</Fact>}
          </Facts>
          {info?.studentType === 'advising' && <StudentLinks studentId={p.student.id} links={['profile', 'academic-history']} />}
        </RecordRow>
        <RecordRow label="The idea">
          <Quote>{p.description}</Quote>
          <Facts>
            <Fact label="Kind">{p.typeLabel} · {p.locationLabel}{p.partner ? ` · ${p.partner}` : ''}</Fact>
            {p.skills.length > 0 && <Fact label="Skills">{p.skills.join(', ')}</Fact>}
            <Fact label="Submitted">{formatDeadline(p.submittedAt)}</Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Supervision">
          <Facts>
            <Fact label="Supervisor">
              {p.supervisor?.fullName}{p.supervisor?.isActive === false && <span className="font-semibold text-[#9a6700]"> (no longer active)</span>}
              {/* Only useful before deciding: afterwards the count includes this proposal itself. */}
              {p.canDecide && <span className="block text-sm text-muted">
                {p.supervisorLoad.current
                  ? `Already supervising ${p.supervisorLoad.current} accepted ${p.supervisorLoad.current === 1 ? 'proposal' : 'proposals'} in this cycle`
                  : 'No accepted proposals with this supervisor in this cycle yet'}{p.supervisorLoad.max ? ` (limit ${p.supervisorLoad.max})` : ''}.
              </span>}
            </Fact>
            <Fact label="Co-supervisor">{p.coSupervisor?.fullName || <span className="text-muted">None</span>}</Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Motivation">
          <Quote>{p.motivation}</Quote>
        </RecordRow>
        <RecordRow label="Decision">
          {p.canDecide ? (
            <div className="max-w-3xl space-y-4">
              {p.acceptProblem && <Alert variant="warning">It can't be accepted now: {p.acceptProblem}</Alert>}
              <p className="text-sm text-muted">Before accepting you can fix the title or description; the topic is created with these.</p>
              <TextField appearance="portal" label="Topic title" value={form.title} onChange={(v) => setForm((f) => ({ ...f, title: v }))} disabled={busy} maxLength={150} />
              <div className="space-y-1">
                <label htmlFor={descriptionId} className={fieldLabelClass}>Topic description</label>
                <textarea id={descriptionId} rows={4} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} disabled={busy} maxLength={3000} className={`${controlClass()} resize-y py-2.5 leading-6`} />
              </div>
              <DecisionForm note={form.note} onNote={(v) => { setForm((f) => ({ ...f, note: v })); setNoteError(''); }} noteError={noteError} noteRequired={false} busy={busy} />
              <p className="text-sm text-muted">The note is optional to accept and required to reject. The student sees it.</p>
              <DecisionProblem>{problem}</DecisionProblem>
              <DecisionActions
                approveLabel={edited ? 'Accept with changes' : 'Accept'}
                onApprove={() => decide('accepted')}
                onReject={() => decide('rejected')}
                busy={busy}
                approveDisabled={Boolean(p.acceptProblem)}
              />
            </div>
          ) : (
            <div className="space-y-3">
              <DecisionRecord outcome={outcome} by={p.decision?.by?.fullName} at={p.decision?.at ? formatDeadline(p.decision.at) : null} note={p.decision?.note} />
              <p className="flex flex-wrap gap-x-6">
                {p.topicId && p.status === 'accepted' && <Link to={`/bachelor/topics/${p.topicId}`} state={cameFrom} className={textLinkClass}>Open the reserved topic</Link>}
                {p.canRevoke && (
                  <button type="button" onClick={() => setRevoke({ open: true, note: '', busy: false, error: '' })} className={`${textLinkClass} !text-maroon`}>
                    <Undo2 aria-hidden="true" className="h-4 w-4" />Revoke acceptance
                  </button>
                )}
              </p>
            </div>
          )}
        </RecordRow>
      </RecordSheet>

      <HistoryDetails events={p.history.map((h, i) => ({
        key: i,
        title: { pending: i === 0 ? 'Submitted' : 'Edited by the student', accepted: 'Accepted', rejected: 'Rejected', withdrawn: 'Withdrawn', revoked: 'Revoked' }[h.to] || h.to,
        by: h.by?.fullName,
        at: formatDeadline(h.at),
        note: h.note && !['Proposal submitted', 'Proposal edited'].includes(h.note) ? h.note : null,
      }))}
      />

      <ConfirmDialog
        open={revoke.open}
        title={`Revoke "${p.title}"?`}
        confirmLabel="Revoke acceptance"
        loading={revoke.busy}
        error={revoke.error}
        onConfirm={doRevoke}
        onCancel={() => setRevoke({ open: false, note: '', busy: false, error: '' })}
      >
        <p>The reserved topic is withdrawn and {p.student.fullName} goes back to ranking topics. They are notified with your note.</p>
        <label htmlFor="revoke-note" className="mt-4 block text-sm font-semibold text-ink">Note to the student <span className="font-normal text-muted">(required)</span></label>
        <textarea id="revoke-note" rows={3} maxLength={2000} value={revoke.note} onChange={(e) => setRevoke((r) => ({ ...r, note: e.target.value, error: '' }))} className={`${controlClass()} mt-1.5 resize-y py-2.5 leading-6`} />
      </ConfirmDialog>
    </div>
  );
}
