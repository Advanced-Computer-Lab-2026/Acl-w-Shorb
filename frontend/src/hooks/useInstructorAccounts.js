// Req 22, 25: the staff accounts an Administrator can choose as instructors.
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
        if (!cancelled) setState({ accounts: [], loading: false, error: errorMessage(err, 'Could not load the staff accounts.') });
      });
    return () => { cancelled = true; };
  }, [attempt]);

  const retry = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
