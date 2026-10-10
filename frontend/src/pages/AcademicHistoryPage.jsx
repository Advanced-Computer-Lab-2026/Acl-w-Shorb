import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  Clock3,
  Download,
  GraduationCap,
  Loader2,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { getMyAcademicHistory, getStudentAcademicHistory } from '../api/academicHistoryApi';
import errorMessage from '../utils/errorMessage';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import { downloadAcademicHistoryPdf } from '../utils/academicHistoryPdf';
import { ENTIRE_TRANSCRIPT, attendedYears, transcriptFor } from '../utils/transcriptYears';

const TABS = [
  { id: 'completed', label: 'Completed', icon: CheckCircle2 },
  { id: 'in-progress', label: 'In progress', icon: Clock3 },
  { id: 'failed', label: 'Failed / To repeat', icon: CircleDashed },
  { id: 'not-taken', label: 'Not yet taken', icon: BookOpen },
];

const EMPTY_MESSAGES = {
  completed: {
    title: 'No course attempts yet',
    description: 'Course attempts and their grades, including failed attempts, will appear here when they are available.',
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
    title: 'No courses not yet taken',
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
    { key: 'offeredIn', label: 'Offered in' },
    { key: 'prerequisites', label: 'Prerequisites' },
  ],
};

const SUMMARY_FIELDS = [
  { key: 'assignedAdvisor', label: 'Assigned advisor', icon: UserRound },
  { key: 'major', label: 'Major', icon: GraduationCap },
  { key: 'gpa', label: 'GPA', icon: null },
  { key: 'completedHours', label: 'Completed hours', icon: null },
  { key: 'currentSemester', label: 'Current semester', icon: CalendarDays },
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
      <dl className="grid grid-cols-2 divide-x divide-gray-100 sm:grid-cols-3 xl:grid-cols-5">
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

function groupCoursesByTerm(courses, semesterSummaries = []) {
  const groups = new Map();
  const summaries = new Map(semesterSummaries.map((summary) => [
    `${summary.academicYear}-${summary.season}`,
    summary,
  ]));
  courses.forEach((course) => {
    const attemptType = course.attemptType || 'regular';
    const key = `${course.academicYear || course.term || 'unknown'}-${course.season || ''}-${attemptType}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(course);
  });
  return [...groups.entries()].map(([key, groupedCourses]) => {
    const course = groupedCourses[0];
    const summaryKey = `${course.academicYear}-${course.season}`;
    return {
      key,
      courses: groupedCourses,
      summary: summaries.get(summaryKey),
    };
  });
}

function groupCoursesByRecommendedSemester(courses) {
  const groups = new Map();
  [...courses]
    .sort((a, b) => a.code.localeCompare(b.code))
    .forEach((course) => {
      const semester = course.recommendedSemester;
      if (!groups.has(semester)) groups.set(semester, []);
      groups.get(semester).push(course);
    });
  return [...groups.entries()]
    .sort(([semesterA], [semesterB]) => Number(semesterA) - Number(semesterB))
    .map(([semester, groupedCourses]) => ({ semester, courses: groupedCourses }));
}

function CourseRows({ courses, columns }) {
  return courses.map((course, rowIndex) => (
    <tr key={course.id || `${course.code}-${rowIndex}`} className="text-sm text-gray-700">
      {columns.map((column) => (
        <td key={column.key} className={`px-5 py-4 align-middle ${column.key === 'creditHours' ? 'text-center' : ''}`}>
          {Array.isArray(course[column.key])
            ? (course[column.key].length ? course[column.key].join(', ') : column.key === 'prerequisites' ? '' : '—')
            : displayValue(course[column.key])}
        </td>
      ))}
    </tr>
  ));
}

function CourseTable({ tabId, courses = [], semesterSummaries = [] }) {
  const columns = COURSE_COLUMNS[tabId];
  const termGroups = ['completed', 'in-progress'].includes(tabId)
    ? groupCoursesByTerm(courses, semesterSummaries)
    : [];
  const semesterGroups = tabId === 'not-taken' ? groupCoursesByRecommendedSemester(courses) : [];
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
                  className={`px-5 py-3.5 text-xs font-semibold uppercase tracking-[0.08em] text-gray-500 ${column.key === 'creditHours' ? 'text-center' : ''} ${index === 0 ? 'w-[15%]' : ''} ${column.key === 'name' ? 'w-[24%]' : ''}`}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          {courses.length > 0 && tabId === 'completed' ? (
            termGroups.map((group) => {
              const totalCredits = group.courses.reduce((sum, course) => (
                course.result === 'passed'
                  ? sum + (Number(course.creditHours) || 0)
                  : sum
              ), 0);
              const termLabel = group.courses[0].term || 'Term not available';
              return (
                <tbody key={group.key} className="divide-y divide-gray-100">
                  <tr className="bg-indigo-50/70">
                    <th scope="rowgroup" colSpan={columns.length} className="border-y border-indigo-100 px-5 py-3 text-left">
                      <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-indigo-950">
                        <CalendarDays aria-hidden="true" className="h-4 w-4 text-indigo-600" />
                        {termLabel}
                      </span>
                    </th>
                  </tr>
                  <CourseRows courses={group.courses} columns={columns} />
                  <tr className="bg-gray-50/80">
                    <td colSpan={columns.length} className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-10">
                        <div>
                          <span className="mr-2 text-xs font-medium uppercase tracking-wide text-gray-500">Semester GPA</span>
                          <span className="text-sm font-semibold tabular-nums text-gray-900">
                            {group.summary?.gpa == null ? '—' : Number(group.summary.gpa).toFixed(2)}
                          </span>
                        </div>
                        <div>
                          <span className="mr-2 text-xs font-medium uppercase tracking-wide text-gray-500">Total credits</span>
                          <span className="text-sm font-semibold tabular-nums text-gray-900">
                            {group.summary?.totalCredits ?? totalCredits}
                          </span>
                        </div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              );
            })
          ) : courses.length > 0 && tabId === 'in-progress' ? (
            termGroups.map((group) => (
              <tbody key={group.key} className="divide-y divide-gray-100">
                <tr className="bg-indigo-50/70">
                  <th scope="rowgroup" colSpan={columns.length} className="border-y border-indigo-100 px-5 py-3 text-left">
                    <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-indigo-950">
                      <CalendarDays aria-hidden="true" className="h-4 w-4 text-indigo-600" />
                      {group.courses[0].term || 'Term not available'}
                    </span>
                  </th>
                </tr>
                <CourseRows courses={group.courses} columns={columns} />
              </tbody>
            ))
          ) : courses.length > 0 && tabId === 'not-taken' ? (
            semesterGroups.map((group) => (
              <tbody key={group.semester} className="divide-y divide-gray-100">
                <tr className="bg-indigo-50/70">
                  <th scope="rowgroup" colSpan={columns.length} className="border-y border-indigo-100 px-5 py-3 text-left">
                    <span className="inline-flex items-center gap-2.5 text-sm font-semibold text-indigo-950">
                      <CalendarDays aria-hidden="true" className="h-4 w-4 text-indigo-600" />
                      Recommended semester {group.semester}
                    </span>
                  </th>
                </tr>
                <CourseRows courses={group.courses} columns={columns} />
              </tbody>
            ))
          ) : courses.length > 0 ? (
            <tbody className="divide-y divide-gray-100">
              <CourseRows courses={courses} columns={columns} />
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

export default function AcademicHistoryPage({ studentId, embedded = false }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const tabListId = useId();
  const tabRefs = useRef([]);
  const isStudent = user?.role === ROLES.STUDENT;
  const canLoadHistory = isStudent || Boolean(studentId);
  const [activeTab, setActiveTab] = useState('completed');
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(canLoadHistory);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  // Req 55: the transcript (Completed tab) opens on the latest attended academic year.
  const [selectedYear, setSelectedYear] = useState(null);

  const fetchHistory = () => {
    setLoading(true);
    setError('');
    setAttempt((value) => value + 1);
  };

  useEffect(() => {
    if (!canLoadHistory) return undefined;
    const controller = new AbortController();
    const request = studentId
      ? getStudentAcademicHistory(studentId, { signal: controller.signal })
      : getMyAcademicHistory({ signal: controller.signal });
    request.then((data) => {
      if (!controller.signal.aborted) setHistory(data);
    }).catch((requestError) => {
      if (!controller.signal.aborted) {
        setHistory(null);
        setError(errorMessage(requestError, 'Academic history could not be loaded. Please try again.'));
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [canLoadHistory, studentId, attempt]);

  const years = attendedYears(history?.completed);
  const shownYear = selectedYear ?? years[0] ?? ENTIRE_TRANSCRIPT;
  const showingEntire = shownYear === ENTIRE_TRANSCRIPT;
  const coursesByTab = {
    completed: transcriptFor(history?.completed, shownYear),
    'in-progress': history?.inProgress || [],
    failed: history?.failed || [],
    'not-taken': history?.notTaken || [],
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
  const isPageLoading = canLoadHistory && loading;
  const canShowHistory = Boolean(history);

  const handleDownloadPdf = () => {
    try {
      // Req 56: the PDF is the transcript as displayed (the chosen year, or the entire transcript).
      const yearOnly = activeTab === 'completed' && !showingEntire;
      downloadAcademicHistoryPdf({
        history: { ...history, completed: coursesByTab.completed },
        tabId: activeTab,
        scope: yearOnly ? `Academic year ${shownYear}` : undefined,
      });
      setExportError('');
    } catch (exportRequestError) {
      setExportError(errorMessage(exportRequestError, 'The PDF could not be created. Please try again.'));
    }
  };

  return (
    <div className="min-w-0 bg-gray-50 text-gray-900">
      {!embedded && <header className="bg-indigo-900 text-white">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-7 sm:px-8">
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
            onClick={() => navigate('/student')}
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-indigo-900"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Back to dashboard
          </button>
        </div>
      </header>}

      <div className={embedded ? 'space-y-7' : 'mx-auto max-w-[1440px] space-y-7 px-4 py-8 sm:px-8'}>
        {embedded && <h2 className="text-xl font-semibold text-gray-900">Academic history</h2>}
        {isPageLoading ? (
          <div role="status" className="flex min-h-[320px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm font-medium text-gray-500 shadow-sm">
            <Loader2 aria-hidden="true" className="mr-3 h-5 w-5 animate-spin text-indigo-600" />
            Loading academic history…
          </div>
        ) : error && canLoadHistory ? (
          <div role="alert" className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-red-200 bg-white px-8 text-center shadow-sm">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <TriangleAlert aria-hidden="true" className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-gray-900">Academic history unavailable</h2>
            <p className="mt-2 max-w-lg text-sm leading-6 text-gray-600">{error}</p>
            <button type="button" onClick={fetchHistory} className="mt-5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
              Try again
            </button>
          </div>
        ) : !canShowHistory ? (
          <div role="status" className="flex min-h-[280px] items-center justify-center rounded-2xl border border-gray-200 bg-white text-sm text-gray-500 shadow-sm">No academic history is available.</div>
        ) : (
          <>
            <StudentSummary student={history.student} />

            <section aria-labelledby="course-history-title" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-indigo-600">Course record</p>
              <h2 id="course-history-title" className="mt-1 text-xl font-semibold text-gray-900">Courses</h2>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <p className="text-sm text-gray-500">Select a category to view course details</p>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-800 shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
              >
                <Download aria-hidden="true" className="h-4 w-4" />
                Download PDF
              </button>
            </div>
          </div>
          {exportError && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{exportError}</p>}

          <div className="rounded-2xl border border-gray-200 bg-white px-2 pt-2 shadow-sm">
            <div id={tabListId} role="tablist" aria-label="Course categories" className="flex items-stretch gap-1 overflow-x-auto">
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
            className="space-y-4 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            {currentTab.id === 'completed' && years.length > 0 && (
              <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-gray-200 bg-white px-5 py-4 shadow-sm">
                <div className="space-y-1.5">
                  <label htmlFor={`${tabListId}-year`} className="block text-xs font-semibold uppercase tracking-[0.08em] text-gray-500">Academic year</label>
                  <select
                    id={`${tabListId}-year`}
                    value={shownYear}
                    onChange={(event) => setSelectedYear(event.target.value)}
                    className="min-w-[12rem] rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm font-medium text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                  >
                    {showingEntire && <option value={ENTIRE_TRANSCRIPT}>Entire transcript</option>}
                    {years.map((year) => <option key={year} value={year}>{year}</option>)}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedYear(ENTIRE_TRANSCRIPT)}
                  disabled={showingEntire}
                  className="inline-flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <BookOpen aria-hidden="true" className="h-4 w-4" />
                  Show entire transcript
                </button>
                <p className="text-sm text-gray-500">
                  {showingEntire
                    ? `Every academic year (${years.length}).`
                    : `Winter, Spring and Summer of ${shownYear}, with any first and second makeups.`}
                </p>
              </div>
            )}
            <CourseTable
              tabId={currentTab.id}
              courses={coursesByTab[currentTab.id]}
              semesterSummaries={history.semesterSummaries || []}
            />
          </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
