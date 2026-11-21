// Reqs 28-30: the schedule templates of a term. Click a row (or its name) to open the template.
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import OfferingStatusBadge from '../offerings/OfferingStatusBadge';
import { cohortLabel } from '../../constants/templates';
import { tutorialRange } from './templateForm';

const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export default function TemplatesTable({ templates, linkTo, onOpen }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[48rem] divide-y divide-gray-200 text-sm">
        <thead className="whitespace-nowrap bg-gray-50 text-left text-xs font-medium uppercase tracking-wider text-gray-700">
          <tr>
            <th scope="col" className="py-3 pl-5 pr-4">Template</th>
            <th scope="col" className="px-4 py-3">Major &amp; semester</th>
            <th scope="col" className="px-4 py-3">Courses</th>
            <th scope="col" className="px-4 py-3">Status</th>
            <th scope="col" className="px-4 py-3">Last updated</th>
            <th scope="col" className="w-10 px-2 py-3"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 bg-white">
          {templates.map((t) => (
            <tr key={t.id} onClick={() => onOpen(t)} className="cursor-pointer align-top transition-colors hover:bg-gray-50">
              <td className="py-4 pl-5 pr-4">
                <Link
                  to={linkTo(t)}
                  onClick={(e) => e.stopPropagation()}
                  className="rounded font-semibold text-gray-900 hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  {t.label}
                </Link>
                <p className="text-gray-500">Study group {t.groupNumber} · {tutorialRange(t.tutorialNumbers)}</p>
              </td>
              <td className="px-4 py-4">
                <span className="whitespace-nowrap rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">{cohortLabel(t)}</span>
              </td>
              <td className="px-4 py-4">
                {t.courseCodes.length ? (
                  <div className="flex max-w-[22rem] flex-wrap gap-1">
                    {t.courseCodes.map((code) => (
                      <span key={code} className="whitespace-nowrap rounded-md bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">{code}</span>
                    ))}
                  </div>
                ) : <span className="text-gray-400">No courses</span>}
              </td>
              <td className="px-4 py-4"><OfferingStatusBadge status={t.status} /></td>
              <td className="whitespace-nowrap px-4 py-4 text-gray-700">{formatDate(t.updatedAt)}</td>
              <td className="px-2 py-4 text-gray-300"><ChevronRight className="h-5 w-5" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
