import { createContext, useContext } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

// Set to true by a page that shows another page inside it (e.g. the coordinator Requests page shows each request
// list as a tab). An embedded PageShell shows only its content: the host page has its own title and Refresh.
// (For the Coordinator, the embedded request lists' only header action is Refresh.)
// eslint-disable-next-line react-refresh/only-export-components
export const EmbeddedPageContext = createContext(false);

// Page header (back link, title, actions) for pages inside AppLayout, which already sets the width and padding.
// backTo={null}: no back link (a page opened from the sidebar, which is the way back).
export default function PageShell({ title, description, backTo = '/', backLabel = 'Back', actions, compact = false, children }) {
  const embedded = useContext(EmbeddedPageContext);

  if (embedded) return <div className={compact ? 'space-y-4' : 'space-y-6'}>{children}</div>;

  return (
    <div className={compact ? 'space-y-4' : 'space-y-8'}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {backTo !== null && (
            <Link to={backTo} className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-indigo-600 transition-colors hover:text-indigo-500">
              <ArrowLeft className="h-4 w-4" />{backLabel}
            </Link>
          )}
          <h1 className="font-serif text-4xl font-semibold text-ink">{title}</h1>
          {description ? <p className="mt-1 text-gray-500">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}
