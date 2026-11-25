// Req 28: Coordinator creates standard schedule templates for normal students (major, semester, study group).
// Req 29: opens one to update it. Req 30: opens one to assign students to it.
// Same list layout as the other lists: status row, the shared filter bar (term, major, semester), one table.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import Button from '../../components/ui/OxfordButton';
import { textLinkClass } from '../../components/ui/oxford';
import { FilterBar, FilterSelect, ResultLine, StatusFilter } from '../../components/requests/RequestList';
import TemplatesTable from '../../components/templates/TemplatesTable';
import useScheduleTemplates from '../../hooks/useScheduleTemplates';
import { TEMPLATE_MAJORS, TEMPLATE_SEMESTERS } from '../../constants/templates';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Drafts' },
  { value: 'published', label: 'Published' },
];

const termOptionLabel = (t) => `${t.name}${t.isCurrent ? ' (current)' : ''}${new Date(t.termEnd) < new Date() ? ' (ended)' : ''}`;

export default function ScheduleTemplatesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const list = useScheduleTemplates();
  const {
    terms, termId, selectedTerm, termEnded, filters, templates, loading, hasResult,
  } = list;

  const [flash, setFlash] = useState(() => location.state?.flash || null);

  // The flash message is shown once, not again on refresh.
  useEffect(() => {
    if (location.state?.flash) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  // A new template starts from the major / semester being filtered, if any.
  const newTemplate = () => {
    const q = new URLSearchParams({ term: termId });
    if (filters.major) q.set('major', filters.major);
    if (filters.semester) q.set('semester', filters.semester);
    navigate(`/coordinator/templates/new?${q}`, { state: { from: location.search } });
  };

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h1 className="font-serif text-4xl font-semibold text-ink">Schedule Templates</h1>
      {terms.length > 0 && !termEnded && <Button icon={Plus} onClick={newTemplate}>New template</Button>}
    </div>
  );

  if (list.termsLoading) return <div className="space-y-6">{header}<p role="status" className="text-muted">Loading academic terms…</p></div>;
  if (list.termsError) {
    return (
      <div className="space-y-6">
        {header}
        <p role="alert" className="flex flex-wrap items-center gap-x-4 font-semibold text-maroon">{list.termsError}<button type="button" onClick={list.retryTerms} className={textLinkClass}>Try again</button></p>
      </div>
    );
  }
  if (!terms.length) {
    return <div className="space-y-6">{header}<p className="border-y border-rule py-4 text-muted">No academic terms yet. The Administrator has to create one before templates can be built for it.</p></div>;
  }

  const emptyText = list.hasFilters && list.allCount
    ? 'No templates match these filters.'
    : `No schedule templates in ${selectedTerm?.name} yet.${termEnded ? ' This term has ended.' : ' Create one per study group; its tutorials come from the slots tagged with that group on the Course Offerings page.'}`;

  return (
    <div className="space-y-6">
      {header}
      {termEnded && <p className="text-muted">{selectedTerm.name} has ended, so its templates are read-only.</p>}
      {flash && <p role="status" className="font-semibold text-emerald-800">{flash}</p>}

      <FilterBar
        label="Template filters"
        status={<StatusFilter label="Publication status" options={STATUS_OPTIONS} value={filters.status || 'all'} onChange={(value) => list.setFilter('status', value === 'all' ? '' : value)} />}
        fields={<>
          <FilterSelect
            label="Academic term"
            placeholder="Choose a term"
            value={termId}
            onChange={(value) => { setFlash(null); if (value) list.setTerm(value); }}
            options={terms.map((t) => ({ value: t._id, label: termOptionLabel(t) }))}
          />
          <FilterSelect label="Major" placeholder="All majors" value={filters.major} onChange={(value) => list.setFilter('major', value)} options={TEMPLATE_MAJORS} />
          <FilterSelect label="Semester" placeholder="All semesters" value={filters.semester} onChange={(value) => list.setFilter('semester', value)} options={TEMPLATE_SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }))} />
        </>}
        canClear={list.hasFilters}
        onClear={list.clearFilters}
      />

      <div className="space-y-3">
        <ResultLine loading={!hasResult || loading} count={templates.length} noun="template" hidden={Boolean(list.error)} />
        {list.error ? (
          <p role="alert" className="flex flex-wrap items-center gap-x-4 border-y border-rule py-4 font-semibold text-maroon">{list.error}<button type="button" onClick={list.reload} className={textLinkClass}>Try again</button></p>
        ) : !hasResult ? null : !templates.length ? (
          <p className="border-y border-rule py-4 text-muted">{emptyText}</p>
        ) : (
          <div className={loading ? 'opacity-60' : ''} aria-busy={loading}>
            <TemplatesTable templates={templates} linkTo={(t) => `/coordinator/templates/${t.id}`} state={{ from: location.search }} />
          </div>
        )}
      </div>
    </div>
  );
}
