// Req 19: Administrator views the course catalogue. Logic lives in useCourseCatalogue().
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Loader2, Plus, RotateCcw } from 'lucide-react';
import useCourseCatalogue from '../../hooks/useCourseCatalogue';
import errorMessage from '../../utils/errorMessage';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import CourseFilterBar from '../../components/courses/CourseFilterBar';
import CourseTable from '../../components/courses/CourseTable';

function TableSkeleton() {
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3" role="status" aria-label="Loading courses">
      {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-10 rounded-lg bg-gray-100 animate-pulse" />)}
    </div>
  );
}

export default function CourseCataloguePage() {
  const catalogue = useCourseCatalogue();
  const { courses, loading, error, hasFilters, clearFilters, catalogueSearch } = catalogue;
  const navigate = useNavigate();
  const location = useLocation();

  // Success message sent by another page (e.g. after deleting a course). Shown once: it is removed
  // from the browser history so a refresh doesn't show it again (same idea as LoginPage).
  const [notice, setNotice] = useState(location.state?.notice || '');
  useEffect(() => {
    if (location.state?.notice) {
      navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: null });
    }
  }, [location.state, location.pathname, location.search, navigate]);

  // Right after a delete, the message offers "Undo", which restores that course.
  const [undoId, setUndoId] = useState(location.state?.deletedCourseId || null);
  const [undoing, setUndoing] = useState(false);
  const [undoError, setUndoError] = useState('');

  const undoDelete = async () => {
    setUndoing(true);
    setUndoError('');
    try {
      const res = await catalogue.restore(undoId);
      setNotice(res.message); // "CSEN 301 was restored to the catalogue"
      setUndoId(null);
    } catch (err) {
      setUndoError(errorMessage(err, 'Could not restore the course.'));
    } finally {
      setUndoing(false);
    }
  };

  const newCourse = () => navigate('/admin/courses/new', { state: { catalogueSearch } });

  let content;
  if (error) {
    content = <Alert>{error}</Alert>;
  } else if (loading && courses.length === 0) {
    content = <TableSkeleton />;
  } else if (courses.length === 0) {
    content = hasFilters ? (
      <EmptyState
        icon={BookOpen}
        title="No courses match your filters"
        description="Try a different search or clear the filters."
        action={<Button variant="secondary" onClick={clearFilters}>Clear filters</Button>}
      />
    ) : (
      <EmptyState
        icon={BookOpen}
        title="The catalogue is empty"
        description="Add the first course to get started."
        action={<Button icon={Plus} onClick={newCourse}>New course</Button>}
      />
    );
  } else {
    content = (
      <div aria-busy={loading} className={`space-y-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
        <CourseTable courses={courses} catalogueSearch={catalogueSearch} />
        <p className="text-sm text-gray-500">{courses.length} {courses.length === 1 ? 'course' : 'courses'}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Course Catalogue</h1>
          <p className="text-gray-500 mt-2">Manage the courses offered in the MET and DMET curricula.</p>
        </div>
        <Button icon={Plus} onClick={newCourse}>New course</Button>
      </div>
      <Alert variant="success">
        {notice && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{notice}</span>
            {undoId && (
              <button
                type="button"
                onClick={undoDelete}
                disabled={undoing}
                className="inline-flex items-center gap-1 font-semibold text-green-800 underline hover:text-green-900 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 rounded"
              >
                {undoing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                {undoing ? 'Restoring...' : 'Undo'}
              </button>
            )}
          </div>
        )}
      </Alert>
      <Alert>{undoError}</Alert>
      <CourseFilterBar catalogue={catalogue} />
      {content}
    </div>
  );
}
