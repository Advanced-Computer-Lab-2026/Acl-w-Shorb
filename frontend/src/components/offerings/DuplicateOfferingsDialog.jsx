// Req 24: copy the offerings of an earlier term into this term. The Administrator picks one earlier term
// (the newest one of the same season by default, since the catalogue only lets a course be published in the
// seasons it is taught in). Picking it loads a preview straight away; copies are unpublished drafts, offerings
// already in the target are skipped, and room / instructor clashes are flagged so they can be fixed in the draft.
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, Copy } from 'lucide-react';
import Dialog from '../ui/Dialog';
import { ProblemText } from '../ui/ProblemAlert';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import { SEASON_LABELS } from '../../constants/courses';
import {
  controlClass, fieldLabelClass, primaryButtonClass, secondaryButtonClass, textLinkClass,
} from '../ui/oxford';

const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
// Clashes first (they need a look), then new copies, then the ones the copy skips.
const ORDER = { conflict: 0, ready: 1, skipped: 2 };

// What the copy does with the offering, as plain text on the right of its row.
function Outcome({ offering }) {
  if (offering.outcome === 'skipped') return <span className="shrink-0 text-sm text-muted">Already offered</span>;
  if (offering.outcome === 'conflict') {
    return <span className="shrink-0 text-sm font-semibold text-maroon">{plural(offering.conflicts.length, 'clash', 'clashes')}</span>;
  }
  return <span className="shrink-0 text-sm text-muted">Ready</span>;
}

