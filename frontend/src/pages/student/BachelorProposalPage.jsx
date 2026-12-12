// Sprint 3 B5 (Bachleor.md): the student's own topic proposal. Shows the current proposal and its status (pending:
// edit or withdraw; accepted: the reserved topic; rejected / withdrawn / revoked: the Coordinator's note), earlier
// proposals, and the form to propose one while proposals are open. Only one pending or accepted proposal at a time.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCameFrom } from '../../hooks/useBackLink';
import { Pencil, Plus, Undo2 } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { StatusText } from '../../components/requests/RequestList';
import { Fact, Facts, Quote } from '../../components/requests/RequestReview';
import ProposalForm from '../../components/bachelor/ProposalForm';
import { emptyProposal, proposalBody, proposalToValues } from '../../components/bachelor/proposalValues';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/DataCard.css';

const NEXT_STEP = {
  pending: 'The Coordinator will accept or reject it. You can still rank topics as a backup.',
  accepted: 'It is now your reserved bachelor topic, so you don\'t need to rank.',
  rejected: 'You can rank topics, and propose another idea while proposals are open.',
  withdrawn: 'You withdrew it.',
  revoked: 'It is no longer reserved for you. Rank the topics you want.',
};

function ProposalCard({ proposal, actions }) {
  return (
    <article className="data-card space-y-3 sm:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="font-serif text-2xl font-semibold text-ink">{proposal.title}</h2>
        <p className="font-semibold"><StatusText status={proposal.status} label={proposal.statusLabel} /></p>
      </header>
      <p className="text-muted">{NEXT_STEP[proposal.status]}</p>
      {proposal.decision?.note && (
        <div className="border-l-2 border-indigo-600 pl-3">
          <p className="text-sm font-semibold text-ink">Coordinator&apos;s note{proposal.decision.by ? ` (${proposal.decision.by.fullName})` : ''}</p>
          <Quote>{proposal.decision.note}</Quote>
        </div>
      )}
      <Facts>
        <Fact label="Supervisor">{proposal.supervisor?.fullName || '—'}{proposal.coSupervisor && ` with ${proposal.coSupervisor.fullName}`}</Fact>
        <Fact label="Kind">{proposal.typeLabel} · {proposal.locationLabel}{proposal.partner ? ` · ${proposal.partner}` : ''}</Fact>
        <Fact label="Submitted">{formatDeadline(proposal.submittedAt)}</Fact>
      </Facts>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-indigo-600">Description and motivation</summary>
        <div className="mt-2 space-y-3"><Quote>{proposal.description}</Quote><Quote>{proposal.motivation}</Quote></div>
      </details>
      {actions && <div className="flex flex-wrap gap-3 pt-1">{actions}</div>}
    </article>
  );
}

