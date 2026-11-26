// Req 19: the course catalogue, 10 to a page, in the same table card as the course offerings: the code as a
// link with the name under it, then who it is taught to, its credit hours and seasons. A row opens the course;
// the current filters travel with it so "Back to catalogue" returns to the same list.
import { Link, useNavigate } from 'react-router-dom';
import { COURSE_TYPE_LABELS, SEASON_LABELS } from '../../constants/courses';
import { groupLabel } from '../../constants/courseOfferings';
import RecordPagination from '../ui/RecordPagination';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';

const COURSES_PER_PAGE = 10;

export default function CourseTable({ courses, catalogueSearch, pageIndex, onPageChange }) {
  const navigate = useNavigate();
  const detailsPath = (course) => `/admin/courses/${course.id}`;
  const pageCount = Math.max(1, Math.ceil(courses.length / COURSES_PER_PAGE));
  const currentPage = Math.min(pageIndex, pageCount - 1);
  const firstRow = currentPage * COURSES_PER_PAGE;
  const pageCourses = courses.slice(firstRow, firstRow + COURSES_PER_PAGE);

  return (
    <div className="data-card record-table-surface">
      <p aria-live="polite" className="mb-3 text-sm text-muted">{courses.length} course{courses.length === 1 ? '' : 's'}</p>
      <div className="relative overflow-x-auto" role="region" aria-label="Catalogue courses" tabIndex={0}>
        <table className="record-table min-w-[44rem]">
          <caption className="sr-only">Catalogue courses</caption>
          <thead>
            <tr>
              <th scope="col">Course</th>
              <th scope="col">Type</th>
              <th scope="col">Taught in</th>
              <th scope="col" className="data-center">Credits</th>
              <th scope="col">Offered in</th>
            </tr>
          </thead>
          <tbody>
            {pageCourses.map((course) => (
              <tr key={course.id} className="data-row-link" onClick={() => navigate(detailsPath(course), { state: { catalogueSearch } })}>
                <th scope="row" className="min-w-[14rem] !font-normal">
                  <Link
                    to={detailsPath(course)}
                    state={{ catalogueSearch }}
                    onClick={(e) => e.stopPropagation()}
                    className="font-semibold text-indigo-600 hover:underline hover:underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                  >
                    {course.code}
                  </Link>
                  <span className="block text-ink">{course.name}</span>
                  {course.isArchived && <span className="block text-sm font-semibold text-maroon">Deleted</span>}
                </th>
                <td className="whitespace-nowrap">{COURSE_TYPE_LABELS[course.courseType] || course.courseType}</td>
                <td className="min-w-[9rem]">{course.placements?.length ? course.placements.map(groupLabel).join(', ') : <span className="text-muted">Not set</span>}</td>
                <td className="data-center tabular-nums">{course.creditHours}</td>
                <td className="whitespace-nowrap">{course.offeringSeasons.map((s) => SEASON_LABELS[s]).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && <RecordPagination label="Catalogue pages" pageIndex={currentPage} pageCount={pageCount} onPageChange={onPageChange} />}
    </div>
  );
}
