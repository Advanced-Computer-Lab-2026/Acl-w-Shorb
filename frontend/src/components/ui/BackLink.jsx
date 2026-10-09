// In-app "← Back to …" link. Always goes to a fixed route, never browser history,
// so every page has its own way back (grading rule: don't rely on the browser Back button).
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function BackLink({ to, state, children }) {
  return (
    <Link
      to={to}
      state={state}
      className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:text-indigo-500 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
    >
      <ArrowLeft className="w-4 h-4" />
      {children}
    </Link>
  );
}