export default function BachelorProposalPage() {
  const cameFrom = useCameFrom('Back to my proposal');
  const [state, setState] = useState({ data: null, options: null, loading: true, error: '', status: null });
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState('view'); // 'view' | 'new' | 'edit'
  const [flash, setFlash] = useState('');
  const [withdrawing, setWithdrawing] = useState({ open: false, busy: false, error: '' });

  useEffect(() => {
    let cancelled = false;
    Promise.all([bachelorApi.myProposals(), bachelorApi.proposalOptions()])
      .then(([data, options]) => { if (!cancelled) setState({ data, options, loading: false, error: '', status: null }); })
      .catch((err) => { if (!cancelled) setState({ data: null, options: null, loading: false, error: errorMessage(err, 'Could not load your proposal.'), status: err.response?.status }); });
    return () => { cancelled = true; };
  }, [attempt]);
  // Back to the top after a save, so the success message (above the proposal) is seen.
  const reload = (message) => { setFlash(message); setMode('view'); setAttempt((n) => n + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const shell = (children) => <PageShell title="My topic proposal" backTo="/student/bachelor" backLabel="Back to bachelor topics" description={state.data ? `Propose your own bachelor topic. Proposals close on ${formatDeadline(state.data.cycle.proposalDeadline)}.` : undefined}>{children}</PageShell>;
  if (state.loading && !state.data) return shell(<p role="status" className="text-muted">Loading…</p>);
  if (state.error) {
    return shell(state.status === 403 || state.status === 404 ? <Alert variant="notice">{state.error}</Alert> : (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {state.error}
        <button type="button" onClick={() => { setState((s) => ({ ...s, loading: true, error: '' })); setAttempt((n) => n + 1); }} className={textLinkClass}>Try again</button>
      </p>
    ));
  }

  const { data, options } = state;
  const current = data.proposals.find((p) => p.status === 'pending' || p.status === 'accepted');
  const earlier = data.proposals.filter((p) => p !== current);

  if (mode === 'new' || (mode === 'edit' && current)) {
    const editing = mode === 'edit';
    return shell(
      <ProposalForm
        initial={editing ? proposalToValues(current) : emptyProposal()}
        options={options}
        submitLabel={editing ? 'Save changes' : 'Send to the Coordinator'}
        onCancel={() => setMode('view')}
        onSubmit={async (body) => {
          let result;
          if (editing) {
            // Send only what changed, compared in the same shape the form sends.
            const before = proposalBody(proposalToValues(current));
            const changed = Object.fromEntries(Object.entries(body).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])));
            result = await bachelorApi.editProposal(current.id, changed);
          } else result = await bachelorApi.submitProposal(body);
          reload(result.message);
        }}
      />,
    );
  }

  const withdraw = async () => {
    setWithdrawing((w) => ({ ...w, busy: true, error: '' }));
    try {
      const result = await bachelorApi.withdrawProposal(current.id);
      setWithdrawing({ open: false, busy: false, error: '' });
      reload(result.message);
    } catch (err) {
      setWithdrawing({ open: true, busy: false, error: errorMessage(err, 'Could not withdraw the proposal.') });
    }
  };

  return shell(
    <div className="space-y-6">
      {flash && <p role="status" className="font-semibold text-emerald-800">{flash}</p>}
      {current ? (
        <ProposalCard
          proposal={current}
          actions={current.status === 'pending' && data.canEdit ? (
            <>
              <button type="button" onClick={() => { setFlash(''); setMode('edit'); }} className={secondaryButtonClass}><Pencil aria-hidden="true" className="h-4 w-4" />Edit</button>
              <button type="button" onClick={() => setWithdrawing({ open: true, busy: false, error: '' })} className={`${textLinkClass} !text-maroon`}><Undo2 aria-hidden="true" className="h-4 w-4" />Withdraw</button>
            </>
          ) : current.status === 'accepted' && current.topicId ? (
            <Link to={`/student/bachelor/topics/${current.topicId}`} state={cameFrom} className={primaryButtonClass}>Open your reserved topic</Link>
          ) : null}
        />
      ) : data.canSubmit ? (
        <section className="data-card flex flex-wrap items-center justify-between gap-4 sm:p-6">
          <div className="max-w-prose">
            <h2 className="font-serif text-2xl font-semibold text-ink">Have your own idea?</h2>
            <p className="mt-1 text-muted">
              Propose it with a supervisor you have talked to. If the Coordinator accepts it, it is reserved for you. While it is waiting, rank topics as a backup.
            </p>
          </div>
          <button type="button" onClick={() => { setFlash(''); setMode('new'); }} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />Propose a topic</button>
        </section>
      ) : (
        <Alert variant="notice">{data.cannotSubmit}</Alert>
      )}

      {earlier.length > 0 && (
        <section aria-labelledby="earlier" className="space-y-3">
          <h2 id="earlier" className="font-serif text-xl font-semibold text-ink">Earlier proposals</h2>
          {earlier.map((p) => <ProposalCard key={p.id} proposal={p} />)}
        </section>
      )}
      <p><Link to="/student/bachelor/ranking" className={textLinkClass}>Go to my ranking</Link></p>

      <ConfirmDialog
        open={withdrawing.open}
        title={`Withdraw "${current?.title}"?`}
        confirmLabel="Withdraw proposal"
        loading={withdrawing.busy}
        error={withdrawing.error}
        onConfirm={withdraw}
        onCancel={() => setWithdrawing({ open: false, busy: false, error: '' })}
      >
        <p>The Coordinator will no longer review it. You can propose another idea before {formatDeadline(data.cycle.proposalDeadline)}.</p>
      </ConfirmDialog>
    </div>,
  );
}
