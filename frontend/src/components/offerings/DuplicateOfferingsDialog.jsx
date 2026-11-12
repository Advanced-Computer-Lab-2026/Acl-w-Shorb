import { useMemo, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Copy, Layers, RotateCw, ShieldAlert, SkipForward,
} from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import ProblemAlert from '../ui/ProblemAlert';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import { inputClass } from './fieldStyles';

const seasonLabel = (season) => season ? `${season[0].toUpperCase()}${season.slice(1)}` : '';
const termLabel = (term) => `${term.name}${term.isEnded ? ' (ended)' : ''}`;

const outcomeConfig = {
  ready: { label: 'Ready to copy', className: 'bg-green-50 text-green-700', icon: CheckCircle2 },
  conflict: { label: 'Conflict to review', className: 'bg-amber-50 text-amber-800', icon: AlertTriangle },
  skipped: { label: 'Already exists · skip', className: 'bg-gray-100 text-gray-600', icon: SkipForward },
};

function Count({ value, label, tone = 'text-gray-900' }) {
  return (
    <div className="min-w-[7rem] rounded-xl border border-gray-200 bg-white px-3 py-3">
      <p className={`text-xl font-bold ${tone}`}>{value}</p>
      <p className="mt-0.5 text-xs font-medium text-gray-500">{label}</p>
    </div>
  );
}

