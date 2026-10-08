// Alert for an API error that may carry a list of problems ({ message, details }).
// The backend joins the details into the message ("X cannot be published: a; b"), so the joined part
// is cut off and the details are shown as a list instead.
import { AlertCircle } from 'lucide-react';
import Alert from './Alert';

function heading(message, details) {
  const joined = details.join('; ');
  if (details.length < 2 || !message.endsWith(joined)) return message;
  return message.slice(0, -joined.length).replace(/[:\s]+$/, '') || 'Please fix the following:';
}

// The problem's text on its own, for places that already draw the alert box (e.g. ConfirmDialog's `error`).
export function ProblemText({ problem }) {
  if (!problem?.message) return null;
  const details = problem.details || [];
  return (
    <>
      <p className="font-semibold">{heading(problem.message, details)}</p>
      {details.length > 1 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {details.map((d) => <li key={d}>{d}</li>)}
        </ul>
      )}
    </>
  );
}

export default function ProblemAlert({ problem, variant = 'error' }) {
  if (!problem?.message) return null;
  return (
    <Alert variant={variant} icon={AlertCircle}>
      <ProblemText problem={problem} />
    </Alert>
  );
}
