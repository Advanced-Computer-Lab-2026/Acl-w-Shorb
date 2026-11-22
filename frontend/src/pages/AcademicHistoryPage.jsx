import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { getMyAcademicHistory, getStudentAcademicHistory } from '../api/academicHistoryApi';
import errorMessage from '../utils/errorMessage';
import useAuth from '../context/useAuth';
import { ROLES } from '../constants/roles';
import { downloadAcademicHistoryPdf } from '../utils/academicHistoryPdf';
import { ENTIRE_TRANSCRIPT, attendedYears, transcriptFor } from '../utils/transcriptYears';
import './AcademicHistoryPage.css';

const TABS = [
  { id: 'completed', label: 'Completed' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'failed', label: 'Failed / to repeat' },
  { id: 'not-taken', label: 'Not yet taken' },
];

const EMPTY_MESSAGES = {
  completed: 'No course attempts yet.',
  'in-progress': 'No courses in progress.',
  failed: 'No courses to repeat.',
  'not-taken': 'No required courses remain unattempted.',
};

const COURSE_COLUMNS = {
  completed: [
    { key: 'code', label: 'Code' },
    { key: 'name', label: 'Name' },
    { key: 'grade', label: 'Grade' },
    { key: 'creditHours', label: 'Credits' },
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

function displayValue(value) {
  if (value === undefined || value === null || value === '') return '—';
  return value;
}

function StudentSummary({ student = {} }) {
  return (
    <dl className="academic-facts" aria-label="Academic summary">
      <div>
        <dt>GPA</dt>
        <dd>{displayValue(student.gpa)}</dd>
      </div>
      <div>
        <dt>Completed hours</dt>
        <dd>{displayValue(student.completedHours)}</dd>
      </div>
    </dl>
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
    <tr key={course.id || `${course.code}-${rowIndex}`}>
      {columns.map(({ key }) => {
        const value = course[key];
        if (key === 'code') return <th key={key} scope="row">{displayValue(value)}</th>;
        return (
          <td key={key} className={key === 'creditHours' ? 'academic-number' : undefined}>
            {Array.isArray(value)
              ? (value.length ? value.join(', ') : key === 'prerequisites' ? '' : '—')
              : displayValue(value)}
          </td>
        );
      })}
    </tr>
  ));
}

function TermTotals({ courses, summary, columnCount }) {
  const earnedCredits = courses.reduce((sum, course) => (
    course.result === 'passed' ? sum + (Number(course.creditHours) || 0) : sum
  ), 0);

  return (
    <tr className="academic-term-totals">
      <td colSpan={columnCount}>
        <dl>
          <div>
            <dt>Semester GPA</dt>
            <dd>{summary?.gpa == null ? '—' : Number(summary.gpa).toFixed(2)}</dd>
          </div>
          <div>
            <dt>Total credits</dt>
            <dd>{summary?.totalCredits ?? earnedCredits}</dd>
          </div>
        </dl>
      </td>
    </tr>
  );
}

function CourseTable({ tab, courses, semesterSummaries }) {
  const columns = COURSE_COLUMNS[tab.id];
  const isWide = columns.length > 4;
  let groups = [{ key: tab.id, courses }];

  if (tab.id === 'completed' || tab.id === 'in-progress') {
    groups = groupCoursesByTerm(courses, semesterSummaries).map((group) => ({
      ...group,
      label: group.courses[0].term || 'Term not available',
    }));
  } else if (tab.id === 'not-taken') {
    groups = groupCoursesByRecommendedSemester(courses).map((group) => ({
      ...group,
      key: group.semester,
      label: `Recommended semester ${group.semester}`,
    }));
  }

  return (
    <div className="academic-table-layout">
      {isWide && <p className="academic-scroll-hint">Scroll across to see all columns.</p>}
      <div
        className="academic-table-scroll"
        role="region"
        aria-label={`${tab.label} course table`}
        tabIndex={0}
      >
        <table className={isWide ? 'academic-table academic-table-wide' : 'academic-table'}>
          <caption className="sr-only">{tab.label} courses</caption>
          <thead>
            <tr>
              {columns.map(({ key, label }) => (
                <th key={key} scope="col" className={key === 'creditHours' ? 'academic-number' : undefined}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group.key}>
              {group.label && (
                <tr className="academic-term-heading">
                  <th scope="rowgroup" colSpan={columns.length}>{group.label}</th>
                </tr>
              )}
              <CourseRows courses={group.courses} columns={columns} />
              {tab.id === 'completed' && (
                <TermTotals courses={group.courses} summary={group.summary} columnCount={columns.length} />
              )}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

export default function AcademicHistoryPage({ studentId, embedded = false }) {
  const { user } = useAuth();
  const titleRef = useRef(null);
  const tabListId = useId();
  const tabListRef = useRef(null);
  const tabRefs = useRef([]);
  const indicatorRef = useRef(null);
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
    titleRef.current?.focus({ preventScroll: true });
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
        setError(errorMessage(requestError, 'The academic record service did not respond.'));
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

  const isPageLoading = canLoadHistory && loading;
  const canShowHistory = Boolean(history);

  useLayoutEffect(() => {
    const list = tabListRef.current;
    const indicator = indicatorRef.current;
    const tabs = tabRefs.current.filter(Boolean);
    const tab = tabs.find((element) => element.getAttribute('aria-selected') === 'true');
    if (!list || !indicator || !tab) return undefined;

    const positionIndicator = () => {
      const previousRow = indicator.style.top;
      const row = `${tab.offsetTop + tab.offsetHeight - 2}px`;
      const transform = `translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth})`;
      if (previousRow === row && indicator.style.transform === transform) return;
      indicator.dataset.slide = String(previousRow === row);
      indicator.style.top = row;
      indicator.style.transform = transform;
      indicator.dataset.ready = 'true';
    };

    positionIndicator();
    const observer = new ResizeObserver(positionIndicator);
    observer.observe(list);
    tabs.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [activeTab, canShowHistory, isPageLoading]);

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

  const Title = embedded ? 'h2' : 'h1';
  const CoursesHeading = embedded ? 'h3' : 'h2';

  return (
    <div className={embedded ? 'academic-record' : 'academic-record academic-record--standalone'}>
      <Title className={embedded ? 'academic-title' : 'academic-title academic-title-page'} ref={titleRef} tabIndex={-1}>
        Academic history
      </Title>

      {isPageLoading ? (
        <p className="academic-page-message" role="status">Loading academic history…</p>
      ) : error && canLoadHistory ? (
        <div className="academic-page-message">
          <div role="alert">
            <p className="academic-error">Couldn’t load academic history.</p>
            <p>{error}</p>
          </div>
          <button className="academic-link" type="button" onClick={fetchHistory}>Try again</button>
        </div>
      ) : !canShowHistory ? (
        <p className="academic-page-message" role="status">No academic history is available.</p>
      ) : (
        <>
          <StudentSummary student={history.student} />

          <section className="academic-courses" aria-labelledby={`${tabListId}-courses`}>
            <CoursesHeading id={`${tabListId}-courses`} className={embedded ? 'academic-section-title' : 'sr-only'}>
              Courses
            </CoursesHeading>
            <div ref={tabListRef} role="tablist" aria-label="Course categories" className="academic-tabs">
              {TABS.map(({ id, label }, index) => {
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
                  >
                    {label}
                  </button>
                );
              })}
              <span ref={indicatorRef} className="academic-tab-indicator" aria-hidden="true" />
            </div>

            <div className="academic-tools">
              {years.length > 0 && (
                <div className="academic-year" data-inactive={activeTab !== 'completed'}>
                  <label htmlFor={`${tabListId}-year`}>Academic year</label>
                  <select
                    id={`${tabListId}-year`}
                    value={shownYear}
                    disabled={activeTab !== 'completed'}
                    onChange={(event) => setSelectedYear(event.target.value)}
                  >
                    {years.map((year) => <option key={year} value={year}>{year}</option>)}
                    <option value={ENTIRE_TRANSCRIPT}>Entire transcript</option>
                  </select>
                </div>
              )}
              <button className="academic-link academic-export" type="button" onClick={handleDownloadPdf}>
                Download PDF
              </button>
            </div>
            {exportError && <p role="alert" className="academic-error">{exportError}</p>}

            {TABS.map((tab) => {
              const selected = activeTab === tab.id;
              const courses = coursesByTab[tab.id];

              return (
                <div
                  key={tab.id}
                  id={`${tabListId}-${tab.id}-panel`}
                  role="tabpanel"
                  aria-labelledby={`${tabListId}-${tab.id}-tab`}
                  hidden={!selected}
                >
                  {selected && (
                    <div className="academic-results" key={tab.id === 'completed' ? shownYear : tab.id}>
                      {courses.length > 0 ? (
                        <CourseTable tab={tab} courses={courses} semesterSummaries={history.semesterSummaries || []} />
                      ) : (
                        <p className="academic-course-message" role="status">{EMPTY_MESSAGES[tab.id]}</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