function PreviewRow({ offering }) {
  const config = outcomeConfig[offering.outcome] || outcomeConfig.ready;
  const Icon = config.icon;
  return (
    <li className="border-b border-gray-100 px-4 py-4 last:border-b-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-semibold text-gray-900">
            {offering.courseCode}
            <span className="ml-2 font-normal text-gray-500">{offering.courseName}</span>
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {offering.sectionCount} section{offering.sectionCount === 1 ? '' : 's'} · {offering.totalCapacity} total seats
          </p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${config.className}`}>
          <Icon className="h-3.5 w-3.5" />
          {config.label}
        </span>
      </div>
      {offering.outcome === 'conflict' && (
        <ul className="mt-3 space-y-1 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {offering.conflicts.map((conflict, index) => (
            <li key={`${conflict.type}-${conflict.section}-${index}`}>{conflict.message}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function DuplicateOfferingsDialog({ targetTerm, terms, onClose, onCompleted }) {
  const sources = useMemo(() => terms
    .filter((term) => term._id !== targetTerm._id && new Date(term.termStart) < new Date(targetTerm.termStart)), [targetTerm, terms]);
  const [sourceId, setSourceId] = useState(sources[0]?._id || '');
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState(null);

  const sourceTerm = sources.find((term) => term._id === sourceId);
  const isComplete = Boolean(result);

  const submit = async () => {
    if (isComplete) {
      onClose();
      return;
    }
    if (!sourceId) {
      setProblem({ message: 'Choose a previous academic term first.' });
      return;
    }
    setLoading(true);
    setProblem(null);
    try {
      const body = { sourceTerm: sourceId, targetTerm: targetTerm._id };
      if (!preview) {
        setPreview(await courseOfferingApi.previewDuplicate(body));
      } else {
        const copied = await courseOfferingApi.duplicate(body);
        setResult(copied);
        onCompleted(copied);
      }
    } catch (error) {
      setProblem(toProblem(error, preview ? 'Could not copy the course offerings.' : 'Could not prepare the duplication preview.'));
    } finally {
      setLoading(false);
    }
  };

  const resetPreview = () => {
    setPreview(null);
    setProblem(null);
  };

  return (
    <Dialog
      open
      size="xl"
      busy={loading}
      onClose={onClose}
      onSubmit={submit}
      title={isComplete ? 'Course offerings copied' : preview ? 'Review course offering copy' : 'Duplicate course offerings'}
      description={isComplete
        ? `The copied offerings are unpublished drafts in ${targetTerm.name}.`
        : `Copy offerings from an earlier term into ${targetTerm.name}. Existing target offerings will not be overwritten.`}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>{isComplete ? 'Done' : 'Cancel'}</Button>
          {!isComplete && preview && (
            <Button variant="secondary" onClick={resetPreview} disabled={loading}>Change source</Button>
          )}
          {!isComplete && (
            <Button type="submit" icon={preview ? Copy : RotateCw} loading={loading} loadingText={preview ? 'Copying...' : 'Preparing...'}>
              {preview ? 'Copy offerings' : 'Review copy'}
            </Button>
          )}
        </>
      )}
    >
      <ProblemAlert problem={problem} />

      {!isComplete && !preview && (
        <>
          <div className="flex items-start gap-3 rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
            <Copy className="mt-0.5 h-4 w-4 shrink-0" />
            <p>Every copied offering starts as an unpublished draft. Enrolled students, schedules, requests, and activity history stay in the source term.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-gray-700">Copy from</span>
              <select
                value={sourceId}
                onChange={(event) => setSourceId(event.target.value)}
                className={inputClass(!sourceId)}
                disabled={!sources.length}
              >
                <option value="">Select a previous term</option>
                {sources.map((term) => (
                  <option key={term._id} value={term._id}>{termLabel(term)}</option>
                ))}
              </select>
              {sourceTerm && <span className="mt-1.5 block text-xs text-gray-500">{seasonLabel(sourceTerm.season)} · {sourceTerm.academicYear}</span>}
            </label>
            <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
              <p className="text-sm font-semibold text-gray-700">Copy into</p>
              <p className="mt-1 text-sm text-gray-900">{targetTerm.name}</p>
              <p className="mt-1 text-xs text-gray-500">{seasonLabel(targetTerm.season)} · {targetTerm.academicYear}</p>
            </div>
          </div>
          {!sources.length && (
            <Alert variant="warning" icon={ShieldAlert}>No earlier Winter, Spring, or Summer term is available for this target term.</Alert>
          )}
        </>
      )}

      {preview && !isComplete && (
        <>
          <div className="flex flex-wrap gap-3" aria-label="Duplication preview summary">
            <Count value={preview.counts.total} label="Source offerings" />
            <Count value={preview.counts.ready} label="Ready to copy" tone="text-green-700" />
            <Count value={preview.counts.conflicts} label="With conflicts" tone="text-amber-700" />
            <Count value={preview.counts.skipped} label="Will be skipped" tone="text-gray-600" />
          </div>
          {preview.counts.conflicts > 0 && (
            <Alert variant="warning" icon={AlertTriangle}>
              Conflicting offerings will still be copied, but their room or instructor conflicts will be flagged for review.
            </Alert>
          )}
          {preview.counts.total === 0 ? (
            <Alert variant="notice" icon={Layers}>The selected source term has no course offerings to copy.</Alert>
          ) : (
            <section className="overflow-hidden rounded-xl border border-gray-200" aria-label="Offerings to copy">
              <div className="border-b border-gray-100 bg-gray-50 px-4 py-3">
                <h3 className="text-sm font-semibold text-gray-900">Offerings from {preview.sourceTerm.name}</h3>
                <p className="mt-1 text-xs text-gray-500">Review each outcome before copying into {preview.targetTerm.name}.</p>
              </div>
              <ul className="max-h-72 overflow-y-auto">
                {preview.offerings.map((offering) => <PreviewRow key={offering.sourceOfferingId} offering={offering} />)}
              </ul>
            </section>
          )}
        </>
      )}

      {isComplete && (
        <>
          <Alert variant="success" icon={CheckCircle2}>{result.message}</Alert>
          <div className="flex flex-wrap gap-3">
            <Count value={result.counts.copied} label="Copied as drafts" tone="text-green-700" />
            <Count value={result.counts.skipped} label="Skipped existing" tone="text-gray-600" />
            <Count value={result.counts.conflicts} label="Need conflict review" tone="text-amber-700" />
          </div>
          {result.counts.conflicts > 0 && (
            <Alert variant="warning" icon={AlertTriangle}>Review the flagged offerings before publishing them. Scheduling can only use offerings after publication.</Alert>
          )}
        </>
      )}
    </Dialog>
  );
}
