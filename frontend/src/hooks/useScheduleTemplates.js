// Req 28-30: the schedule templates of one academic term, with filters. The term and filters live in the
// URL (?term=&status=&major=&semester=) so "Back to schedule templates" returns to the same view.
// A term has a few dozen templates at most, so they are loaded once and filtered here.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { termApi } from '../api/termApi';
import { scheduleGroupApi } from '../api/scheduleGroupApi';
import errorMessage from '../utils/errorMessage';
import { TEMPLATE_MAJORS, TEMPLATE_SEMESTERS, TEMPLATE_STATUS } from '../constants/templates';

const FILTER_KEYS = ['status', 'major', 'semester'];

// A hand-edited or old link must not leave the page stuck: unknown values are ignored.
const ALLOWED = {
  status: Object.values(TEMPLATE_STATUS),
  major: TEMPLATE_MAJORS.map((m) => m.value),
  semester: TEMPLATE_SEMESTERS.map(String),
};
const readFilter = (params, key) => {
  const value = params.get(key) || '';
  return ALLOWED[key].includes(value) ? value : '';
};

export default function useScheduleTemplates() {
  const [params, setParams] = useSearchParams();
  const [terms, setTerms] = useState({ list: [], loading: true, error: null });
  const [termsAttempt, setTermsAttempt] = useState(0);
  const [result, setResult] = useState({ key: null, groups: null, error: null });
  const [reloadCount, setReloadCount] = useState(0);

  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, readFilter(params, k)])), [params]);

  useEffect(() => {
    let cancelled = false;
    termApi.list()
      .then((list) => { if (!cancelled) setTerms({ list, loading: false, error: null }); })
      .catch((err) => { if (!cancelled) setTerms({ list: [], loading: false, error: errorMessage(err, 'Could not load the academic terms.') }); });
    return () => { cancelled = true; };
  }, [termsAttempt]);

  // The ?term= one if it exists, else the current term, else the newest one.
  const askedTerm = params.get('term');
  const termId = (terms.list.some((t) => t._id === askedTerm) ? askedTerm : null)
    || (terms.list.find((t) => t.isCurrent) || terms.list[0])?._id || '';
  const selectedTerm = terms.list.find((t) => t._id === termId) || null;
  const termEnded = Boolean(selectedTerm && new Date(selectedTerm.termEnd) < new Date());

  const setParam = useCallback((changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (termId) next.set('term', termId);
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      return next;
    }, { replace: true });
  }, [setParams, termId]);

  const key = `${termId}#${reloadCount}`;
  useEffect(() => {
    if (!termId) return undefined;
    let cancelled = false;
    scheduleGroupApi.list({ term: termId })
      .then((data) => { if (!cancelled) setResult({ key, groups: data.groups, error: null }); })
      .catch((err) => { if (!cancelled) setResult({ key, groups: null, error: errorMessage(err, 'Could not load the schedule templates.') }); });
    return () => { cancelled = true; };
  }, [termId, key]);

  const all = useMemo(() => result.groups ?? [], [result.groups]);
  const templates = useMemo(() => all.filter((g) => (!filters.status || g.status === filters.status)
    && (!filters.major || g.major === filters.major)
    && (!filters.semester || String(g.semester) === filters.semester)), [all, filters]);
  // Per-status counts for the status filter, within the major / semester filters (as on Course offerings).
  const counts = useMemo(() => {
    const scoped = all.filter((g) => (!filters.major || g.major === filters.major)
      && (!filters.semester || String(g.semester) === filters.semester));
    return {
      all: scoped.length,
      draft: scoped.filter((g) => g.status === 'draft').length,
      published: scoped.filter((g) => g.status === 'published').length,
    };
  }, [all, filters.major, filters.semester]);

  return {
    terms: terms.list,
    termsLoading: terms.loading,
    termsError: terms.error,
    retryTerms: () => { setTerms((t) => ({ ...t, loading: true, error: null })); setTermsAttempt((n) => n + 1); },
    termId,
    selectedTerm,
    termEnded,
    setTerm: (id) => setParams(id ? { term: id } : {}, { replace: true }),
    filters,
    setFilter: (name, value) => setParam({ [name]: value }),
    hasFilters: FILTER_KEYS.some((k) => filters[k]),
    clearFilters: () => setParam({ status: '', major: '', semester: '' }),
    allCount: all.length,
    counts,
    templates,
    // Previous results stay on screen (dimmed) while a reload runs; a new term starts from the spinner.
    hasResult: result.groups !== null && result.key?.split('#')[0] === termId,
    loading: Boolean(termId) && result.key !== key,
    error: result.key === key ? result.error : null,
    reload: () => setReloadCount((n) => n + 1),
  };
}
