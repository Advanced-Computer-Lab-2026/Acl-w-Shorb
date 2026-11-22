// Req 116: connect Google Calendar with OAuth and add the processed schedule as weekly events.
// Open to normal and advising students.
import { useEffect, useRef, useState } from 'react';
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

function CalendarLogo() {
  return <img src="/google-calendar.png" alt="" width="18" height="18" className="shrink-0" />;
}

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
  const [detailsOpen, setDetailsOpen] = useState(() => params.get('calendar') === 'connected');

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
    if (name !== 'connect') setBusy(null); // Connect leaves the page, so keep its loading state.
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
      setDetailsOpen(false);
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

  const warning = info?.lastError || (info?.status === 'revoked' ? 'Access to your calendar was revoked. Connect it again.' : '');
  const showCalendarWarning = warning && warning !== message?.[1];

  return (
    <>
      <div ref={sectionRef} tabIndex={-1} className="student-timetable-calendar">
        {loading ? (
          <span className="student-timetable-action text-muted" role="status">
            <CalendarLogo />
            Loading Google Calendar…
          </span>
        ) : info?.connected ? (
          <details
            className="calendar-disclosure"
            open={detailsOpen}
            onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && detailsOpen && !confirmOpen) {
                setDetailsOpen(false);
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}
          >
            <summary className="student-timetable-action">
              <CalendarLogo />
              Google Calendar
              <ChevronDown aria-hidden="true" size={14} />
            </summary>
            <div className="calendar-disclosure-panel">
              <p className="break-words text-sm font-medium text-ink">
                Connected as {info.accountEmail || 'Google account'}
              </p>
              <p className="text-sm text-muted">
                {info.lastSyncedAt ? `Last synced ${formatDate(info.lastSyncedAt)}` : 'Not synced yet'}
                {(info.lastSyncedAt || info.eventCount > 0)
                  && ` · ${info.eventCount ?? 0} weekly event${info.eventCount === 1 ? '' : 's'}`}
              </p>
              <p className="text-sm text-muted">Syncing replaces the events added by this app.</p>
              <div className="flex flex-wrap gap-x-5">
                <Button className="student-timetable-action" onClick={sync} loading={busy === 'sync'} loadingText="Syncing…" disabled={Boolean(busy)}>
                  Sync Google Calendar
                </Button>
                <Button className="student-timetable-action" onClick={() => { setDisconnectError(null); setConfirmOpen(true); }} disabled={Boolean(busy)}>
                  Disconnect
                </Button>
              </div>
            </div>
          </details>
        ) : (
          <Button className="student-timetable-action" onClick={connect} loading={busy === 'connect'} loadingText="Opening Google…">
            <CalendarLogo />
            Connect to Google Calendar
          </Button>
        )}
      </div>
      {(message || showCalendarWarning) && (
        <div className="student-timetable-calendar-notice space-y-2">
          {message && <Alert variant={message[0]}>{message[1]}</Alert>}
          {showCalendarWarning && <Alert variant="warning">{warning}</Alert>}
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
    </>
  );
}
