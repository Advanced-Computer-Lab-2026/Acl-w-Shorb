// Req 28: Coordinator creates standard schedule templates for normal students (major, semester, study group).
// Req 29: opens one to update it. Req 30: opens one to assign students to it.
// Laid out like the admin lists (Course offerings): serif title with the action, the filter bar, the status
// filter, then the table card.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CalendarRange, Plus } from 'lucide-react';
import FilterBar from '../../components/ui/FilterBar';
import PageHeader from '../../components/ui/PageHeader';
import TransientStatus from '../../components/ui/TransientStatus';
import { SelectField } from '../../components/ui/FormFields';
import { StatusFilter } from '../../components/requests/RequestList';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import TemplatesTable from '../../components/templates/TemplatesTable';
import useScheduleTemplates from '../../hooks/useScheduleTemplates';
import { TEMPLATE_MAJORS, semestersForSeason } from '../../constants/templates';
import '../../components/ui/DataCard.css';

const termOptionLabel = (t) => `${t.name}${t.isCurrent ? ' (current)' : ''}${new Date(t.termEnd) < new Date() ? ' (ended)' : ''}`;

export default function ScheduleTemplatesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const list = useScheduleTemplates();
  const {
    terms, termId, selectedTerm, termEnded, filters, templates, counts, loading, hasResult,
  } = list;

  const [flash, setFlash] = useState(() => location.state?.flash || null);

  // The flash message is shown once, not again on refresh.
  useEffect(() => {
    if (location.state?.flash) navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, navigate]);

  // A new template starts from the major / semester being filtered, if any.
  const autoCreateTemplates = () => {
    const q = new URLSearchParams({ term: termId });
    if (filters.major) q.set('major', filters.major);
    if (filters.semester) q.set('semester', filters.semester);
    navigate(`/coordinator/templates/auto-create?${q}`, { state: { from: location.search } });
  };

  const newTemplate = () => {
    const q = new URLSearchParams({ term: termId });
    if (filters.major) q.set('major', filters.major);
    if (filters.semester) q.set('semester', filters.semester);
    navigate(`/coordinator/templates/new?${q}`, { state: { from: location.search } });
  };

  const header = (
    <PageHeader
      title="Schedule templates"
      actions={terms.length > 0 && !termEnded && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={autoCreateTemplates} className={secondaryButtonClass}><CalendarRange aria-hidden="true" className="h-4 w-4" />Auto-create templates</button>
          <button type="button" onClick={newTemplate} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />New template</button>
        </div>
      )}
    />
  );

  if (list.termsLoading) return <div className="space-y-6">{header}<p role="status" className="text-muted">Loading academic terms…</p></div>;
  if (list.termsError) {
    return (
      <div className="space-y-6">
        {header}
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
          {list.termsError}
          <button type="button" onClick={list.retryTerms} className={textLinkClass}>Try again</button>
        </p>
      </div>
    );
  }
  if (!terms.length) {
    return <div className="space-y-6">{header}<p className="text-muted">No academic terms yet. The Administrator has to create one before templates can be built for it.</p></div>;
  }

  let body;
  if (list.error) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {list.error}
        <button type="button" onClick={list.reload} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (!hasResult) {
    body = <p role="status" className="text-muted">Loading schedule templates…</p>;
  } else if (!templates.length) {
    body = list.hasFilters && list.allCount ? (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        No templates match these filters.
        <button type="button" onClick={list.clearFilters} className={textLinkClass}>Clear filters</button>
      </p>
    ) : (
      <div className="data-card space-y-1">
        <p className="font-semibold text-ink">No schedule templates in {selectedTerm?.name} yet.</p>
        <p className="text-muted">
          {termEnded
            ? 'This term has ended.'
            : 'Create one per study group; its tutorials come from the slots tagged with that group on the Course Offerings page.'}
        </p>
      </div>
    );
  } else {
    body = <TemplatesTable templates={templates} loading={loading} linkTo={(t) => `/coordinator/templates/${t.id}`} state={{ from: location.search }} />;
  }

  return (
    <div className="space-y-6">
      {header}

      <FilterBar label="Template filters" onClear={list.hasFilters ? list.clearFilters : undefined}>
        <SelectField
          appearance="filter"
          label="Term"
          value={termId}
          onChange={(value) => { setFlash(null); if (value) list.setTerm(value); }}
          options={terms.map((t) => ({ value: t._id, label: termOptionLabel(t) }))}
        />
        <SelectField appearance="filter" label="Major" value={filters.major} onChange={(v) => list.setFilter('major', v)} options={TEMPLATE_MAJORS} placeholder="Any major" />
        <SelectField appearance="filter" label="Semester" value={filters.semester} onChange={(v) => list.setFilter('semester', v)} options={semestersForSeason(selectedTerm?.season).map((s) => ({ value: String(s), label: `Semester ${s}` }))} placeholder="Any semester" />
      </FilterBar>

      {termEnded && <p className="text-muted">{selectedTerm.name} has ended, so its templates are read-only.</p>}
      {flash && <TransientStatus message={flash} onDismiss={setFlash} />}

      <div className="flex min-h-11 flex-wrap items-center gap-x-6 gap-y-3">
        <StatusFilter
          label="Publication status"
          value={filters.status}
          onChange={(v) => list.setFilter('status', v)}
          options={[
            { value: '', label: hasResult ? `All (${counts.all})` : 'All' },
            { value: 'draft', label: hasResult ? `Drafts (${counts.draft})` : 'Drafts' },
            { value: 'published', label: hasResult ? `Published (${counts.published})` : 'Published' },
          ]}
        />
      </div>

      {body}
    </div>
  );
}
