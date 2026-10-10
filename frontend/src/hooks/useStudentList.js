import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { userApi } from '../api/userApi';
import errorMessage from '../utils/errorMessage';

const FILTER_KEYS = ['studentType', 'advisor', 'major', 'semester', 'standing', 'status', 'blockingStep', 'accountStatus', 'advisingReason', 'pendingRequestType'];

export const useStudentList = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [result, setResult] = useState({ students: [], loading: true, error: null });
  const [revision, setRevision] = useState(0);
  const searchQuery = searchParams.get('search') || '';
  const filters = Object.fromEntries(FILTER_KEYS.map((key) => [key, searchParams.get(key) || '']));
  const query = searchParams.toString();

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
    }, 400);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, revision]);

  const updateFilter = (key, value) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  };

  // Req 52: filters can be combined and cleared; "Reset all filters" also clears the search.
  const hasFilters = Boolean(searchQuery) || FILTER_KEYS.some((key) => filters[key]);
  const resetFilters = () => setSearchParams(new URLSearchParams(), { replace: true });

  return {
    ...result,
    searchQuery,
    setSearchQuery: (value) => updateFilter('search', value),
    filters,
    updateFilter,
    hasFilters,
    resetFilters,
    refresh: () => setRevision((value) => value + 1),
  };
};
