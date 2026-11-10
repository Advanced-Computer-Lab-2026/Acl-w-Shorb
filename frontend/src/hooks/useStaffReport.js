import { useEffect, useState } from 'react';
import errorMessage from '../utils/errorMessage';

export default function useStaffReport(load, params) {
  const serialized = JSON.stringify(params);
  const [attempt, setAttempt] = useState(0);
  const key = `${serialized}:${attempt}`;
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    load(JSON.parse(serialized), controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ key, data }); })
      .catch((error) => { if (!controller.signal.aborted) setResult({ key, error: errorMessage(error) }); });
    return () => controller.abort();
  }, [load, serialized, key]);
  return { data: result?.key === key ? result.data : null, previousData: result?.data, error: result?.key === key ? result.error : '', loading: result?.key !== key, reload: () => setAttempt((n) => n + 1) };
}
