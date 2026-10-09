// Req 23: one course offering with all of its details and lecture / tutorial / lab slots.
// Req 22: add slots. Req 25: update the offering or a slot. Req 26: delete either. Req 27: publish / unpublish.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Send, EyeOff, Pencil, Trash2, Loader2, RotateCw, SearchX, CheckCircle2, Lock, UserRound, Mail, CalendarRange, AlertCircle,
} from 'lucide-react';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Alert from '../../components/ui/Alert';
import ProblemAlert, { ProblemText } from '../../components/ui/ProblemAlert';
import EmptyState from '../../components/ui/EmptyState';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import OfferingStatusBadge from '../../components/offerings/OfferingStatusBadge';
import ReadinessPanel from '../../components/offerings/ReadinessPanel';
import SlotGroupCard from '../../components/offerings/SlotGroupCard';
import SlotFormDialog from '../../components/offerings/SlotFormDialog';
import EditOfferingDialog from '../../components/offerings/EditOfferingDialog';
import useOfferingDetails from '../../hooks/useOfferingDetails';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import {
  SLOT_TYPES, SLOT_TYPE_LABELS, OFFERING_STATUS, INSTRUCTOR_KIND_LABELS, courseSlotTypes, groupLabel, slotName,
} from '../../constants/courseOfferings';

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-gray-50 px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{value}</p>
    </div>
  );
}

