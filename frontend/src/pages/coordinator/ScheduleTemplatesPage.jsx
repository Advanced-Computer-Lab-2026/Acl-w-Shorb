// Req 28: Coordinator creates standard schedule templates for normal students (major, semester, study group).
// Req 29: opens one to update it. Req 30: opens one to assign students to it.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Plus, CalendarRange, LayoutTemplate, Loader2, RotateCw, X, CheckCircle2, AlertCircle, Lock, FilterX,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import EmptyState from '../../components/ui/EmptyState';
import TemplatesTable from '../../components/templates/TemplatesTable';
import { inputClass } from '../../components/offerings/fieldStyles';
import useScheduleTemplates from '../../hooks/useScheduleTemplates';
import { TEMPLATE_MAJORS, TEMPLATE_SEMESTERS } from '../../constants/templates';

const STATUS_TABS = [
  { value: '', label: 'All' },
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
  const linkTo = (t) => `/coordinator/templates/${t.id}`;
  const openTemplate = (t) => navigate(linkTo(t), { state: { from: location.search } });

  const header = (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0 max-w-2xl">
        <h1 className="text-3xl font-bold text-gray-900">Schedule Templates</h1>
        <p className="mt-2 text-gray-500">Standard weekly schedules for normal students, one per study group of a major and semester, with a timetable for each of its tutorials. Students are assigned to a tutorial of a published template.</p>
      </div>
      {terms.length > 0 && (
        <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block sm:w-72">
            <span className="mb-1 block text-xs font-semibold text-gray-700">Academic term</span>
            <span className="relative block">
              <CalendarRange className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-600" />
              <select value={termId} onChange={(e) => { setFlash(null); list.setTerm(e.target.value); }} className={`${inputClass()} pl-9 font-semibold`}>
                {terms.map((t) => <option key={t._id} value={t._id}>{termOptionLabel(t)}</option>)}
              </select>
            </span>
          </label>
          {!termEnded && <div className="shrink-0 whitespace-nowrap"><Button icon={Plus} onClick={newTemplate}>New template</Button></div>}
        </div>
      )}
    </div>
  );

  if (list.termsLoading) {
    return (
      <div className="space-y-6">
        {header}
        <p className="flex items-center justify-center gap-2 py-16 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading academic terms...</p>
      </div>
    );
  }
  if (list.termsError) {
    return (
      <div className="space-y-6">
        {header}
        <Alert icon={AlertCircle}>{list.termsError}</Alert>
        <Button variant="secondary" icon={RotateCw} onClick={list.retryTerms}>Try again</Button>
      </div>
    );
  }
  if (!terms.length) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState icon={CalendarRange} title="No academic terms yet" description="The Administrator has to create an academic term before templates can be built for it." />
      </div>
    );
  }

  let body;
  if (list.error) {
    body = (
      <div className="space-y-4 p-6">
        <Alert icon={AlertCircle}>{list.error}</Alert>
        <Button variant="secondary" icon={RotateCw} onClick={list.reload}>Try again</Button>
      </div>
    );
  } else if (!hasResult) {
    body = <p className="flex items-center justify-center gap-2 py-16 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading schedule templates...</p>;
  } else if (!templates.length) {
    body = list.hasFilters && list.allCount ? (
      <div className="p-6">
        <EmptyState
          icon={FilterX}
          title="No templates match these filters"
          description="Try a different major, semester or status, or clear the filters."
          action={<Button variant="secondary" icon={FilterX} onClick={list.clearFilters}>Clear filters</Button>}
        />
      </div>
    ) : (
      <div className="p-6">
        <EmptyState
          icon={LayoutTemplate}
          title={`No schedule templates in ${selectedTerm?.name} yet`}
          description={termEnded ? 'This term has ended.' : 'Create one per study group of a major and semester. Its tutorials come from the slots tagged with that group on the Course Offerings page.'}
          action={!termEnded && <Button icon={Plus} onClick={newTemplate}>New template</Button>}
        />
      </div>
    );
  } else {
    body = (
      <div className={`transition-opacity ${loading ? 'pointer-events-none opacity-60' : ''}`} aria-busy={loading}>
        <TemplatesTable templates={templates} linkTo={linkTo} onOpen={openTemplate} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}

      {termEnded && (
        <Alert variant="warning" icon={Lock}>{selectedTerm.name} has ended, so its templates are read-only.</Alert>
      )}
      {flash && <Alert variant="success" icon={CheckCircle2}>{flash}</Alert>}

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-label="Schedule templates">
        <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:p-5 xl:flex-row xl:items-center xl:justify-between">
          <p className="text-sm text-gray-500" aria-live="polite">
            {hasResult ? `${templates.length} template${templates.length === 1 ? '' : 's'} in ${selectedTerm?.name}` : ' '}
            {loading && hasResult && <Loader2 className="ml-2 inline h-4 w-4 animate-spin text-indigo-600" />}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-xl bg-gray-100 p-1" role="group" aria-label="Publication status">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={filters.status === tab.value}
                  onClick={() => list.setFilter('status', tab.value)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    filters.status === tab.value ? 'bg-white text-indigo-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="w-36">
              <select value={filters.major} onChange={(e) => list.setFilter('major', e.target.value)} aria-label="Filter by major" className={inputClass()}>
                <option value="">All majors</option>
                {TEMPLATE_MAJORS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div className="w-40">
              <select value={filters.semester} onChange={(e) => list.setFilter('semester', e.target.value)} aria-label="Filter by semester" className={inputClass()}>
                <option value="">All semesters</option>
                {TEMPLATE_SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
              </select>
            </div>
            {/* Always rendered (hidden when unused) so the toolbar does not shift when filters change. */}
            <button
              type="button"
              onClick={list.clearFilters}
              disabled={!list.hasFilters}
              aria-hidden={!list.hasFilters}
              tabIndex={list.hasFilters ? 0 : -1}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-gray-500 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${list.hasFilters ? '' : 'invisible'}`}
            >
              <X className="h-4 w-4" /> Clear
            </button>
          </div>
        </div>
        {body}
      </section>
    </div>
  );
}
