// The course catalogue table. Each course opens its details page, carrying the current filters
// so that page's "Back to catalogue" link returns to the same list.
import { Link, useNavigate } from 'react-router-dom';
import { SEASON_LABELS } from '../../constants/courses';
import RecordPagination from '../ui/RecordPagination';
import '../ui/RecordTable.css';
import './CourseTable.css';

const COURSES_PER_PAGE = 10;
const COURSE_CODE_PARTS = /^([A-Za-z]+) (\d+)([A-Za-z]?)$/;

export default function CourseTable({ courses, catalogueSearch, pageIndex, onPageChange }) {
  const navigate = useNavigate();
  const detailsPath = (course) => `/admin/courses/${course.id}`;
  const pageCount = Math.max(1, Math.ceil(courses.length / COURSES_PER_PAGE));
  const currentPage = Math.min(pageIndex, pageCount - 1);
  const firstRow = currentPage * COURSES_PER_PAGE;
  const pageCourses = courses.slice(firstRow, firstRow + COURSES_PER_PAGE);
  let digitCount = 0;
  let hasSuffix = false;
  for (const { code } of courses) {
    const parts = code.match(COURSE_CODE_PARTS);
    if (!parts) continue;
    digitCount = Math.max(digitCount, parts[2].length);
    hasSuffix ||= Boolean(parts[3]);
  }
  const codeWidths = {
    '--course-code-number-width': `${digitCount}ch`,
    '--course-code-suffix-width': hasSuffix ? '1em' : '0',
  };

  return (
    <div className="course-table-layout record-table-surface">
      <p className="course-table-hint">Scroll across to see all columns.</p>
      <div className="course-table-scroll" role="region" aria-label="Catalogue courses" tabIndex={0}>
        <table className="record-table course-table" style={codeWidths}>
          <caption className="sr-only">Catalogue courses</caption>
          <thead>
            <tr>
              <th scope="col">Code</th>
              <th scope="col">Name</th>
              <th scope="col" className="record-number">Credits</th>
              <th scope="col">Offering season</th>
            </tr>
          </thead>
          <tbody>
            {pageCourses.map((course) => {
              const code = course.code.match(COURSE_CODE_PARTS);
              return (
                <tr
                  key={course.id}
                  onClick={() => navigate(detailsPath(course), { state: { catalogueSearch } })}
                >
                  <th scope="row">
                    <Link
                      to={detailsPath(course)}
                      state={{ catalogueSearch }}
                      onClick={(e) => e.stopPropagation()}
                      className="course-table-link"
                      aria-label={course.code}
                    >
                      {code ? (
                        <>
                          {code[1]}{' '}
                          <span className="course-code-number">{code[2]}</span>
                          <span className="course-code-suffix">{code[3]}</span>
                        </>
                      ) : course.code}
                    </Link>
                  </th>
                  <td>
                    {course.name}
                    {course.isArchived && <span className="course-table-status">Deleted</span>}
                  </td>
                  <td className="record-number">{course.creditHours}</td>
                  <td>{course.offeringSeasons.map((s) => SEASON_LABELS[s]).join(', ')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && <RecordPagination label="Catalogue pages" pageIndex={currentPage} pageCount={pageCount} onPageChange={onPageChange} />}
    </div>
  );
}
