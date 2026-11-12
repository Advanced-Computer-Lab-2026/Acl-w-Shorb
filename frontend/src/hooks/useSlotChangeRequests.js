import { useCallback, useEffect, useState } from 'react';
import { getMySlotChangeRequests, withdrawSlotChangeRequest } from '../api/slotChangeApi';
import { entityId } from '../utils/schedule';
import errorMessage from '../utils/errorMessage';

export default function useSlotChangeRequests() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [withdrawingId, setWithdrawingId] = useState('');
  const [withdrawError, setWithdrawError] = useState(null);

  useEffect(() => {
    let ignore = false;
    getMySlotChangeRequests()
      .then((data) => { if (!ignore) setRequests(data); })
      .catch((err) => { if (!ignore) setError(errorMessage(err, 'Could not load your requests. Try again.')); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRequests(await getMySlotChangeRequests());
    } catch (err) {
      setError(errorMessage(err, 'Could not refresh your requests. Try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const addRequest = (request) => setRequests((current) => [request, ...current]);

  const withdraw = async (id) => {
    setWithdrawingId(id);
    setWithdrawError(null);
    try {
      const updated = await withdrawSlotChangeRequest(id);
      setRequests((current) => current.map((request) => entityId(request) === id ? updated : request));
      return true;
    } catch (err) {
      setWithdrawError({ id, message: errorMessage(err, 'Could not withdraw this request. Try again.') });
      // Another reviewer may have decided the request while this page was open.
      if ([404, 409].includes(err.response?.status)) await refresh();
      return false;
    } finally {
      setWithdrawingId('');
    }
  };

  return { requests, loading, error, refresh, addRequest, withdraw, withdrawingId, withdrawError, clearWithdrawError: () => setWithdrawError(null) };
}
