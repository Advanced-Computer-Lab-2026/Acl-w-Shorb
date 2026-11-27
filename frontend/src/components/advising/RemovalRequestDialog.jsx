// Req 64: an Advisor asks the Coordinator to remove a course from the student's mandatory list.
import { useId, useState } from 'react';
import { Send } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/OxfordButton';
import ProblemAlert from '../ui/ProblemAlert';
import { controlClass, fieldLabelClass } from '../ui/oxford';
import { mandatoryRemovalApi } from '../../api/mandatoryRemovalApi';
import { REMOVAL_REASONS, REMOVAL_REASON_OPTIONS, REMOVAL_TEXT_MAX } from '../../constants/mandatoryRemovals';
import { mandatoryReason } from '../../utils/advising';
import { toProblem } from '../../utils/errorMessage';

const EMPTY = { reason: '', pairedCourseId: '', details: '' };

export default function RemovalRequestDialog({ course, student, termId, termName, pairOptions, onClose, onSent }) {
  const pairId = useId();
  const detailsId = useId();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);
  const needsPair = form.reason === REMOVAL_REASONS.RESTRICTED_PAIR;
  const set = (key) => (value) => { setForm((current) => ({ ...current, [key]: value })); setErrors((current) => ({ ...current, [key]: '' })); };

  const submit = async () => {
    const details = form.details.trim();
    const nextErrors = {
      reason: form.reason ? '' : 'Choose why the course should be removed.',
      pairedCourseId: needsPair && !form.pairedCourseId ? 'Choose the course it would be taken with.' : '',
      details: details ? '' : 'Explain the case for the Coordinator.',
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    setSaving(true);
    setProblem(null);
    try {
      const response = await mandatoryRemovalApi.create({
        studentId: student._id,
        courseId: course.courseId,
        reason: form.reason,
        details,
        ...(needsPair ? { pairedCourseId: form.pairedCourseId } : {}),
        ...(termId ? { termId } : {}),
      });
      onSent(response.message);
    } catch (error) {
      setProblem(toProblem(error, 'The removal request could not be sent.'));
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      title={`Request removal of ${course.code}`}
      description={`${student.fullName} · ${termName}`}
      appearance="record"
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="submit" icon={Send} loading={saving} loadingText="Sending…">Send to Coordinator</Button>
        </>
      )}
    >
      <div className="text-sm">
        <p className="font-semibold text-ink">{course.code} {course.name} <span className="font-normal text-muted">· {course.creditHours} h</span></p>
        <p className="mt-1 text-muted">Mandatory because: {mandatoryReason(course)}</p>
      </div>

      <fieldset aria-describedby={errors.reason ? 'removal-reason-error' : undefined}>
        <legend className={fieldLabelClass}>Reason</legend>
        <div className="mt-2 border-y border-rule">
          {REMOVAL_REASON_OPTIONS.map((option) => {
            const checked = form.reason === option.value;
            return (
              <label key={option.value} className={`flex min-h-11 cursor-pointer gap-3 border-l-4 border-t border-t-rule px-3 py-3 first:border-t-0 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-indigo-600 ${checked ? 'border-l-indigo-600 bg-canvas' : 'border-l-transparent hover:bg-canvas'}`}>
                <input type="radio" name="removal-reason" value={option.value} checked={checked} onChange={() => set('reason')(option.value)} disabled={saving} className="mt-1 h-4 w-4 shrink-0 accent-indigo-600" />
                <span className="min-w-0">
                  <span className={`block text-sm text-ink ${checked ? 'font-semibold' : 'font-medium'}`}>{option.label}</span>
                  <span className="mt-0.5 block text-sm text-muted">{option.hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        {errors.reason && <p id="removal-reason-error" className="mt-2 text-sm text-maroon">{errors.reason}</p>}
      </fieldset>

      {needsPair && (
        pairOptions.length
          ? (
            <div className="space-y-2">
              <label htmlFor={pairId} className={fieldLabelClass}>Taken in the same term as</label>
              <select
                id={pairId}
                value={form.pairedCourseId}
                onChange={(e) => set('pairedCourseId')(e.target.value)}
                disabled={saving}
                aria-invalid={Boolean(errors.pairedCourseId)}
                aria-describedby={errors.pairedCourseId ? `${pairId}-error` : undefined}
                className={controlClass(Boolean(errors.pairedCourseId))}
              >
                <option value="">Choose a course</option>
                {pairOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {errors.pairedCourseId && <p id={`${pairId}-error`} className="text-sm text-maroon">{errors.pairedCourseId}</p>}
            </div>
          )
          : <p className="border-l-4 border-maroon bg-canvas p-3 text-sm text-ink">No other course is in the draft or in the offered mandatory courses, so there is nothing to pair {course.code} with this term.</p>
      )}

      <div className="space-y-2">
        <label htmlFor={detailsId} className={fieldLabelClass}>Explanation for the Coordinator</label>
        <textarea
          id={detailsId}
          value={form.details}
          onChange={(e) => set('details')(e.target.value)}
          maxLength={REMOVAL_TEXT_MAX}
          rows={4}
          disabled={saving}
          aria-invalid={Boolean(errors.details)}
          aria-describedby={`${detailsId}-message`}
          placeholder="For example: the makeup result was not entered yet."
          className={`${controlClass(Boolean(errors.details))} min-h-28 resize-y py-2`}
        />
        <p id={`${detailsId}-message`} className={`text-sm ${errors.details ? 'text-maroon' : 'text-muted'}`}>
          {errors.details || `${form.details.length}/${REMOVAL_TEXT_MAX}. ${course.code} stays mandatory until the Coordinator approves.`}
        </p>
      </div>
      <ProblemAlert problem={problem} />
    </Dialog>
  );
}
