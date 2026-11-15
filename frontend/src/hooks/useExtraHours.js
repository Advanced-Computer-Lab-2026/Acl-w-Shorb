import { useEffect, useState } from 'react';
import { extraHoursApi } from '../api/extraHoursApi';
import errorMessage from '../utils/errorMessage';

// A result is always associated with its query; aborted or stale results stay hidden.
export default function useExtraHours(method, value) {
  const key = JSON.stringify(value);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const requestKey = `${method}:${key}:${attempt}`;
    extraHoursApi[method](JSON.parse(key), controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ key: requestKey, data }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ key: requestKey, error: errorMessage(error) }); });
    return () => controller.abort();
  }, [method, key, attempt]);
  const current = result?.key === `${method}:${key}:${attempt}` ? result : null;
  return { data: current?.data, error: current?.error, loading: !current, reload: () => setAttempt((n) => n + 1) };
}
