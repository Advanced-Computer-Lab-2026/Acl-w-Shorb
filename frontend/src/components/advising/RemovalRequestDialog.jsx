// Req 64: an Advisor asks the Coordinator to remove a course from the student's mandatory list.
import { useState } from 'react';
import { Send } from 'lucide-react';
import Dialog from '../ui/Dialog';
import Button from '../ui/Button';
import ProblemAlert from '../ui/ProblemAlert';
import { SelectField, TextAreaField } from '../ui/FormFields';
import { mandatoryRemovalApi } from '../../api/mandatoryRemovalApi';
import { REMOVAL_REASONS, REMOVAL_REASON_OPTIONS, REMOVAL_TEXT_MAX } from '../../constants/mandatoryRemovals';
import { mandatoryReason } from '../../utils/advising';
import { toProblem } from '../../utils/errorMessage';

const EMPTY = { reason: '', pairedCourseId: '', details: '' };

export default function RemovalRequestDialog({ course, student, termId, termName, pairOptions, onClose, onSent }) {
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
        <p className="font-semibold text-gray-900">{course.code} {course.name} <span className="font-normal text-gray-500">· {course.creditHours} h</span></p>
        <p className="mt-1 text-gray-600">Mandatory because: {mandatoryReason(course)}</p>
      </div>

      <fieldset aria-describedby={errors.reason ? 'removal-reason-error' : undefined}>
        <legend className="text-sm font-semibold text-gray-700">Reason</legend>
        <div className="mt-2 space-y-2">
          {REMOVAL_REASON_OPTIONS.map((option) => {
            const checked = form.reason === option.value;
            return (
              <label key={option.value} className={`flex cursor-pointer gap-3 rounded-xl border px-4 py-3 transition-colors focus-within:ring-2 focus-within:ring-indigo-500 ${checked ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                <input type="radio" name="removal-reason" value={option.value} checked={checked} onChange={() => set('reason')(option.value)} disabled={saving} className="mt-1 h-4 w-4 shrink-0 accent-indigo-600" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-gray-900">{option.label}</span>
                  <span className="mt-0.5 block text-sm text-gray-500">{option.hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        {errors.reason && <p id="removal-reason-error" className="mt-2 text-sm text-red-600">{errors.reason}</p>}
      </fieldset>

      {needsPair && (
        pairOptions.length
          ? <SelectField label="Taken in the same term as" value={form.pairedCourseId} onChange={set('pairedCourseId')} options={pairOptions} placeholder="Choose a course" error={errors.pairedCourseId} disabled={saving} />
          : <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">No other course is in the draft or in the offered mandatory courses, so there is nothing to pair {course.code} with this term.</p>
      )}

      <TextAreaField
        label="Explanation for the Coordinator"
        value={form.details}
        onChange={set('details')}
        maxLength={REMOVAL_TEXT_MAX}
        rows={4}
        disabled={saving}
        error={errors.details}
        hint={`${form.details.length}/${REMOVAL_TEXT_MAX}. ${course.code} stays mandatory until the Coordinator approves.`}
        placeholder="For example: the makeup result was not entered yet."
      />
      <ProblemAlert problem={problem} />
    </Dialog>
  );
}
