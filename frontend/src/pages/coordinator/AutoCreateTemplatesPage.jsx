// Dedicated Oxford page for Coordinators to auto-create standard schedule templates for normal students.
// Discovers tagged study groups without templates yet, picks optimal conflict-free lectures across all
// tutorials, lets the Coordinator inspect timetables inline, and creates selected drafts (or publishes ready ones).
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check, ChevronRight, Loader2, RefreshCw,
} from 'lucide-react';
import BackLink from '../../components/ui/BackLink';
import PageHeader from '../../components/ui/PageHeader';
import FilterBar from '../../components/ui/FilterBar';
import Button from '../../components/ui/OxfordButton';
import { SelectField } from '../../components/ui/FormFields';
import { textLinkClass } from '../../components/ui/oxford';
import TemplateIssues from '../../components/templates/TemplateIssues';
import TutorialTimetables from '../../components/templates/TutorialTimetables';
import { tutorialRange } from '../../components/templates/templateForm';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import { termApi } from '../../api/termApi';
import { TEMPLATE_MAJORS, semestersForSeason } from '../../constants/templates';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const LIST = '/coordinator/templates';
const STATUS_COPY = {
  ready: { label: 'Ready to publish', cls: 'text-emerald-800' },
  draft_with_warnings: { label: 'Draft (warnings)', cls: 'text-ink' },
  blocked: { label: 'Blocked by issues', cls: 'text-maroon' },
};

const groupKey = (g) => `${g.major}:${g.semester}:${g.groupNumber}`;

