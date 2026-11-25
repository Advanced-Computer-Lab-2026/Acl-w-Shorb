// Req 24: copy the offerings of an earlier Winter / Spring / Summer term into this term. Choosing the
// source term loads a preview straight away; copies are unpublished drafts, existing offerings are
// skipped, and room / instructor conflicts are flagged for review.
import { useEffect, useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import Dialog from '../ui/Dialog';
import { ProblemText } from '../ui/ProblemAlert';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import {
  controlClass, fieldLabelClass, primaryButtonClass, secondaryButtonClass, textLinkClass,
} from '../ui/oxford';

const OUTCOME = {
  ready: { label: 'Will be copied', className: 'text-muted' },
  conflict: { label: 'Will be copied, has a clash', className: 'font-semibold text-maroon' },
  skipped: { label: 'Already offered, skipped', className: 'text-muted' },
};

export default function DuplicateOfferingsDialog({
  targetTerm, terms, onClose, onCompleted,
}) {
  const sources = useMemo(() => terms
    .filter((t) => t._id !== targetTerm._id && new Date(t.termStart) < new Date(targetTerm.termStart))
    .sort((a, b) => new Date(b.termStart) - new Date(a.termStart)), [targetTerm, terms]);
  const [sourceId, setSourceId] = useState(sources[0]?._id || '');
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

  const copy = async () => {
    if (!toCopy) return;
    setCopying(true);
    setProblem(null);
    try {
      onCompleted(await courseOfferingApi.duplicate({ sourceTerm: sourceId, targetTerm: targetTerm._id }));
    } catch (err) {
      setProblem(toProblem(err, 'Could not copy the offerings.'));
      setCopying(false);
    }
  };

  return (
    <Dialog
      open
      size="lg"
      busy={copying}
      onClose={onClose}
      onSubmit={copy}
      title={`Copy offerings into ${targetTerm.name}`}
      description="Courses, staff, groups and classes come across as drafts. Students and requests stay behind."
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={copying} className={secondaryButtonClass}>Cancel</button>
          <button type="submit" disabled={!toCopy || loading || copying} className={primaryButtonClass}>
            <Copy aria-hidden="true" className="h-4 w-4" />
            {copying ? 'Copying…' : toCopy ? `Copy ${toCopy} offering${toCopy === 1 ? '' : 's'}` : 'Copy'}
          </button>
        </>
      )}
    >
      {problem && <div role="alert" className="text-maroon"><ProblemText problem={problem} /></div>}

      {!sources.length ? (
        <p className="text-muted">There is no earlier term to copy from.</p>
      ) : (
        <>
          <div className="max-w-xs">
            <label htmlFor="copy-source" className={fieldLabelClass}>Copy from</label>
            <select id="copy-source" value={sourceId} onChange={(e) => { setProblem(null); setSourceId(e.target.value); }} className={`${controlClass()} mt-1`}>
              {sources.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </select>
          </div>

          {loading && <p role="status" className="text-muted">Checking {sources.find((t) => t._id === sourceId)?.name}…</p>}
          {!loading && preview.problem && (
            <div role="alert" className="space-y-1 text-maroon">
              <ProblemText problem={preview.problem} />
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button>
            </div>
          )}
          {data && (data.counts.total === 0 ? (
            <p className="text-muted">{data.sourceTerm.name} has no offerings.</p>
          ) : (
            <div className="space-y-3">
              <p role="status" className="text-ink">
                <span className="font-semibold">{toCopy} to copy</span>
                {data.counts.conflicts > 0 && <span className="text-maroon"> · {data.counts.conflicts} with a room or staff clash to fix before publishing</span>}
                {data.counts.skipped > 0 && <span className="text-muted"> · {data.counts.skipped} already in {targetTerm.name}</span>}
              </p>
              <ul className="max-h-72 overflow-y-auto border-y-2 border-t-indigo-600 border-b-rule" aria-label={`Offerings of ${data.sourceTerm.name}`}>
                {data.offerings.map((o) => {
                  const outcome = OUTCOME[o.outcome] || OUTCOME.ready;
                  return (
                    <li key={o.sourceOfferingId} className="border-b border-rule py-2.5 text-[15px] last:border-b-0">
                      <div className="flex items-baseline justify-between gap-4">
                        <span className={`min-w-0 ${o.outcome === 'skipped' ? 'text-muted' : 'text-ink'}`}>
                          <span className="font-semibold">{o.courseCode}</span> {o.courseName}
                          <span className="ml-2 text-sm tabular-nums text-muted">{o.sectionCount} group{o.sectionCount === 1 ? '' : 's'}</span>
                        </span>
                        <span className={`shrink-0 text-sm ${outcome.className}`}>{outcome.label}</span>
                      </div>
                      {o.outcome === 'conflict' && (
                        <ul className="mt-1 space-y-0.5 text-sm text-maroon">
                          {o.conflicts.map((c, i) => <li key={`${c.type}-${c.section}-${i}`}>{c.message}</li>)}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </Dialog>
  );
}
