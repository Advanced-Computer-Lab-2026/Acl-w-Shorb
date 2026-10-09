// Reqs 16, 17: every academic term. `reload` refreshes the list after a change and resolves once the
// new data is on screen, so a success message never shows next to stale values.
import { useCallback, useEffect, useState } from 'react';
import { termApi } from '../api/termApi';
import errorMessage from '../utils/errorMessage';

export default function useAcademicTerms() {
  const [state, setState] = useState({ terms: [], loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    termApi.list()
      .then((terms) => { if (!cancelled) setState({ terms, loading: false, error: null }); })
      .catch((err) => { if (!cancelled) setState({ terms: [], loading: false, error: errorMessage(err, 'Could not load the academic terms.') }); });
    return () => { cancelled = true; };
  }, [attempt]);

  // Keeps the current list on screen while it refreshes; a failed refresh keeps the previous list.
  const reload = useCallback(async () => {
    try {
      const terms = await termApi.list();
      setState({ terms, loading: false, error: null });
    } catch {
      // the page already shows the previous list; the action's own error explains what went wrong
    }
  }, []);

  const retry = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, reload, retry };
}
