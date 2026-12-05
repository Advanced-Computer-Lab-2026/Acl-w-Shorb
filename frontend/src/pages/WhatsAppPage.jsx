import { useEffect, useState } from 'react';
import { whatsappApi } from '../api/whatsappApi';
import { secondaryButtonClass, textLinkClass } from '../components/ui/oxford';
import { ROLES } from '../constants/roles';
import useAuth from '../context/useAuth';
import errorMessage from '../utils/errorMessage';
import './RecordView.css';

export default function WhatsAppPage() {
  const { user } = useAuth();
  const isStudent = user?.role === ROLES.STUDENT;
  const [status, setStatus] = useState(null);
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const current = await whatsappApi.status();
        if (!active) return;
        setStatus(current);
        setStatusError('');
        if (current.connected) setLink(null);
      } catch (failure) {
        if (active) setStatusError(errorMessage(failure, 'Couldn’t check the WhatsApp connection.'));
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
  }, [link]);

  async function connect() {
    // Open from the click itself so desktop browsers allow the tab before the API request finishes.
    const chat = window.open('about:blank', '_blank');
    if (chat) chat.opener = null;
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
  else if (!status.available) description = 'The WhatsApp demo is unavailable right now.';
  else if (status.connected) description = isStudent
    ? 'Connected. Ask “What’s my next class?” in WhatsApp.'
    : 'Connected. Send “Hello” in WhatsApp to try the chat.';
  else if (link) description = 'Tap Send in WhatsApp to finish linking your account.';

  return (
    <section className="record-view space-y-4" aria-labelledby="whatsapp-heading">
      <header className="record-header">
        <h1 id="whatsapp-heading" className="record-title">WhatsApp</h1>
      </header>
      <p className="text-sm text-muted" role="status">{description}</p>
      {status?.available && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {status.connected ? (
          <>
            <a className={secondaryButtonClass} href={status.chatUrl} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>
            <button type="button" className={textLinkClass} onClick={disconnect} disabled={busy}>Disconnect</button>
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
    </section>
  );
}
