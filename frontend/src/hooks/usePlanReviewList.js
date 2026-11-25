// Req 110-112: the Coordinator's list of graduation plans. Search, filters and page live in the URL so the plan page
// can link back to the same results (same behaviour as useRemovalRequests). Search is debounced; requests are abortable.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { graduationPlanApi } from '../api/graduationPlanApi';
import { dateRangeError, updateListQuery } from '../utils/advising';
import { listQuery } from '../utils/requestStatus';
import errorMessage from '../utils/errorMessage';

const EMPTY = { plans: [], total: 0, totalPages: 0, page: 1, pageSize: 25 };

// defaultStatus: the status shown when the URL has none (see utils/requestStatus.js).
export default function usePlanReviewList({ defaultStatus } = {}) {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const urlSearch = params.get('search') || '';
  const [draft, setDraft] = useState({ text: urlSearch, url: urlSearch, pushed: null });
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ ...EMPTY, loading: true, error: '' });
  // Back/forward or a reset changes the URL: show its search text unless we pushed it ourselves.
  if (draft.url !== urlSearch) setDraft((current) => ({ text: current.pushed === urlSearch ? current.text : urlSearch, url: urlSearch, pushed: null }));
  const dateError = dateRangeError(params.get('from'), params.get('to'));

  useEffect(() => {
    if (draft.text === urlSearch) return undefined;
    const timer = setTimeout(() => {
      setDraft((current) => ({ ...current, pushed: draft.text.trim() }));
      setParams((previous) => updateListQuery(previous, 'search', draft.text.trim()), { replace: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [draft.text, urlSearch, setParams]);

  useEffect(() => {
    if (dateError) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setResult((current) => ({ ...current, loading: true, error: '' }));
      try {
        const data = await graduationPlanApi.listForReview(listQuery(new URLSearchParams(query), 'status', defaultStatus), { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ ...data, loading: false, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ ...EMPTY, loading: false, error: errorMessage(error, 'Could not load graduation plans. Try again.') });
      }
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, revision, dateError, defaultStatus]);

  return {
    ...result,
    loading: !dateError && result.loading,
    error: dateError ? '' : result.error,
    dateError,
    params,
    search: draft.text,
    setSearch: (text) => setDraft((current) => ({ ...current, text })),
    update: (key, value) => setParams((previous) => updateListQuery(previous, key, value), { replace: key !== 'page' }),
    refresh: () => setRevision((current) => current + 1),
    reset: () => { setDraft((current) => ({ ...current, text: '', pushed: '' })); setParams({}, { replace: true }); },
  };
}
