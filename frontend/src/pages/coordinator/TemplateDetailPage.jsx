// Reqs 28, 29: one schedule template (a study group) — its courses, a timetable per tutorial and whether it is
// complete — with Edit and Publish. Req 30: the students in each tutorial, and assigning or
// reassigning students to one of its tutorials.
// Laid out like an offering's page: header with status and actions, then one record sheet of labelled rows.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useCameFrom } from '../../hooks/useBackLink';
import { Pencil, Send, UserPlus } from 'lucide-react';
import Button from '../../components/ui/OxfordButton';
import { ProblemText } from '../../components/ui/ProblemAlert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import TransientStatus from '../../components/ui/TransientStatus';
import {
  Fact, Facts, RecordRow, RecordSheet, ReviewHeader, ReviewLoading, ReviewUnavailable,
} from '../../components/requests/RequestReview';
import TemplateIssues from '../../components/templates/TemplateIssues';
import TemplateCoursesTable, { LectureLines } from '../../components/templates/TemplateCoursesTable';
import TutorialTimetables from '../../components/templates/TutorialTimetables';
import AssignStudentsDialog from '../../components/templates/AssignStudentsDialog';
import { tutorialName, tutorialRange } from '../../components/templates/templateForm';
import useTemplateDetails from '../../hooks/useTemplateDetails';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import { toProblem } from '../../utils/errorMessage';
import { TEMPLATE_STATUS, cohortLabel } from '../../constants/templates';
import '../../components/ui/RecordTable.css';

const LIST = '/coordinator/templates';
const formatDate = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
}) : '—');

