// Req 60: the bachelor project, as its own tab of an advising student's record (Advisor / Coordinator).
//   Eligibility    the Req 59 requirements (same list as the Profile tab)
//   Status         the project in this term's draft, or registered for a later term (cancellable)
//   Current draft  the draft's other courses against the companion limits: at most 2 core + 2 humanities
//   Take it in     Winter or Spring. The draft's own season adds it to this draft now; the other season registers
//                  it, and it goes into that term's draft first when the draft is created (so other courses
//                  there are extra hours).
import { useEffect, useState } from 'react';
import { Navigate, useOutletContext } from 'react-router-dom';
import { Check, GraduationCap, X } from 'lucide-react';
import { advisingApi } from '../api/advisingApi';
import useAuth from '../context/useAuth';
import { BachelorRequirements } from '../components/advising/AdvisingProfilePanel';
import { RecordRow, RecordSheet, ReviewLoading } from '../components/requests/RequestReview';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Button from '../components/ui/OxfordButton';
import { ProblemText } from '../components/ui/ProblemAlert';
import { textLinkClass } from '../components/ui/oxford';
import BachelorTopicPanel from '../components/bachelor/BachelorTopicPanel';
import { canWorkInAdvising, formatCairoDate } from '../utils/advising';
import errorMessage, { toProblem } from '../utils/errorMessage';
import '../components/ui/DataCard.css';

const seasonName = (season) => (season ? `${season[0].toUpperCase()}${season.slice(1)}` : '');
const maroonLink = `${textLinkClass.replace('text-indigo-600', 'text-maroon')} !min-h-0`;

function Limit({ label, courses, max }) {
  return (
    <li className="flex flex-wrap gap-x-2 text-ink">
      <span className="w-28 shrink-0 text-muted">{label}</span>
      <span className="tabular-nums">{courses.length} of {max}</span>
      {courses.length > 0 && <span className="text-muted">· {courses.map((course) => course.code).join(', ')}</span>}
    </li>
  );
}

