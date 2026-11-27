// Reqs 28-29: a template's courses with the lecture its study group attends. Used read-only on the template page
// and with lecture choices in the builder. Curriculum courses that have no timetable yet (gaps) are listed last.
//   rows: [{ course, lecture: ReactNode, lecturer?: string }]; gaps: [{ course, reason }]
import { meetingsText } from './templateForm';
import '../ui/RecordTable.css';

/** A lecture as "Lec 1" with one line per meeting ("Sun 08:15-09:45 · H3"), so long schedules don't run on. */
export function LectureLines({ section }) {
  return (
    <>
      <span className="block font-semibold text-ink">{section.label}</span>
      {section.meetings.map((m) => (
        <span key={`${m.day}-${m.startTime}`} className="block text-ink">{meetingsText({ meetings: [m] })}</span>
      ))}
    </>
  );
}

const CourseCell = ({ course }) => (
  <th scope="row" className="!font-normal">
    <span className="block font-semibold text-ink">{course.code}</span>
    <span className="block break-words text-sm text-muted">{course.name}</span>
  </th>
);

export default function TemplateCoursesTable({ caption, rows, gaps = [] }) {
  const totalHours = rows.reduce((sum, r) => sum + (r.course.creditHours || 0), 0);
  return (
    <div className="record-table-surface relative overflow-x-auto" role="region" aria-label={caption} tabIndex={0}>
      <table className="record-table min-w-[40rem] table-fixed [&_th]:text-start">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-[42%]">Course</th>
            <th scope="col" className="w-[16%] !text-center">Credit hours</th>
            <th scope="col" className="w-[42%]">Lecture</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ course, lecture, lecturer }) => (
            <tr key={course.id}>
              <CourseCell course={course} />
              <td className="text-center tabular-nums">{course.creditHours ?? '—'}</td>
              <td>
                {lecture}
                {lecturer && <span className="mt-0.5 block text-sm text-muted">{lecturer}</span>}
              </td>
            </tr>
          ))}
          {gaps.map(({ course, reason }) => (
            <tr key={course.id}>
              <CourseCell course={course} />
              <td className="text-center text-muted">—</td>
              <td>
                <span className="block font-semibold text-maroon">No timetable yet</span>
                <span className="block text-sm text-muted">{reason[0].toUpperCase() + reason.slice(1)}.</span>
              </td>
            </tr>
          ))}
        </tbody>
        {rows.length > 1 && (
          <tfoot>
            <tr>
              <th scope="row" className="font-semibold text-ink">Total</th>
              <td className="text-center font-semibold tabular-nums text-ink">{totalHours}</td>
              <td />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
