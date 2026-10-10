// Req 16: Administrator creates an academic term. Req 17: updates its dates and deadlines.
// The current term (the one everyone works in) changes by itself when the next term starts.
import { useState } from 'react';
import {
  Plus, CalendarRange, Loader2, RotateCw, CheckCircle2, AlertCircle,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import TermsTable from '../../components/terms/TermsTable';
import TermFormDialog from '../../components/terms/TermFormDialog';
import useAcademicTerms from '../../hooks/useAcademicTerms';

export default function AcademicTermsPage() {
  const {
    terms, loading, error, reload, retry,
  } = useAcademicTerms();
  const [success, setSuccess] = useState(null);
  const [form, setForm] = useState(null); // { term? } — no term = create

  const current = terms.find((t) => t.isCurrent);

  // Refreshes the list first, so the success message appears together with the new data.
  const done = async (message) => {
    await reload();
    setSuccess(message);
  };

  const header = (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 max-w-2xl">
        <h1 className="text-3xl font-bold text-gray-900">Academic Terms</h1>
        <p className="mt-2 text-gray-500">Each term&apos;s dates, plus the advising and swap deadlines. Actions are blocked once their deadline passes, and a term becomes the current term by itself when it starts.</p>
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
        />
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {header}
      {!loading && !error && terms.length > 0 && !current && (
        <Alert variant="warning" icon={AlertCircle}>No term is current yet. The server picks it automatically within a few minutes; reload the page.</Alert>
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

    </div>
  );
}
