// Req 116: connect Google Calendar with OAuth and add the processed schedule as weekly events.
// Open to normal and advising students.
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, Loader2, RefreshCw, Unplug } from 'lucide-react';
import { calendarApi } from '../../api/calendarApi';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import ConfirmDialog from '../ui/ConfirmDialog';
import errorMessage from '../../utils/errorMessage';

// Shown after Google sends the browser back here (?calendar=...).
const RETURN_MESSAGES = {
  connected: ['success', 'Google Calendar is connected. Choose “Sync Google Calendar” to add your classes.'],
  denied: ['warning', 'You did not allow access, so nothing was connected.'],
  failed: ['error', 'Could not connect Google Calendar. Please try again.'],
};

const formatDate = (v) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v));

export default function CalendarSync() {
  const [params, setParams] = useSearchParams();
  const sectionRef = useRef(null);
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null); // 'connect' | 'sync'
  const [message, setMessage] = useState(() => RETURN_MESSAGES[params.get('calendar')] || null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState(null);

  useEffect(() => {
    if (!params.has('calendar')) return;
    const nextParams = new URLSearchParams(params);
    nextParams.delete('calendar');
    setParams(nextParams, { replace: true, preventScrollReset: true });
    sectionRef.current?.focus({ preventScroll: true });
    sectionRef.current?.scrollIntoView({ block: 'start' });
  }, [params, setParams]);

  useEffect(() => {
    let ignore = false;
    calendarApi.status()
      .then((result) => { if (!ignore) setInfo(result); })
      .catch((err) => { if (!ignore) setMessage(['error', errorMessage(err, 'Could not load your calendar connection.')]); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, []);

  const run = async (name, fn) => {
    setBusy(name);
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setMessage(['error', errorMessage(err)]);
      setBusy(null);
      // A failed sync can change the connection (revoked access, partly synced events): reload it so the
      // page offers "Connect" again when access was revoked instead of a Sync button that cannot work.
      if (name === 'sync') calendarApi.status().then(setInfo).catch(() => {});
      return;
    }
    if (name !== 'connect') setBusy(null); // connect leaves the page, keep its spinner
  };

  const connect = () => run('connect', async () => {
    window.location.assign(await calendarApi.connectUrl());
  });

  const sync = () => run('sync', async () => {
    const result = await calendarApi.sync();
    setInfo(await calendarApi.status());
    setMessage(['success', `${result.synced} weekly event${result.synced === 1 ? '' : 's'} added to your Google Calendar.`]);
  });

  const disconnect = async () => {
    setDisconnecting(true);
    setDisconnectError(null);
    try {
      const { leftBehind = 0 } = (await calendarApi.disconnect()) || {};
      setInfo({ connected: false, status: null });
      setConfirmOpen(false);
      setMessage(leftBehind > 0
        ? ['warning', `Disconnected. Access was already revoked, so ${leftBehind} event${leftBehind === 1 ? '' : 's'} this app added could not be removed. Delete them in Google Calendar.`]
        : ['success', 'Disconnected. The events this app added were removed from Google Calendar.']);
    } catch (err) {
      setDisconnectError(errorMessage(err, 'Could not disconnect. Please try again.'));
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="calendar-sync-heading"
      className="scroll-mt-24 space-y-4 rounded-2xl border border-gray-200 bg-white p-5 focus:outline-none sm:p-6"
    >
      <h2 id="calendar-sync-heading" className="font-semibold text-gray-900">Google Calendar</h2>
      {message && <Alert variant={message[0]}>{message[1]}</Alert>}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-gray-600" role="status">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-indigo-600" />
          Loading calendar connection…
        </div>
      ) : info?.connected ? (
        <div className="space-y-4">
          <div>
            <p className="break-words text-sm font-medium text-gray-900">Connected as {info.accountEmail || 'Google account'}</p>
            <p className="mt-1 text-sm text-gray-500">
              {info.lastSyncedAt ? `Last complete sync ${formatDate(info.lastSyncedAt)}` : 'Not synced yet'}
              {(info.lastSyncedAt || info.eventCount > 0)
                && ` · ${info.eventCount} weekly event${info.eventCount === 1 ? '' : 's'} from this app in your calendar`}
            </p>
          </div>
          {/* The same text is already shown above right after a failed action; don't repeat it. */}
          <Alert variant="warning">{info.lastError !== message?.[1] && info.lastError}</Alert>
          <p className="text-sm text-gray-600">
            Syncing again replaces the events this app added, so your calendar always matches your current schedule.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button icon={RefreshCw} onClick={sync} loading={busy === 'sync'} loadingText="Syncing…" disabled={Boolean(busy)}>
              Sync Google Calendar
            </Button>
            <Button variant="secondary" icon={Unplug} onClick={() => { setDisconnectError(null); setConfirmOpen(true); }} disabled={Boolean(busy)}>
              Disconnect
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {info?.status === 'revoked' && info.lastError !== message?.[1] && (
            <Alert variant="warning">{info.lastError || 'Access to your calendar was revoked. Connect it again.'}</Alert>
          )}
          <p className="text-sm text-gray-600">
            Connect your Google account to add your processed schedule as weekly events.
          </p>
          <Button icon={CalendarCheck} onClick={connect} loading={busy === 'connect'} loadingText="Opening Google…">
            Connect Google Calendar
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Disconnect Google Calendar?"
        confirmLabel="Disconnect"
        icon={Unplug}
        loading={disconnecting}
        error={disconnectError}
        onConfirm={disconnect}
        onCancel={() => setConfirmOpen(false)}
      >
        The events this app added will be removed from your Google Calendar, and its access will be revoked.
      </ConfirmDialog>
    </section>
  );
}
