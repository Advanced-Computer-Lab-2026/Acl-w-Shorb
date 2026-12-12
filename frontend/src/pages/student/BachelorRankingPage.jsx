// Sprint 3 B6 (Bachleor.md): the student orders up to N topics (first choice at the top). Two columns: "Your
// ranking" with up / down / remove buttons (keyboard friendly: focus stays on the moved topic) and "Topics you
// can add" with a search. Nothing is saved until Save; partial lists are allowed and labelled incomplete.
// Read-only after the ranking deadline, or when the student's own proposal was accepted.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCameFrom } from '../../hooks/useBackLink';
import { ArrowDown, ArrowUp, Plus, Search, X } from 'lucide-react';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import { TextField } from '../../components/ui/FormFields';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import { formatDeadline } from '../../constants/terms';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/DataCard.css';

const iconButton = 'grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-[#75818a] bg-white text-ink hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

function TopicLine({ topic }) {
  const cameFrom = useCameFrom('Back to my ranking');
  return (
    <div className="min-w-0 flex-1">
      <Link to={`/student/bachelor/topics/${topic.id}`} state={cameFrom} className="font-semibold text-ink hover:underline hover:underline-offset-4">{topic.title}</Link>
      <p className="text-sm text-muted">{topic.supervisor} · {topic.typeLabel} · {topic.locationLabel}{topic.partner ? ` · ${topic.partner}` : ''}</p>
    </div>
  );
}

