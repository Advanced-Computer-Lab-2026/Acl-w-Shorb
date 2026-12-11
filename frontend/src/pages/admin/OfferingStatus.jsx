import { useEffect, useId, useState } from 'react';
import { Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import StatusRing from '../../components/dashboard/StatusRing';
import { useCameFrom } from '../../hooks/useBackLink';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { setupPath } from '../../components/offerings/offeringSteps';

import { OFFERING_STATUS } from '../../constants/courseOfferings';
import errorMessage from '../../utils/errorMessage';

const checks = [
  { label: 'Without sections', matches: (offering) => offering.summary.sectionCount === 0 },
  { label: 'Without assigned instructors', matches: (offering) => !offering.instructors?.length },
  { label: 'Missing required section types', matches: (offering) => offering.missingComponents.length > 0 },
];

function OfferingBreakdown({ offerings }) {
  const cameFrom = useCameFrom('Back to the dashboard');
  const [helpOpen, setHelpOpen] = useState(false);
  const helpId = useId();
  const rows = offerings.map((offering) => ({
    offering,
    issues: checks.filter(({ matches }) => matches(offering)),
  }));
  const affected = rows.filter(({ issues }) => issues.length > 0);
  const ready = rows.filter(({ issues }) => issues.length === 0);
  const published = ready.filter(({ offering }) => offering.status === OFFERING_STATUS.PUBLISHED);
  const drafts = ready.filter(({ offering }) => offering.status === OFFERING_STATUS.DRAFT);
  const groups = [
    { label: 'Published', color: 'var(--record-navy)', count: published.length },
    { label: 'Drafted', color: '#b9bfd5', count: drafts.length },
    { label: 'Has issues', color: '#8f2732', count: affected.length },
  ];

  return (
    <>
      <StatusRing groups={groups} unit="offerings" />
      <div className="offering-status-checks">
        <div className="offering-check-heading">
          <h3>Configuration checks</h3>
          <span
            className="offering-check-help"
            onMouseEnter={() => setHelpOpen(true)}
            onMouseLeave={() => setHelpOpen(false)}
          >
            <button
              type="button"
              aria-label="About configuration checks"
              aria-describedby={helpOpen ? helpId : undefined}
              onFocus={() => setHelpOpen(true)}
              onBlur={() => setHelpOpen(false)}
              onClick={() => setHelpOpen(true)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setHelpOpen(false);
              }}
            ><Info size={16} aria-hidden="true" /></button>
            {helpOpen && (
              <span className="offering-check-tooltip" id={helpId} role="tooltip">
                Checks for missing sections, instructor assignments, and required section types. Expand a row to see the affected courses.
              </span>
            )}
          </span>
        </div>
        {checks.map((check) => {
          const records = affected.filter(({ issues }) => issues.includes(check));
          return (
            <details className="offering-check" key={check.label}>
              <summary className="offering-status-row">
                <span>{check.label}</span>
                <span className="offering-check-count">
                  <strong className={records.length > 0 ? 'offering-check-issue-count' : undefined}>{records.length}</strong><span className="offering-check-arrow" aria-hidden="true">›</span>
                </span>
              </summary>
              {records.length ? (
                <ul className="offering-check-courses">
                  {records.map(({ offering }) => (
                    <li key={offering._id}>
                      <Link to={offering.status === OFFERING_STATUS.DRAFT ? setupPath(offering._id) : `/admin/offerings/${offering._id}`} state={cameFrom}>
                        <strong>{offering.courseCode}</strong>
                        {offering.course?.name && <span>{offering.course.name}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="offering-check-empty">No matching offerings.</p>}
            </details>
          );
        })}
      </div>
    </>
  );
}

export default function OfferingStatus({ term }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const termId = term._id;

  useEffect(() => {
    let active = true;
    courseOfferingApi.list({ term: termId })
      .then(({ offerings }) => { if (active) setResult({ offerings }); })
      .catch((error) => { if (active) setResult({ error: errorMessage(error, 'Could not load course offerings.') }); });
    return () => { active = false; };
  }, [termId, attempt]);

  return (
    <section className="offering-status" aria-labelledby="offering-status-title">
      <header className="offering-status-header">
        <div>
          <h2 className="record-heading" id="offering-status-title">Course offering status</h2>
        </div>
        <Link className="record-action" to={`/admin/offerings?term=${termId}`}>View offerings</Link>
      </header>
      {!result && <p className="record-muted" role="status">Loading course offerings…</p>}
      {result?.error && (
        <>
          <p className="record-error" role="alert">{result.error}</p>
          <button className="record-action" type="button" onClick={() => { setResult(null); setAttempt((n) => n + 1); }}>Try again</button>
        </>
      )}
      {result?.offerings && <OfferingBreakdown offerings={result.offerings} />}
    </section>
  );
}
