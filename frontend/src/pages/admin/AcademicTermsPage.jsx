import TableLoading from '../../components/ui/TableLoading';
// Req 16: Administrator creates an academic term. Req 17: updates its dates and deadlines.
// The current term (the one everyone works in) changes by itself when the next term starts.
// Laid out like the course catalogue: title with "New term", then the table; a term opens its own page.
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import TermsTable from '../../components/terms/TermsTable';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';

export default function AcademicTermsPage() {
  const navigate = useNavigate();
  const {
    terms, loading, error, retry,
  } = useAcademicTerms();

  const current = terms.find((t) => t.isCurrent);
  const newTerm = () => navigate('/admin/terms/new');

  let body;
  if (loading) {
    body = null;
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
        No academic terms yet.
        <button type="button" onClick={newTerm} className={textLinkClass}>Create the first term</button>
      </p>
    );
  } else {
    body = <TermsTable terms={terms} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Academic terms"
        actions={<button type="button" onClick={newTerm} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />New term</button>}
      />
      {!loading && !error && terms.length > 0 && !current && (
        <p className="text-maroon">No term is current yet. One becomes current by itself within a few minutes; reload the page.</p>
      )}
      <TableLoading loading={loading} initialHeight={310}>{body}</TableLoading>
    </div>
  );
}
