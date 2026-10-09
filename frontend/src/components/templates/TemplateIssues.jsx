// What is wrong with a template. Blocking issues (clashes, taken or invalid sections) stop it from being
// saved; the others (missing courses or slots) are fine in a draft but stop it from being published.
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';
import Alert from '../ui/Alert';

export default function TemplateIssues({ issues, published = false, okMessage }) {
  const blocking = issues.filter((i) => i.blocking);
  const incomplete = issues.filter((i) => !i.blocking);

  if (!issues.length) {
    return okMessage ? <Alert variant="success" icon={CheckCircle2}>{okMessage}</Alert> : null;
  }
  return (
    <div className="space-y-3">
      {blocking.length > 0 && (
        <Alert icon={AlertCircle}>
          <p className="font-semibold">Fix {blocking.length === 1 ? 'this' : 'these'} before saving:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">{blocking.map((i) => <li key={i.message}>{i.message}</li>)}</ul>
        </Alert>
      )}
      {incomplete.length > 0 && (
        <Alert variant="warning" icon={AlertTriangle}>
          <p className="font-semibold">
            {published ? 'A published template must stay complete:' : 'Still needed before it can be published:'}
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">{incomplete.map((i) => <li key={i.message}>{i.message}</li>)}</ul>
        </Alert>
      )}
    </div>
  );
}
