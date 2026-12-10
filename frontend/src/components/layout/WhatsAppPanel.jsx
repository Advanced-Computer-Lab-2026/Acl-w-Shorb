import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { whatsappApi } from '../../api/whatsappApi';
import WhatsAppConnection from './WhatsAppConnection';
import './WhatsAppPanel.css';

const logo = `${import.meta.env.BASE_URL}whatsapp-logo.svg`;

function WhatsAppSettingsForm() {
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    whatsappApi.settings(controller.signal).then((settings) => {
      if (controller.signal.aborted) return;
      setSaved(settings);
      setDraft({ notes: settings.notes, reminders: settings.reminders });
    }).catch(() => {
      if (!controller.signal.aborted) setError('Couldn’t load WhatsApp settings.');
    });
    return () => controller.abort();
  }, [loadAttempt]);

  if (!saved) {
    return <div className="whatsapp-panel-section">
      {error ? <><p role="alert">{error}</p><button type="button" className="whatsapp-panel-save"
        onClick={() => { setError(''); setLoadAttempt((attempt) => attempt + 1); }}>Try again</button></>
        : <p role="status">Loading settings…</p>}
    </div>;
  }

  const dirty = draft.notes !== saved.notes || saved.options.some(({ id }) => draft.reminders[id] !== saved.reminders[id]);
  const change = (update) => {
    setDraft((current) => ({ ...current, ...update(current) }));
    setStatus('');
    setError('');
  };

  const save = async (event) => {
    event.preventDefault();
    if (!dirty || saving) return;
    setSaving(true);
    setError('');
    try {
      const settings = await whatsappApi.saveSettings(draft);
      setSaved(settings);
      setDraft({ notes: settings.notes, reminders: settings.reminders });
      setStatus('Saved.');
    } catch {
      setError('Couldn’t save your settings. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save}>
      <div className="whatsapp-panel-section">
        <h3>Your reminders</h3>
        <ul className="whatsapp-panel-reminders">
          {saved.options.map(({ id, label, description }) => (
            <li key={id}>
              <div><strong>{label}</strong><p id={`whatsapp-reminder-${id}`}>{description}</p></div>
              <button type="button" role="switch" aria-label={label} aria-describedby={`whatsapp-reminder-${id}`}
                aria-checked={draft.reminders[id]} disabled={saving} className="whatsapp-panel-switch"
                onClick={() => change(({ reminders }) => ({ reminders: { ...reminders, [id]: !reminders[id] } }))}>
                <span />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="whatsapp-panel-section whatsapp-panel-notes">
        <h3><label htmlFor="whatsapp-assistant-notes">Notes</label></h3>
        <textarea id="whatsapp-assistant-notes" rows={4} placeholder="Add a note…" value={draft.notes}
          maxLength={saved.notesLimit} disabled={saving} onChange={(event) => {
            const notes = event.target.value;
            change(() => ({ notes }));
          }} />
        <div className="whatsapp-panel-save-row">
          {error ? <p role="alert">{error}</p> : <p role="status">{status}</p>}
          <button type="submit" className="whatsapp-panel-save" disabled={!dirty || saving}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </form>
  );
}

export default function WhatsAppPanel({ inboxOpen, onOpen }) {
  const { key } = useLocation();
  const [openedAt, setOpenedAt] = useState(null);
  if (openedAt !== null && (inboxOpen || openedAt !== key)) setOpenedAt(null);
  const open = openedAt === key && !inboxOpen;
  const trigger = useRef(null);
  const panel = useRef(null);
  const closeButton = useRef(null);

  const close = () => {
    setOpenedAt(null);
    trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const outside = ({ target }) => {
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) setOpenedAt(null);
    };
    const escape = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <>
      <button type="button" ref={trigger} className="whatsapp-panel-trigger" aria-label="WhatsApp assistant"
        aria-expanded={open} aria-controls={open ? 'whatsapp-assistant-panel' : undefined}
        onClick={() => { if (open) close(); else { onOpen(); setOpenedAt(key); } }}>
        <img src={logo} width={22} height={22} alt="" />
      </button>
      {open && (
        <section ref={panel} className="whatsapp-assistant-panel" id="whatsapp-assistant-panel" aria-labelledby="whatsapp-assistant-title">
          <header className="whatsapp-panel-section">
            <div className="whatsapp-panel-heading">
              <span className="whatsapp-panel-icon"><img src={logo} width={25} height={25} alt="" /></span>
              <h2 id="whatsapp-assistant-title">WhatsApp assistant</h2>
              <button ref={closeButton} type="button" className="whatsapp-panel-close" aria-label="Close WhatsApp assistant" onClick={close}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </header>
          <div className="whatsapp-panel-section">
            <WhatsAppConnection />
          </div>
          <WhatsAppSettingsForm />
        </section>
      )}
    </>
  );
}
