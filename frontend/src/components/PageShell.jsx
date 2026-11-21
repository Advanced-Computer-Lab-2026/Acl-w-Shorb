import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

// Page header (back link, title, actions) for pages inside AppLayout, which already sets the width and padding.
export default function PageShell({ title, description, backTo = '/', backLabel = 'Back', actions, compact = false, children }) {
  return (
    <div className={compact ? 'space-y-4' : 'space-y-8'}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link to={backTo} className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 transition-colors hover:text-indigo-500">
            <ArrowLeft className="h-4 w-4" />{backLabel}
          </Link>
          <h1 className="mt-3 text-3xl font-bold text-gray-900">{title}</h1>
          {description ? <p className="mt-1 text-gray-500">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}
