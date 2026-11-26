// Reqs 16, 17: every academic term, one line each, in the same table card as the course catalogue.
// The name opens the term's page (its full dates, deadlines and installment, and Edit).
import { Link, useNavigate } from 'react-router-dom';
import { StatusText } from '../requests/RequestList';
import { TERM_STATUS_LABELS, formatDay, termStatus } from '../../constants/terms';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';

const termPath = (term) => `/admin/terms/${term._id}`;

export default function TermsTable({ terms }) {
  const navigate = useNavigate();
  return (
    <div className="data-card record-table-surface">
      <p className="mb-3 text-sm text-muted">{terms.length} term{terms.length === 1 ? '' : 's'}</p>
      <div className="relative overflow-x-auto" role="region" aria-label="Academic terms" tabIndex={0}>
        <table className="record-table min-w-[44rem]">
          <caption className="sr-only">Academic terms</caption>
          <thead>
            <tr>
              <th scope="col">Term</th>
              <th scope="col">Status</th>
              <th scope="col">Teaching</th>
              <th scope="col">Advising closes</th>
              <th scope="col">Swaps close</th>
            </tr>
          </thead>
          <tbody>
            {terms.map((t) => {
              const status = termStatus(t);
              return (
                <tr key={t._id} className="data-row-link" onClick={() => navigate(termPath(t))}>
                  <th scope="row" className="whitespace-nowrap !font-normal">
                    <Link
                      to={termPath(t)}
                      onClick={(e) => e.stopPropagation()}
                      className="font-semibold text-indigo-600 hover:underline hover:underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                    >
                      {t.name}
                    </Link>
                  </th>
                  <td className="whitespace-nowrap"><StatusText status={status} label={TERM_STATUS_LABELS[status]} /></td>
                  <td className="whitespace-nowrap tabular-nums">{formatDay(t.teachingStart)} – {formatDay(t.teachingEnd)}</td>
                  <td className="whitespace-nowrap tabular-nums">{formatDay(t.advisingDeadline)}</td>
                  <td className="whitespace-nowrap tabular-nums">{formatDay(t.swapDeadline)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
