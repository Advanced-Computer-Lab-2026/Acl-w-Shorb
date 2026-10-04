import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  Clock3,
  GraduationCap,
  UserRound,
} from 'lucide-react';

const TABS = [
  { id: 'completed', label: 'Completed', icon: CheckCircle2 },
  { id: 'in-progress', label: 'In progress', icon: Clock3 },
  { id: 'failed', label: 'Failed / To repeat', icon: CircleDashed },
  { id: 'not-taken', label: 'Not yet taken', icon: BookOpen },
];

const EMPTY_MESSAGES = {
  completed: {
    title: 'No completed courses yet',
    description: 'Completed courses and grades will appear here when they are available.',
  },
  'in-progress': {
    title: 'No courses in progress',
    description: 'Your current enrollments will appear here during the semester.',
  },
  failed: {
    title: 'No courses to repeat',
    description: 'Courses that need to be repeated will appear here.',
  },
  'not-taken': {
    title: 'No remaining courses listed',
    description: 'Required courses that have not been attempted will appear here.',
  },
};

const COURSE_COLUMNS = {
  completed: [
    { key: 'code', label: 'Course code' },
    { key: 'name', label: 'Course name' },
    { key: 'creditHours', label: 'Credits' },
    { key: 'term', label: 'Academic term' },
    { key: 'grade', label: 'Grade' },
  ],
  'in-progress': [
    { key: 'code', label: 'Course code' },
    { key: 'name', label: 'Course name' },
    { key: 'creditHours', label: 'Credits' },
    { key: 'term', label: 'Academic term' },
  ],
  failed: [
    { key: 'code', label: 'Course code' },
    { key: 'name', label: 'Course name' },
    { key: 'creditHours', label: 'Credits' },
    { key: 'term', label: 'Last attempted' },
    { key: 'grade', label: 'Grade' },
  ],
  'not-taken': [
    { key: 'code', label: 'Course code' },
    { key: 'name', label: 'Course name' },
    { key: 'creditHours', label: 'Credits' },
    { key: 'recommendedSemester', label: 'Recommended semester' },
    { key: 'prerequisites', label: 'Prerequisites' },
    { key: 'offeringSeason', label: 'Offering season' },
    { key: 'planningStatus', label: 'Timing' },
  ],
};

const SUMMARY_FIELDS = [
  { key: 'assignedAdvisor', label: 'Assigned advisor', icon: UserRound },
  { key: 'major', label: 'Major', icon: GraduationCap },
  { key: 'gpa', label: 'GPA', icon: null },
  { key: 'completedHours', label: 'Completed hours', icon: null },
  { key: 'currentSemester', label: 'Current semester', icon: CalendarDays },
  { key: 'academicStanding', label: 'Academic standing', icon: null },
];

function displayValue(value) {
  if (value === undefined || value === null || value === '') return '—';
  return value;
}

