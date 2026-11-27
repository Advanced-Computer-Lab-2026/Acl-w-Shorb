// Reqs 28-30: the schedule templates of a term, in the same white table card as the admin lists (Course offerings,
// User accounts). One short line per template; its courses and timetables are on the template's own page.
// The whole row opens the template.
import { Link } from 'react-router-dom';
import { StatusText } from '../requests/RequestList';
import { tutorialRange } from './templateForm';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';

const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export default function TemplatesTable({ templates, linkTo, state, loading = false }) {
  return (
    <div aria-busy={loading} className={`data-card record-table-surface transition-opacity ${loading ? 'opacity-60' : ''}`}>
      <p aria-live="polite" className="mb-3 text-sm text-muted">{templates.length} template{templates.length === 1 ? '' : 's'}</p>
      <div className="relative overflow-x-auto" role="region" aria-label="Schedule templates" tabIndex={0}>
        <table className="record-table min-w-[44rem] table-fixed">
          <caption className="sr-only">Schedule templates. Open a template to see its courses, timetables and students.</caption>
          <thead>
            <tr>
              <th scope="col" className="w-[30%]">Template</th>
              <th scope="col" className="w-[20%]">Tutorials</th>
              <th scope="col" className="w-[14%]">Courses</th>
              <th scope="col" className="w-[19%]">Last updated</th>
              <th scope="col" className="w-[17%]">Status</th>
            </tr>
          </thead>
          <tbody>
            {templates.map((t) => (
              <tr key={t.id} className="data-row-link relative">
                <th scope="row" className="!font-normal">
                  <Link to={linkTo(t)} state={state} className="block break-words font-semibold text-ink after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
                    {t.label}
                  </Link>
                </th>
                <td className="whitespace-nowrap">{tutorialRange(t.tutorialNumbers)}</td>
                <td className="tabular-nums" title={t.courseCodes.join(', ') || undefined}>
                  {t.courseCodes.length || <span className="text-muted">None</span>}
                </td>
                <td className="whitespace-nowrap tabular-nums">{formatDate(t.updatedAt)}</td>
                <td className="whitespace-nowrap"><StatusText status={t.status} label={t.status === 'published' ? 'Published' : 'Draft'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
