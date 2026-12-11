// Req 16: /admin/terms/new creates an academic term. Req 17: /admin/terms/:id/edit updates one.
// New: staged like the catalogue's "Add a course". Edit: laid out like "Edit course": back link, title, then the
// form's record sheet. The other terms are loaded too, because a term's dates must keep a gap to its neighbours.
// Saving opens the term's page with a message.
import { useNavigate, useParams } from 'react-router-dom';
import { ReviewHeader, ReviewLoading, ReviewUnavailable } from '../../components/requests/RequestReview';
import TermEditor from '../../components/terms/TermEditor';
import useBackLink from '../../hooks/useBackLink';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import { termStatus } from '../../constants/terms';

export default function AcademicTermFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    terms, loading, error, retry,
  } = useAcademicTerms();
  const editing = Boolean(id);
  // "Add a summer" on the summer courses page opens this form too: Back, Cancel and Save then return there.
  const { backTo, backLabel, backState, back } = useBackLink(editing ? `/admin/terms/${id}` : '/admin/terms', editing ? 'Back to term' : 'Back to terms');

  if (loading) return <><ReviewHeader backTo={backTo} backLabel={backLabel} /><ReviewLoading label="Loading the terms…" /></>;
  if (error) return <ReviewUnavailable backTo={backTo} title="Could not load the terms" message={error} onRetry={retry} />;
  const term = editing ? terms.find((t) => t._id === id) : null;
  if (editing && !term) return <ReviewUnavailable backTo="/admin/terms" title="Term not found" message="The link may be wrong." />;
  if (term && termStatus(term) === 'ended') {
    return <ReviewUnavailable backTo={backTo} title={`${term.name} has ended`} message="Ended terms are kept as they were and can no longer be edited." />;
  }

  const onCancel = () => navigate(backTo, { state: backState });
  const onSaved = (saved, message) => navigate(
    back?.to.startsWith('/admin/summer') && saved.season === 'summer' ? `/admin/summer?term=${saved._id}` : `/admin/terms/${saved._id}`,
    { replace: true, state: { flash: message } },
  );

  // New term: the staged form brings its own back link and title, like the catalogue's "Add a course".
  if (!editing) {
    return <TermEditor terms={terms} backTo={backTo} backLabel={backLabel} onCancel={onCancel} onSaved={onSaved} />;
  }

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader backTo={backTo} backLabel={backLabel} title={`Edit ${term.name}`} />
      <TermEditor
        term={term}
        terms={terms}
        onCancel={onCancel}
        onSaved={onSaved}
      />
    </div>
  );
}
