// Reqs 28, 29: one schedule template — its timetable and whether it is complete — with Edit and Publish.
// Req 30: the students in this group, and assigning or reassigning students to it.
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Send, Pencil, Loader2, RotateCw, SearchX, CheckCircle2, AlertCircle, CalendarRange, UsersRound, UserPlus,
} from 'lucide-react';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import ProblemAlert, { ProblemText } from '../../components/ui/ProblemAlert';
import EmptyState from '../../components/ui/EmptyState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import OfferingStatusBadge from '../../components/offerings/OfferingStatusBadge';
import ScheduleGrid from '../../components/ScheduleGrid';
import TemplateIssues from '../../components/templates/TemplateIssues';
import AssignStudentsDialog from '../../components/templates/AssignStudentsDialog';
import { entriesAsChosen, meetingsText, toGridEvents, COMPONENTS } from '../../components/templates/templateForm';
import useTemplateDetails from '../../hooks/useTemplateDetails';
import { scheduleGroupApi } from '../../api/scheduleGroupApi';
import { toProblem } from '../../utils/errorMessage';
import { TEMPLATE_STATUS, cohortLabel } from '../../constants/templates';
import { SLOT_TYPE_LABELS } from '../../constants/courseOfferings';

const LIST = '/coordinator/templates';
const formatDate = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
}) : '—');

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-gray-50 px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{value}</p>
    </div>
  );
}

