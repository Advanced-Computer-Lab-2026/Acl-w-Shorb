// Reqs 28-30: one schedule template with its validation, plus the students in it. `reload` refreshes
// both and resolves once the new data is on screen, so a success message never shows next to stale values.
import { useCallback, useEffect, useState } from 'react';
import { scheduleGroupApi } from '../api/scheduleGroupApi';
import errorMessage from '../utils/errorMessage';

const load = (id) => Promise.all([scheduleGroupApi.get(id), scheduleGroupApi.students(id)]);

export default function useTemplateDetails(id) {
  const [state, setState] = useState({
    template: null, students: [], loading: true, error: null, notFound: false,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load(id)
      .then(([template, students]) => { if (!cancelled) setState({ template, students, loading: false, error: null, notFound: false }); })
      .catch((err) => {
        if (cancelled) return;
        const status = err.response?.status;
        setState((s) => ({
          ...s, loading: false, error: errorMessage(err, 'Could not load the schedule template.'), notFound: status === 404 || status === 400,
        }));
      });
    return () => { cancelled = true; };
  }, [id, attempt]);

  // Keeps the current data on screen while it refreshes; a failed refresh keeps the previous data.
  const reload = useCallback(async () => {
    try {
      const [template, students] = await load(id);
      setState({ template, students, loading: false, error: null, notFound: false });
    } catch (err) {
      if (err.response?.status === 404) setState((s) => ({ ...s, template: null, notFound: true }));
    }
  }, [id]);

  const retry = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, reload, retry };
}
