import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import { SelectField } from '../../components/ui/FormFields';
import errorMessage from '../../utils/errorMessage';

export default function DuplicateOfferingsPage() {
  const [params] = useSearchParams();
  const [terms, setTerms] = useState(null);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState(params.get('target') || '');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let ignore = false;
    courseOfferingApi.listTerms().then((data) => { if (!ignore) setTerms(data); })
      .catch((e) => { if (!ignore) setError(errorMessage(e)); });
    return () => { ignore = true; };
  }, [attempt]);
  const targetTerm = terms?.find((t) => t._id === target);
  const sources = (terms || []).filter((t) => !targetTerm || new Date(t.termStart) < new Date(targetTerm.termStart));
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true); setError(''); setResult(null);
    try { setResult(await courseOfferingApi.duplicate(source, target)); }
    catch (e) { setError(errorMessage(e, 'Offerings could not be copied. Please try again.')); }
    finally { setBusy(false); }
  };
  return <div className="space-y-6">
    <BackLink to={`/admin/offerings${target ? `?term=${target}` : ''}`}>Back to course offerings</BackLink>
    <header><h1 className="text-3xl font-bold text-gray-900">Copy offerings from a previous term</h1>
      <p className="mt-2 max-w-3xl text-gray-600">Reuse courses, instructors and weekly slots. Copies start as drafts with no students assigned. Existing target offerings are kept.</p></header>
    {error && <Alert>{error}</Alert>}
    {!terms ? error ? <Button variant="secondary" onClick={() => { setError(''); setAttempt((n) => n + 1); }}>Retry loading terms</Button> : <p role="status">Loading academic terms...</p> :
      <form onSubmit={submit} className="max-w-3xl space-y-6 rounded-2xl border border-gray-200 bg-white p-6">
        <div className="grid gap-6 sm:grid-cols-2">
          <SelectField label="Target academic term" value={target} required disabled={busy} placeholder="Choose an existing term"
            options={terms.filter((t) => !t.isEnded).map((t) => ({ value: t._id, label: t.name }))}
            onChange={(value) => { setTarget(value); setSource(''); setResult(null); }} />
          <SelectField label="Source academic year and season" value={source} required disabled={busy || !target} placeholder="Choose a previous term"
            options={sources.map((t) => ({ value: t._id, label: t.name }))} onChange={(value) => { setSource(value); setResult(null); }} />
        </div>
        {target && !sources.length && <p className="text-gray-600">No earlier academic terms are available.</p>}
        <p className="text-sm text-gray-600">After copying, review room and instructor conflicts and publish the drafts before using them for scheduling.</p>
        <Button type="submit" disabled={!source || !target} loading={busy} loadingText="Copying offerings...">Copy as drafts</Button>
      </form>}
    {result && <section aria-live="polite" className="space-y-4">
      <Alert variant="success">{result.message}</Alert>
      <h2 className="text-xl font-semibold text-gray-900">Copy results</h2>
      <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white">
        {result.copied.map((o) => <li key={o.id} className="space-y-2 p-4">
          <Link className="font-semibold text-indigo-700 underline focus-visible:outline-indigo-600" to={`/admin/offerings/${o.id}`}>{o.courseCode}: review draft</Link>
          {o.conflicts.length > 0 ? <ul className="space-y-1 text-sm text-amber-800">{o.conflicts.map((c, i) => <li key={i}>{c.message}</li>)}</ul> : <p className="text-sm text-gray-600">No room or instructor conflicts detected.</p>}
        </li>)}
        {result.skipped.map((o) => <li key={o.courseCode} className="p-4 text-gray-600">{o.courseCode}: skipped. {o.reason}.</li>)}
      </ul>
      {!result.copied.length && !result.skipped.length && <p>No offerings were found in the source term.</p>}
    </section>}
  </div>;
}
