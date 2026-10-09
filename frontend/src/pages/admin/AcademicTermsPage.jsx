// Req 16: Administrator creates an academic term. Req 17: updates its dates and deadlines.
// Also marks which term is the current one (everyone works in the current term).
import { useState } from 'react';
import {
  Plus, CalendarRange, Loader2, RotateCw, CheckCircle2, AlertCircle, Star,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { ProblemText } from '../../components/ui/ProblemAlert';
import TermsTable from '../../components/terms/TermsTable';
import TermFormDialog from '../../components/terms/TermFormDialog';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import { termApi } from '../../api/termApi';
import { toProblem } from '../../utils/errorMessage';

export default function AcademicTermsPage() {
  const {
    terms, loading, error, reload, retry,
  } = useAcademicTerms();
  const [success, setSuccess] = useState(null);
  const [form, setForm] = useState(null); // { term? } — no term = create
  const [makeCurrent, setMakeCurrent] = useState(null);
  const [currentState, setCurrentState] = useState({ loading: false, error: null });

  const current = terms.find((t) => t.isCurrent);

  // Refreshes the list first, so the success message appears together with the new data.
  const done = async (message) => {
    await reload();
    setSuccess(message);
  };

  const confirmMakeCurrent = async () => {
    setCurrentState({ loading: true, error: null });
    try {
      const term = await termApi.update(makeCurrent._id, { isCurrent: true });
      await done(`${term.name} is now the current term.`);
      setMakeCurrent(null);
      setCurrentState({ loading: false, error: null });
    } catch (err) {
      setCurrentState({ loading: false, error: toProblem(err, 'Could not change the current term.') });
    }
  };

  const header = (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 max-w-2xl">
        <h1 className="text-3xl font-bold text-gray-900">Academic Terms</h1>
        <p className="mt-2 text-gray-500">Each term&apos;s dates, plus the advising and swap deadlines. Actions are blocked once their deadline passes.</p>
      </div>
      {!loading && !error && (
        <div className="shrink-0 whitespace-nowrap">
          <Button icon={Plus} onClick={() => { setSuccess(null); setForm({}); }}>New term</Button>
        </div>
      )}
    </div>
  );

  let body;
  if (loading) {
    body = <p className="flex items-center justify-center gap-2 py-16 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading academic terms...</p>;
  } else if (error) {
    body = (
      <div className="space-y-4">
        <Alert icon={AlertCircle}>{error}</Alert>
        <Button variant="secondary" icon={RotateCw} onClick={retry}>Try again</Button>
      </div>
    );
  } else if (!terms.length) {
    body = (
      <EmptyState
        icon={CalendarRange}
        title="No academic terms yet"
        description="Create the first term to start offering courses and building schedules."
        action={<Button icon={Plus} onClick={() => setForm({})}>New term</Button>}
      />
    );
  } else {
    body = (
      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-label="Academic terms">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4 sm:p-5">
          <p className="text-sm text-gray-500">
            {terms.length} term{terms.length === 1 ? '' : 's'}
            {current && <> · current term: <span className="font-semibold text-gray-900">{current.name}</span></>}
          </p>
        </div>
        <TermsTable
          terms={terms}
          onEdit={(term) => { setSuccess(null); setForm({ term }); }}
          onMakeCurrent={(term) => { setSuccess(null); setMakeCurrent(term); }}
        />
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {header}
      {!loading && !error && terms.length > 0 && !current && (
        <Alert variant="warning" icon={AlertCircle}>No term is marked as current. Set one as current so students and staff can work in it.</Alert>
      )}
      {success && <Alert variant="success" icon={CheckCircle2}>{success}</Alert>}
      {body}

      {form && (
        <TermFormDialog
          term={form.term}
          terms={terms}
          onClose={() => setForm(null)}
          onSaved={async (message) => { await done(message); setForm(null); }}
        />
      )}

      <ConfirmDialog
        open={Boolean(makeCurrent)}
        title={makeCurrent ? `Make ${makeCurrent.name} the current term?` : ''}
        confirmLabel="Set as current"
        confirmVariant="primary"
        icon={Star}
        loading={currentState.loading}
        error={currentState.error && <ProblemText problem={currentState.error} />}
        onConfirm={confirmMakeCurrent}
        onCancel={() => { setMakeCurrent(null); setCurrentState({ loading: false, error: null }); }}
      >
        {current ? `${current.name} stops being the current term. ` : ''}
        Students, advisors and coordinators will work in {makeCurrent?.name}, and its deadlines apply.
      </ConfirmDialog>
    </div>
  );
}
