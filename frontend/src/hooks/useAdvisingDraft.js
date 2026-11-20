// Loads what the draft-building panels need (Req 59, 60, 63): the advising profile and the mandatory-course list,
// for the draft's term. reload() keeps the current data on screen while it re-reads.
import { useCallback, useEffect, useState } from 'react';
import { advisingApi } from '../api/advisingApi';
import errorMessage from '../utils/errorMessage';

export default function useAdvisingDraft(studentId, termId) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ loading: true, profile: null, mandatory: null, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      advisingApi.getProfile(studentId, termId, { signal: controller.signal }),
      advisingApi.getMandatoryCourses(studentId, termId, { signal: controller.signal }),
    ])
      .then(([profile, mandatory]) => { if (!controller.signal.aborted) setResult({ loading: false, profile, mandatory, error: '' }); })
      .catch((error) => {
        if (!controller.signal.aborted) setResult((current) => ({ ...current, loading: false, error: errorMessage(error, 'Mandatory courses could not be loaded.') }));
      });
    return () => controller.abort();
  }, [studentId, termId, revision]);

  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const retry = useCallback(() => {
    setResult({ loading: true, profile: null, mandatory: null, error: '' });
    setRevision((value) => value + 1);
  }, []);
  return { ...result, reload, retry };
}
