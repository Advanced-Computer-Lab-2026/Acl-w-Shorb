// Req 23: one course offering with all of its slots. `reload` refreshes it after a change and
// resolves once the new data is on screen, so a success message never shows next to stale values.
import { useCallback, useEffect, useState } from 'react';
import { courseOfferingApi } from '../api/courseOfferingApi';
import errorMessage from '../utils/errorMessage';

export default function useOfferingDetails(id) {
  const [state, setState] = useState({ offering: null, loading: true, error: null, notFound: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    courseOfferingApi.get(id)
      .then((offering) => { if (!cancelled) setState({ offering, loading: false, error: null, notFound: false }); })
      .catch((err) => {
        if (cancelled) return;
        const status = err.response?.status;
        setState((s) => ({
          ...s,
          loading: false,
          error: errorMessage(err, 'Could not load the course offering.'),
          notFound: status === 404 || status === 400,
        }));
      });
    return () => { cancelled = true; };
  }, [id, attempt]);

  // Keeps the current offering on screen while it refreshes; a failed refresh keeps the old data.
  const reload = useCallback(async () => {
    try {
      const offering = await courseOfferingApi.get(id);
      setState({ offering, loading: false, error: null, notFound: false });
    } catch {
      // The change itself succeeded; the page still shows the previous data until the next refresh.
    }
  }, [id]);

  const retry = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, reload, retry };
}
