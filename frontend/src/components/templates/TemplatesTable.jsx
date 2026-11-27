// Reqs 28-30: the schedule templates of a term, in the same white table card as the admin lists (Course offerings,
// User accounts); the whole row opens the template.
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
        <table className="record-table min-w-[44rem]">
          <caption className="sr-only">Schedule templates. Open a template&apos;s name to see its tutorials and students.</caption>
          <thead>
            <tr>
              <th scope="col">Template</th>
              <th scope="col">Courses</th>
              <th scope="col" className="w-36">Status</th>
              <th scope="col" className="w-40">Last updated</th>
            </tr>
          </thead>
          <tbody>
            {templates.map((t) => (
              <tr key={t.id} className="data-row-link relative">
                <th scope="row" className="min-w-[12rem] !font-normal">
                  <Link to={linkTo(t)} state={state} className="block break-words font-semibold text-ink after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
                    {t.label}
                  </Link>
                  <span className="block text-sm text-muted">Study group {t.groupNumber} · {tutorialRange(t.tutorialNumbers)}</span>
                </th>
                <td>{t.courseCodes.length ? t.courseCodes.join(', ') : <span className="text-muted">No courses</span>}</td>
                <td className="whitespace-nowrap"><StatusText status={t.status} label={t.status === 'published' ? 'Published' : 'Draft'} /></td>
                <td className="whitespace-nowrap tabular-nums">{formatDate(t.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
