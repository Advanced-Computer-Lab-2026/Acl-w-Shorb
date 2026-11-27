import TableLoading from '../../components/ui/TableLoading';
// Req 19: Administrator views the course catalogue. Logic lives in useCourseCatalogue().
// Laid out like Course offerings: serif title with the actions, the filter bar, then the table card.
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, Upload } from 'lucide-react';
import { importCourses } from '../../api/courseCatalogueApi';
import useCourseCatalogue from '../../hooks/useCourseCatalogue';
import errorMessage from '../../utils/errorMessage';
import Dialog from '../../components/ui/Dialog';
import PageHeader from '../../components/ui/PageHeader';
import CourseFilterBar from '../../components/courses/CourseFilterBar';
import CourseTable from '../../components/courses/CourseTable';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';
import { primaryButtonClass, secondaryButtonClass, textLinkClass } from '../../components/ui/oxford';

export default function CourseCataloguePage() {
  const catalogue = useCourseCatalogue();
  const { courses, loading, error, hasFilters, clearFilters, catalogueSearch, pageIndex, goToPage } = catalogue;
  const navigate = useNavigate();
  const location = useLocation();
  const fileInput = useRef(null);
  const [importing, setImporting] = useState(false);
  // A failed import opens a pop-up: { message, rows: [{ row, column, message }] }.
  const [importProblem, setImportProblem] = useState(null);
  const [imported, setImported] = useState(''); // success message of the last import, shown in green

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
    setImportProblem(null);
    setImported('');
    setNotice('');
    if (!/\.csv$/i.test(file.name)) {
      setImportProblem({ message: 'Choose a CSV file.', rows: [] });
      return;
    }
    if (file.size > 1024 * 1024) {
      setImportProblem({ message: 'CSV files must be 1 MB or smaller.', rows: [] });
      return;
    }
    setImporting(true);
    try {
      const result = await importCourses(await file.text());
      setImported(result.message);
      setUndoId(null);
      catalogue.refresh();
    } catch (err) {
      setImportProblem({
        message: errorMessage(err, 'The import could not be completed.'),
        rows: Array.isArray(err.response?.data?.details) ? err.response.data.details : [],
      });
    } finally {
      setImporting(false);
    }
  };

  let content;
  if (error) {
    content = <p role="alert" className="text-maroon">{error}</p>;
  } else if (loading && courses.length === 0) {
    content = null;
  } else if (courses.length === 0) {
    content = hasFilters ? (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        No courses match these filters.
        <button type="button" onClick={clearFilters} className={textLinkClass}>Clear filters</button>
      </p>
    ) : (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        The catalogue is empty.
        <button type="button" onClick={newCourse} className={textLinkClass}>Add the first course</button>
      </p>
    );
  } else {
    content = (
      <div aria-busy={loading} className={`transition-opacity ${loading ? 'opacity-60' : ''}`}>
        <CourseTable courses={courses} catalogueSearch={catalogueSearch} pageIndex={pageIndex} onPageChange={goToPage} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Course catalogue"
        actions={(
          <>
            <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" aria-label="Upload course CSV" onChange={uploadCsv} disabled={importing} />
            <button type="button" onClick={() => fileInput.current?.click()} disabled={importing} className={secondaryButtonClass}>
              <Upload aria-hidden="true" className="h-4 w-4" />{importing ? 'Importing…' : 'Upload CSV'}
            </button>
            <button type="button" onClick={newCourse} className={primaryButtonClass}><Plus aria-hidden="true" className="h-4 w-4" />New course</button>
          </>
        )}
      />

      <CourseFilterBar catalogue={catalogue} />

      {notice && (
        <p role="status" className="flex flex-wrap items-center gap-x-3 text-ink">
          {notice}
          {undoId && <button type="button" onClick={undoDelete} disabled={undoing} className={textLinkClass}>{undoing ? 'Restoring…' : 'Undo'}</button>}
        </p>
      )}
      {imported && <p role="status" className="font-semibold text-emerald-800">{imported}</p>}
      {undoError && <p role="alert" className="text-maroon">{undoError}</p>}

      <TableLoading loading={loading && !courses.length} initialHeight={440}>{content}</TableLoading>

      {importProblem && (
        <Dialog
          open
          size={importProblem.rows.length ? 'xl' : 'md'}
          appearance="record"
          onClose={() => setImportProblem(null)}
          title="The CSV could not be imported"
          description={importProblem.rows.length ? 'Nothing was added. Fix these rows in the file and upload it again.' : undefined}
          footer={(
            <>
              <button type="button" onClick={() => setImportProblem(null)} className={secondaryButtonClass}>Close</button>
              <button type="button" onClick={() => { setImportProblem(null); fileInput.current?.click(); }} className={primaryButtonClass}>
                <Upload aria-hidden="true" className="h-4 w-4" />Upload another file
              </button>
            </>
          )}
        >
          {importProblem.rows.length ? (
            <div className="max-h-80 overflow-auto rounded-sm border border-gray-200">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Rows with problems</caption>
                <thead className="sticky top-0 bg-[#f3f4f9] text-indigo-600">
                  <tr className="border-b-2 border-indigo-600">
                    <th scope="col" className="w-16 px-3 py-2 font-semibold">Row</th>
                    <th scope="col" className="w-36 px-3 py-2 font-semibold">Column</th>
                    <th scope="col" className="px-3 py-2 font-semibold">Problem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {importProblem.rows.map((issue, index) => (
                    <tr key={index} className="align-top">
                      <td className="px-3 py-2 tabular-nums">{issue.row}</td>
                      <td className="px-3 py-2">{issue.column}</td>
                      <td className="px-3 py-2">{issue.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p role="alert" className="rounded-sm bg-red-50 px-3 py-2 text-sm text-maroon">{importProblem.message}</p>}
        </Dialog>
      )}
    </div>
  );
}
