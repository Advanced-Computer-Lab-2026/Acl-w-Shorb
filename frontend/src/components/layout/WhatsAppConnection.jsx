import { useEffect, useRef, useState } from 'react';
import { whatsappApi } from '../../api/whatsappApi';
import { secondaryButtonClass, textLinkClass } from '../ui/oxford';
import errorMessage from '../../utils/errorMessage';

export default function WhatsAppConnection() {
  const revision = useRef(0);
  const [status, setStatus] = useState(null);
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    let active = true;
    async function refresh() {
      const requestedRevision = revision.current;
      if (busy) return;
      try {
        const current = await whatsappApi.status();
        if (!active || requestedRevision !== revision.current) return;
        setStatus(current);
        setStatusError('');
        if (current.connected) setLink(null);
      } catch (failure) {
        if (active && requestedRevision === revision.current) setStatusError(errorMessage(failure, 'Couldn’t check the WhatsApp connection.'));
      }
    }
    refresh();
    const timer = link && window.setInterval(() => {
      if (Date.now() >= Date.parse(link.expiresAt)) {
        setLink(null);
      } else {
        refresh();
      }
    }, 2500);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [busy, link]);

  async function connect() {
    // Open from the click itself so desktop browsers allow the tab before the API request finishes.
    const chat = window.open('about:blank', '_blank');
    if (chat) chat.opener = null;
    revision.current += 1;
    setBusy(true);
    setError('');
    try {
      const pairing = await whatsappApi.connect();
      setLink(pairing);
      chat?.location.replace(pairing.url);
    } catch (failure) {
      chat?.close();
      setError(errorMessage(failure, 'Couldn’t start the WhatsApp connection. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    revision.current += 1;
    setBusy(true);
    setError('');
    try {
      await whatsappApi.disconnect();
      setLink(null);
      setStatus((current) => ({ ...current, connected: false }));
    } catch (failure) {
      setError(errorMessage(failure, 'Couldn’t disconnect WhatsApp. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  let description = 'Link your Compass account to chat on WhatsApp.';
  if (statusError) description = statusError;
  else if (!status) description = 'Checking your WhatsApp connection…';
  else if (status.connected) description = '';
  else if (!status.available) description = 'WhatsApp linking is unavailable right now.';
  else if (link) description = 'Tap Send in WhatsApp to finish linking your account.';

  return (
    <div className="space-y-3">
      {description && <p className="text-sm text-muted" role="status">{description}</p>}
      {(status?.available || status?.connected) && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {status.connected ? (
          <>
            {status.chatUrl && <a className={secondaryButtonClass} href={status.chatUrl} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>}
            <button type="button" className={textLinkClass} onClick={disconnect} disabled={busy}>{busy ? 'Disconnecting…' : 'Disconnect'}</button>
          </>
        ) : link ? (
          <a className={secondaryButtonClass} href={link.url} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>
        ) : (
          <button type="button" className={secondaryButtonClass} onClick={connect} disabled={busy}>
            {busy ? 'Connecting…' : 'Connect WhatsApp'}
          </button>
        )}
      </div>}
      {error && <p className="text-sm text-maroon" role="alert">{error}</p>}
    </div>
  );
}
