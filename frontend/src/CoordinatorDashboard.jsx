import { useMemo, useState } from 'react';
import { ArrowRight, Search, SlidersHorizontal, X } from 'lucide-react';

const STUDENTS = [
  { id: '64-12345', name: 'Youssef Hassan', email: 'youssef.hassan@guc.edu.eg', type: 'Advising', major: 'Computer Science', semester: '8', advisor: 'Dr. Karim Hassan', status: 'Ready for student review', blocking: 'Student review', request: 'Schedule review' },
  { id: '64-11872', name: 'Omar Nabil', email: 'omar.nabil@guc.edu.eg', type: 'Advising', major: 'Computer Science', semester: '7', advisor: 'Dr. Karim Hassan', status: 'Pending approval', blocking: 'Advisor approval', request: 'Slot change' },
  { id: '64-10934', name: 'Nour El-Sayed', email: 'nour.elsayed@guc.edu.eg', type: 'Advising', major: 'Media Engineering', semester: '9', advisor: 'Dr. Salma Youssef', status: 'Probation warning', blocking: 'Academic standing', request: 'Extra hours' },
  { id: '64-13220', name: 'Youssef Adel', email: 'youssef.adel@guc.edu.eg', type: 'Normal', major: 'Mechanical Engineering', semester: '5', advisor: 'Dr. Hany Mostafa', status: 'In progress', blocking: 'Course registration', request: 'No pending request' },
  { id: '64-12601', name: 'Laila Samir', email: 'laila.samir@guc.edu.eg', type: 'Advising', major: 'Computer Science', semester: '8', advisor: 'Dr. Karim Hassan', status: 'Pending approval', blocking: 'Coordinator review', request: 'Graduation plan' },
];

const QUICK_FILTERS = [
  { key: 'type', label: 'Student type', emptyLabel: 'All student types', options: ['Advising', 'Normal'] },
  { key: 'status', label: 'Workflow status', emptyLabel: 'All workflow statuses', options: ['Ready for student review', 'Pending approval', 'Probation warning', 'In progress'] },
  { key: 'advisor', label: 'Assigned advisor', emptyLabel: 'All advisors', options: [...new Set(STUDENTS.map((student) => student.advisor))] },
];

const STATUS_TONES = {
  'Ready for student review': 'warning',
  'Pending approval': 'warning',
  'Probation warning': 'danger',
  'In progress': 'neutral',
};

function StatusPill({ status }) {
  return <span className={`demo-status demo-status--${STATUS_TONES[status] || 'neutral'}`}>{status}</span>;
}

function SearchBar({ value, onChange }) {
  return (
    <label className="demo-search-field">
      <Search size={17} aria-hidden="true" />
      <span className="demo-sr-only">Search by Student ID, name, or GUC email</span>
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Student ID, name, or GUC email"
      />
    </label>
  );
}

