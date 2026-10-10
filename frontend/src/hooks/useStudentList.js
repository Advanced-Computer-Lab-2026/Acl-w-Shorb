import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { userApi } from '../api/userApi';
import errorMessage from '../utils/errorMessage';

const FILTER_KEYS = ['studentType', 'advisor', 'major', 'semester', 'standing', 'status', 'blockingStep', 'accountStatus', 'advisingReason', 'pendingRequestType'];
const SEARCH_DELAY = 300; // ms after the last keystroke before the search reaches the URL (and the API)

export const useStudentList = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [result, setResult] = useState({ students: [], loading: true, error: null });
  const [revision, setRevision] = useState(0);
  const urlSearch = searchParams.get('search') || '';
  const filters = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) || '']));
  const query = searchParams.toString();

  // Req 51: the search box keeps its own text. Binding it straight to the URL dropped characters when
  // typing fast (the URL updates a frame later and reset the box). `pushed` is the value this hook last
  // wrote to the URL, so its own write landing keeps anything typed since, while any other URL change
  // (Reset, back/forward, a pasted link) replaces the box text.
  const [search, setSearch] = useState({ text: urlSearch, url: urlSearch, pushed: null });
  if (search.url !== urlSearch) {
    setSearch((s) => ({ text: urlSearch === s.pushed ? s.text : urlSearch, url: urlSearch, pushed: null }));
  }

  const updateFilter = useCallback((key, value) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  useEffect(() => {
    if (search.text === urlSearch) return undefined;
    const timer = setTimeout(() => {
      setSearch((s) => ({ ...s, pushed: search.text }));
      updateFilter('search', search.text);
    }, SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [search.text, urlSearch, updateFilter]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setResult((previous) => ({ ...previous, loading: true, error: null }));
      try {
        const response = await userApi.fetchStudents(Object.fromEntries(new URLSearchParams(query)), { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ students: response.data || [], loading: false, error: null });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ students: [], loading: false, error: errorMessage(error, 'Failed to fetch students') });
      }
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, revision]);

  // Req 52: filters can be combined and cleared; "Reset all filters" also clears the search.
  const hasFilters = Boolean(search.text || urlSearch) || FILTER_KEYS.some((key) => filters[key]);
  const resetFilters = () => {
    setSearch((s) => ({ ...s, text: '' })); // also drops text typed but not yet in the URL
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  return {
    ...result,
    searchQuery: search.text,
    setSearchQuery: (value) => setSearch((s) => ({ ...s, text: value })),
    filters,
    updateFilter,
    hasFilters,
    resetFilters,
    refresh: () => setRevision((value) => value + 1),
  };
};
