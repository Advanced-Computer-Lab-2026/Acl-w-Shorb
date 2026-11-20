import { useEffect, useState } from 'react';
import { BookOpen, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { scheduleApi } from '../../api/scheduleApi';
import { advisingApi } from '../../api/advisingApi';
import Alert from '../ui/Alert';
import Button from '../ui/Button';
import errorMessage from '../../utils/errorMessage';

export default function EligibleCoursesPanel({
  studentId, scheduleId, scheduleItems = [], canEdit = false, onChanged,
}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ loading: true, data: null, error: '' });
  const [busyId, setBusyId] = useState('');
  const [actionError, setActionError] = useState('');
  const optionalItems = scheduleItems.filter((item) => (
    item.source === 'eligible' && !item.isMandatory && item.state !== 'revoked'
  ));

  useEffect(() => {
    const controller = new AbortController();
    scheduleApi.getEligibleAdvisingCourses(studentId, scheduleId, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ loading: false, data, error: '' });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setResult({ loading: false, data: null, error: errorMessage(error, 'Eligible courses could not be loaded.') });
        }
      });
    return () => controller.abort();
  }, [studentId, scheduleId, scheduleItems, attempt]);

  const addCourse = async (course) => {
    setBusyId(course.id);
    setActionError('');
    try {
      const response = await advisingApi.addEligibleCourse(studentId, scheduleId, course.id);
      onChanged?.(response.message);
    } catch (error) {
      setActionError(errorMessage(error, 'The course could not be added to the draft.'));
    } finally {
      setBusyId('');
    }
  };

  const removeCourse = async (item) => {
    setBusyId(item.id);
    setActionError('');
    try {
      const response = await advisingApi.removeEligibleCourse(studentId, scheduleId, item.id);
      onChanged?.(response.message);
    } catch (error) {
      setActionError(errorMessage(error, 'The course could not be removed from the draft.'));
    } finally {
      setBusyId('');
    }
  };

  const { loading, data, error } = result;
  return (
    <section aria-labelledby="eligible-courses-title" className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="eligible-courses-title" className="text-lg font-semibold text-gray-900">Other eligible courses</h3>
          <p className="mt-1 text-sm text-gray-500">
            Published courses for {data?.term?.name || 'this schedule term'} that match the student’s progression and prerequisites.
          </p>
        </div>
        <Button
          variant="secondary"
          icon={RefreshCw}
          disabled={loading || Boolean(busyId)}
          onClick={() => {
            setResult({ loading: true, data: null, error: '' });
            setAttempt((value) => value + 1);
          }}
        >
          Refresh
        </Button>
      </div>

      <Alert variant="error">{actionError}</Alert>

      {optionalItems.length > 0 && (
        <div className="space-y-3 border-b border-gray-100 pb-4">
          <h4 className="text-sm font-semibold text-gray-900">Non-mandatory courses in this draft</h4>
          <ul className="divide-y divide-gray-100">
            {optionalItems.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{item.courseCode}</p>
                  {item.courseName && <p className="mt-1 text-sm text-gray-600">{item.courseName}</p>}
                  <p className="mt-1 text-xs text-gray-500">{item.creditHours} credit hours</p>
                </div>
                <Button
                  variant="danger"
                  icon={Trash2}
                  disabled={!canEdit || Boolean(busyId)}
                  loading={busyId === item.id}
                  onClick={() => removeCourse(item)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {loading ? (
        <div role="status" className="flex items-center gap-2 py-4 text-sm text-gray-500">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />Checking course eligibility…
        </div>
      ) : error ? (
        <Alert variant="error">
          {error}
          <button
            type="button"
            className="ml-1 font-semibold underline"
            onClick={() => {
              setResult({ loading: true, data: null, error: '' });
              setAttempt((value) => value + 1);
            }}
          >
            Try again
          </button>
        </Alert>
      ) : data.courses.length ? (
        <ul className="divide-y divide-gray-100">
          {data.courses.map((course) => (
            <li key={course.id} className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0">
              <BookOpen aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="font-semibold text-gray-900">{course.code}</span>
                  <span className="text-sm text-gray-700">{course.name}</span>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  {course.creditHours} credit hours · {course.courseType} · Recommended semester {course.recommendedSemester}
                </p>
                {course.prerequisites.length > 0 && (
                  <p className="mt-1 text-xs text-gray-500">
                    Prerequisites: {course.prerequisites.map((prerequisite) => prerequisite.code).join(', ')}
                  </p>
                )}
              </div>
              <Button
                icon={Plus}
                disabled={!canEdit || Boolean(busyId)}
                loading={busyId === course.id}
                onClick={() => addCourse(course)}
              >
                Add to draft
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <div role="status" className="rounded-lg border border-dashed border-gray-300 px-5 py-8 text-center">
          <h4 className="font-semibold text-gray-900">No other courses are eligible</h4>
          <p className="mt-2 text-sm text-gray-500">
            Completed, mandatory, already selected, unpublished, out-of-season, future-semester, and prerequisite-blocked courses are not listed.
          </p>
        </div>
      )}
    </section>
  );
}
