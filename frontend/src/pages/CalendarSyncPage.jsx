// Req 116: connect Google Calendar with OAuth and add the processed schedule as weekly events.
// Open to normal and advising students.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, Loader2, RefreshCw, Unplug } from 'lucide-react';
import { calendarApi } from '../api/calendarApi';
import PageShell from '../components/PageShell';
import Button from '../components/ui/Button';
import Alert from '../components/ui/Alert';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import errorMessage from '../utils/errorMessage';

// Shown after Google sends the browser back here (?calendar=...).
const RETURN_MESSAGES = {
  connected: ['success', 'Google Calendar is connected. Choose "Sync schedule" to add your classes.'],
  denied: ['warning', 'You did not allow access, so nothing was connected.'],
  failed: ['error', 'Could not connect Google Calendar. Please try again.'],
};

const formatDate = (v) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v));

export default function CalendarSyncPage() {
  const [params, setParams] = useSearchParams();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null); // 'connect' | 'sync'
  const [message, setMessage] = useState(() => RETURN_MESSAGES[params.get('calendar')] || null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState(null);

  useEffect(() => {
    if (params.has('calendar')) setParams({}, { replace: true });
    calendarApi.status()
      .then(setInfo)
      .catch((err) => setMessage(['error', errorMessage(err, 'Could not load your calendar connection.')]))
      .finally(() => setLoading(false));
    // Runs once on arrival; the return flag is read into state above before being cleared.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    <PageShell
      title="Calendar sync"
      description="Add your processed schedule to Google Calendar as weekly events for the teaching period. You sign in on Google's own page; this app never asks for or stores your Google password."
      backTo="/student/schedule"
      backLabel="Back to My Schedule"
    >
      {message && <Alert variant={message[0]}>{message[1]}</Alert>}

      {loading ? (
        <div className="flex justify-center py-16 text-indigo-600" role="status" aria-label="Loading calendar connection">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
      ) : info?.connected ? (
        <section aria-labelledby="calendar-connected-heading" className="max-w-2xl space-y-5 rounded-xl border border-gray-200 bg-white p-5">
          <div>
            <h2 id="calendar-connected-heading" className="text-sm font-medium text-gray-500">Connected Google account</h2>
            <p className="mt-1 break-all font-semibold text-gray-900">{info.accountEmail || 'Google account'}</p>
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
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button icon={RefreshCw} onClick={sync} loading={busy === 'sync'} loadingText="Syncing…" disabled={Boolean(busy)}>
              Sync schedule
            </Button>
            <Button variant="secondary" icon={Unplug} onClick={() => { setDisconnectError(null); setConfirmOpen(true); }} disabled={Boolean(busy)}>
              Disconnect
            </Button>
          </div>
        </section>
      ) : (
        <section aria-labelledby="calendar-connect-heading" className="max-w-2xl space-y-4 rounded-xl border border-gray-200 bg-white p-5">
          <h2 id="calendar-connect-heading" className="font-semibold text-gray-900">Google Calendar is not connected</h2>
          {info?.status === 'revoked' && info.lastError !== message?.[1] && (
            <Alert variant="warning">{info.lastError || 'Access to your calendar was revoked. Connect it again.'}</Alert>
          )}
          <p className="text-sm text-gray-600">
            Each class becomes a weekly event with the course, slot type, time, room and instructor, in the university's timezone.
          </p>
          <Button icon={CalendarCheck} onClick={connect} loading={busy === 'connect'} loadingText="Opening Google…">
            Connect Google Calendar
          </Button>
        </section>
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
    </PageShell>
  );
}
