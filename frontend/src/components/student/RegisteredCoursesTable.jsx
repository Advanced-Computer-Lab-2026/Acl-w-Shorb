import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { courseApi } from '../../api/courseApi';
import useAuth from '../../context/useAuth';
import { useCameFrom } from '../../hooks/useBackLink';
import errorMessage from '../../utils/errorMessage';
import '../../pages/AcademicHistoryPage.css';

export default function RegisteredCoursesTable() {
  const cameFrom = useCameFrom('Back to home');
  const { user } = useAuth();
  const [result, setResult] = useState({ courses: [], totalCreditHours: 0, loading: true, error: '' });

  useEffect(() => {
    const controller = new AbortController();
    courseApi.getCurrentCourses(user._id, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ ...data, loading: false, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ courses: [], totalCreditHours: 0, loading: false, error: errorMessage(error, 'Registered courses could not be loaded.') });
      });
    return () => controller.abort();
  }, [user._id]);

  return (
    <>
      {result.loading ? (
        <p className="record-status record-muted" role="status">Loading registered courses…</p>
      ) : result.error ? (
        <div className="record-status"><p className="record-error" role="alert">{result.error}</p></div>
      ) : result.courses.length ? (
        <section className="mt-4" aria-label="Registered courses">
          <div className="record-scroll" role="region" aria-label="Registered courses" tabIndex={0}>
            <table className="record-table academic-table">
              <caption className="sr-only">Registered courses</caption>
              <thead><tr><th scope="col">Course code</th><th scope="col">Course name</th><th scope="col">Credit hours</th></tr></thead>
              <tbody>
                {result.courses.map((course) => (
                  <tr key={course._id || course.course}>
                    <td>
                      <Link className="font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2" to={`/courses/${course.term}/${course.course}`} state={cameFrom}>
                        {course.courseCode}
                      </Link>
                    </td>
                    <td>{course.courseName || '—'}</td>
                    <td className="academic-table-metric">{course.creditHours}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="academic-term-totals"><th scope="row" colSpan={2}>Total credit hours</th><td className="academic-table-metric">{result.totalCreditHours}</td></tr></tfoot>
            </table>
          </div>
        </section>
      ) : (
        <section className="mt-4" aria-label="Registered courses">
          <p className="record-muted border-t border-[var(--record-rule)] py-4" role="status">No registered courses are available yet. A schedule appears here when it is Ready for Student Review or processed.</p>
          <p>Total credit hours: 0</p>
        </section>
      )}
    </>
  );
}

