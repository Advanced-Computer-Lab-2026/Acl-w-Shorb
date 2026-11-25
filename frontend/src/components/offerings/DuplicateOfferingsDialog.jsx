// Req 24: copy the offerings of a previous Winter / Spring / Summer term into this term. The Administrator picks
// the source season and academic year (the season defaults to the target's, since the catalogue only lets a course
// be published in the seasons it is taught in). Choosing them loads a preview straight away; copies are unpublished
// drafts, offerings already in the target are skipped, and room / instructor clashes are flagged for review.
import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Check, ChevronDown, Copy, Minus,
} from 'lucide-react';
import Dialog from '../ui/Dialog';
import { ProblemText } from '../ui/ProblemAlert';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import { SEASON_LABELS } from '../../constants/courses';
import {
  controlClass, fieldLabelClass, primaryButtonClass, secondaryButtonClass, textLinkClass,
} from '../ui/oxford';

const SEASONS = Object.keys(SEASON_LABELS);
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

// Season as a segmented control: one choice, seasons with no earlier term are disabled.
function SeasonPicker({ value, available, onChange }) {
  return (
    <fieldset>
      <legend className={fieldLabelClass}>Season</legend>
      <div className="mt-1 inline-flex rounded-sm border border-[#75818a]">
        {SEASONS.map((s, i) => {
          const on = s === value;
          const enabled = available.has(s);
          return (
            <label
              key={s}
              className={`relative flex min-h-11 min-w-[5.5rem] items-center justify-center px-4 text-[15px] font-semibold transition-colors focus-within:z-10 focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-indigo-600 ${
                i > 0 ? 'border-l border-[#75818a]' : ''
              } ${on ? 'bg-indigo-600 text-white' : enabled ? 'cursor-pointer bg-white text-ink hover:bg-indigo-50' : 'cursor-not-allowed bg-white text-muted/60'}`}
            >
              <input type="radio" name="copy-season" value={s} checked={on} disabled={!enabled} onChange={() => onChange(s)} className="sr-only" />
              {SEASON_LABELS[s]}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Outcome({ offering }) {
  if (offering.outcome === 'skipped') {
    return <span className="inline-flex items-center gap-1.5 text-sm text-muted"><Minus aria-hidden="true" className="h-4 w-4" />Already offered</span>;
  }
  if (offering.outcome === 'conflict') {
    return <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-maroon"><AlertTriangle aria-hidden="true" className="h-4 w-4" />{plural(offering.conflicts.length, 'clash', 'clashes')}</span>;
  }
  return <span className="inline-flex items-center gap-1.5 text-sm text-emerald-800"><Check aria-hidden="true" className="h-4 w-4" />Ready</span>;
}

function OfferingRow({ offering }) {
  const skipped = offering.outcome === 'skipped';
  const facts = [plural(offering.sectionCount, 'group'), offering.totalCapacity ? `${offering.totalCapacity} seats` : null].filter(Boolean).join(' · ');
  const head = (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className={`text-[15px] ${skipped ? 'text-muted' : 'text-ink'}`}>
          <span className="font-semibold">{offering.courseCode}</span> {offering.courseName}
        </p>
        <p className="text-sm tabular-nums text-muted">{facts}</p>
      </div>
      <span className="flex shrink-0 items-center gap-2 pt-0.5">
        <Outcome offering={offering} />
        {offering.outcome === 'conflict' && <ChevronDown aria-hidden="true" className="h-4 w-4 text-muted transition-transform group-open:rotate-180" />}
      </span>
    </div>
  );

  if (offering.outcome !== 'conflict') return <li className="px-4 py-3">{head}</li>;
  // Clashes are listed on demand so a long preview stays readable; they are fixed in the copied draft.
  return (
    <li>
      <details className="group">
        <summary className="cursor-pointer list-none px-4 py-3 hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 [&::-webkit-details-marker]:hidden">
          {head}
        </summary>
        <ul className="mx-4 mb-3 space-y-1.5 border-l-2 border-maroon/40 pl-3 text-sm text-ink">
          {offering.conflicts.map((c, i) => <li key={`${c.type}-${c.section}-${i}`}>{c.message}</li>)}
        </ul>
      </details>
    </li>
  );
}

function Totals({ counts, targetName }) {
  const toCopy = counts.ready + counts.conflicts;
  const cells = [
    { label: 'Will be copied', value: toCopy },
    { label: 'Have a clash to fix', value: counts.conflicts, tone: counts.conflicts ? 'text-maroon' : '' },
    { label: `Already in ${targetName}`, value: counts.skipped },
  ];
  return (
    <dl role="status" className="grid grid-cols-3 divide-x divide-rule border border-rule">
      {cells.map((c) => (
        <div key={c.label} className="px-4 py-3">
          <dt className="text-sm text-muted">{c.label}</dt>
          <dd className={`mt-0.5 font-serif text-2xl font-semibold tabular-nums text-ink ${c.tone || ''}`}>{c.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function DuplicateOfferingsDialog({
  targetTerm, terms, onClose, onCompleted,
}) {
  // Earlier terms only, newest first.
  const sources = useMemo(() => terms
    .filter((t) => t._id !== targetTerm._id && new Date(t.termStart) < new Date(targetTerm.termStart))
    .sort((a, b) => new Date(b.termStart) - new Date(a.termStart)), [targetTerm, terms]);
  const seasonsWithTerms = useMemo(() => new Set(sources.map((t) => t.season)), [sources]);
  const [season, setSeason] = useState(() => (seasonsWithTerms.has(targetTerm.season) ? targetTerm.season : sources[0]?.season || ''));
  const years = sources.filter((t) => t.season === season);
  const [sourceId, setSourceId] = useState(() => years[0]?._id || '');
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

  const pickSeason = (s) => {
    setProblem(null);
    setSeason(s);
    setSourceId(sources.find((t) => t.season === s)?._id || '');
  };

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

  return (
    <Dialog
      open
      size="xl"
      busy={copying}
      onClose={onClose}
      onSubmit={copy}
      title={`Copy offerings into ${targetTerm.name}`}
      description="Courses, staff, groups and classes are copied as drafts. Students, seats taken and requests stay behind."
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
      {problem && <div role="alert" className="text-maroon"><ProblemText problem={problem} /></div>}

      {!sources.length ? (
        <p className="text-muted">There is no earlier term to copy from.</p>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
            <SeasonPicker value={season} available={seasonsWithTerms} onChange={pickSeason} />
            <div className="w-56">
              <label htmlFor="copy-year" className={fieldLabelClass}>Academic year</label>
              <select id="copy-year" value={sourceId} onChange={(e) => { setProblem(null); setSourceId(e.target.value); }} className={`${controlClass()} mt-1`}>
                {years.map((t) => <option key={t._id} value={t._id}>{t.academicYear}</option>)}
              </select>
            </div>
          </div>

          {otherSeason && (
            <p className="flex gap-2 border-l-2 border-maroon bg-red-50 px-3 py-2.5 text-sm text-ink">
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-maroon" />
              <span>
                You are copying a {SEASON_LABELS[source.season]} term into a {SEASON_LABELS[targetTerm.season]} term.
                Courses the catalogue doesn&apos;t teach in {SEASON_LABELS[targetTerm.season]} are copied but can&apos;t be published.
              </span>
            </p>
          )}

          {loading && <p role="status" className="py-6 text-center text-muted">Checking {source?.name}…</p>}
          {!loading && preview.problem && (
            <div role="alert" className="space-y-1 text-maroon">
              <ProblemText problem={preview.problem} />
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className={textLinkClass}>Try again</button>
            </div>
          )}
          {data && (data.counts.total === 0 ? (
            <p className="border border-dashed border-rule py-8 text-center text-muted">{data.sourceTerm.name} has no offerings to copy.</p>
          ) : (
            <div className="space-y-3">
              <Totals counts={data.counts} targetName={targetTerm.name} />
              {data.counts.conflicts > 0 && (
                <p className="text-sm text-muted">Clashes are copied as they are. Open a course to see them; fix them in the draft before publishing.</p>
              )}
              <ul className="max-h-80 divide-y divide-rule overflow-y-auto border border-rule" aria-label={`Offerings of ${data.sourceTerm.name}`}>
                {data.offerings.map((o) => <OfferingRow key={o.sourceOfferingId} offering={o} />)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
