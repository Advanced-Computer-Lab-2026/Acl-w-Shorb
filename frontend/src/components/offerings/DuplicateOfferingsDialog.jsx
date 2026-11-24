// Req 24: copy the offerings of an earlier Winter / Spring / Summer term into this term. Choosing the
// source term loads a preview straight away; copies are unpublished drafts, existing offerings are
// skipped, and room / instructor conflicts are flagged for review.
import { useEffect, useMemo, useState } from 'react';
import { Copy, Loader2, RotateCw } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import ProblemAlert from '../ui/ProblemAlert';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import { inputClass, labelClass } from './fieldStyles';

const OUTCOME = {
  ready: { label: 'Copy', className: 'text-gray-500' },
  conflict: { label: 'Copy · conflict', className: 'font-semibold text-amber-700' },
  skipped: { label: 'Already here', className: 'text-gray-400' },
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
      description="Courses, staff, groups and slots are copied as drafts. Students and requests stay behind."
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={copying}>Cancel</Button>
          <Button type="submit" icon={Copy} loading={copying} loadingText="Copying…" disabled={!toCopy || loading}>
            {toCopy ? `Copy ${toCopy} offering${toCopy === 1 ? '' : 's'}` : 'Copy'}
          </Button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />

      {!sources.length ? (
        <p className="text-sm text-gray-600">There is no earlier term to copy from.</p>
      ) : (
        <>
          <label className="block">
            <span className={labelClass}>Copy from</span>
            <select value={sourceId} onChange={(e) => { setProblem(null); setSourceId(e.target.value); }} className={`${inputClass()} mt-1.5`}>
              {sources.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </select>
          </label>

          {loading && (
            <p role="status" className="flex items-center gap-2 py-6 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin text-indigo-600" /> Checking offerings…</p>
          )}
          {!loading && preview.problem && (
            <div className="space-y-3">
              <ProblemAlert problem={preview.problem} />
              <Button size="sm" variant="secondary" icon={RotateCw} onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
            </div>
          )}
          {data && (data.counts.total === 0 ? (
            <p className="text-sm text-gray-600">{data.sourceTerm.name} has no offerings.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-gray-700" role="status">
                <span className="font-semibold text-gray-950">{toCopy} to copy</span>
                {data.counts.conflicts > 0 && <span className="text-amber-700"> · {data.counts.conflicts} with a room or staff conflict to fix before publishing</span>}
                {data.counts.skipped > 0 && <span className="text-gray-500"> · {data.counts.skipped} already in {targetTerm.name}</span>}
              </p>
              <ul className="max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
                {data.offerings.map((o) => {
                  const outcome = OUTCOME[o.outcome] || OUTCOME.ready;
                  return (
                    <li key={o.sourceOfferingId} className="px-4 py-2.5 text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className={`min-w-0 ${o.outcome === 'skipped' ? 'text-gray-400' : 'text-gray-900'}`}>
                          <span className="font-semibold">{o.courseCode}</span> {o.courseName}
                          <span className="ml-2 text-xs text-gray-400 tabular-nums">{o.sectionCount} slot{o.sectionCount === 1 ? '' : 's'}</span>
                        </span>
                        <span className={`shrink-0 text-xs ${outcome.className}`}>{outcome.label}</span>
                      </div>
                      {o.outcome === 'conflict' && (
                        <ul className="mt-1 space-y-0.5 text-xs text-amber-800">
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