// The draft's other courses against the limits (from the server's own rule, so it matches the Add check).
function CompanionCheck({ profile }) {
  const { bachelorProject, scheduleStatus, term } = profile;
  const { companions, companionLimits: limits } = bachelorProject;
  if (!scheduleStatus.schedule) return <p className="text-muted">No draft for {term.name} yet, so no other course is taken with it.</p>;
  const total = companions.core.length + companions.humanities.length;
  return (
    <div className="space-y-3">
      <ul className="space-y-1">
        <Limit label="Core" courses={companions.core} max={limits.maxCore} />
        <Limit label="Humanities" courses={companions.humanities} max={limits.maxHumanities} />
      </ul>
      {companions.problems.length ? (
        <ul className="space-y-1">
          {companions.problems.map((problem) => (
            <li key={problem} className="flex items-start gap-2 text-maroon"><X aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" />{problem}</li>
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-ink">
          <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-700" />
          Fits the limits{total > 0 ? '. Taken with the project, these courses are extra hours.' : ''}
        </p>
      )}
    </div>
  );
}

export default function StudentBachelorProjectPage() {
  const { student, basePath } = useOutletContext();
  const { user } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: true, profile: null, error: '' });
  const [season, setSeason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ success: '', error: '' });
  const [confirm, setConfirm] = useState({ open: false, problem: null });

  useEffect(() => {
    const controller = new AbortController();
    advisingApi.getProfile(student._id, undefined, { signal: controller.signal })
      .then((profile) => {
        if (controller.signal.aborted) return;
        setState({ loading: false, profile, error: '' });
        setSeason((current) => current || profile.term.season);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ loading: false, profile: null, error: errorMessage(error, 'The bachelor project details could not be loaded.') });
      });
    return () => controller.abort();
  }, [student._id, attempt]);

  if (state.loading) return <ReviewLoading label="Loading the bachelor project…" />;
  if (state.error) {
    return (
      <p role="alert" className="data-card flex flex-wrap items-center gap-x-3 font-semibold text-maroon sm:px-6">
        {state.error}
        <button type="button" className={`${textLinkClass} !min-h-0`} onClick={() => { setState({ loading: true, profile: null, error: '' }); setAttempt((n) => n + 1); }}>Try again</button>
      </p>
    );
  }

  const { profile } = state;
  const { bachelorProject: project, term, creditAllowance } = profile;
  const { registration, inSchedule } = project;
  // Not eligible and nothing to show (the tab is hidden too): back to the record's Overview.
  if (!project.eligible && !inSchedule && !registration) return <Navigate to={basePath} replace />;
  const canWork = canWorkInAdvising(user);
  const choice = project.seasons.find((option) => option.season === season);
  const isCurrent = Boolean(choice?.isCurrent);
  const canChoose = canWork && project.eligible && !inSchedule && !registration;

  let blocked = '';
  if (!choice?.termId) blocked = `No ${seasonName(season)} term has been created yet.`;
  else if (isCurrent && !term.advisingOpen) blocked = `The advising deadline for ${term.name} has passed.`;
  else if (isCurrent && project.companions.problems.length) blocked = 'Remove courses from the draft until it fits the limits.';

  const done = (text) => {
    setMessage({ success: text, error: '' });
    setAttempt((n) => n + 1);
  };
  const run = async (action, fallback) => {
    setBusy(true);
    setMessage({ success: '', error: '' });
    try {
      done((await action()).message);
      return null;
    } catch (error) {
      const problem = toProblem(error, fallback);
      setMessage({ success: '', error: problem.message });
      return problem;
    } finally {
      setBusy(false);
    }
  };
  const addNow = async () => {
    const problem = await run(() => advisingApi.addBachelorProject(student._id, season, term.id), 'The bachelor project could not be added.');
    setConfirm({ open: Boolean(problem), problem });
  };
  const register = () => run(() => advisingApi.addBachelorProject(student._id, season, term.id), 'The bachelor project could not be registered.');
  const cancel = () => run(() => advisingApi.cancelBachelorRegistration(student._id), 'The registration could not be cancelled.');

  return (
    <div className="space-y-4">
      {message.success && <p role="status" className="font-semibold text-emerald-800">{message.success}</p>}

      <RecordSheet>
        <RecordRow label="Eligibility">
          <p className="font-semibold text-ink">
            {project.alreadyPassed ? `Already passed (${project.passedProjectCode})` : project.eligible ? 'Eligible' : 'Not eligible'}
          </p>
          <BachelorRequirements bachelorProject={project} />
        </RecordRow>

        {(inSchedule || registration) && (
          <RecordRow label="Status">
            {inSchedule ? (
              <p className="text-ink">{inSchedule.courseCode} is in the {term.name} draft.</p>
            ) : (
              <div className="space-y-1">
                <p className="text-ink">
                  Registered for <span className="font-semibold">{registration.termName}</span>
                  {registration.registeredBy && <span className="text-muted"> · by {registration.registeredBy}, {formatCairoDate(registration.registeredAt)}</span>}
                </p>
                <p className="text-muted">It goes into the {registration.termName} draft first when that draft is created, so any other course there is extra hours.</p>
                {canWork && <button type="button" disabled={busy} onClick={cancel} className={maroonLink}>Cancel registration</button>}
              </div>
            )}
          </RecordRow>
        )}

        {/* Only while the project could still go into this term's draft. */}
        {project.eligible && !inSchedule && !registration && (
          <RecordRow label="Current draft"><CompanionCheck profile={profile} /></RecordRow>
        )}

        {canChoose && (
          <RecordRow label="Take it in">
            <div className="space-y-3">
              <fieldset>
                <legend className="sr-only">Take the bachelor project in</legend>
                <div className="inline-flex border border-[#75818a] bg-white">
                  {project.seasons.map((option) => (
                    <label key={option.season} className={`inline-flex min-h-10 cursor-pointer items-center border-r border-[#75818a] px-4 text-sm font-semibold transition-colors last:border-r-0 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-600 ${season === option.season ? 'bg-indigo-600 text-white' : 'text-ink hover:bg-indigo-50'}`}>
                      <input type="radio" name="bachelor-season" value={option.season} checked={season === option.season} onChange={() => { setSeason(option.season); setMessage({ success: '', error: '' }); }} className="sr-only" />
                      {option.termName || seasonName(option.season)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="max-w-prose text-ink">
                {isCurrent
                  ? `Added to the ${term.name} draft now. It uses all ${creditAllowance.allowance} hours, so the courses above become extra hours.`
                  : `Registered for ${choice?.termName || seasonName(season)}. When that draft is created the project goes in first, so any other course there is extra hours.`}
              </p>
              {blocked && <p className="text-maroon">{blocked}</p>}
              {message.error && !confirm.open && <p role="alert" className="font-semibold text-maroon">{message.error}</p>}
              <Button
                icon={GraduationCap}
                disabled={busy || Boolean(blocked)}
                onClick={() => (isCurrent ? setConfirm({ open: true, problem: null }) : register())}
              >
                {isCurrent ? `Add to the ${term.name} draft` : `Register for ${choice?.termName || seasonName(season)}`}
              </Button>
            </div>
          </RecordRow>
        )}
      </RecordSheet>
      {message.error && !canChoose && <p role="alert" className="font-semibold text-maroon">{message.error}</p>}
      {/* Sprint 3: the bachelor topic process (ranking, proposal, assigned topic), read-only. */}
      <BachelorTopicPanel studentId={student._id} />

      <ConfirmDialog
        open={confirm.open}
        title={`Add the bachelor project to the ${term.name} draft?`}
        confirmLabel="Add bachelor project"
        confirmVariant="primary"
        icon={GraduationCap}
        loading={busy}
        error={confirm.problem && <ProblemText problem={confirm.problem} />}
        onCancel={() => setConfirm({ open: false, problem: null })}
        onConfirm={addNow}
      >
        It uses all {creditAllowance.allowance} normal hours of {term.name}. Any other course in the draft becomes extra hours, which must be requested and approved before the schedule can be processed.
      </ConfirmDialog>
    </div>
  );
}
