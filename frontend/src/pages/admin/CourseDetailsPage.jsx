// Reqs 19 and 21: details of one course, with Edit and Delete. Logic lives in useCourseDetails().
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { BookX, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import useCourseDetails from '../../hooks/useCourseDetails';
import Alert from '../../components/ui/Alert';
import BackLink from '../../components/ui/BackLink';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import {
  COURSE_TYPE_COLORS, COURSE_TYPE_LABELS, DISCIPLINE_LABELS, FACULTY_LABELS, MAJOR_LABELS, SEASON_LABELS,
} from '../../constants/courses';

const formatDate = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function HoursTile({ label, value, highlight = false }) {
  return (
    <div className={`rounded-xl p-4 text-center ${highlight ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-700'}`}>
      <p className="text-2xl font-bold">{value}</p>
      <p className={`text-xs font-medium mt-1 ${highlight ? 'text-indigo-100' : 'text-indigo-600'}`}>{label}</p>
    </div>
  );
}

function Detail({ label, children }) {
  return (
    <div className="py-3 sm:grid sm:grid-cols-4 sm:gap-4">
      <dt className="text-sm font-semibold text-gray-700">{label}</dt>
      <dd className="mt-1 text-sm text-gray-700 sm:col-span-3 sm:mt-0">{children}</dd>
    </div>
  );
}

function CourseDetails({ id }) {
  const navigate = useNavigate();
  const location = useLocation();
  const catalogueSearch = location.state?.catalogueSearch || '';
  const cataloguePath = `/admin/courses${catalogueSearch}`;
  // The catalogue gets the deleted course's id so its message can offer "Undo".
  const details = useCourseDetails(id, {
    onDeleted: (message) => navigate(cataloguePath, { state: { notice: message, deletedCourseId: id } }),
  });
  const { course, loading, error, notFound } = details;

  // Message from the edit page ("CSEN 301 was updated"), shown once. catalogueSearch is kept
  // in the history state so "Back to catalogue" still returns to the filtered list.
  const [notice] = useState(location.state?.notice || '');
  useEffect(() => {
    if (location.state?.notice) {
      navigate(location.pathname, { replace: true, state: { catalogueSearch: location.state.catalogueSearch } });
    }
  }, [location.state, location.pathname, navigate]);

  const backLink = <BackLink to={cataloguePath}>Back to catalogue</BackLink>;

  if (loading) {
    return (
      <div className="space-y-6">
        {backLink}
        <div className="h-96 rounded-2xl bg-white border border-gray-200 animate-pulse" role="status" aria-label="Loading course" />
      </div>
    );
  }
  if (notFound) {
    return (
      <div className="space-y-6">
        {backLink}
        <EmptyState
          icon={BookX}
          title="Course not found"
          description="The link may be wrong, or the course no longer exists."
          action={<Button variant="secondary" onClick={() => navigate(cataloguePath)}>Back to catalogue</Button>}
        />
      </div>
    );
  }
  if (error) {
    return (
      <div className="space-y-6">
        {backLink}
        <Alert>{error}</Alert>
      </div>
    );
  }

  const { lecture, tutorial, lab } = course.contactHours;

  return (
    <div className="space-y-6">
      {backLink}
      <Alert variant="success">{details.restoredMessage || notice}</Alert>
      <Alert>{details.restoreError}</Alert>
      {course.isArchived && (
        <Alert variant="warning">
          This course was deleted
          {course.archivedAt && ` on ${formatDate(course.archivedAt)}`}
          {course.archivedBy && ` by ${course.archivedBy.fullName}`}. It is kept for past records and is hidden from the
          catalogue. Restore it to use and edit it again.
        </Alert>
      )}

      <div className="bg-white border border-gray-200 rounded-2xl p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold text-gray-900">{course.code}</h1>
              <Badge color={COURSE_TYPE_COLORS[course.courseType]}>{COURSE_TYPE_LABELS[course.courseType]}</Badge>
              {course.isArchived && <Badge>Deleted</Badge>}
            </div>
            <p className="text-gray-500 mt-2">{course.name}</p>
          </div>
          {course.isArchived ? (
            <Button icon={RotateCcw} onClick={details.restore} loading={details.restoring} loadingText="Restoring...">
              Restore course
            </Button>
          ) : (
            <div className="flex gap-3">
              <Button variant="secondary" icon={Pencil} onClick={() => navigate(`/admin/courses/${course.id}/edit`, { state: { catalogueSearch } })}>
                Edit
              </Button>
              <Button variant="danger" icon={Trash2} onClick={details.openDelete}>Delete</Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <HoursTile label="Lecture hours" value={lecture} />
          <HoursTile label="Tutorial hours" value={tutorial} />
          <HoursTile label="Lab hours" value={lab} />
          <HoursTile label="Credit hours" value={course.creditHours} highlight />
        </div>

        <dl className="divide-y divide-gray-100 border-t border-gray-100">
          <Detail label="Taught in">
            {course.placements.map((p) => `${MAJOR_LABELS[p.major]} · Semester ${p.semester}`).join(', ')}
          </Detail>
          <Detail label="Offered in">{course.offeringSeasons.map((s) => SEASON_LABELS[s]).join(', ')}</Detail>
          <Detail label="Discipline">{DISCIPLINE_LABELS[course.discipline] || course.discipline}</Detail>
          <Detail label="Faculty">{FACULTY_LABELS[course.faculty] || course.faculty}</Detail>
          <Detail label="Bachelor project">{course.isBachelorProject ? 'Yes' : 'No'}</Detail>
          <Detail label="Prerequisites">
            {course.prerequisites.length ? (
              <div className="flex flex-wrap gap-2">
                {course.prerequisites.map((p) => (
                  <Link
                    key={p._id}
                    to={`/admin/courses/${p._id}`}
                    state={{ catalogueSearch }}
                    title={p.name}
                    className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200 hover:bg-indigo-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    {p.code}
                  </Link>
                ))}
              </div>
            ) : <span className="text-gray-500">None</span>}
          </Detail>
          <Detail label="Description">{course.description || <span className="text-gray-500">No description</span>}</Detail>
        </dl>

        <p className="border-t border-gray-100 pt-4 text-xs text-gray-500">
          Added{course.createdBy && ` by ${course.createdBy.fullName}`} on {formatDate(course.createdAt)}
          {course.updatedBy && ` · Last updated by ${course.updatedBy.fullName} on ${formatDate(course.updatedAt)}`}
        </p>
      </div>

      <ConfirmDialog
        open={details.confirmOpen}
        title={`Delete ${course.code}?`}
        confirmLabel="Delete course"
        loading={details.deleting}
        error={details.deleteError}
        onConfirm={details.confirmDelete}
        onCancel={details.closeDelete}
      >
        It will be hidden from the catalogue and can no longer be edited. Past records that use it are kept.
      </ConfirmDialog>
    </div>
  );
}

// key={id} gives every course a fresh page, so moving between prerequisites resets messages and the dialog.
export default function CourseDetailsPage() {
  const { id } = useParams();
  return <CourseDetails key={id} id={id} />;
}
