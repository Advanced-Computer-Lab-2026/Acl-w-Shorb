// Reqs 28-30: the schedule templates of a term, in the same table style as the other lists; the whole row opens
// the template.
import { Link } from 'react-router-dom';
import { StatusText } from '../requests/RequestList';
import { tutorialRange } from './templateForm';

const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const th = 'px-3 py-3 text-left text-sm font-semibold text-indigo-600 first:pl-1 last:pr-1';
const td = 'px-3 py-4 align-top first:pl-1 last:pr-1';

export default function TemplatesTable({ templates, linkTo, state }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[44rem] border-t-2 border-indigo-600 text-[15px]">
        <caption className="sr-only">Schedule templates. Open a template&apos;s name to see its tutorials and students.</caption>
        <thead>
          <tr className="border-b border-[#75818a]">
            <th scope="col" className={th}>Template</th>
            <th scope="col" className={th}>Courses</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={th}>Last updated</th>
          </tr>
        </thead>
        <tbody>
          {templates.map((t) => (
            <tr key={t.id} className="relative border-b border-rule transition-colors hover:bg-white focus-within:bg-white">
              <td className={`${td} min-w-[12rem]`}>
                <Link to={linkTo(t)} state={state} className="font-semibold text-ink after:absolute after:inset-0 after:content-[''] hover:underline hover:decoration-1 hover:underline-offset-4 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-indigo-600">
                  {t.label}
                </Link>
                <span className="mt-0.5 block text-sm text-muted">Study group {t.groupNumber} · {tutorialRange(t.tutorialNumbers)}</span>
              </td>
              <td className={`${td} text-ink`}>{t.courseCodes.length ? t.courseCodes.join(', ') : <span className="text-muted">No courses</span>}</td>
              <td className={td}><StatusText status={t.status} label={t.status === 'published' ? 'Published' : 'Draft'} /></td>
              <td className={`${td} whitespace-nowrap tabular-nums text-ink`}>{formatDate(t.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