function formatIdle(minutes) {
  const total = Number(minutes || 0);
  if (total <= 0) return 'No gaps';
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m avg gaps`;
  return h > 0 ? `${h}h avg gaps` : `${m}m avg gaps`;
}

export default function AutoCreateTemplatesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const [from] = useState(() => location.state?.from ?? null);

  const [terms, setTerms] = useState([]);
  const [termsLoading, setTermsLoading] = useState(true);
  const [termsError, setTermsError] = useState('');

  const termParam = params.get('term') || '';
  const major = TEMPLATE_MAJORS.some((m) => m.value === params.get('major')) ? params.get('major') : '';
  const selectedTerm = terms.find((t) => t._id === termParam) || terms.find((t) => t.isCurrent) || terms[0] || null;
  const termId = selectedTerm?._id || '';
  const semesterChoices = semestersForSeason(selectedTerm?.season);
  const semester = semesterChoices.map(String).includes(params.get('semester')) ? params.get('semester') : '';
  const termEnded = Boolean(selectedTerm?.termEnd && new Date(selectedTerm.termEnd) < new Date());

  const [preview, setPreview] = useState({ loading: false, data: null, error: '' });
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [expandedKey, setExpandedKey] = useState(null);
  const [autoPublish, setAutoPublish] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const abortRef = useRef(null);

  const [termsAttempt, setTermsAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    termApi.list()
      .then((list) => {
        if (!cancelled) {
          setTerms(Array.isArray(list) ? list : []);
          setTermsError('');
          setTermsLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTermsError(errorMessage(err, 'Could not load academic terms.'));
          setTermsLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [termsAttempt]);

  const loadTerms = () => {
    setTermsLoading(true);
    setTermsError('');
    setTermsAttempt((n) => n + 1);
  };

  const loadPreview = useCallback(async () => {
    if (!termId) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPreview((prev) => ({ ...prev, loading: true, error: '' }));
    setSaveError('');
    try {
      const data = await scheduleGroupApi.autoCreatePreview({
        term: termId,
        ...(major ? { major } : {}),
        ...(semester ? { semester: Number(semester) } : {}),
      }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setPreview({ loading: false, data, error: '' });
      setExpandedKey(null);
      setSelectedKeys((data.groups || []).filter((g) => g.status !== 'blocked').map(groupKey));
    } catch (err) {
      if (controller.signal.aborted) return;
      setPreview({ loading: false, data: null, error: errorMessage(err, 'Could not scan study groups for auto-creation.') });
    }
  }, [major, semester, termId]);

  useEffect(() => {
    if (!termId) return undefined;
    const timer = setTimeout(() => { loadPreview(); }, 0);
    return () => { clearTimeout(timer); abortRef.current?.abort(); };
  }, [loadPreview, termId]);

  const setFilter = (name, value) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value) next.set(name, value); else next.delete(name);
    if (name === 'term') next.delete('semester');
    return next;
  }, { replace: true });

  const groups = preview.data?.groups || [];
  const selectableGroups = groups.filter((g) => g.status !== 'blocked');
  const chosenGroups = selectableGroups.filter((g) => selectedKeys.includes(groupKey(g)));
  const readyChosenCount = chosenGroups.filter((g) => g.status === 'ready').length;

  const toggleGroup = (key) => setSelectedKeys((prev) => (
    prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
  ));
  const toggleAll = () => setSelectedKeys((prev) => (
    prev.length === selectableGroups.length ? [] : selectableGroups.map(groupKey)
  ));

  const handleCreate = async () => {
    if (!chosenGroups.length || termEnded) return;
    setSaving(true);
    setSaveError('');
    try {
      const result = await scheduleGroupApi.autoCreateApply({
        term: termId,
        autoPublish,
        groups: chosenGroups.map((g) => ({
          major: g.major,
          semester: g.semester,
          groupNumber: g.groupNumber,
          label: g.label,
          lectures: g.lectures,
        })),
      });
      const targetQuery = from ?? (termId ? `?term=${termId}` : '');
      navigate(`${LIST}${targetQuery}`, {
        state: {
          flash: result.skipped?.length
            ? `${result.message} ${result.skipped.length} group${result.skipped.length === 1 ? ' was' : 's were'} skipped.`
            : result.message,
        },
      });
    } catch (err) {
      setSaveError(errorMessage(err, 'Could not create the selected templates.'));
      setSaving(false);
    }
  };

  const backTo = `${LIST}${from ?? (termId ? `?term=${termId}` : '')}`;

  return (
    <div className="space-y-6">
      <BackLink to={backTo}>Back to schedule templates</BackLink>

      <PageHeader
        title="Auto-create schedule templates"
        subtitle="Scan tagged study groups without templates yet, pick conflict-free lectures across all tutorials, and create drafts in one step."
        actions={(
          <Button
            size="sm"
            variant="secondary"
            icon={RefreshCw}
            loading={preview.loading}
            loadingText="Scanning…"
            disabled={!termId || saving}
            onClick={loadPreview}
          >
            Refresh groups
          </Button>
        )}
      />

      {termsLoading ? (
        <p role="status" className="text-muted">Loading academic terms…</p>
      ) : termsError ? (
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
          {termsError}
          <button type="button" onClick={loadTerms} className={textLinkClass}>Try again</button>
        </p>
      ) : (
        <>
          <FilterBar
            label="Cohort filters"
            onClear={major || semester ? () => setParams(termId ? { term: termId } : {}, { replace: true }) : undefined}
          >
            <SelectField
              appearance="filter"
              label="Term"
              value={termId}
              onChange={(v) => setFilter('term', v)}
              options={terms.map((t) => ({ value: t._id, label: `${t.name}${t.isCurrent ? ' (current)' : ''}` }))}
            />
            <SelectField
              appearance="filter"
              label="Major"
              value={major}
              onChange={(v) => setFilter('major', v)}
              options={TEMPLATE_MAJORS}
              placeholder="All majors"
            />
            <SelectField
              appearance="filter"
              label="Semester"
              value={semester}
              onChange={(v) => setFilter('semester', v)}
              options={semesterChoices.map((s) => ({ value: String(s), label: `Semester ${s}` }))}
              placeholder="All semesters"
            />
          </FilterBar>

          {termEnded && (
            <p className="font-semibold text-maroon">{selectedTerm?.name} has ended, so new templates cannot be created for it.</p>
          )}

          {preview.loading && !preview.data && (
            <p role="status" className="flex items-center gap-2 text-muted">
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              Scanning tagged study groups and resolving lectures…
            </p>
          )}

          {preview.error && (
            <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
              {preview.error}
              <button type="button" onClick={loadPreview} className={textLinkClass}>Try again</button>
            </p>
          )}

          {preview.data && (
            <>
              <p className="text-sm text-muted tabular-nums" aria-live="polite">
                <strong className="font-semibold text-ink">{preview.data.summary.total}</strong> missing study {preview.data.summary.total === 1 ? 'group' : 'groups'} found
                {' · '}{preview.data.summary.ready} ready to publish
                {' · '}{preview.data.summary.draftWithWarnings} with draft warnings
                {' · '}{preview.data.summary.blocked} blocked
                {preview.data.existingCount > 0 && ` · ${preview.data.existingCount} already have templates`}
              </p>

              {!groups.length ? (
                <div className="data-card space-y-1">
                  <p className="font-semibold text-ink">No missing study-group templates found for this selection.</p>
                  <p className="text-muted">
                    Every study group with tagged slots in {preview.data.term.name} already has a template, or no slots have been tagged with a study group on the Course Offerings page yet.
                  </p>
                </div>
              ) : (
                <div className="data-card record-table-surface overflow-x-auto !p-0" role="region" aria-label="Study groups to auto-create" tabIndex={0}>
                  <table className="record-table min-w-[46rem]">
                    <caption className="sr-only">Study groups without templates yet and their auto-selected lectures</caption>
                    <thead>
                      <tr>
                        <th scope="col">
                          <label className="flex cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={selectableGroups.length > 0 && selectedKeys.length === selectableGroups.length}
                              disabled={!selectableGroups.length || saving || termEnded}
                              onChange={toggleAll}
                              className="h-4 w-4 accent-indigo-600"
                              aria-label="Select all creatable study groups"
                            />
                            Study group
                          </label>
                        </th>
                        <th scope="col">Tutorials</th>
                        <th scope="col" className="!text-center">Courses</th>
                        <th scope="col">Timetable</th>
                        <th scope="col">Status</th>
                        <th scope="col"><span className="sr-only">Preview</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {groups.map((g) => {
                        const key = groupKey(g);
                        const blocked = g.status === 'blocked';
                        const checked = selectedKeys.includes(key);
                        const isOpen = expandedKey === key;
                        const statusMeta = STATUS_COPY[g.status] || STATUS_COPY.draft_with_warnings;
                        return (
                          <Fragment key={key}>
                            <tr className={checked ? 'bg-indigo-50/40' : undefined}>
                              <th scope="row" className="!font-normal">
                                <label className={`flex items-center gap-2.5 ${blocked ? 'opacity-55' : 'cursor-pointer'}`}>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={blocked || saving || termEnded}
                                    onChange={() => toggleGroup(key)}
                                    className="h-4 w-4 shrink-0 accent-indigo-600"
                                  />
                                  <span className="font-semibold text-ink">{g.label}</span>
                                </label>
                              </th>
                              <td className="text-sm text-ink">{tutorialRange(g.tutorialNumbers)}</td>
                              <td className="!text-center tabular-nums">{g.courseCount}</td>
                              <td className="text-sm text-muted tabular-nums">
                                {g.metrics?.avgCampusDays ?? '—'} avg days · {formatIdle(g.metrics?.avgIdleMinutes)}
                              </td>
                              <td className={`text-sm font-semibold ${statusMeta.cls}`}>
                                {statusMeta.label}
                              </td>
                              <td className="data-end whitespace-nowrap">
                                <button
                                  type="button"
                                  aria-expanded={isOpen}
                                  onClick={() => setExpandedKey(isOpen ? null : key)}
                                  className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2"
                                >
                                  <ChevronRight aria-hidden="true" className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                                  {isOpen ? 'Hide preview' : 'Preview'}
                                </button>
                              </td>
                            </tr>
                            {isOpen && (
                              <tr>
                                <td colSpan={6} className="bg-[#fafbfd] !p-5">
                                  <div className="space-y-4">
                                    {g.validation?.issues?.length > 0 && (
                                      <TemplateIssues issues={g.validation.issues} />
                                    )}
                                    <TutorialTimetables tutorials={g.tutorials || []} />
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {selectableGroups.length > 0 && !termEnded && (
                <div className="space-y-4 border-t border-rule pt-4">
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink">
                    <input
                      type="checkbox"
                      checked={autoPublish}
                      disabled={saving}
                      onChange={(e) => setAutoPublish(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
                    />
                    <span>
                      <span className="font-semibold">Publish complete clash-free templates immediately</span>
                      <span className="block text-muted">
                        Templates with warnings are always saved as Drafts so you can review or edit them manually before publishing.
                      </span>
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      {saveError && <p role="alert" className="text-sm font-semibold text-maroon">{saveError}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <Button variant="secondary" disabled={saving} onClick={() => navigate(backTo)}>
                        Cancel
                      </Button>
                      <Button
                        icon={Check}
                        disabled={!chosenGroups.length}
                        loading={saving}
                        loadingText="Creating…"
                        onClick={handleCreate}
                      >
                        {autoPublish && readyChosenCount > 0
                          ? `Create ${chosenGroups.length} template${chosenGroups.length === 1 ? '' : 's'} (${readyChosenCount} published)`
                          : `Create ${chosenGroups.length} draft template${chosenGroups.length === 1 ? '' : 's'}`}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