export default function CourseOfferingDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    offering, loading, error, notFound, reload, retry,
  } = useOfferingDetails(id);

  const [from] = useState(() => location.state?.from ?? null);
  const [success, setSuccess] = useState(() => location.state?.flash || null);
  const [problem, setProblem] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [slotForm, setSlotForm] = useState(null); // { type, slot? }
  const [editing, setEditing] = useState(false);
  const [deleteSlot, setDeleteSlot] = useState(null);
  const [deletingOffering, setDeletingOffering] = useState(false);
  const [deleteState, setDeleteState] = useState({ loading: false, error: null });

  // Show the flash message once; keep where we came from for the back link.
  useEffect(() => {
    if (location.state?.flash) navigate(location.pathname, { replace: true, state: { from: location.state.from } });
  }, [location, navigate]);

  const backTo = `/admin/offerings${from ?? (offering ? `?term=${offering.term._id}` : '')}`;
  const back = <BackLink to={backTo}>Back to course offerings</BackLink>;

  // Refreshes the offering first, so the success message appears together with the new data.
  const done = async (message) => {
    await reload();
    setProblem(null);
    setSuccess(message);
  };

  if (!offering) {
    if (loading) {
      return <p className="flex items-center justify-center gap-2 py-24 text-gray-500"><Loader2 className="h-5 w-5 animate-spin" /> Loading course offering...</p>;
    }
    return (
      <div className="space-y-6">
        {back}
        {notFound ? (
          <EmptyState icon={SearchX} title="Course offering not found" description="It may have been deleted." action={<BackLink to="/admin/offerings">Back to course offerings</BackLink>} />
        ) : (
          <div className="space-y-4">
            <Alert icon={AlertCircle}>{error}</Alert>
            <Button variant="secondary" icon={RotateCw} onClick={retry}>Try again</Button>
          </div>
        )}
      </div>
    );
  }

  const { course, sections } = offering;
  const readOnly = offering.termEnded;
  const published = offering.status === OFFERING_STATUS.PUBLISHED;
  const types = SLOT_TYPES.filter((t) => courseSlotTypes(course).includes(t) || sections.some((s) => s.type === t));
  const totals = sections.reduce((acc, s) => ({
    capacity: acc.capacity + s.capacity, assigned: acc.assigned + s.assignedCount, remaining: acc.remaining + s.remainingCapacity,
  }), { capacity: 0, assigned: 0, remaining: 0 });
  const firstType = offering.missingComponents[0] || courseSlotTypes(course)[0];

  const togglePublish = async () => {
    setPublishing(true);
    setSuccess(null);
    setProblem(null);
    try {
      const { message } = await courseOfferingApi.setPublished(offering._id, !published);
      await done(message);
    } catch (err) {
      setProblem(toProblem(err, `Could not ${published ? 'unpublish' : 'publish'} the offering.`));
      reload(); // another admin may have changed or deleted it
    } finally {
      setPublishing(false);
    }
  };

  const confirmDeleteSlot = async () => {
    setDeleteState({ loading: true, error: null });
    try {
      const { message } = await courseOfferingApi.deleteSlot(offering._id, deleteSlot._id);
      await done(message);
      setDeleteSlot(null);
      setDeleteState({ loading: false, error: null });
    } catch (err) {
      setDeleteState({ loading: false, error: toProblem(err, 'Could not delete the slot.') });
      reload();
    }
  };

  const confirmDeleteOffering = async () => {
    setDeleteState({ loading: true, error: null });
    try {
      const { message } = await courseOfferingApi.remove(offering._id);
      navigate(backTo, { state: { flash: message } });
    } catch (err) {
      setDeleteState({ loading: false, error: toProblem(err, 'Could not delete the offering.') });
      reload();
    }
  };

  const closeDelete = () => {
    setDeleteSlot(null);
    setDeletingOffering(false);
    setDeleteState({ loading: false, error: null });
  };

  return (
    <div className="space-y-6">
      {back}

      <header className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-bold tracking-wide text-indigo-600">{offering.courseCode}</span>
              <OfferingStatusBadge status={offering.status} />
              {loading && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-label="Refreshing" />}
            </div>
            <h1 className="mt-1 text-3xl font-bold text-gray-900">{course?.name}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500">
              <span className="inline-flex items-center gap-1.5"><CalendarRange className="h-4 w-4" />{offering.term.name}</span>
              <span aria-hidden="true">·</span>
              <span>{course.creditHours} credit hours</span>
              <span aria-hidden="true">·</span>
              <span>{SLOT_TYPES.filter((t) => course.contactHours?.[t]).map((t) => `${SLOT_TYPE_LABELS[t]} ${course.contactHours[t]}h`).join(', ')}</span>
            </p>
          </div>
          {!readOnly && (
            <div className="flex flex-wrap gap-3">
              {published ? (
                <Button key="unpublish" variant="secondary" icon={EyeOff} onClick={togglePublish} loading={publishing} loadingText="Unpublishing...">Unpublish</Button>
              ) : (
                <Button key="publish" icon={Send} onClick={togglePublish} loading={publishing} loadingText="Publishing...">Publish</Button>
              )}
              <Button variant="secondary" icon={Trash2} onClick={() => { setSuccess(null); setDeletingOffering(true); }}>Delete</Button>
            </div>
          )}
        </div>
      </header>

      {readOnly && <Alert variant="warning" icon={Lock}>{offering.term.name} has ended, so this offering is read-only.</Alert>}
      {success && <Alert variant="success" icon={CheckCircle2}>{success}</Alert>}
      <ProblemAlert problem={problem} />
      <ReadinessPanel offering={offering} />

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm lg:col-span-1" aria-labelledby="offering-details">
          <div className="flex items-center justify-between gap-3">
            <h2 id="offering-details" className="font-semibold text-gray-900">Offering details</h2>
            {!readOnly && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-indigo-600 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <Pencil className="h-4 w-4" /> Edit
              </button>
            )}
          </div>

          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">Instructors</h3>
          {offering.instructors.length ? (
            <ul className="mt-2 space-y-2">
              {offering.instructors.map((ins) => (
                <li key={ins.instructorId || ins.user || ins.fullName} className="flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50"><UserRound className="h-4 w-4 text-indigo-600" /></span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-gray-900 [overflow-wrap:anywhere]">
                      {ins.fullName}
                      {ins.instructorId
                        ? <Badge color={ins.kind === 'doctor' ? 'indigo' : 'violet'}>{INSTRUCTOR_KIND_LABELS[ins.kind] || ins.kind}</Badge>
                        : <Badge color="red">Not a doctor or TA</Badge>}
                    </span>
                    {ins.email && <span className="flex items-start gap-1 text-xs text-gray-500 [overflow-wrap:anywhere]"><Mail className="mt-0.5 h-3 w-3 shrink-0" />{ins.email}</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-gray-400">Not assigned</p>}

          <h3 className="mt-5 text-xs font-semibold uppercase tracking-wide text-gray-500">Eligible groups</h3>
          {offering.eligibleGroups.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {offering.eligibleGroups.map((g) => (
                <span key={`${g.major}-${g.semester}`} className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">{groupLabel(g)}</span>
              ))}
            </div>
          ) : <p className="mt-2 text-sm text-gray-400">None</p>}

          {published && offering.publishedAt && (
            <>
              <h3 className="mt-5 text-xs font-semibold uppercase tracking-wide text-gray-500">Published</h3>
              <p className="mt-1 text-sm text-gray-700">{new Date(offering.publishedAt).toLocaleString()}</p>
            </>
          )}
        </section>

        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm lg:col-span-2" aria-labelledby="offering-seats">
          <h2 id="offering-seats" className="font-semibold text-gray-900">Seats across all slots</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Groups" value={sections.length} />
            <Stat label="Capacity" value={totals.capacity} />
            <Stat label="Assigned" value={totals.assigned} />
            <Stat label="Remaining" value={totals.remaining} />
          </div>
          <p className="mt-4 text-sm text-gray-500">
            Remaining capacity is calculated by the system from each group&apos;s maximum capacity and its assigned students.
          </p>
        </section>
      </div>

      {types.length === 0 ? (
        <EmptyState icon={CalendarRange} title="No slots needed" description={`${offering.courseCode} has no lecture, tutorial or lab hours.`} />
      ) : types.map((t) => (
        <SlotGroupCard
          key={t}
          type={t}
          offering={offering}
          slots={sections.filter((s) => s.type === t)}
          readOnly={readOnly}
          onAdd={(type) => setSlotForm({ type })}
          onEdit={(slot) => setSlotForm({ type: slot.type, slot })}
          onDelete={(slot) => { setSuccess(null); setDeleteSlot(slot); }}
        />
      ))}

      {slotForm && (
        <SlotFormDialog
          offering={offering}
          slot={slotForm.slot}
          initialType={slotForm.type || firstType}
          onClose={() => setSlotForm(null)}
          onSaved={async (message) => { await done(message); setSlotForm(null); }}
          onError={reload}
        />
      )}

      {editing && (
        <EditOfferingDialog
          offering={offering}
          onClose={() => setEditing(false)}
          onSaved={async (message) => { await done(message); setEditing(false); }}
          onError={reload}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteSlot)}
        title={deleteSlot ? `Delete ${slotName(deleteSlot)}?` : ''}
        confirmLabel="Delete slot"
        loading={deleteState.loading}
        error={deleteState.error && <ProblemText problem={deleteState.error} />}
        onConfirm={confirmDeleteSlot}
        onCancel={closeDelete}
      >
        This removes the group and its meetings from {offering.courseCode}. Groups with assigned students, or used by a schedule or template, cannot be deleted.
      </ConfirmDialog>

      <ConfirmDialog
        open={deletingOffering}
        title={`Delete the ${offering.courseCode} offering?`}
        confirmLabel="Delete offering"
        loading={deleteState.loading}
        error={deleteState.error && <ProblemText problem={deleteState.error} />}
        onConfirm={confirmDeleteOffering}
        onCancel={closeDelete}
      >
        {sections.length === 0 && `This removes the offering from ${offering.term.name}.`}
        {sections.length === 1 && `This removes the offering and its only slot from ${offering.term.name}.`}
        {sections.length > 1 && `This removes the offering and all ${sections.length} of its slots from ${offering.term.name}.`}
        {' '}It cannot be undone, and it is blocked while any students are assigned.
      </ConfirmDialog>
    </div>
  );
}
