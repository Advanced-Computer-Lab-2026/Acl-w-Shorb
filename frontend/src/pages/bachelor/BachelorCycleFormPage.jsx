// Sprint 3 B1 (Bachleor.md): /bachelor/cycles/new creates the next term's cycle (as a draft);
// /bachelor/cycles/:id/edit changes its dates and settings until it is released. Coordinator only.
// Laid out like "Edit term": back link, title, one record sheet of fields, then Cancel / Save.
// The date order is checked as the form is filled; the server checks it again.
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ReviewHeader, ReviewLoading, ReviewUnavailable, RecordRow, RecordSheet } from '../../components/requests/RequestReview';
import { ProblemText } from '../../components/ui/ProblemAlert';
import { TextField } from '../../components/ui/FormFields';
import { primaryButtonClass, secondaryButtonClass } from '../../components/ui/oxford';
import { bachelorApi } from '../../api/bachelorApi';
import { CYCLE_DATE_FIELDS, cyclePath } from '../../constants/bachelor';
import { formatDay, toDeadlineInput } from '../../constants/terms';
import errorMessage, { toProblem } from '../../utils/errorMessage';

const DAY = 24 * 60 * 60 * 1000;
const at = (days, hour, minute) => {
  const d = new Date(Date.now() + days * DAY);
  d.setHours(hour, minute, 0, 0);
  return d;
};

/** A typical cycle starting tomorrow, with the release kept before the term starts. */
function suggestedDates(termStart) {
  const latestRelease = new Date(new Date(termStart).getTime() - DAY);
  latestRelease.setHours(12, 0, 0, 0);
  const release = new Date(Math.min(at(35, 12, 0).getTime(), latestRelease.getTime()));
  const ranking = new Date(Math.min(at(28, 23, 59).getTime(), release.getTime() - 3 * DAY));
  const proposal = new Date(Math.min(at(14, 23, 59).getTime(), ranking.getTime() - 3 * DAY));
  return {
    opensAt: toDeadlineInput(at(1, 8, 0).toISOString()),
    proposalDeadline: toDeadlineInput(proposal.toISOString()),
    rankingDeadline: toDeadlineInput(ranking.toISOString()),
    releaseAt: toDeadlineInput(release.toISOString()),
  };
}

const toValues = (cycle) => ({
  ...Object.fromEntries(CYCLE_DATE_FIELDS.map(({ name }) => [name, toDeadlineInput(cycle[name])])),
  rankCount: String(cycle.rankCount ?? 10),
  maxStudentsPerSupervisor: cycle.maxStudentsPerSupervisor == null ? '' : String(cycle.maxStudentsPerSupervisor),
});

/** Same rules as the backend (bachelorRules.cycleDateProblems / cycleSettingProblems). */
function validate(values, { termStart, releaseChanged }) {
  const errors = {};
  const date = (name) => (values[name] ? new Date(values[name]) : null);
  CYCLE_DATE_FIELDS.forEach(({ name, label }) => { if (!date(name) || Number.isNaN(date(name).getTime())) errors[name] = `Enter the ${label.toLowerCase()}`; });
  if (!Object.keys(errors).length) {
    const [opens, proposal, ranking, release] = CYCLE_DATE_FIELDS.map(({ name }) => date(name));
    if (proposal <= opens) errors.proposalDeadline = 'Must be after the opening date';
    if (ranking < proposal) errors.rankingDeadline = 'Must be on or after the proposal deadline, so a rejected proposal still leaves time to rank';
    if (release <= ranking) errors.releaseAt = 'Must be after the ranking deadline';
    else if (termStart && release >= new Date(termStart)) errors.releaseAt = `Must be before the term starts (${formatDay(termStart)})`;
    else if (releaseChanged && release <= new Date()) errors.releaseAt = 'Must be in the future';
  }
  if (!/^\d+$/.test(values.rankCount) || Number(values.rankCount) < 1 || Number(values.rankCount) > 20) errors.rankCount = 'Enter a whole number from 1 to 20';
  if (values.maxStudentsPerSupervisor !== '' && (!/^\d+$/.test(values.maxStudentsPerSupervisor) || Number(values.maxStudentsPerSupervisor) < 1 || Number(values.maxStudentsPerSupervisor) > 30)) {
    errors.maxStudentsPerSupervisor = 'Enter a whole number from 1 to 30, or leave it empty for no limit';
  }
  return errors;
}

const toBody = (values) => ({
  ...Object.fromEntries(CYCLE_DATE_FIELDS.map(({ name }) => [name, new Date(values[name]).toISOString()])),
  rankCount: Number(values.rankCount),
  maxStudentsPerSupervisor: values.maxStudentsPerSupervisor === '' ? null : Number(values.maxStudentsPerSupervisor),
});

