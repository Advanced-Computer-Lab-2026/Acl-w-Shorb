// Req 16: Administrator creates an academic term. Req 17: updates its dates and deadlines.
// The current term (the one everyone works in) changes by itself when the next term starts.
// Laid out like Course offerings: serif title with the main action, then the table card.
import { useState } from 'react';
import { Plus } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import TransientStatus from '../../components/ui/TransientStatus';
import TermsTable from '../../components/terms/TermsTable';
import TermFormDialog from '../../components/terms/TermFormDialog';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';

export default function AcademicTermsPage() {
  const {
    terms, loading, error, reload, retry,
  } = useAcademicTerms();
  const [success, setSuccess] = useState(null);
  const [form, setForm] = useState(null); // { term? } — no term = create

  const current = terms.find((t) => t.isCurrent);
  const openForm = (term) => { setSuccess(null); setForm(term ? { term } : {}); };

  let body;
  if (loading) {
    body = <p role="status" className="text-muted">Loading academic terms…</p>;
  } else if (error) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {error}
        <button type="button" onClick={retry} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (!terms.length) {
    body = (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        No academic terms yet. Courses are offered and schedules built per term.
        <button type="button" onClick={() => openForm()} className={textLinkClass}>Create the first term</button>
      </p>
    );
  } else {
    body = <TermsTable terms={terms} onEdit={openForm} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Academic terms"
        actions={!loading && !error && (
          <button type="button" onClick={() => openForm()} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />New term</button>
        )}
      />

      {!loading && !error && terms.length > 0 && !current && (
        <p className="text-maroon">No term is current yet. One becomes current by itself within a few minutes; reload the page.</p>
      )}
      {success && <TransientStatus message={success} onDismiss={setSuccess} />}
      {body}

      {form && (
        <TermFormDialog
          term={form.term}
          terms={terms}
          onClose={() => setForm(null)}
          onSaved={async (message) => { await reload(); setSuccess(message); setForm(null); }}
        />
      )}
    </div>
  );
}
