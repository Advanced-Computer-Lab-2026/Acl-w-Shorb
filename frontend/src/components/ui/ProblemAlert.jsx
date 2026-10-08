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

export default function ProblemAlert({ problem, variant = 'error' }) {
  if (!problem?.message) return null;
  const details = problem.details || [];
  return (
    <Alert variant={variant} icon={AlertCircle}>
      <p className="font-semibold">{heading(problem.message, details)}</p>
      {details.length > 1 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {details.map((d) => <li key={d}>{d}</li>)}
        </ul>
      )}
    </Alert>
  );
}