export default function CoordinatorDashboard({ notify }) {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ type: '', status: '', advisor: '' });
  const [advanced, setAdvanced] = useState({ major: '', semester: '', standing: '', blocking: '' });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [details, setDetails] = useState(null);

  const rows = useMemo(() => STUDENTS.filter((student) => {
    const query = search.trim().toLowerCase();
    return (!query || [student.name, student.id, student.email].some((value) => value.toLowerCase().includes(query)))
      && (!filters.type || student.type === filters.type)
      && (!filters.status || student.status === filters.status)
      && (!filters.advisor || student.advisor === filters.advisor)
      && (!advanced.major || student.major === advanced.major)
      && (!advanced.semester || student.semester === advanced.semester)
      && (!advanced.standing || (advanced.standing === 'Good standing' ? student.status !== 'Probation warning' : student.status === 'Probation warning'))
      && (!advanced.blocking || student.blocking === advanced.blocking);
  }), [advanced, filters, search]);

  const resetFilters = () => {
    setSearch('');
    setFilters({ type: '', status: '', advisor: '' });
    setAdvanced({ major: '', semester: '', standing: '', blocking: '' });
  };

  const removeFilter = (key) => {
    if (key === 'search') setSearch('');
    else if (Object.prototype.hasOwnProperty.call(filters, key)) {
      setFilters((current) => ({ ...current, [key]: '' }));
    } else {
      setAdvanced((current) => ({ ...current, [key]: '' }));
    }
  };

  const activeFilters = [
    search && ['search', `Search: ${search}`],
    ...Object.entries(filters).filter(([, value]) => value),
    ...Object.entries(advanced).filter(([, value]) => value),
  ].filter(Boolean);

  return (
    <>
      <header className="demo-page-heading coordinator-page-heading">
        <div>
          <h1>Pending work</h1>
          <p>Review student workflows and find the next item that needs attention.</p>
        </div>
      </header>

      <section className="demo-kpi-grid demo-coordinator-kpis" aria-label="Pending work summary">
        <article><span>Pending slot changes</span><strong className="demo-mono">18</strong><small>Awaiting coordinator review</small></article>
        <article><span>Extra-hours awaiting approval</span><strong className="demo-mono">7</strong><small>Across 5 advising students</small></article>
        <article><span>Mandatory removal requests</span><strong className="demo-mono">4</strong><small>2 ready for decision</small></article>
        <article><span>Submitted graduation plans</span><strong className="demo-mono">11</strong><small>3 submitted today</small></article>
      </section>

      <section className="demo-directory coordinator-directory" aria-labelledby="coordinator-directory-title">
        <div className="demo-directory-heading">
          <div>
            <h2 id="coordinator-directory-title">Student workflow directory</h2>
            <p>System-calculated workflow status and the current blocking step.</p>
          </div>
          <span className="demo-result-count">{rows.length} students</span>
        </div>

        <div className="demo-filter-toolbar coordinator-filter-toolbar">
          <SearchBar value={search} onChange={setSearch} />
          {QUICK_FILTERS.map((filter) => (
            <select
              id={`coordinator-${filter.key}`}
              key={filter.key}
              className={filters[filter.key] ? 'coordinator-filter-active' : ''}
              value={filters[filter.key]}
              onChange={(event) => setFilters((current) => ({ ...current, [filter.key]: event.target.value }))}
              aria-label={filter.label}
            >
              <option value="">{filter.emptyLabel}</option>
              {filter.options.map((option) => <option key={option}>{option}</option>)}
            </select>
          ))}
          <button type="button" className="demo-button coordinator-all-filters" onClick={() => setFiltersOpen(true)}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            All filters
          </button>
        </div>

        {activeFilters.length > 0 && (
          <div className="demo-filter-chips" aria-label="Active filters">
            {activeFilters.map(([key, label]) => (
              <button key={key} type="button" onClick={() => removeFilter(key)}>
                {key === 'type' ? `Student type: ${label}` : key === 'status' ? `Status: ${label}` : label}
                <X size={13} aria-hidden="true" />
                <span className="demo-sr-only">Remove filter</span>
              </button>
            ))}
            <button type="button" className="demo-clear-filters" onClick={resetFilters}>Clear all</button>
          </div>
        )}

        {rows.length ? (
          <>
            <div className="demo-directory-table-wrap coordinator-table-wrap">
              <table className="demo-directory-table coordinator-table">
                <caption className="demo-sr-only">Student name, ID, workflow status, blocking step, and view action</caption>
                <thead>
                  <tr>
                    <th scope="col">Student name</th>
                    <th scope="col">ID</th>
                    <th scope="col">Workflow status</th>
                    <th scope="col">Blocking step</th>
                    <th scope="col"><span className="demo-sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((student) => (
                    <tr key={student.id}>
                      <td><strong>{student.name}</strong></td>
                      <td className="demo-mono">{student.id}</td>
                      <td><StatusPill status={student.status} /></td>
                      <td>{student.blocking}</td>
                      <td><button type="button" className="demo-button demo-button--link" onClick={() => setDetails(student)}>Open <ArrowRight size={14} aria-hidden="true" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="demo-directory-mobile coordinator-mobile-list">
              {rows.map((student) => (
                <article key={student.id}>
                  <div className="coordinator-mobile-heading">
                    <div><strong>{student.name}</strong><span className="demo-mono">{student.id}</span></div>
                    <StatusPill status={student.status} />
                  </div>
                  <p><span>Blocking step</span><strong>{student.blocking}</strong></p>
                  <button type="button" className="demo-button demo-button--link" onClick={() => setDetails(student)}>Open <ArrowRight size={14} aria-hidden="true" /></button>
                </article>
              ))}
            </div>
          </>
        ) : (
          <div className="demo-empty-state">
            <Search size={22} aria-hidden="true" />
            <h3>No students match these filters</h3>
            <p>Clear a filter or search a different Student ID, name, or GUC email.</p>
            <button type="button" className="demo-button" onClick={resetFilters}>Clear filters</button>
          </div>
        )}
      </section>

      {filtersOpen && (
        <div className="demo-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setFiltersOpen(false); }}>
          <aside className="demo-drawer" role="dialog" aria-modal="true" aria-labelledby="coordinator-filter-title">
            <div className="demo-drawer-heading">
              <div><h2 id="coordinator-filter-title">All filters</h2><p>Refine the student workflow directory.</p></div>
              <button type="button" aria-label="Close filters" onClick={() => setFiltersOpen(false)}><X size={19} /></button>
            </div>
            <div className="demo-drawer-fields">
              <label>Major<select value={advanced.major} onChange={(event) => setAdvanced((current) => ({ ...current, major: event.target.value }))}><option value="">Any major</option><option>Computer Science</option><option>Media Engineering</option><option>Mechanical Engineering</option></select></label>
              <label>Semester<select value={advanced.semester} onChange={(event) => setAdvanced((current) => ({ ...current, semester: event.target.value }))}><option value="">Any semester</option>{['5', '7', '8', '9'].map((semester) => <option key={semester}>{semester}</option>)}</select></label>
              <label>Academic standing<select value={advanced.standing} onChange={(event) => setAdvanced((current) => ({ ...current, standing: event.target.value }))}><option value="">Any standing</option><option>Good standing</option><option>Probation warning</option></select></label>
              <label>Blocking step<select value={advanced.blocking} onChange={(event) => setAdvanced((current) => ({ ...current, blocking: event.target.value }))}><option value="">Any blocking step</option>{[...new Set(STUDENTS.map((student) => student.blocking))].map((step) => <option key={step}>{step}</option>)}</select></label>
            </div>
            <div className="demo-drawer-actions">
              <button type="button" className="demo-button" onClick={() => setFiltersOpen(false)}>Close</button>
              <button type="button" className="demo-button demo-button--primary" onClick={() => setFiltersOpen(false)}>Apply filters</button>
            </div>
          </aside>
        </div>
      )}

      {details && (
        <div className="demo-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetails(null); }}>
          <aside className="demo-drawer" role="dialog" aria-modal="true" aria-labelledby="coordinator-student-title">
            <div className="demo-drawer-heading">
              <div><h2 id="coordinator-student-title">{details.name}</h2><p className="demo-mono">{details.id}</p></div>
              <button type="button" aria-label="Close student details" onClick={() => setDetails(null)}><X size={19} /></button>
            </div>
            <dl className="demo-detail-list">
              <div><dt>Workflow status</dt><dd><StatusPill status={details.status} /></dd></div>
              <div><dt>Blocking step</dt><dd>{details.blocking}</dd></div>
              <div><dt>Programme</dt><dd>{details.major} · Semester {details.semester}</dd></div>
              <div><dt>Assigned advisor</dt><dd>{details.advisor}</dd></div>
              <div><dt>GUC email</dt><dd>{details.email}</dd></div>
            </dl>
            <button
              type="button"
              className="demo-button demo-button--primary"
              onClick={() => {
                notify(`Opened ${details.request.toLowerCase()} details in this demo.`);
                setDetails(null);
              }}
            >
              Review {details.request.toLowerCase()}
            </button>
          </aside>
        </div>
      )}
    </>
  );
}