function SectionCell({ section }) {
  if (!section) return <span className="text-gray-400">—</span>;
  return (
    <div>
      <p className="font-semibold text-gray-900">{section.label}</p>
      <p className="text-gray-500">{meetingsText(section)}</p>
      {section.instructor && <p className="text-xs text-gray-500">{section.instructor}</p>}
    </div>
  );
}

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

  const chosen = useMemo(() => entriesAsChosen(template?.entries), [template]);
  const events = useMemo(() => toGridEvents(chosen), [chosen]);

  const backTo = `${LIST}${from ?? (template ? `?term=${template.term.id}` : '')}`;
  const back = <BackLink to={backTo}>Back to schedule templates</BackLink>;

  // Refreshes the template first, so the success message appears together with the new data.
  const done = async (message) => {
    await reload();
    setProblem(null);
    setSuccess(message);
  };

  if (!template) {
    if (loading) {
      return <p className="flex items-center justify-center gap-2 py-24 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading schedule template...</p>;
    }
    return (
      <div className="space-y-6">
        {back}
        {notFound ? (
          <EmptyState icon={SearchX} title="Schedule template not found" description="It may have been removed." action={<BackLink to={LIST}>Back to schedule templates</BackLink>} />
        ) : (
          <div className="space-y-4">
            <Alert icon={AlertCircle}>{error}</Alert>
            <Button variant="secondary" icon={RotateCw} onClick={retry}>Try again</Button>
          </div>
        )}
      </div>
    );
  }

  const published = template.status === TEMPLATE_STATUS.PUBLISHED;
  const issues = template.validation?.issues || [];
  const totalHours = template.entries.reduce((sum, e) => sum + (e.course.creditHours || 0), 0);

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
    <div className="space-y-6">
      {back}

      <header className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-bold tracking-wide text-indigo-600">{cohortLabel(template)} · Study group {template.groupNumber}</span>
              <OfferingStatusBadge status={template.status} />
              {loading && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-label="Refreshing" />}
            </div>
            <h1 className="mt-1 text-3xl font-bold text-gray-900">{template.label}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500">
              <span className="inline-flex items-center gap-1.5"><CalendarRange className="h-4 w-4" />{template.term.name}</span>
              <span aria-hidden="true">·</span>
              <span>{template.entries.length} courses, {totalHours} credit hours</span>
              {published && template.publishedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Published {formatDate(template.publishedAt)}</span>
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {!published && (
              <Button icon={Send} onClick={() => { setSuccess(null); setConfirmPublish(true); }}>Publish</Button>
            )}
            <Button variant="secondary" icon={Pencil} onClick={() => navigate(`${LIST}/${template.id}/edit`, { state: { from } })}>Edit</Button>
          </div>
        </div>
      </header>

      {success && <Alert variant="success" icon={CheckCircle2}>{success}</Alert>}
      <ProblemAlert problem={problem} />
      <TemplateIssues issues={issues} published={published} okMessage={!published ? 'Complete and clash-free: ready to publish.' : null} />

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-labelledby="template-courses">
        <div className="border-b border-gray-100 p-5">
          <h2 id="template-courses" className="font-semibold text-gray-900">Courses and slots</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] divide-y divide-gray-200 text-sm">
            <thead className="whitespace-nowrap bg-indigo-900 text-left text-xs font-medium uppercase tracking-wider text-white">
              <tr>
                <th scope="col" className="py-3 pl-5 pr-4">Course</th>
                {COMPONENTS.map((t) => <th key={t} scope="col" className="px-4 py-3">{SLOT_TYPE_LABELS[t]}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white">
              {template.entries.map((e) => (
                <tr key={e.course.id} className="align-top">
                  <td className="py-4 pl-5 pr-4">
                    <p className="font-semibold text-gray-900">{e.course.code}</p>
                    <p className="text-gray-500">{e.course.name}</p>
                    <p className="text-xs text-gray-500">{e.course.creditHours} credit hours</p>
                  </td>
                  {COMPONENTS.map((t) => <td key={t} className="px-4 py-4"><SectionCell section={e.sections?.[t]} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm" aria-labelledby="template-week">
        <h2 id="template-week" className="font-semibold text-gray-900">Weekly timetable</h2>
        <p className="mb-4 mt-1 text-sm text-gray-500">What every student in this group gets as their schedule.</p>
        {events.length ? <ScheduleGrid events={events} /> : <p className="py-8 text-center text-sm text-gray-400">No sections chosen yet.</p>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm" aria-labelledby="template-students">
        <div className="flex flex-col gap-4 border-b border-gray-100 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="template-students" className="font-semibold text-gray-900">Students in this group</h2>
            <p className="mt-1 text-sm text-gray-500">
              {published
                ? 'Assign normal students, or move them here from another group. Their schedule is created from this template.'
                : 'Publish this template before assigning students to it.'}
            </p>
          </div>
          <div className="shrink-0">
            <Button icon={UserPlus} disabled={!published || issues.length > 0} onClick={() => { setSuccess(null); setAssigning(true); }}>Assign students</Button>
          </div>
        </div>
        <div className="grid max-w-md grid-cols-2 gap-3 p-5">
          <Stat label="Students" value={students.length} />
          <Stat label="Credit hours each" value={totalHours} />
        </div>
        {students.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] divide-y divide-gray-200 text-sm">
              <thead className="whitespace-nowrap bg-indigo-900 text-left text-xs font-medium uppercase tracking-wider text-white">
                <tr>
                  <th scope="col" className="py-3 pl-5 pr-4">Student</th>
                  <th scope="col" className="px-4 py-3">Email</th>
                  <th scope="col" className="px-4 py-3">Credit hours</th>
                  <th scope="col" className="px-4 py-3">Assigned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {students.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pl-5 pr-4">
                      <p className="font-semibold text-gray-900">{s.fullName}</p>
                      <p className="text-gray-500">{s.studentId}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-700 [overflow-wrap:anywhere]">{s.email}</td>
                    <td className="px-4 py-3 tabular-nums text-gray-700">{s.creditHours}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-gray-700">{formatDate(s.assignedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 pb-5">
            <EmptyState icon={UsersRound} title="No students in this group yet" description={published ? 'Use Assign students to add normal students.' : 'Students can join once the template is published.'} />
          </div>
        )}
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
        Normal {cohortLabel(template)} students can then be assigned to it. Only complete, clash-free templates can be published.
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