export default function BachelorCycleFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const backTo = editing ? cyclePath(id) : '/bachelor/cycles';
  const backLabel = editing ? 'Back to the cycle' : 'Back to bachelor cycles';

  const [load, setLoad] = useState({ loading: true, error: '', cycle: null, term: null });
  const [attempt, setAttempt] = useState(0);
  const [initial, setInitial] = useState(null);
  const [values, setValues] = useState(null);
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (editing) {
          const cycle = await bachelorApi.getCycle(id);
          if (cancelled) return;
          const v = toValues(cycle);
          setInitial(v); setValues(v);
          setLoad({ loading: false, error: '', cycle, term: cycle.term });
        } else {
          const { nextTerm } = await bachelorApi.options();
          if (cancelled) return;
          if (nextTerm) {
            const v = { ...suggestedDates(nextTerm.termStart), rankCount: '10', maxStudentsPerSupervisor: '' };
            setInitial(v); setValues(v);
          }
          setLoad({ loading: false, error: '', cycle: null, term: nextTerm });
        }
      } catch (err) {
        if (!cancelled) setLoad({ loading: false, error: errorMessage(err, 'Could not load the cycle.'), cycle: null, term: null });
      }
    })();
    return () => { cancelled = true; };
  }, [editing, id, attempt]);

  if (load.loading) return <><ReviewHeader backTo={backTo} backLabel={backLabel} /><ReviewLoading label="Loading…" /></>;
  if (load.error) return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="Could not load the cycle" message={load.error} onRetry={() => { setLoad((l) => ({ ...l, loading: true })); setAttempt((n) => n + 1); }} />;
  if (!editing && !load.term) {
    return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="No upcoming term" message="There is no upcoming Winter or Spring term yet. The Administrator must create it before you can plan its bachelor topics." />;
  }
  if (!editing && load.term.hasCycle) {
    return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title={`${load.term.name} already has a cycle`} message="Open it from the list of bachelor cycles to change its dates." />;
  }
  if (editing && !load.cycle.permissions.canEdit) {
    return <ReviewUnavailable backTo={backTo} backLabel={backLabel} title="This cycle can no longer be changed" message="It has been released." />;
  }

  const termStart = load.term?.termStart;
  const rankCountLocked = editing && !load.cycle.permissions.canEditRankCount;
  const set = (name) => (value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const found = validate(values, { termStart, releaseChanged: !editing || values.releaseAt !== initial.releaseAt });
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    let body = toBody(values);
    if (editing) {
      const changed = Object.keys(values).filter((k) => values[k] !== initial[k]);
      body = Object.fromEntries(Object.entries(body).filter(([k]) => changed.includes(k)));
      if (!Object.keys(body).length) { navigate(backTo); return; }
    }
    setSaving(true);
    try {
      const result = editing ? await bachelorApi.updateCycle(id, body) : await bachelorApi.createCycle(body);
      navigate(cyclePath(result.cycle.id), { replace: true, state: { flash: result.message } });
    } catch (err) {
      const details = err.response?.data?.details;
      if (Array.isArray(details)) setErrors(Object.fromEntries(details.filter((d) => d.field).map((d) => [d.field, d.message])));
      setProblem(toProblem(err, `Could not ${editing ? 'save' : 'create'} the cycle.`));
      setSaving(false);
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        title={editing ? `Edit ${load.term.name} cycle` : `New bachelor cycle: ${load.term.name}`}
        meta={[termStart && `Term starts ${formatDay(termStart)}`, !editing && 'Created as a draft: only staff see it until you publish it']}
      />
      <form onSubmit={submit} noValidate className="space-y-6">
        {problem && <div role="alert" className="text-maroon"><ProblemText problem={problem} /></div>}
        <RecordSheet alignTop>
          <RecordRow label="Dates">
            <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
              {CYCLE_DATE_FIELDS.map(({ name, label, hint }) => (
                <TextField
                  key={name}
                  appearance="portal"
                  type="datetime-local"
                  label={label}
                  value={values[name]}
                  onChange={set(name)}
                  error={errors[name]}
                  hint={hint}
                />
              ))}
            </div>
            <p className="max-w-3xl text-sm text-muted">Students act until each deadline: actions are blocked right after the time set.</p>
          </RecordRow>
          <RecordRow label="Settings">
            <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
              <TextField
                appearance="portal"
                type="number"
                min={1}
                max={20}
                inputMode="numeric"
                label="Topics each student ranks"
                value={values.rankCount}
                onChange={set('rankCount')}
                error={errors.rankCount}
                disabled={rankCountLocked}
                hint={rankCountLocked ? 'Fixed once the cycle has opened.' : 'Usually 10. Fewer if fewer topics exist in a major.'}
              />
              <TextField
                appearance="portal"
                type="number"
                min={1}
                max={30}
                inputMode="numeric"
                label="Students per supervisor (optional)"
                value={values.maxStudentsPerSupervisor}
                onChange={set('maxStudentsPerSupervisor')}
                error={errors.maxStudentsPerSupervisor}
                placeholder="No limit"
                hint="Leave empty for no limit."
              />
            </div>
          </RecordRow>
        </RecordSheet>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => navigate(backTo)} disabled={saving} className={secondaryButtonClass}>Cancel</button>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create cycle'}
          </button>
        </div>
      </form>
    </div>
  );
}
