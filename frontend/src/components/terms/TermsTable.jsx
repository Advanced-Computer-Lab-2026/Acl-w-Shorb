// Reqs 16, 17: every academic term with its dates and deadlines, in the same table card as the course offerings.
// Each deadline says whether it is still open, because the actions it controls are blocked right after it.
// A row opens the term's edit form; ended terms are read-only (like ended course offerings).
import { StatusText } from '../requests/RequestList';
import { formatDay, formatDeadline, termStatus } from '../../constants/terms';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';

const STATUS_LABELS = {
  current: 'Current', upcoming: 'Upcoming', ended: 'Ended', past: 'Not current',
};
const editLinkClass = 'text-sm font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

function Range({ from, to }) {
  return <span className="whitespace-nowrap tabular-nums">{formatDay(from)} – {formatDay(to)}</span>;
}

function Deadline({ value, open }) {
  return (
    <>
      <span className="block whitespace-nowrap tabular-nums">{formatDeadline(value)}</span>
      <span className={`block text-sm ${open ? 'text-emerald-800' : 'text-muted'}`}>{open ? 'Open' : 'Closed'}</span>
    </>
  );
}

export default function TermsTable({ terms, onEdit }) {
  return (
    <div className="data-card record-table-surface">
      <div className="relative overflow-x-auto" role="region" aria-label="Academic terms" tabIndex={0}>
        <table className="record-table min-w-[52rem]">
          <caption className="sr-only">Academic terms</caption>
          <thead>
            <tr>
              <th scope="col">Term</th>
              <th scope="col">Term dates</th>
              <th scope="col">Teaching</th>
              <th scope="col">Advising deadline</th>
              <th scope="col">Swap deadline</th>
              <th scope="col" className="w-px"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {terms.map((t) => {
              const status = termStatus(t);
              const editable = status !== 'ended';
              return (
                <tr key={t._id} onClick={editable ? () => onEdit(t) : undefined} className={editable ? 'data-row-link' : undefined}>
                  <th scope="row" className="!font-normal">
                    <span className="block whitespace-nowrap font-semibold text-ink">{t.name}</span>
                    <span className="text-sm"><StatusText status={status} label={STATUS_LABELS[status]} /></span>
                  </th>
                  <td><Range from={t.termStart} to={t.termEnd} /></td>
                  <td><Range from={t.teachingStart} to={t.teachingEnd} /></td>
                  <td><Deadline value={t.advisingDeadline} open={t.advisingOpen} /></td>
                  <td><Deadline value={t.swapDeadline} open={t.swapOpen} /></td>
                  <td className="whitespace-nowrap text-right">
                    {editable
                      ? <button type="button" onClick={(e) => { e.stopPropagation(); onEdit(t); }} aria-label={`Edit ${t.name}`} className={editLinkClass}>Edit</button>
                      : <span className="text-sm text-muted">Read-only</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