function OfferingRow({ offering }) {
  const skipped = offering.outcome === 'skipped';
  const facts = [plural(offering.sectionCount, 'group'), offering.totalCapacity ? `${offering.totalCapacity} seats` : null].filter(Boolean).join(' · ');
  const head = (
    <span className="flex items-center gap-3">
      <span className={`min-w-0 flex-1 text-sm ${skipped ? 'text-muted' : 'text-ink'}`}>
        <span className={`font-semibold ${skipped ? '' : 'text-indigo-600'}`}>{offering.courseCode}</span>
        <span className="ml-2">{offering.courseName}</span>
        <span className="block text-xs tabular-nums text-muted">{facts}</span>
      </span>
      <Outcome offering={offering} />
      {offering.outcome === 'conflict' && <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" />}
    </span>
  );

  if (offering.outcome !== 'conflict') return <li className="px-4 py-2.5">{head}</li>;
  // Clashes are listed on demand so a long preview stays short; they are fixed in the copied draft.
  return (
    <li>
      <details className="group">
        <summary className="block cursor-pointer list-none px-4 py-2.5 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 [&::-webkit-details-marker]:hidden">
          {head}
        </summary>
        <ul className="mx-4 mb-3 list-disc space-y-1 border-l-2 border-maroon/40 py-1 pl-7 pr-3 text-xs text-ink">
          {offering.conflicts.map((c, i) => <li key={`${c.type}-${c.section}-${i}`}>{c.message}</li>)}
        </ul>
      </details>
    </li>
  );
}

export default function DuplicateOfferingsDialog({
  targetTerm, terms, onClose, onCompleted,
}) {
  // Earlier terms only, newest first; grouped by season with the target's season on top.
  const sources = useMemo(() => terms
    .filter((t) => t._id !== targetTerm._id && new Date(t.termStart) < new Date(targetTerm.termStart))
    .sort((a, b) => new Date(b.termStart) - new Date(a.termStart)), [targetTerm, terms]);
  const groups = useMemo(() => {
    const seasons = [...new Set(sources.map((t) => t.season))]
      .sort((a, b) => (b === targetTerm.season) - (a === targetTerm.season));
    return seasons.map((s) => ({ season: s, terms: sources.filter((t) => t.season === s) }));
  }, [sources, targetTerm.season]);
  const [sourceId, setSourceId] = useState(() => groups[0]?.terms[0]?._id || '');
  const source = sources.find((t) => t._id === sourceId);

  const [preview, setPreview] = useState({ key: null, data: null, problem: null });
  const [attempt, setAttempt] = useState(0);
  const [copying, setCopying] = useState(false);
  const [problem, setProblem] = useState(null);

  const key = `${sourceId}#${attempt}`;
  useEffect(() => {
    if (!sourceId) return undefined;
    let cancelled = false;
    courseOfferingApi.previewDuplicate({ sourceTerm: sourceId, targetTerm: targetTerm._id })
      .then((data) => { if (!cancelled) setPreview({ key, data, problem: null }); })
      .catch((err) => { if (!cancelled) setPreview({ key, data: null, problem: toProblem(err, 'Could not load that term’s offerings.') }); });
    return () => { cancelled = true; };
  }, [sourceId, targetTerm._id, key]);

  const loading = Boolean(sourceId) && preview.key !== key;
  const data = loading ? null : preview.data;
  const toCopy = data ? data.counts.ready + data.counts.conflicts : 0;
  const otherSeason = Boolean(source) && source.season !== targetTerm.season;
  const rows = useMemo(() => [...(data?.offerings || [])].sort((a, b) => ORDER[a.outcome] - ORDER[b.outcome]), [data]);

  const copy = async () => {
    if (!toCopy || copying) return;
    setCopying(true);
    setProblem(null);
    try {
      onCompleted(await courseOfferingApi.duplicate({ sourceTerm: sourceId, targetTerm: targetTerm._id }));
    } catch (err) {
      setProblem(toProblem(err, 'Could not copy the offerings.'));
      setCopying(false);
    }
  };

  const summary = data && [
    [toCopy, toCopy === 1 ? 'offering to copy' : 'offerings to copy'],
    data.counts.conflicts ? [data.counts.conflicts, 'with clashes'] : null,
    data.counts.skipped ? [data.counts.skipped, 'already offered'] : null,
  ].filter(Boolean).map(([n, text], i) => (
    <span key={text}>
      {i > 0 && <span aria-hidden="true" className="mx-2 text-gray-300">·</span>}
      <span className="font-semibold tabular-nums text-indigo-600">{n}</span> {text}
    </span>
  ));

  return (
    <Dialog
      open
      size="lg"
      appearance="record"
      busy={copying}
      onClose={onClose}
      onSubmit={copy}
      title={`Copy offerings into ${targetTerm.name}`}
      description="Copies are saved as drafts with their staff and classes. Students and taken seats stay behind."
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={copying} className={secondaryButtonClass}>Cancel</button>
          <button type="submit" disabled={!toCopy || loading || copying} className={primaryButtonClass}>
            <Copy aria-hidden="true" className="h-4 w-4" />
            {copying ? 'Copying…' : toCopy ? `Copy ${plural(toCopy, 'offering')}` : 'Copy'}
          </button>
        </>
      )}
    >
      {problem && <div role="alert" className="rounded-sm bg-red-50 px-3 py-2 text-sm text-maroon"><ProblemText problem={problem} /></div>}

      {!sources.length ? (
        <p className="text-sm text-muted">There is no earlier term to copy from.</p>
      ) : (
        <div className="space-y-4">
          <div>
            <label htmlFor="copy-source" className={fieldLabelClass}>Copy from</label>
            <select id="copy-source" value={sourceId} onChange={(e) => { setProblem(null); setSourceId(e.target.value); }} className={`${controlClass()} mt-1 sm:max-w-xs`}>
              {groups.map((g) => (
                <optgroup key={g.season} label={SEASON_LABELS[g.season]}>
                  {g.terms.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
                </optgroup>
              ))}
            </select>
            {otherSeason && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-800">
                <AlertTriangle aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
                {source.name} is a {SEASON_LABELS[source.season]} term: courses not taught in {SEASON_LABELS[targetTerm.season]} are copied but can&apos;t be published.
              </p>
            )}
          </div>

          {loading && <p role="status" className="py-6 text-center text-sm text-muted">Checking {source?.name}…</p>}
          {!loading && preview.problem && (
            <div role="alert" className="text-sm text-maroon">
              <ProblemText problem={preview.problem} />
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button>
            </div>
          )}
          {data && (data.counts.total === 0 ? (
            <p className="rounded-sm border border-dashed border-gray-300 py-6 text-center text-sm text-muted">{data.sourceTerm.name} has no offerings to copy.</p>
          ) : (
            <div className="space-y-2">
              <p role="status" className="text-sm text-ink">{summary}</p>
              <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-sm border border-gray-200 border-l-2 border-l-indigo-600" aria-label={`Offerings of ${data.sourceTerm.name}`}>
                {rows.map((o) => <OfferingRow key={o.sourceOfferingId} offering={o} />)}
              </ul>
              {data.counts.conflicts > 0 && (
                <p className="text-xs text-muted">Offerings with clashes are still copied. Open one to see its clashes, and fix them in the draft before publishing.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
