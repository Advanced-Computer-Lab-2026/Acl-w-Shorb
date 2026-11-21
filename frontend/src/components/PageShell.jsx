import { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

// Set by a page that shows another page inside it (e.g. the coordinator Requests page shows each request list as a
// tab). An embedded PageShell drops its own back link, title and description. Its actions (e.g. Refresh) go into
// the element given as the context value (the host's toolbar), or above the content when the value is just `true`.
// eslint-disable-next-line react-refresh/only-export-components
export const EmbeddedPageContext = createContext(false);

// Page header (back link, title, actions) for pages inside AppLayout, which already sets the width and padding.
export default function PageShell({ title, description, backTo = '/', backLabel = 'Back', actions, children }) {
  const embedded = useContext(EmbeddedPageContext);

  if (embedded) {
    const actionsRow = actions ? <div className="flex flex-wrap items-center justify-end gap-3">{actions}</div> : null;
    return (
      <div className="space-y-6">
        {embedded instanceof HTMLElement ? (actionsRow && createPortal(actionsRow, embedded)) : actionsRow}
        {children}
      </div>
    );
  }

  return (
    <div className="space-y-8">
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
