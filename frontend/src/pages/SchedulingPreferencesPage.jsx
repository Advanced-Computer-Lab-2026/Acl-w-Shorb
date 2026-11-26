import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import { STUDENT_TYPES } from '../constants/student';
import { schedulingPreferenceApi } from '../api/schedulingPreferenceApi';
import { termApi } from '../api/termApi';
import useDeadlineStatus from '../hooks/useDeadlineStatus';
import BackLink from '../components/ui/BackLink';
import OxfordButton from '../components/ui/OxfordButton';
import FullPageLoader from '../components/FullPageLoader';
import SchedulingPreferenceRequest, {
  PreferenceSummary,
} from '../components/student/SchedulingPreferenceRequest';
import errorMessage from '../utils/errorMessage';
import { getDeadlineStatus } from '../utils/schedule';
import { formatPreferenceDate, preferenceDateParts } from '../utils/schedulingPreferences';

function DeadlineBanner({ term, closed, headingRef }) {
  const deadline = term.advisingClosesAt;
  const { day, month } = preferenceDateParts(deadline);
  return (
    <section className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-sm border border-rule border-l-[3px] bg-white px-4 py-3 sm:px-5 ${closed ? 'border-l-maroon' : 'border-l-indigo-600'}`}>
      <div aria-hidden="true" className="min-w-12 shrink-0 border-r border-rule pr-3 text-center text-indigo-600 sm:pr-4">
        <span className="block font-serif text-[2rem] font-semibold leading-none tabular-nums">{day}</span>
        <span className="text-xs font-semibold uppercase tracking-wide">{month}</span>
      </div>
      <div className="min-w-0 flex-1 basis-48">
        <h2 ref={headingRef} tabIndex={closed ? -1 : undefined} className="text-sm font-semibold text-ink">{closed ? 'The submission deadline has passed' : 'Scheduling preferences are open'}</h2>
        <p className="mt-1 text-sm text-muted">
          {term.name} · {closed ? 'Closed on ' : 'Submit by '}
          <time dateTime={deadline}>{formatPreferenceDate(deadline)}</time>
        </p>
      </div>
      <span className={`text-sm font-semibold ${closed ? 'text-maroon' : 'text-indigo-600'}`}>{closed ? 'Closed' : 'Open for submission'}</span>
    </section>
  );
}

function StudentPreferences() {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const statusHeading = useRef(null);
  const { isPassed, refreshDeadline } = useDeadlineStatus(data?.term.advisingClosesAt);

  const load = useCallback(async () => {
    let preferences;
    try {
      preferences = await schedulingPreferenceApi.getMyPreferences();
      const details = await termApi.getById(preferences.term.id);
      const advisingClosesAt = details.advisingClosesAt ?? details.advisingDeadline ?? preferences.term.advisingDeadline;
      if (!getDeadlineStatus(advisingClosesAt).isKnown) {
        setLoadError({ message: 'Could not load the advising deadline.' });
        return null;
      }
      const next = {
        ...preferences,
        canEdit: details.advisingOpen ?? preferences.canEdit,
        term: { ...preferences.term, advisingClosesAt },
      };
      refreshDeadline();
      setData(next);
      setLoadError(null);
      return next;
    } catch (error) {
      setLoadError({
        noTerm: !preferences && error?.response?.status === 404,
        message: errorMessage(error, preferences ? 'Could not load the advising deadline.' : 'Could not load your scheduling preferences.'),
      });
      return null;
    }
  }, [refreshDeadline]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const closed = Boolean(data) && (!data.canEdit || isPassed);
  useEffect(() => {
    if (closed || loadError) statusHeading.current?.focus();
  }, [closed, loadError]);

  if (!data && !loadError) return <FullPageLoader />;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-8">
      <header className="space-y-3">
        <BackLink to="/student">Back to dashboard</BackLink>
        <h1 ref={loadError ? statusHeading : undefined} tabIndex={loadError ? -1 : undefined} className="font-serif text-[2rem] font-semibold leading-tight text-ink sm:text-[2.375rem]">
          {loadError?.noTerm ? 'No active academic term' : loadError ? 'Couldn’t load scheduling preferences' : 'Scheduling preferences'}
        </h1>
        {!loadError && (
          <p className="max-w-prose text-muted">
            {closed ? 'Review the preferences recorded for this term.' : 'Tell your academic advisor what matters most when planning your timetable.'}
          </p>
        )}
      </header>

      {loadError ? (
        <div className="space-y-3">
          <p role={loadError.noTerm ? 'status' : 'alert'} className={loadError.noTerm ? 'text-muted' : 'text-maroon'}>
            {loadError.noTerm ? 'Scheduling preferences will be available when an academic term is active.' : loadError.message}
          </p>
          {!loadError.noTerm && (
            <OxfordButton variant="secondary" onClick={() => { setData(null); setLoadError(null); load(); }}>Try again</OxfordButton>
          )}
        </div>
      ) : (
        <>
          <DeadlineBanner term={data.term} closed={closed} headingRef={closed ? statusHeading : undefined} />
          {closed ? (
            <section aria-labelledby="submitted-preferences-title" className="space-y-4 rounded-sm border border-rule bg-white p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-4">
                <h2 id="submitted-preferences-title" className="font-serif text-2xl font-semibold text-ink">Submitted preferences</h2>
                <span className="inline-flex items-center gap-2 text-sm text-muted"><LockKeyhole aria-hidden="true" className="size-4" />Read-only</span>
              </div>
              <PreferenceSummary items={data.items} note={data.note} courseOptions={data.courseOptions} empty="No preferences were submitted for this term." />
              {data.updatedAt && <p className="border-t border-rule pt-3 text-sm text-muted">Last submitted <time dateTime={data.updatedAt}>{formatPreferenceDate(data.updatedAt)}</time></p>}
            </section>
          ) : (
            <SchedulingPreferenceRequest
              key={data.term.id}
              data={data}
              onSubmit={async (request) => {
                if (getDeadlineStatus(data.term.advisingClosesAt, refreshDeadline()).isPassed) return null;
                try {
                  const currentTerm = await termApi.getCurrent();
                  const currentDeadline = currentTerm.advisingClosesAt ?? currentTerm.advisingDeadline;
                  if (currentTerm._id !== data.term.id || currentTerm.advisingOpen === false || getDeadlineStatus(currentDeadline).isPassed) {
                    await load();
                    return null;
                  }
                  const saved = await schedulingPreferenceApi.saveMyPreferences(request);
                  if (saved.term?.id !== data.term.id || saved.term?.advisingDeadline !== data.term.advisingDeadline) {
                    await load();
                    return null;
                  }
                  setData({ ...saved, term: data.term });
                  refreshDeadline();
                  return saved;
                } catch (error) {
                  if ([403, 404].includes(error?.response?.status)) {
                    const latest = await load();
                    if (!latest?.canEdit) return null;
                  }
                  throw error;
                }
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

export default function SchedulingPreferencesPage() {
  const { user } = useAuth();
  return user?.role === ROLES.STUDENT && user.studentType === STUDENT_TYPES.ADVISING
    ? <StudentPreferences />
    : <Navigate to="/student" replace />;
}
