// Reqs 28, 29: one schedule template (a study group) — a timetable per tutorial and whether it is
// complete — with Edit and Publish. Req 30: the students in each tutorial, and assigning or
// reassigning students to one of its tutorials.
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Send, UserPlus } from 'lucide-react';
import Button from '../../components/ui/OxfordButton';
import { ProblemText } from '../../components/ui/ProblemAlert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { ReviewHeader, ReviewLoading, ReviewUnavailable } from '../../components/requests/RequestReview';
import TemplateIssues from '../../components/templates/TemplateIssues';
import TutorialTimetables from '../../components/templates/TutorialTimetables';
import AssignStudentsDialog from '../../components/templates/AssignStudentsDialog';
import { tutorialName, tutorialRange } from '../../components/templates/templateForm';
import useTemplateDetails from '../../hooks/useTemplateDetails';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import { toProblem } from '../../utils/errorMessage';
import { TEMPLATE_STATUS, cohortLabel } from '../../constants/templates';

const LIST = '/coordinator/templates';
const formatDate = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
}) : '—');

export default function TemplateDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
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
  // Every tutorial has the same courses, so the first one gives the course list.
  const courses = template.tutorials[0]?.courses || [];
  const totalHours = courses.reduce((sum, c) => sum + (c.course.creditHours || 0), 0);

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

  const th = 'px-3 py-3 text-left text-sm font-semibold text-indigo-600 first:pl-1 last:pr-1';
  const td = 'px-3 py-4 align-top first:pl-1 last:pr-1';

  return (
    <div className="min-w-0 space-y-8">
      <div className="space-y-4">
        <ReviewHeader
          backTo={backTo}
          backLabel="Back to schedule templates"
          title={template.label}
          meta={[
            template.term.name,
            `${cohortLabel(template)} · Study group ${template.groupNumber} · ${tutorialRange(template.tutorialNumbers)}`,
            `${courses.length} ${courses.length === 1 ? 'course' : 'courses'} · ${totalHours} hours`,
            published && template.publishedAt ? `Published ${formatDate(template.publishedAt)}` : null,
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
        <TemplateIssues issues={issues} published={published} okMessage={published ? null : 'Complete and clash-free: ready to publish.'} />
        {success && <p role="status" className="font-semibold text-emerald-800">{success}</p>}
        {problem && <p role="alert" className="font-semibold text-maroon">{problem.message}</p>}
      </div>

      <TutorialTimetables tutorials={template.tutorials} issues={issues} />

      <section aria-labelledby="template-students" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="template-students" className="font-serif text-2xl font-semibold text-ink">Students</h2>
            <p className="mt-1 text-muted">{students.length} {students.length === 1 ? 'student' : 'students'}{published ? '' : ' · publish the template before assigning students'}</p>
          </div>
          <Button icon={UserPlus} disabled={!published || issues.length > 0} onClick={() => { setSuccess(null); setAssigning(true); }}>Assign students</Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] border-t-2 border-indigo-600 text-[15px]">
            <caption className="sr-only">Students in this group and their tutorial</caption>
            <thead>
              <tr className="border-b border-[#75818a]">
                <th scope="col" className={th}>Student</th>
                <th scope="col" className={th}>Tutorial</th>
                <th scope="col" className={`${th} text-right`}>Credit hours</th>
                <th scope="col" className={th}>Assigned</th>
              </tr>
            </thead>
            <tbody>
              {!students.length ? (
                <tr className="border-b border-rule"><td colSpan={4} className={`${td} text-muted`}>{published ? 'No students yet. Use Assign students to add normal students.' : 'Students can join once the template is published.'}</td></tr>
              ) : students.map((s) => (
                <tr key={s.id} className="border-b border-rule">
                  <td className={td}>
                    <Link to={`/students/${s.id}`} className="font-semibold text-ink hover:underline hover:underline-offset-4">{s.fullName}</Link>
                    <span className="mt-0.5 block text-sm tabular-nums text-muted">{s.studentId}</span>
                  </td>
                  <td className={`${td} whitespace-nowrap text-ink`}>{tutorialName(s.tutorialNumber)}</td>
                  <td className={`${td} text-right tabular-nums text-ink`}>{s.creditHours}</td>
                  <td className={`${td} whitespace-nowrap tabular-nums text-ink`}>{formatDate(s.assignedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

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
