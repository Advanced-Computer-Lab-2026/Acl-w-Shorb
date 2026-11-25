// What is wrong with a template, as quiet lines. Blocking issues (clashes, taken or invalid sections) stop it from
// being saved; the others (missing courses or slots) are fine in a draft but stop it from being published.
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

export default function TemplateIssues({ issues, published = false, okMessage }) {
  const blocking = issues.filter((i) => i.blocking);
  const incomplete = issues.filter((i) => !i.blocking);

  if (!issues.length) {
    return okMessage ? <p className="flex items-center gap-2 text-ink"><CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-700" />{okMessage}</p> : null;
  }
  return (
    <div className="space-y-3">
      {blocking.length > 0 && (
        <div role="alert">
          <p className="flex items-center gap-2 font-semibold text-maroon"><AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />Fix {blocking.length === 1 ? 'this' : 'these'} before saving</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-10 text-ink">{blocking.map((i) => <li key={i.message}>{i.message}</li>)}</ul>
        </div>
      )}
      {incomplete.length > 0 && (
        <div>
          <p className="font-semibold text-ink">{published ? 'A published template must stay complete' : 'Still needed before it can be published'}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-6 text-ink">{incomplete.map((i) => <li key={i.message}>{i.message}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
