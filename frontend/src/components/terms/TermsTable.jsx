// Reqs 16, 17: every academic term with its dates and deadlines. Each deadline shows whether it is
// still open, because the actions it controls are blocked right after it.
import { Pencil, Star, Lock, LockOpen } from 'lucide-react';
import Badge from '../ui/Badge';
import TermStatusBadge from './TermStatusBadge';
import { iconButtonClass } from '../offerings/fieldStyles';
import { formatDay, formatDeadline, termStatus } from '../../constants/terms';
import { currentTermBlock } from './termRules';

function Deadline({ value, open }) {
  return (
    <div className="space-y-1">
      <p className="whitespace-nowrap text-gray-900">{formatDeadline(value)}</p>
      {open
        ? <Badge color="green" icon={LockOpen}>Open</Badge>
        : <Badge color="gray" icon={Lock}>Closed</Badge>}
    </div>
  );
}

function Range({ from, to }) {
  return (
    <p className="whitespace-nowrap text-gray-700">
      {formatDay(from)} <span className="text-gray-400">to</span> {formatDay(to)}
    </p>
  );
}

export default function TermsTable({ terms, onEdit, onMakeCurrent }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[60rem] divide-y divide-gray-200 text-sm">
        <thead className="whitespace-nowrap bg-indigo-900 text-left text-xs font-medium uppercase tracking-wider text-white">
          <tr>
            <th scope="col" className="py-3 pl-5 pr-4">Term</th>
            <th scope="col" className="px-4 py-3">Term dates</th>
            <th scope="col" className="px-4 py-3">Teaching</th>
            <th scope="col" className="px-4 py-3">Advising deadline</th>
            <th scope="col" className="px-4 py-3">Swap deadline</th>
            <th scope="col" className="px-4 py-3 text-right"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 bg-white">
          {terms.map((t) => (
            <tr key={t._id} className={`align-top ${t.isCurrent ? 'bg-indigo-50/40' : ''}`}>
              <td className="py-4 pl-5 pr-4">
                <p className="font-semibold text-gray-900">{t.name}</p>
                <div className="mt-1"><TermStatusBadge term={t} /></div>
              </td>
              <td className="px-4 py-4"><Range from={t.termStart} to={t.termEnd} /></td>
              <td className="px-4 py-4"><Range from={t.teachingStart} to={t.teachingEnd} /></td>
              <td className="px-4 py-4"><Deadline value={t.advisingDeadline} open={t.advisingOpen} /></td>
              <td className="px-4 py-4"><Deadline value={t.swapDeadline} open={t.swapOpen} /></td>
              <td className="px-4 py-4">
                <div className="flex items-center justify-end gap-1">
                  {!t.isCurrent && termStatus(t) !== 'ended' && (() => {
                    // Same rules as the backend: not while the current term is teaching, and no skipping a term.
                    const blocked = currentTermBlock(t, terms);
                    return (
                      <button
                        type="button"
                        onClick={() => onMakeCurrent(t)}
                        disabled={Boolean(blocked)}
                        title={blocked ? `Cannot set as current: ${blocked}` : undefined}
                        aria-label={blocked ? `Set ${t.name} as current (not possible: ${blocked})` : `Set ${t.name} as current`}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-sm font-semibold text-indigo-600 transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent"
                      >
                        <Star className="h-4 w-4" /> Set as current
                      </button>
                    );
                  })()}
                  {/* Ended terms are read-only (like ended course offerings). */}
                  {termStatus(t) !== 'ended' && (
                    <button type="button" onClick={() => onEdit(t)} aria-label={`Edit ${t.name}`} title="Edit" className={iconButtonClass()}>
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
