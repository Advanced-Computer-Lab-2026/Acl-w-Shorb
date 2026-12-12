// Add courses to a summer (Sprint 3 extra feature), opened from a round's "Add course". The courses the catalogue
// offers in summer, filtered by major and semester; Add asks for the round (starting on the one it was opened from),
// the maximum number of students and who teaches the course. The price per credit hour is the summer's and is only
// shown. Stays open after adding, so several courses can be added in a row.
// Laid out like the course catalogue: title, filter bar, table card.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { ReviewHeader, ReviewUnavailable } from '../../components/requests/RequestReview';
import FilterBar from '../../components/ui/FilterBar';
import TransientStatus from '../../components/ui/TransientStatus';
import { SelectField, TextField } from '../../components/ui/FormFields';
import SummerCourseDialog from '../../components/summer/SummerCourseDialog';
import { textLinkClass } from '../../components/ui/oxford';
import { summerApi } from '../../api/summerApi';
import { formatMoney, roundPath } from '../../constants/summer';
import { ELIGIBLE_MAJORS, SEMESTERS, groupLabel } from '../../constants/courseOfferings';
import errorMessage from '../../utils/errorMessage';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';

const MAJOR_OPTIONS = ELIGIBLE_MAJORS.filter((m) => m.value !== 'ALL');
const SEMESTER_OPTIONS = SEMESTERS.map((s) => ({ value: String(s), label: `Semester ${s}` }));
const NO_FILTERS = { search: '', major: '', semester: '' };

// A course matches when one of its places in the programme fits both the major and the semester.
const matches = (course, { search, major, semester }) => {
  const text = search.trim().toLowerCase();
  if (text && !`${course.code} ${course.name}`.toLowerCase().includes(text)) return false;
  if (!major && !semester) return true;
  return course.placements.some((p) => (!major || p.major === 'ALL' || p.major === major) && (!semester || p.semester === Number(semester)));
};

export default function SummerAddCoursePage() {
  const [params] = useSearchParams();
  const round = params.get('round') === '2' ? 2 : 1;
  const termId = params.get('term') || '';
  const back = roundPath('/admin/summer', round, termId);
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [adding, setAdding] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    summerApi.options(termId, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setState({ loading: false, data, error: '' }); })
      .catch((err) => { if (!controller.signal.aborted) setState({ loading: false, data: null, error: errorMessage(err, 'The courses could not be loaded.') }); });
    return () => controller.abort();
  }, [termId, attempt]);

  if (state.error) return <ReviewUnavailable backTo={back} backLabel="Back to summer courses" title="Courses unavailable" message={state.error} onRetry={() => setAttempt((n) => n + 1)} />;
  const { data } = state;
  const set = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  const shown = (data?.courses || []).filter((c) => matches(c, filters));
  // The rounds a course can still be added to: registration not closed, and not in the round already.
  const openRounds = (course) => data.rounds.filter((r) => !r.deadlinePassed && !course.rounds.includes(r.round));
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-6">
      <ReviewHeader
        backTo={back}
        backLabel="Back to summer courses"
        title={`Add a course${data ? ` to ${data.term.name}` : ''}`}
        meta={data ? [`${formatMoney(data.pricePerHour)} per credit hour`] : []}
      />
      <FilterBar
        label="Course filters"
        search={<TextField appearance="filter" label="Search" icon={Search} type="search" value={filters.search} onChange={set('search')} placeholder="Code or name, e.g. CSEN 601" />}
        onClear={filtered ? () => setFilters(NO_FILTERS) : undefined}
      >
        <SelectField appearance="filter" label="Major" value={filters.major} onChange={set('major')} options={MAJOR_OPTIONS} placeholder="Any major" />
        <SelectField appearance="filter" label="Semester" value={filters.semester} onChange={set('semester')} options={SEMESTER_OPTIONS} placeholder="Any semester" />
      </FilterBar>
      {message && <TransientStatus message={message} onDismiss={setMessage} />}

      {state.loading && <p role="status" className="text-muted">Loading courses…</p>}
      {data && !data.courses.length && <p className="text-muted">No course in the catalogue is offered in summer yet.</p>}
      {data && data.courses.length > 0 && !shown.length && <p className="text-muted">No summer course matches these filters.</p>}
      {shown.length > 0 && (
        <div className="data-card record-table-surface">
          <p aria-live="polite" className="mb-3 text-sm text-muted">{shown.length} course{shown.length === 1 ? '' : 's'}</p>
          <div className="relative overflow-x-auto" role="region" aria-label="Courses offered in summer" tabIndex={0}>
            <table className="record-table min-w-[48rem]">
              <caption className="sr-only">Courses offered in summer</caption>
              <thead>
                <tr>
                  <th scope="col">Course</th>
                  <th scope="col">Taught in</th>
                  <th scope="col" className="!text-center">Credits</th>
                  <th scope="col" className="data-end">Price</th>
                  <th scope="col"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className="!font-normal">
                      <span className="block font-semibold text-ink">{c.code}</span>
                      <span className="block">{c.name}</span>
                    </th>
                    <td>{c.placements.map((p) => <span key={`${p.major}-${p.semester}`} className="block">{groupLabel(p)}</span>)}</td>
                    <td className="!text-center tabular-nums">{c.creditHours}</td>
                    <td className="data-end whitespace-nowrap tabular-nums">{formatMoney(c.creditHours * data.pricePerHour)}</td>
                    <td className="data-end whitespace-nowrap">
                      {c.rounds.length > 0 && <span className="text-sm text-muted">In Round {c.rounds.join(' and ')}</span>}
                      {openRounds(c).length > 0 && (
                        <button type="button" onClick={() => { setMessage(''); setAdding(c); }} className={`${textLinkClass} ml-4 !min-h-0`}>
                          Add<span className="sr-only"> {c.code}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adding && (
        <SummerCourseDialog
          title={`Add ${adding.code}`}
          description={`${adding.name} · ${adding.creditHours} h · ${formatMoney(adding.creditHours * data.pricePerHour)}`}
          course={adding}
          rounds={openRounds(adding)}
          startRound={round}
          saveLabel="Add course"
          onClose={() => setAdding(null)}
          onSave={async (values) => {
            await summerApi.create({ termId: data.term.id, courseId: adding.id, ...values });
            setMessage(`${adding.code} was added to Round ${values.round}. ${data.term.upcoming ? `Students can register once ${data.term.academicYear} starts.` : 'Students can register now.'}`);
            setAdding(null);
            setAttempt((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}
