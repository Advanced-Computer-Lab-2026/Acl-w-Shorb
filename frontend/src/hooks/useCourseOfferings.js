// Req 23: course offerings of one academic term, with filters. The term and filters live in the URL
// (?term=&status=&major=&semester=&q=) so "Back to course offerings" returns to the same view.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { courseOfferingApi } from '../api/courseOfferingApi';
import errorMessage from '../utils/errorMessage';
import { ELIGIBLE_MAJORS, OFFERING_STATUS, SEMESTERS } from '../constants/courseOfferings';

const FILTER_KEYS = ['status', 'major', 'semester', 'q'];

// A hand-edited or old link must not leave the page stuck on an error: unknown values are ignored.
const ALLOWED = {
  status: Object.values(OFFERING_STATUS),
  major: ELIGIBLE_MAJORS.map((m) => m.value).filter((v) => v !== 'ALL'),
  semester: SEMESTERS.map(String),
};
const readFilter = (params, key) => {
  const value = params.get(key) || '';
  return !ALLOWED[key] || ALLOWED[key].includes(value) ? value : '';
};

export default function useCourseOfferings() {
  const [params, setParams] = useSearchParams();
  const [terms, setTerms] = useState({ list: [], loading: true, error: null });
  const [termsAttempt, setTermsAttempt] = useState(0);
  const [result, setResult] = useState({ key: null, data: null, error: null });
  const [reloadCount, setReloadCount] = useState(0);

  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, readFilter(params, k)])), [params]);
  const [searchText, setSearchText] = useState(filters.q);

  useEffect(() => {
    let cancelled = false;
    courseOfferingApi.listTerms()
      .then((list) => { if (!cancelled) setTerms({ list, loading: false, error: null }); })
      .catch((err) => { if (!cancelled) setTerms({ list: [], loading: false, error: errorMessage(err, 'Could not load the academic terms.') }); });
    return () => { cancelled = true; };
  }, [termsAttempt]);

  // The ?term= one if it exists, else the current term, else the newest one.
  const askedTerm = params.get('term');
  const termId = (terms.list.some((t) => t._id === askedTerm) ? askedTerm : null)
    || (terms.list.find((t) => t.isCurrent) || terms.list[0])?._id || '';
  const selectedTerm = terms.list.find((t) => t._id === termId) || null;

  const setParam = useCallback((changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (termId) next.set('term', termId);
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      if (!('page' in changes)) next.delete('page'); // any filter change starts again at page 1
      return next;
    }, { replace: true });
  }, [setParams, termId]);

  // Search is typed freely and applied 300 ms after the last key stroke.
  useEffect(() => {
    if (searchText.trim() === filters.q) return undefined;
    const timer = setTimeout(() => setParam({ q: searchText.trim() }), 300);
    return () => clearTimeout(timer);
  }, [searchText, filters.q, setParam]);

  const query = useMemo(() => {
    // Status is filtered below, not by the API, so the status tabs can show their counts.
    const q = { term: termId };
    if (filters.major) q.major = filters.major;
    if (filters.semester) q.semester = filters.semester;
    if (filters.q) q.search = filters.q;
    return q;
  }, [termId, filters]);
  const key = `${JSON.stringify(query)}#${reloadCount}`;

  useEffect(() => {
    if (!query.term) return undefined;
    let cancelled = false;
    courseOfferingApi.list(query)
      .then((data) => { if (!cancelled) setResult({ key, data, error: null }); })
      .catch((err) => { if (!cancelled) setResult({ key, data: null, error: errorMessage(err, 'Could not load the course offerings.') }); });
    return () => { cancelled = true; };
  }, [query, key]);

  // Previous results stay on screen (dimmed) while the next ones load.
  const loading = Boolean(termId) && result.key !== key;
  const hasFilters = FILTER_KEYS.some((k) => filters[k]);
  const all = result.data?.offerings ?? [];
  // Page in the URL (1-based), so returning from an offering shows the same page.
  const pageIndex = Math.max(0, (Number.parseInt(params.get('page'), 10) || 1) - 1);
  const counts = {
    all: all.length,
    draft: all.filter((o) => o.status === OFFERING_STATUS.DRAFT).length,
    published: all.filter((o) => o.status === OFFERING_STATUS.PUBLISHED).length,
  };

  return {
    terms: terms.list,
    termsLoading: terms.loading,
    termsError: terms.error,
    retryTerms: () => { setTerms((t) => ({ ...t, loading: true, error: null })); setTermsAttempt((n) => n + 1); },
    termId,
    selectedTerm,
    setTerm: (id) => setParams(id ? { term: id } : {}, { replace: true }),
    pageIndex,
    setPageIndex: (index) => setParam({ page: index > 0 ? String(index + 1) : '' }),
    filters,
    setFilter: (name, value) => setParam({ [name]: value }),
    searchText,
    setSearchText,
    hasFilters,
    clearFilters: () => { setSearchText(''); setParam({ status: '', major: '', semester: '', q: '' }); },
    offerings: filters.status ? all.filter((o) => o.status === filters.status) : all,
    counts,
    hasResult: Boolean(result.data) && result.data.term?._id === termId,
    loading,
    error: result.key === key ? result.error : null,
    reload: () => setReloadCount((n) => n + 1),
  };
}
