// Req 60: add the bachelor project for Winter or Spring. The project takes the whole normal allowance, so every
// other course in the draft becomes extra hours (approval + payment). The server only adds it to a draft whose
// term is in the chosen season, so the other season explains where to add it instead. Probation students are not
// eligible (Req 59), so the add form is never shown to them; the panel only reappears for one when the project was
// added before they went on probation.
// Shown as its own white sheet in the Courses view, like the draft's other sheets.
import { useState } from 'react';
import { GraduationCap } from 'lucide-react';
import Button from '../ui/OxfordButton';
import ConfirmDialog from '../ui/ConfirmDialog';
import { ProblemText } from '../ui/ProblemAlert';
import { advisingApi } from '../../api/advisingApi';
import { hoursLabel } from '../../utils/advising';
import { toProblem } from '../../utils/errorMessage';
import '../ui/DataCard.css';

const SEASONS = [{ value: 'winter', label: 'Winter' }, { value: 'spring', label: 'Spring' }];
const seasonName = (season) => SEASONS.find((s) => s.value === season)?.label || season;

export default function BachelorProjectPanel({ studentId, termId, profile, mandatory, canEdit, onAdded }) {
  const { term, bachelorProject, creditAllowance } = profile;
  const termSeason = term.season;
  const [season, setSeason] = useState(SEASONS.some((s) => s.value === termSeason) ? termSeason : '');
  const [confirm, setConfirm] = useState({ open: false, loading: false, problem: null });

  const inSchedule = bachelorProject.inSchedule;
  if (!bachelorProject.eligible && !inSchedule) return null;

  const allowance = creditAllowance.allowance;
  const limits = bachelorProject.companionLimits;
  const others = (mandatory.schedule?.items || []).filter((item) => item.source !== 'bachelor_project');
  const otherHours = others.reduce((sum, item) => sum + (item.creditHours || 0), 0);
  const firstMissing = mandatory.mustSelectBeforeOtherCourses;
  const wrongSeason = season && season !== termSeason;
  const blocked = !season || wrongSeason || firstMissing.length > 0;

  const add = async () => {
    setConfirm({ open: true, loading: true, problem: null });
    try {
      const response = await advisingApi.addBachelorProject(studentId, season, termId);
      setConfirm({ open: false, loading: false, problem: null });
      onAdded(response.message);
    } catch (error) {
      setConfirm({ open: true, loading: false, problem: toProblem(error, 'The bachelor project could not be added.') });
    }
  };

  return (
    <section aria-labelledby="bachelor-project-title" className="data-card space-y-4 sm:p-6">
      <div>
        <h3 id="bachelor-project-title" className="font-serif text-2xl font-semibold leading-tight text-ink">Bachelor project</h3>
        <p className="mt-1 text-sm text-muted">
          The project uses the whole {allowance}-hour allowance. {creditAllowance.isProbation
            ? 'On probation, no other course can be taken with it.'
            : `Up to ${limits.maxCore} core and ${limits.maxHumanities} humanities courses can be taken with it, as extra hours that need approval and payment.`}
        </p>
      </div>

      {inSchedule ? (
        <p className="text-sm font-medium text-ink">{inSchedule.courseCode} is in this draft for {seasonName(inSchedule.season)}.</p>
      ) : !canEdit ? (
        <p className="text-sm text-ink">The student is eligible, but the project is not in this draft.</p>
      ) : (
        <>
          <fieldset>
            <legend className="text-sm font-semibold text-ink">Take it in</legend>
            <div className="mt-2 inline-flex border border-[#75818a] bg-white">
              {SEASONS.map((option) => (
                <label key={option.value} className={`inline-flex min-h-10 cursor-pointer items-center border-r border-[#75818a] px-4 text-sm font-semibold transition-colors last:border-r-0 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-indigo-600 ${season === option.value ? 'bg-indigo-600 text-white' : 'text-ink hover:bg-indigo-50'}`}>
                  <input type="radio" name="bachelor-season" value={option.value} checked={season === option.value} onChange={() => setSeason(option.value)} disabled={!canEdit} className="sr-only" />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          {wrongSeason && <p className="text-sm text-amber-800">This draft is for {term.name}. To take the project in {seasonName(season)}, add it to the student&apos;s {seasonName(season)} schedule.</p>}
          {!season && <p className="text-sm text-amber-800">The project is taken in Winter or Spring; this draft is for {term.name}.</p>}
          {firstMissing.length > 0 && <p className="text-sm text-ink">Add the mandatory courses first ({firstMissing.join(', ')}).</p>}
          {canEdit && (
            <Button variant="secondary" icon={GraduationCap} disabled={blocked} onClick={() => setConfirm({ open: true, loading: false, problem: null })}>
              Add bachelor project for {seasonName(season) || 'this term'}
            </Button>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirm.open}
        title={`Add the bachelor project for ${seasonName(season)}?`}
        confirmLabel="Add bachelor project"
        confirmVariant="primary"
        icon={GraduationCap}
        loading={confirm.loading}
        error={confirm.problem && <ProblemText problem={confirm.problem} />}
        onCancel={() => setConfirm({ open: false, loading: false, problem: null })}
        onConfirm={add}
      >
        It uses all {allowance} normal hours of {term.name}.{' '}
        {others.length
          ? `The ${hoursLabel(otherHours)} already in the draft (${others.map((item) => item.courseCode).join(', ')}) become extra hours, which must be requested and approved before the schedule can be processed.`
          : 'Any course added with it will be extra hours.'}
      </ConfirmDialog>
    </section>
  );
}
