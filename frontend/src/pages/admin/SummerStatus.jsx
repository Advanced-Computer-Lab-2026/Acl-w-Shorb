// Admin dashboard: the summer courses that still need a decision, fullest first (Sprint 3 extra feature). Hidden while
// no summer course is open or confirmed with something left to do.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SeatsBar from '../../components/summer/SeatsBar';
import { useCameFrom } from '../../hooks/useBackLink';
import { summerApi } from '../../api/summerApi';
import errorMessage from '../../utils/errorMessage';

export default function SummerStatus() {
  const cameFrom = useCameFrom('Back to the dashboard');
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    summerApi.rounds()
      .then((data) => { if (active) setResult({ data }); })
      .catch((error) => { if (active) setResult({ error: errorMessage(error, 'Could not load summer courses.') }); });
    return () => { active = false; };
  }, [attempt]);

  const courses = (result?.data?.rounds || []).flatMap((r) => r.offerings);
  const open = courses.filter((o) => o.status === 'open').sort((a, b) => b.registeredCount / b.maxStudents - a.registeredCount / a.maxStudents);
  const owing = courses.reduce((sum, o) => sum + o.owingCount, 0);
  const noClasses = courses.reduce((sum, o) => sum + o.noClassesCount, 0);
  if (!result || (!result.error && !open.length && !owing && !noClasses)) return null;

  return (
    <section className="offering-status summer-status" aria-labelledby="summer-status-title">
      <header className="offering-status-header">
        <div><h2 className="record-heading" id="summer-status-title">Summer courses</h2></div>
        <Link className="record-action" to="/admin/summer">View summer courses</Link>
      </header>
      {result.error ? (
        <div role="alert"><p>{result.error}</p><button type="button" className="record-action" onClick={() => setAttempt((n) => n + 1)}>Try again</button></div>
      ) : (
        <>
          {open.length > 0 && (
            <div className="offering-status-checks">
              <h3>Not decided yet</h3>
              <ul>
                {open.slice(0, 5).map((o) => (
                  <li key={o.id} className="offering-status-row">
                    <Link to={`/admin/summer/${o.id}`} state={cameFrom} className="font-semibold text-indigo-600 hover:underline">{o.courseCode}</Link>
                    <span className="flex items-center gap-6"><span className="text-muted">Round {o.round}</span><span className="w-40"><SeatsBar taken={o.registeredCount} max={o.maxStudents} /></span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(owing > 0 || noClasses > 0) && (
            <div className="offering-status-checks">
              <h3>Confirmed courses</h3>
              {owing > 0 && <p className="offering-status-row"><span>Students who still owe the second half</span><strong>{owing}</strong></p>}
              {noClasses > 0 && <p className="offering-status-row"><span>Paid students without classes</span><strong>{noClasses}</strong></p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