export default function BachelorRankingPage() {
  const [state, setState] = useState({ data: null, loading: true, error: '', status: null });
  const [attempt, setAttempt] = useState(0);
  const [order, setOrder] = useState([]); // ids, first choice first (the working copy)
  const [saved, setSaved] = useState([]);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ ok: '', error: '' });
  const [focus, setFocus] = useState(null); // { id, action } to focus after a move
  const buttons = useRef(new Map());

  useEffect(() => {
    let cancelled = false;
    bachelorApi.myRanking()
      .then((data) => {
        if (cancelled) return;
        const ids = data.ranked.map((t) => t.id);
        setState({ data, loading: false, error: '', status: null });
        setOrder(ids);
        setSaved(ids);
      })
      .catch((err) => { if (!cancelled) setState({ data: null, loading: false, error: errorMessage(err, 'Could not load your ranking.'), status: err.response?.status }); });
    return () => { cancelled = true; };
  }, [attempt]);

  const dirty = order.join() !== saved.join();
  // Leaving the page with unsaved changes asks first (browser prompt).
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    if (!focus) return;
    const el = buttons.current.get(`${focus.id}:${focus.action}`);
    (el && !el.disabled ? el : buttons.current.get(`${focus.id}:remove`))?.focus();
  }, [focus, order]);

  const data = state.data;
  const byId = useMemo(() => new Map((data?.available || []).map((t) => [t.id, t])), [data]);
  const available = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.available || []).filter((t) => !order.includes(t.id)
      && (!q || [t.title, t.supervisor, t.partner, ...t.skills].some((x) => x && x.toLowerCase().includes(q))));
  }, [data, order, query]);

  if (state.loading) return <PageShell title="My ranking" backTo="/student/bachelor" backLabel="Back to bachelor topics"><p role="status" className="text-muted">Loading your ranking…</p></PageShell>;
  if (state.error) {
    const final = state.status === 403 || state.status === 404;
    return (
      <PageShell title="My ranking" backTo="/student/bachelor" backLabel="Back to bachelor topics">
        {final ? <Alert variant="notice">{state.error}</Alert> : (
          <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
            {state.error}
            <button type="button" onClick={() => { setState((s) => ({ ...s, loading: true })); setAttempt((n) => n + 1); }} className={textLinkClass}>Try again</button>
          </p>
        )}
      </PageShell>
    );
  }

  const { required, editable } = data;
  const full = order.length >= required;
  const complete = required > 0 && order.length >= required;
  const change = (next, nextFocus) => { setOrder(next); setFocus(nextFocus); setMessage({ ok: '', error: '' }); };
  const move = (index, by) => {
    const next = [...order];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    change(next, { id: order[index], action: by < 0 ? 'up' : 'down' });
  };
  const remove = (index) => {
    const next = order.filter((_, i) => i !== index);
    change(next, next.length ? { id: next[Math.min(index, next.length - 1)], action: 'remove' } : null);
  };
  const add = (id) => change([...order, id], null);
  const save = async () => {
    setSaving(true);
    setMessage({ ok: '', error: '' });
    try {
      const result = await bachelorApi.saveRanking(order);
      const ids = result.ranking.ranked.map((t) => t.id);
      setOrder(ids);
      setSaved(ids);
      setState((s) => ({ ...s, data: result.ranking }));
      setMessage({ ok: result.message, error: '' });
    } catch (err) {
      setMessage({ ok: '', error: errorMessage(err, 'Your ranking could not be saved.') });
    } finally {
      setSaving(false);
    }
  };
  const ref = (id, action) => (el) => { if (el) buttons.current.set(`${id}:${action}`, el); else buttons.current.delete(`${id}:${action}`); };

  return (
    <PageShell
      title="My ranking"
      backTo="/student/bachelor"
      backLabel="Back to bachelor topics"
      description={editable
        ? `Put up to ${required} topics in order, your first choice at the top. You can change it until ${formatDeadline(data.cycle.rankingDeadline)}.`
        : undefined}
    >
      <div className="space-y-4">
        {data.readOnlyReason && <Alert variant="notice">{data.readOnlyReason}</Alert>}
        <div className={`grid items-start gap-6 ${editable ? 'lg:grid-cols-2' : ''}`}>
          <section aria-labelledby="my-ranking" className="data-card !p-0">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-4 py-3 sm:px-5">
              <h2 id="my-ranking" className="font-serif text-xl font-semibold text-ink">Your ranking</h2>
              {/* Complete / incomplete only matters while the ranking can still change. */}
              {editable ? (
                <p className={`text-sm font-semibold ${complete ? 'text-emerald-800' : 'text-[#9a6700]'}`} aria-live="polite">
                  {order.length} of {required} · {complete ? 'Complete' : 'Incomplete'}
                </p>
              ) : <p className="text-sm text-muted">{order.length} ranked</p>}
            </header>
            {!order.length ? (
              <p className="px-4 py-6 text-muted sm:px-5">{editable ? 'Nothing ranked yet. Add topics from the list.' : 'You did not rank any topics.'}</p>
            ) : (
              <ol>
                {order.map((id, index) => {
                  const topic = byId.get(id);
                  if (!topic) return null;
                  return (
                    <li key={id} className="flex items-start gap-3 border-b border-rule px-4 py-3 last:border-b-0 sm:items-center sm:px-5">
                      <span className="w-7 shrink-0 text-right font-serif text-xl font-semibold tabular-nums text-indigo-600" aria-label={`Choice ${index + 1}`}>{index + 1}</span>
                      {/* On phones the buttons sit under the title so long titles keep the full width. */}
                      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                        <TopicLine topic={topic} />
                        {editable && (
                          <div className="flex shrink-0 gap-1.5">
                            <button ref={ref(id, 'up')} type="button" onClick={() => move(index, -1)} disabled={index === 0 || saving} aria-label={`Move ${topic.title} up`} className={iconButton}><ArrowUp aria-hidden="true" className="h-4 w-4" /></button>
                            <button ref={ref(id, 'down')} type="button" onClick={() => move(index, 1)} disabled={index === order.length - 1 || saving} aria-label={`Move ${topic.title} down`} className={iconButton}><ArrowDown aria-hidden="true" className="h-4 w-4" /></button>
                            <button ref={ref(id, 'remove')} type="button" onClick={() => remove(index)} disabled={saving} aria-label={`Remove ${topic.title} from your ranking`} className={iconButton}><X aria-hidden="true" className="h-4 w-4" /></button>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {/* The save bar stays on screen while scrolling a long ranking, so unsaved changes are never missed. */}
            {editable && (
              <footer className={`sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-rule bg-white px-4 py-3 sm:px-5 ${dirty ? 'shadow-[0_-4px_12px_rgba(18,23,82,0.08)]' : ''}`}>
                {/* Save feedback lives here, next to the button, since the top of a long list is out of view. */}
                <div className="min-w-0 flex-1 text-sm" aria-live="polite">
                  {message.error ? <p role="alert" className="font-semibold text-maroon">{message.error}</p>
                    : message.ok && !dirty ? <p className="font-semibold text-emerald-800">{message.ok}</p>
                      : <p className="text-muted">{dirty ? 'You have unsaved changes.' : data.savedAt ? `Saved ${formatDeadline(data.savedAt)}.` : 'Not saved yet.'}</p>}
                </div>
                <div className="flex gap-3">
                  {dirty && <button type="button" onClick={() => change(saved, null)} disabled={saving} className={secondaryButtonClass}>Discard changes</button>}
                  <button type="button" onClick={save} disabled={!dirty || saving} className={primaryButtonClass}>{saving ? 'Saving…' : 'Save ranking'}</button>
                </div>
              </footer>
            )}
          </section>

          {editable && (
            <section aria-labelledby="can-add" className="data-card !p-0">
              <header className="space-y-3 border-b border-rule px-4 py-3 sm:px-5">
                <h2 id="can-add" className="font-serif text-xl font-semibold text-ink">Topics you can add</h2>
                <TextField appearance="filter" type="search" icon={Search} label="Search" value={query} onChange={setQuery} placeholder="Title, skill, supervisor or partner" />
                {full && <p className="text-sm text-[#9a6700]">Your ranking is full. Remove a topic to add another.</p>}
              </header>
              {!available.length ? (
                <p className="px-4 py-6 text-muted sm:px-5">{query ? 'No topics match your search.' : 'You have ranked every topic open to you.'}</p>
              ) : (
                <ul className="max-h-[36rem] overflow-y-auto">
                  {available.map((topic) => (
                    <li key={topic.id} className="flex items-center gap-3 border-b border-rule px-4 py-3 last:border-b-0 sm:px-5">
                      <TopicLine topic={topic} />
                      <button type="button" onClick={() => add(topic.id)} disabled={full || saving} aria-label={`Add ${topic.title} to your ranking`} className={`${secondaryButtonClass} !min-h-9 !px-3 !text-sm`}>
                        <Plus aria-hidden="true" className="h-4 w-4" />Add
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </PageShell>
  );
}
