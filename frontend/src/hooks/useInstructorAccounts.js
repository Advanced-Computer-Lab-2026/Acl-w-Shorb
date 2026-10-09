// Req 22, 25: the doctors and TAs an Administrator can choose as instructors (not user accounts).
import { useCallback, useEffect, useState } from 'react';
import { courseOfferingApi } from '../api/courseOfferingApi';
import errorMessage from '../utils/errorMessage';

export default function useInstructorAccounts() {
  const [state, setState] = useState({ accounts: [], loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    courseOfferingApi.listInstructors()
      .then((accounts) => { if (!cancelled) setState({ accounts, loading: false, error: null }); })
      .catch((err) => {
        if (!cancelled) setState({ accounts: [], loading: false, error: errorMessage(err, 'Could not load the doctors and TAs.') });
      });
    return () => { cancelled = true; };
  }, [attempt]);

  const retry = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
