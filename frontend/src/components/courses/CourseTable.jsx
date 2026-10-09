// The course catalogue table. Each course opens its details page, carrying the current filters
// so that page's "Back to catalogue" link returns to the same list.
import { Link, useNavigate } from 'react-router-dom';
import Badge from '../ui/Badge';
import { COURSE_TYPE_COLORS, COURSE_TYPE_LABELS, MAJOR_LABELS, SEASON_LABELS } from '../../constants/courses';

export default function CourseTable({ courses, catalogueSearch }) {
  const navigate = useNavigate();
  const detailsPath = (course) => `/admin/courses/${course.id}`;

  return (
    <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
          <tr>
            <th scope="col" className="px-4 py-3">Code</th>
            <th scope="col" className="px-4 py-3">Name</th>
            <th scope="col" className="px-4 py-3 text-right hidden sm:table-cell">Credit hours</th>
            <th scope="col" className="px-4 py-3">Type</th>
            <th scope="col" className="px-4 py-3 hidden md:table-cell">Taught in</th>
            <th scope="col" className="px-4 py-3 hidden lg:table-cell">Offered</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {courses.map((course) => (
            <tr
              key={course.id}
              onClick={() => navigate(detailsPath(course), { state: { catalogueSearch } })}
              className={`cursor-pointer hover:bg-indigo-50/50 transition-colors ${course.isArchived ? 'opacity-60' : ''}`}
            >
              <td className="px-4 py-3 font-semibold text-gray-900 whitespace-nowrap">
                <Link
                  to={detailsPath(course)}
                  state={{ catalogueSearch }}
                  onClick={(e) => e.stopPropagation()}
                  className="hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
                >
                  {course.code}
                </Link>
              </td>
              <td className="px-4 py-3 text-gray-700">{course.name}</td>
              <td className="px-4 py-3 text-right text-gray-700 hidden sm:table-cell">{course.creditHours}</td>
              <td className="px-4 py-3">
                <div className="flex flex-wrap gap-1">
                  <Badge color={COURSE_TYPE_COLORS[course.courseType]}>{COURSE_TYPE_LABELS[course.courseType]}</Badge>
                  {course.isArchived && <Badge>Deleted</Badge>}
                </div>
              </td>
              <td className="px-4 py-3 text-gray-700 hidden md:table-cell">
                {course.placements.map((p) => `${MAJOR_LABELS[p.major]} · Sem ${p.semester}`).join(', ')}
              </td>
              <td className="px-4 py-3 text-gray-700 hidden lg:table-cell">
                {course.offeringSeasons.map((s) => SEASON_LABELS[s]).join(', ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
