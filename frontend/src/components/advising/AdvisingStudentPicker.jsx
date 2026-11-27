import TableLoading from '../ui/TableLoading';
// Step one of starting something for an advising student (Request extra hours, New graduation plan), laid out
// like a list page: the title, the filter box (search, and "My students" / "All advising students"), then the
// students in a catalogue-style table. It opens on the Advisor's own students, so most of the time the student
// is one click away; typing narrows the list as you go (no Find button). Choosing a student calls onChoose(id).
// extraColumn: { header, render(student) } adds a column (e.g. the student's existing graduation plan).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { userApi } from '../../api/userApi';
import useAuth from '../../context/useAuth';
import errorMessage from '../../utils/errorMessage';
import { labelFor } from '../../constants/student';
import { FilterBar, StatusFilter } from '../requests/RequestList';
import { ReviewHeader } from '../requests/RequestReview';
import RecordPagination from '../ui/RecordPagination';
import { textLinkClass } from '../ui/oxford';
import '../ui/RecordTable.css';
import '../ui/DataCard.css';

const PAGE_SIZE = 10;
const SEARCH_DELAY = 300; // ms after the last keystroke, like the Advising students page
const SCOPES = [{ value: 'mine', label: 'My students' }, { value: 'all', label: 'All advising students' }];

export default function AdvisingStudentPicker({ title, onChoose, extraColumn }) {
  const { user } = useAuth();
  const myId = user?._id ? String(user._id) : '';
  const [scope, setScope] = useState('mine');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: true, students: [], error: '' });

  // The search reaches the API once typing pauses.
  useEffect(() => {
    const next = text.trim();
    if (next === query) return undefined;
    const timer = setTimeout(() => {
      setState((s) => ({ ...s, loading: true }));
      setQuery(next);
      setPage(0);
    }, SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [text, query]);

  useEffect(() => {
    const controller = new AbortController();
    const params = { studentType: 'advising', ...(query ? { search: query } : {}), ...(scope === 'mine' && myId ? { advisor: myId } : {}) };
    userApi.fetchStudents(params, { signal: controller.signal })
      .then((result) => setState({ loading: false, students: result.data || [], error: '' }))
      .catch((err) => { if (!controller.signal.aborted) setState({ loading: false, students: [], error: errorMessage(err, 'Students could not be loaded.') }); });
    return () => controller.abort();
  }, [scope, query, myId, attempt]);

  const changeScope = (value) => { setState((s) => ({ ...s, loading: true })); setScope(value); setPage(0); };
  const { loading, students, error } = state;
  const pageCount = Math.max(1, Math.ceil(students.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const visible = students.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  let content;
  if (error) {
    content = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {error}
        <button type="button" onClick={() => { setState((s) => ({ ...s, loading: true, error: '' })); setAttempt((n) => n + 1); }} className={textLinkClass}>Try again</button>
      </p>
    );
  } else if (loading && !students.length) {
    content = null;
  } else if (!students.length) {
    content = (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        {query ? 'No advising student matches your search.' : 'You have no assigned advising students.'}
        {scope === 'mine' && <button type="button" onClick={() => changeScope('all')} className={textLinkClass}>Search all advising students</button>}
      </p>
    );
  } else {
    content = (
      <div aria-busy={loading} className={`data-card record-table-surface transition-opacity ${loading ? 'opacity-60' : ''}`}>
        <p aria-live="polite" className="mb-3 text-sm text-muted">{students.length} {students.length === 1 ? 'student' : 'students'}</p>
        <div className="relative overflow-x-auto" role="region" aria-label="Advising students" tabIndex={0}>
          <table className="record-table min-w-[36rem]">
            <caption className="sr-only">Advising students. Choose one.</caption>
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Programme</th>
                {extraColumn && <th scope="col">{extraColumn.header}</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((student) => (
                <tr key={student.id} className="data-row-link" onClick={() => onChoose(student.id)}>
                  <th scope="row" className="!font-normal">
                    <Link
                      to="."
                      onClick={(event) => { event.preventDefault(); event.stopPropagation(); onChoose(student.id); }}
                      className="font-semibold text-indigo-600 hover:underline hover:underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                    >
                      {student.fullName}
                    </Link>
                    <span className="block text-sm tabular-nums text-muted">{student.studentId}</span>
                  </th>
                  <td className="whitespace-nowrap">{labelFor({ UNDECLARED: 'Undeclared' }, student.major)} · Semester {student.currentSemester ?? '—'}</td>
                  {extraColumn && <td>{extraColumn.render(student)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pageCount > 1 && <RecordPagination label="Student pages" pageIndex={current} pageCount={pageCount} onPageChange={setPage} />}
      </div>
    );
  }

  return (
    <>
      <ReviewHeader backTo={null} title={title} />
      <FilterBar
        label="Find an advising student"
        statusBelow
        status={<StatusFilter label="Which students" options={SCOPES} value={scope} onChange={changeScope} />}
        search={{ label: 'Search', value: text, onChange: setText, maxLength: 200, placeholder: 'Student name, ID or GUC email' }}
        canClear={false}
      />
      <TableLoading loading={loading && !students.length} initialHeight={400}>{content}</TableLoading>
    </>
  );
}