export default function TemplateDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const cameFrom = useCameFrom('Back to the template');
  const {
    template, students, loading, error, notFound, reload, retry,
  } = useTemplateDetails(id);

  const [from] = useState(() => location.state?.from ?? null);
  const [success, setSuccess] = useState(() => location.state?.flash || null);
  const [problem, setProblem] = useState(() => location.state?.problem || null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [publishState, setPublishState] = useState({ loading: false, error: null });
  const [assigning, setAssigning] = useState(false);

  // Show the flash message once; keep where we came from for the back link.
  useEffect(() => {
    if (location.state?.flash || location.state?.problem) navigate(location.pathname, { replace: true, state: { from: location.state.from } });
  }, [location, navigate]);

  const backTo = `${LIST}${from ?? (template ? `?term=${template.term.id}` : '')}`;

  // Refreshes the template first, so the success message appears together with the new data.
  const done = async (message) => {
    await reload();
    setProblem(null);
    setSuccess(message);
  };

  if (!template) {
    if (loading) return <><ReviewHeader backTo={backTo} backLabel="Back to schedule templates" /><ReviewLoading label="Loading the template…" /></>;
    return notFound
      ? <ReviewUnavailable backTo={LIST} title="Template not found" message="It may have been removed. Go back to the list and open another one." />
      : <ReviewUnavailable backTo={backTo} title="Couldn't load the template" message={error} onRetry={retry} />;
  }

  const published = template.status === TEMPLATE_STATUS.PUBLISHED;
  const issues = template.validation?.issues || [];
  // Every tutorial has the same courses and lectures, so the first one gives the course list.
  const courses = template.tutorials[0]?.courses || [];
  const totalHours = courses.reduce((sum, c) => sum + (c.course.creditHours || 0), 0);
  const canAssign = published && !issues.length;

  const publish = async () => {
    setPublishState({ loading: true, error: null });
    try {
      await scheduleGroupApi.publish(template.id);
      await done(`${template.label} was published. You can now assign students to it.`);
      setConfirmPublish(false);
      setPublishState({ loading: false, error: null });
    } catch (err) {
      setPublishState({ loading: false, error: toProblem(err, 'Could not publish the template.') });
      reload();
    }
  };

  return (
    <div className="min-w-0 space-y-6">
      <ReviewHeader
        backTo={backTo}
        backLabel="Back to schedule templates"
        title={template.label}
        meta={[
          template.term.name,
          published && template.publishedAt ? `Published ${formatDate(template.publishedAt)}` : `Last updated ${formatDate(template.updatedAt)}`,
        ]}
        status={{ value: template.status, label: published ? 'Published' : 'Draft' }}
        actions={(
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" icon={Pencil} onClick={() => navigate(`${LIST}/${template.id}/edit`, { state: { from } })}>Edit</Button>
            {/* Same rule as the builder: a template with open issues cannot be published. */}
            {!published && <Button icon={Send} disabled={issues.length > 0} onClick={() => { setSuccess(null); setConfirmPublish(true); }}>Publish</Button>}
          </div>
        )}
      />

      {(issues.length > 0 || !published) && (
        <TemplateIssues issues={issues} published={published} okMessage="Complete and clash-free: ready to publish." />
      )}
      {success && <TransientStatus message={success} onDismiss={setSuccess} />}
      {problem && <p role="alert" className="text-maroon">{problem.message}</p>}

      <RecordSheet>
        <RecordRow label="Template">
          <Facts>
            <Fact label="Taken by">{cohortLabel(template)} · Study group {template.groupNumber}</Fact>
            <Fact label="Tutorials">{tutorialRange(template.tutorialNumbers)}</Fact>
            <Fact label="Courses"><span className="tabular-nums">{courses.length} {courses.length === 1 ? 'course' : 'courses'} · {totalHours} credit hours</span></Fact>
          </Facts>
        </RecordRow>

        <RecordRow label="Courses" alignTop>
          {courses.length ? (
            <TemplateCoursesTable
              caption="The group's courses and the lecture it attends"
              rows={courses.map(({ course, sections }) => ({
                course,
                lecture: sections?.lecture ? <LectureLines section={sections.lecture} /> : <span className="text-muted">No lecture</span>,
                lecturer: sections?.lecture?.instructor,
              }))}
            />
          ) : <p className="text-muted">No courses yet.</p>}
        </RecordRow>

        <RecordRow label="Timetables" alignTop>
          <TutorialTimetables tutorials={template.tutorials} issues={issues} />
        </RecordRow>

        <RecordRow label="Students" alignTop>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <p className="text-muted">
              <span className="font-semibold tabular-nums text-ink">{students.length}</span> {students.length === 1 ? 'student' : 'students'}
              {!published && ' · publish the template before assigning students'}
            </p>
            <Button icon={UserPlus} disabled={!canAssign} onClick={() => { setSuccess(null); setAssigning(true); }}>Assign students</Button>
          </div>
          {students.length > 0 && (
            <div className="record-table-surface relative overflow-x-auto" role="region" aria-label="Students in this group" tabIndex={0}>
              <table className="record-table min-w-[36rem] table-fixed [&_th]:text-start">
                <caption className="sr-only">Students in this group and their tutorial</caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-[36%]">Student</th>
                    <th scope="col" className="w-[20%]">Tutorial</th>
                    <th scope="col" className="w-[18%] !text-center">Credit hours</th>
                    <th scope="col" className="w-[26%]">Assigned</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => (
                    <tr key={s.id}>
                      <th scope="row" className="!font-normal">
                        <Link to={`/students/${s.id}`} state={cameFrom} className="block break-words font-semibold text-ink underline-offset-4 hover:underline">{s.fullName}</Link>
                        <span className="block text-sm tabular-nums text-muted">{s.studentId}</span>
                      </th>
                      <td className="whitespace-nowrap">{tutorialName(s.tutorialNumber)}</td>
                      <td className="text-center tabular-nums">{s.creditHours}</td>
                      <td className="whitespace-nowrap tabular-nums">{formatDate(s.assignedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </RecordRow>
      </RecordSheet>

      <ConfirmDialog
        open={confirmPublish}
        title={`Publish ${template.label}?`}
        confirmLabel="Publish"
        confirmVariant="primary"
        icon={Send}
        loading={publishState.loading}
        error={publishState.error && <ProblemText problem={publishState.error} />}
        onConfirm={publish}
        onCancel={() => { setConfirmPublish(false); setPublishState({ loading: false, error: null }); }}
      >
        Normal {cohortLabel(template)} students can then be assigned to its tutorials. Only templates whose every tutorial is complete and clash-free can be published.
      </ConfirmDialog>

      {assigning && (
        <AssignStudentsDialog
          template={template}
          onClose={() => setAssigning(false)}
          onAssigned={async (message) => { await done(message); setAssigning(false); }}
        />
      )}
    </div>
  );
}