function StudentSummary({ student = {} }) {
  return (
    <section aria-labelledby="student-summary-title" className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-gray-100 px-7 py-5">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
            <UserRound aria-hidden="true" className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h2 id="student-summary-title" className="text-xs font-bold uppercase tracking-[0.12em] text-gray-500">Student profile</h2>
            <p className="mt-1 truncate text-xl font-semibold text-gray-900">{displayValue(student.name)}</p>
          </div>
        </div>
        <div className="ml-8 shrink-0 border-l border-gray-200 pl-6">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-gray-500">Student ID</p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-gray-800">{displayValue(student.id)}</p>
        </div>
      </div>
      <dl className="grid grid-cols-6 divide-x divide-gray-100">
        {SUMMARY_FIELDS.map(({ key, label, icon: Icon }) => (
          <div key={key} className="min-w-0 px-6 py-4">
            <dt className="flex items-center gap-2 text-xs font-medium text-gray-500">
              {Icon && <Icon aria-hidden="true" className="h-3.5 w-3.5 text-gray-400" />}
              {label}
            </dt>
            <dd className="mt-2 truncate text-sm font-semibold text-gray-900">{displayValue(student[key])}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function TimingLabel({ value }) {
  if (!value) return '—';
  const styles = {
    missed: 'bg-amber-50 text-amber-800 ring-amber-200',
    current: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    upcoming: 'bg-gray-100 text-gray-700 ring-gray-200',
  };
  const labels = {
    missed: 'Missed earlier',
    current: 'Current semester',
    upcoming: 'Upcoming',
  };
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${styles[value] || styles.upcoming}`}>
      {labels[value] || value}
    </span>
  );
}

function EmptyState({ tabId }) {
  const { title, description } = EMPTY_MESSAGES[tabId];
  return (
    <div className="flex min-h-[286px] flex-col items-center justify-center px-8 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 text-gray-500">
        <BookOpenCheck aria-hidden="true" className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-gray-900">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-6 text-gray-500">{description}</p>
    </div>
  );
}

function CourseTable({ tabId, courses = [] }) {
  const columns = COURSE_COLUMNS[tabId];
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] table-fixed text-left" aria-label={`${TABS.find((tab) => tab.id === tabId).label} courses`}>
          <thead className="bg-gray-50">
            <tr>
              {columns.map((column, index) => (
                <th
                  key={column.key}
                  scope="col"
                  className={`px-5 py-3.5 text-xs font-semibold uppercase tracking-[0.08em] text-gray-500 ${index === 0 ? 'w-[15%]' : ''} ${column.key === 'name' ? 'w-[24%]' : ''} ${column.key === 'planningStatus' ? 'w-[16%]' : ''}`}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          {courses.length > 0 ? (
            <tbody className="divide-y divide-gray-100">
              {courses.map((course, rowIndex) => (
                <tr key={course.id || `${course.code}-${rowIndex}`} className="text-sm text-gray-700">
                  {columns.map((column) => (
                    <td key={column.key} className="px-5 py-4 align-middle">
                      {column.key === 'planningStatus'
                        ? <TimingLabel value={course.planningStatus} />
                        : displayValue(course[column.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ) : (
            <tbody>
              <tr>
                <td colSpan={columns.length} className="p-0"><EmptyState tabId={tabId} /></td>
              </tr>
            </tbody>
          )}
        </table>
      </div>
    </div>
  );
}

export default function AcademicHistoryPage({
  student = {},
  completedCourses = [],
  inProgressCourses = [],
  failedCourses = [],
  requiredCourses = [],
}) {
  const navigate = useNavigate();
  const tabListId = useId();
  const tabRefs = useRef([]);
  const [activeTab, setActiveTab] = useState('completed');
  const coursesByTab = {
    completed: completedCourses,
    'in-progress': inProgressCourses,
    failed: failedCourses,
    'not-taken': requiredCourses,
  };

  const focusTab = (index) => {
    const nextIndex = (index + TABS.length) % TABS.length;
    const nextTab = TABS[nextIndex];
    setActiveTab(nextTab.id);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleTabKeyDown = (event, index) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusTab(index + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusTab(index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusTab(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusTab(TABS.length - 1);
    }
  };

  const currentIndex = TABS.findIndex((tab) => tab.id === activeTab);
  const currentTab = TABS[currentIndex];

  return (
    <div className="min-h-screen min-w-[1100px] bg-gray-50 text-gray-900">
      <header className="bg-indigo-900 text-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-12 py-7">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/10">
              <GraduationCap aria-hidden="true" className="h-6 w-6 text-indigo-100" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-300">Student portal</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight">Academic History</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-indigo-900"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Back
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-7 px-12 py-8">
        <StudentSummary student={student} />

        <section aria-labelledby="course-history-title" className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-indigo-600">Course record</p>
              <h2 id="course-history-title" className="mt-1 text-xl font-semibold text-gray-900">Courses</h2>
            </div>
            <p className="text-sm text-gray-500">Select a category to view course details</p>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white px-2 pt-2 shadow-sm">
            <div id={tabListId} role="tablist" aria-label="Course categories" className="flex items-stretch gap-1">
              {TABS.map(({ id, label, icon: Icon }, index) => {
                const selected = activeTab === id;
                return (
                  <button
                    key={id}
                    ref={(element) => { tabRefs.current[index] = element; }}
                    id={`${tabListId}-${id}-tab`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabListId}-${id}-panel`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(id)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                    className={`relative flex min-w-0 flex-1 items-center justify-center gap-2.5 rounded-t-xl px-5 py-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 ${selected ? 'bg-indigo-50 text-indigo-800' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800'}`}
                  >
                    <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${selected ? 'text-indigo-600' : 'text-gray-400'}`} />
                    <span>{label}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${selected ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-500'}`}>
                      {coursesByTab[id].length}
                    </span>
                    {selected && <span aria-hidden="true" className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-indigo-600" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            id={`${tabListId}-${currentTab.id}-panel`}
            role="tabpanel"
            aria-labelledby={`${tabListId}-${currentTab.id}-tab`}
            tabIndex={0}
            className="rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <CourseTable tabId={currentTab.id} courses={coursesByTab[currentTab.id]} />
          </div>
        </section>
      </main>
    </div>
  );
}
