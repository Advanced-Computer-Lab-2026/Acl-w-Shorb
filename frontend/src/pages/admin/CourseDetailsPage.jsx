// Reqs 19 and 21: details of one course, with Edit and Delete. Logic lives in useCourseDetails().
// Laid out like the course offering page: title and code, Edit beside them, then one record sheet.
// Delete sits at the bottom, away from Edit; a deleted course offers Restore instead.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import useBackLink, { useCameFrom } from '../../hooks/useBackLink';
import useCourseDetails from '../../hooks/useCourseDetails';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import TransientStatus from '../../components/ui/TransientStatus';
import {
  Fact, Facts, Quote, RecordRow, RecordSheet, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import {
  COURSE_TYPE_LABELS, DISCIPLINE_LABELS, FACULTY_LABELS, SEASON_LABELS,
} from '../../constants/courses';
import { groupLabel } from '../../constants/courseOfferings';

const formatDate = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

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
      navigate(location.pathname, { replace: true, state: { catalogueSearch: location.state.catalogueSearch, back: location.state.back } });
    }
  }, [location.state, location.pathname, navigate]);

  // A prerequisite opens the same page: Back then returns to the course it was opened from.
  const { backTo, backLabel, backState } = useBackLink(cataloguePath, 'Back to catalogue');
  const cameFrom = useCameFrom(`Back to ${course?.code || 'the course'}`);
  const [dismissed, setDismissed] = useState(''); // the success message last faded out

  if (loading) return <><ReviewHeader backTo={backTo} backLabel={backLabel} backState={backState} /><ReviewLoading label="Loading the course…" /></>;
  if (notFound) return <ReviewUnavailable backTo={cataloguePath} title="Course not found" message="The link may be wrong, or the course no longer exists." />;
  if (error) return <ReviewUnavailable backTo={cataloguePath} title="Couldn't load the course" message={error} />;

  const { lecture, tutorial, lab } = course.contactHours;
  const weekly = [['Lecture', lecture], ['Tutorial', tutorial], ['Lab', lab]].filter(([, h]) => h).map(([t, h]) => `${t} ${h}h`).join(' · ');
  const latest = details.restoredMessage || notice;
  const message = latest !== dismissed ? latest : '';
  const action = course.isArchived
    ? <button type="button" onClick={details.restore} disabled={details.restoring} className={primaryButtonClass}>{details.restoring ? 'Restoring…' : 'Restore course'}</button>
    : <button type="button" onClick={() => navigate(`/admin/courses/${course.id}/edit`, { state: { catalogueSearch } })} className={primaryButtonClass}>Edit course</button>;
  const changed = [
    `Added${course.createdBy ? ` by ${course.createdBy.fullName}` : ''} ${formatDate(course.createdAt)}`,
    course.updatedBy && `updated by ${course.updatedBy.fullName} ${formatDate(course.updatedAt)}`,
  ].filter(Boolean).join(' · ');

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={backTo}
        backLabel={backLabel}
        backState={backState}
        title={`${course.code} ${course.name}`}
        meta={[COURSE_TYPE_LABELS[course.courseType], FACULTY_LABELS[course.faculty] || course.faculty]}
        status={course.isArchived ? { value: 'rejected', label: 'Deleted' } : undefined}
        actions={action}
      />

      {(message || details.restoreError || course.isArchived) && (
        <div className="space-y-2">
          {message && <TransientStatus message={message} onDismiss={() => setDismissed(latest)} />}
          {details.restoreError && <p role="alert" className="text-maroon">{details.restoreError}</p>}
          {course.isArchived && (
            <p className="text-muted">
              Deleted{course.archivedAt && ` ${formatDate(course.archivedAt)}`}{course.archivedBy && ` by ${course.archivedBy.fullName}`}.
              It is hidden from the catalogue and kept for past records; restore it to use it again.
            </p>
          )}
        </div>
      )}

      <RecordSheet>
        <RecordRow label="Course">
          <Facts>
            <Fact label="Credit hours"><span className="tabular-nums">{course.creditHours}</span></Fact>
            <Fact label="Weekly hours">{weekly || 'None'}</Fact>
            <Fact label="Discipline">{DISCIPLINE_LABELS[course.discipline] || course.discipline}</Fact>
            <Fact label="Bachelor project">{course.isBachelorProject ? 'Yes' : 'No'}</Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Curriculum">
          <Facts>
            <Fact label="Taught in">{course.placements.length ? course.placements.map(groupLabel).join(', ') : <span className="text-muted">Not set</span>}</Fact>
            <Fact label="Offered in">{course.offeringSeasons.map((s) => SEASON_LABELS[s]).join(', ')}</Fact>
            <Fact label="Prerequisites">
              {course.prerequisites.length ? (
                <span className="flex flex-wrap gap-x-4 gap-y-1">
                  {course.prerequisites.map((p) => (
                    <Link key={p._id} to={`/admin/courses/${p._id}`} state={{ catalogueSearch, ...cameFrom }} title={p.name} className="font-semibold text-indigo-600 underline decoration-1 underline-offset-4 hover:decoration-2">
                      {p.code}
                    </Link>
                  ))}
                </span>
              ) : <span className="text-muted">None</span>}
            </Fact>
          </Facts>
        </RecordRow>
        <RecordRow label="Description">
          {course.description ? <Quote>{course.description}</Quote> : <p className="text-muted">No description</p>}
        </RecordRow>
      </RecordSheet>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-rule pt-4">
        {!course.isArchived
          ? <button type="button" onClick={details.openDelete} className={textLinkClass.replace('text-indigo-600', 'text-maroon')}>Delete course</button>
          : <span />}
        <p className="text-sm text-muted">{changed}</p>
      </div>

      <ConfirmDialog
        compact
        open={details.confirmOpen}
        title={`Delete ${course.code}?`}
        confirmLabel="Delete course"
        loading={details.deleting}
        error={details.deleteError}
        onConfirm={details.confirmDelete}
        onCancel={details.closeDelete}
      >
        It will be hidden from the catalogue and can no longer be edited. Past records that use it are kept, and you can restore it.
      </ConfirmDialog>
    </div>
  );
}

// key={id} gives every course a fresh page, so moving between prerequisites resets messages and the dialog.
export default function CourseDetailsPage() {
  const { id } = useParams();
  return <CourseDetails key={id} id={id} />;
}
