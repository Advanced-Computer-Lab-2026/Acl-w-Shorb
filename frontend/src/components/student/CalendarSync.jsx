// Req 116: connect Google Calendar with OAuth and add the processed schedule as weekly events.
// Open to normal and advising students.
import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, Unplug } from 'lucide-react';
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
  const container = useRef(null);
  const trigger = useRef(null);
  const panelId = useId();
  const [expanded, setExpanded] = useState(() => params.get('calendar') === 'connected');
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
    container.current?.focus({ preventScroll: true });
    container.current?.scrollIntoView({ block: 'start' });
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
      setExpanded(false);
      container.current?.focus({ preventScroll: true });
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

  const warning = info?.status === 'revoked'
    ? info.lastError || 'Access to your calendar was revoked. Connect it again.'
    : info?.lastError;
  const notices = (
    <>
      {message && <Alert variant={message[0]}>{message[1]}</Alert>}
      {warning && warning !== message?.[1] && <Alert variant="warning">{warning}</Alert>}
    </>
  );
  const logo = <img src={`${import.meta.env.BASE_URL}google-calendar.png`} alt="" width="18" height="18" className="shrink-0" />;

  return (
    <div
      ref={container}
      tabIndex={-1}
      className="relative scroll-mt-24"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !expanded || confirmOpen) return;
        event.stopPropagation();
        setExpanded(false);
        trigger.current?.focus();
      }}
    >
      {loading ? (
        <p className="record-muted flex min-h-11 items-center gap-2 text-sm" role="status">
          {logo} Checking Google Calendar…
        </p>
      ) : info?.connected ? (
        <>
          <button
            ref={trigger}
            type="button"
            className="record-action"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((current) => !current)}
          >
            {logo} Google Calendar
            <ChevronDown aria-hidden="true" className="h-4 w-4" />
          </button>
          <div
            id={panelId}
            hidden={!expanded}
            className="absolute right-0 top-full z-20 w-80 max-w-[calc(100vw-2rem)] space-y-3 border border-[var(--record-rule)] bg-white p-4"
          >
            {notices}
            <div>
              <p className="break-words text-sm font-semibold">Connected as {info.accountEmail || 'Google account'}</p>
              <p className="record-muted mt-1 text-sm">
                {info.lastSyncedAt ? `Last synced ${formatDate(info.lastSyncedAt)}` : 'Not synced yet'}
                {Number.isInteger(info.eventCount) && info.eventCount > 0
                  && ` · ${info.eventCount} weekly event${info.eventCount === 1 ? '' : 's'}`}
              </p>
            </div>
            <p className="record-muted text-sm">Syncing replaces the events this app added.</p>
            <div className="flex flex-wrap gap-x-5">
              <Button className="record-action" onClick={sync} loading={busy === 'sync'} loadingText="Syncing…" disabled={Boolean(busy)}>
                Sync Google Calendar
              </Button>
              <Button className="record-action" onClick={() => { setDisconnectError(null); setConfirmOpen(true); }} disabled={Boolean(busy)}>
                Disconnect
              </Button>
            </div>
          </div>
        </>
      ) : (
        <>
          <Button className="record-action" onClick={connect} loading={busy === 'connect'} loadingText="Opening Google…">
            {logo} Connect Google Calendar
          </Button>
          {(message || warning) && <div className="max-w-80 space-y-2">{notices}</div>}
        </>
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
    </div>
  );
}
