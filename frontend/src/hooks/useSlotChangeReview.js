import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { listStaffSlotChangeRequests } from '../api/slotChangeApi';
import { reviewDateError, updateReviewQuery } from '../utils/slotChangeReview';
import { listQuery } from '../utils/requestStatus';
import errorMessage from '../utils/errorMessage';

// defaultStatus: the status shown when the URL has none (see utils/requestStatus.js).
export default function useSlotChangeReview({ defaultStatus } = {}) {
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const urlSearch = params.get('search') || '';
  const [draft, setDraft] = useState({ text: urlSearch, url: urlSearch, pushed: null });
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ requests: [], total: 0, totalPages: 0, page: 1, pageSize: 25, loading: true, error: '' });
  if (draft.url !== urlSearch) setDraft((current) => ({ text: current.pushed === urlSearch ? current.text : urlSearch, url: urlSearch, pushed: null }));
  const dateError = reviewDateError(params.get('submittedFrom'), params.get('submittedTo'));

  useEffect(() => {
    if (draft.text === urlSearch) return;
    const timer = setTimeout(() => {
      setDraft((current) => ({ ...current, pushed: draft.text }));
      setParams((previous) => updateReviewQuery(previous, 'search', draft.text), { replace: true });
    }, 300);
    return () => clearTimeout(timer);
  }, [draft.text, urlSearch, setParams]);

  useEffect(() => {
    if (dateError) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setResult((current) => ({ ...current, loading: true, error: '' }));
      try {
        const data = await listStaffSlotChangeRequests(listQuery(new URLSearchParams(query), 'status', defaultStatus), { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ ...data, loading: false, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ requests: [], total: 0, totalPages: 0, page: 1, pageSize: 25, loading: false, error: errorMessage(error, 'Could not load slot-change requests. Try again.') });
      }
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, revision, dateError, defaultStatus]);

  return {
    ...result, loading: !dateError && result.loading, error: dateError ? '' : result.error, dateError, params, search: draft.text,
    setSearch: (text) => setDraft((current) => ({ ...current, text })),
    update: (key, value) => setParams((previous) => updateReviewQuery(previous, key, value), { replace: key !== 'page' }),
    refresh: () => setRevision((current) => current + 1),
    reset: () => { setDraft((current) => ({ ...current, text: '', pushed: '' })); setParams({}, { replace: true }); },
  };
}
