import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { CheckCircle2, LockKeyhole } from 'lucide-react';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import { STUDENT_TYPES } from '../constants/student';
import { schedulingPreferenceApi } from '../api/schedulingPreferenceApi';
import { termApi } from '../api/termApi';
import useDeadlineStatus from '../hooks/useDeadlineStatus';
import OxfordButton from '../components/ui/OxfordButton';
import FullPageLoader from '../components/FullPageLoader';
import SchedulingPreferenceRequest, {
  PreferenceRegister,
} from '../components/student/SchedulingPreferenceRequest';
import errorMessage from '../utils/errorMessage';
import { getDeadlineStatus } from '../utils/schedule';
import { formatPreferenceDate, preferenceDateParts } from '../utils/schedulingPreferences';
import './SchedulingPreferencesPage.css';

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
          {closed ? 'Closed on ' : 'Submit by '}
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
  const [editing, setEditing] = useState(false);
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
        <h1 ref={loadError ? statusHeading : undefined} tabIndex={loadError ? -1 : undefined} className="font-serif text-[2rem] font-semibold leading-tight text-ink sm:text-[2.375rem]">
          {loadError?.noTerm ? 'No active academic term' : loadError ? 'Couldn’t load scheduling preferences' : 'Scheduling preferences'}
        </h1>
        {!loadError && closed && (
          <p className="max-w-prose text-muted">
            Review the preferences recorded for this term.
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
          {closed || (data.updatedAt && !editing) ? (
            <section aria-labelledby="submitted-preferences-title" className="preference-saved">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-4">
                <div>
                  <h2 id="submitted-preferences-title" className="font-serif text-2xl font-semibold text-ink">Your scheduling preferences</h2>
                  {closed && <p className="mt-2 text-sm text-muted">The submission window has ended. Your preferences can no longer be changed.</p>}
                </div>
                <span className="inline-flex items-center gap-2 text-sm text-muted">{closed ? <LockKeyhole aria-hidden="true" className="size-4" /> : <CheckCircle2 aria-hidden="true" className="size-4" />}{closed ? 'Read-only' : 'Submitted'}</span>
              </div>
              <div className="preference-fields space-y-4" role="region" aria-label="Saved scheduling preferences" tabIndex={0}>
              {data.updatedAt ? <PreferenceRegister items={data.items} note={data.note} courseOptions={data.courseOptions} /> : <div className="py-8 text-muted"><h3 className="mb-2 font-serif text-xl font-semibold text-ink">No preferences submitted</h3><p>No scheduling preferences were submitted for this term.</p></div>}
              </div>
              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
                <p className="text-sm text-muted">{data.updatedAt && <>Last submitted <time dateTime={data.updatedAt}>{formatPreferenceDate(data.updatedAt)}</time></>}</p>
                {closed ? <span className="text-sm text-muted">Editing closed</span> : <OxfordButton onClick={() => setEditing(true)}>Edit preferences</OxfordButton>}
              </footer>
            </section>
          ) : (
            <SchedulingPreferenceRequest
              key={data.term.id}
              data={data}
              onCancel={data.updatedAt ? () => setEditing(false) : undefined}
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
                  setEditing(false);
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
