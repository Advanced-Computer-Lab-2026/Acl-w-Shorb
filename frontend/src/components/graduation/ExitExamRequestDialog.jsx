// Req 108: the advisor asks for an exit exam for the student's only remaining failed course.
import { useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import Dialog from '../ui/Dialog';
import ProblemAlert from '../ui/ProblemAlert';
import { SelectField } from '../ui/FormFields';
import { controlClass, fieldLabelClass, primaryButtonClass, secondaryButtonClass } from '../ui/oxford';
import { exitExamApi } from '../../api/exitExamApi';
import { toProblem } from '../../utils/errorMessage';
import { JUSTIFICATION_LABELS } from '../../constants/graduationPlans';

const OPTIONS = Object.entries(JUSTIFICATION_LABELS).map(([value, label]) => ({ value, label }));

// The explanation box, in the same square look as the portal-style select above it.
function ExplanationField({ value, onChange, error, hint }) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error || hint;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={fieldLabelClass}>Explanation</label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={4}
        maxLength={2000}
        aria-invalid={Boolean(error)}
        aria-describedby={message ? messageId : undefined}
        className={`${controlClass(Boolean(error))} resize-y py-2.5`}
      />
      {message && <p id={messageId} className={`text-sm ${error ? 'text-maroon' : 'text-muted'}`}>{message}</p>}
    </div>
  );
}

export default function ExitExamRequestDialog({ open, studentId, courseCode, onClose, onSent }) {
  const [justification, setJustification] = useState('');
  const [explanation, setExplanation] = useState('');
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const next = {};
    if (!justification) next.justification = 'Choose why the course cannot be placed.';
    if (explanation.trim().length < 10) next.explanation = 'Explain in at least 10 characters.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setProblem(null);
    try {
      await exitExamApi.request({ studentId, justification, explanation: explanation.trim() });
      setJustification('');
      setExplanation('');
      onSent(`Exit-exam request for ${courseCode} sent to the Coordinator.`);
    } catch (err) {
      setProblem(toProblem(err, 'The request could not be sent.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title={`Request an exit exam for ${courseCode}`}
      description="Say why the course cannot be placed in the next Winter, Spring or Summer term."
      size="md"
      appearance="record"
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <button type="button" onClick={onClose} disabled={busy} className={secondaryButtonClass}>Cancel</button>
          <button type="submit" disabled={busy} className={primaryButtonClass}>
            {busy && <Loader2 aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />}Send request
          </button>
        </>
      )}
    >
      <ProblemAlert problem={problem} />
      <SelectField appearance="portal" label="Reason" value={justification} onChange={setJustification} options={OPTIONS} placeholder="Choose a reason" error={errors.justification} />
      <ExplanationField value={explanation} onChange={setExplanation} error={errors.explanation} />
    </Dialog>
  );
}
