// Req 19: Administrator views the course catalogue. Logic lives in useCourseCatalogue().
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Loader2, Plus, RotateCcw, Upload } from 'lucide-react';
import { importCourses } from '../../api/courseCatalogueApi';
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
  const fileInput = useRef(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [rowErrors, setRowErrors] = useState([]);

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

  const uploadCsv = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // Allow retrying the same corrected file.
    if (!file || importing) return;
    setImportError('');
    setRowErrors([]);
    setNotice('');
    if (!/\.csv$/i.test(file.name)) {
      setImportError('Choose a CSV file.');
      return;
    }
    if (file.size > 1024 * 1024) {
      setImportError('CSV files must be 1 MB or smaller.');
      return;
    }
    setImporting(true);
    try {
      const result = await importCourses(await file.text());
      setNotice(result.message);
      setUndoId(null);
      catalogue.refresh();
    } catch (err) {
      setImportError(errorMessage(err, 'The import could not be completed.'));
      setRowErrors(Array.isArray(err.response?.data?.details) ? err.response.data.details : []);
    } finally {
      setImporting(false);
    }
  };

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
        <div className="flex flex-wrap gap-3">
          <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" aria-label="Upload course CSV" onChange={uploadCsv} disabled={importing} />
          <Button variant="secondary" icon={Upload} loading={importing} loadingText="Importing…" onClick={() => fileInput.current?.click()}>Upload CSV</Button>
          <Button icon={Plus} onClick={newCourse}>New course</Button>
        </div>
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
      <Alert>{importError}</Alert>
      {rowErrors.length > 0 && (
        <div className="max-h-80 overflow-auto rounded-xl border border-red-200 bg-white">
          <table className="w-full text-left text-sm">
            <caption className="px-4 py-3 text-left font-semibold text-red-800">CSV errors — correct the file and upload it again</caption>
            <thead className="bg-red-50 text-red-900"><tr><th scope="col" className="px-4 py-2">Row</th><th scope="col" className="px-4 py-2">Column</th><th scope="col" className="px-4 py-2">Error</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {rowErrors.map((issue, index) => <tr key={index}><td className="px-4 py-3 align-top">{issue.row}</td><td className="px-4 py-3 align-top">{issue.column}</td><td className="px-4 py-3">{issue.message}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
      <CourseFilterBar catalogue={catalogue} />
      {content}
    </div>
  );
}
