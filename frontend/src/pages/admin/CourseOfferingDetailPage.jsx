// Req 23: one course offering with all of its details and lecture / tutorial / lab slots.
// Req 22: add slots. Req 25: update the offering or a slot. Req 26: delete either. Req 27: publish / unpublish.
// Layout: what's left to do and the publish action on top, slots in the main column, details on the side.
import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Pencil, Trash2, Loader2, RotateCw, CheckCircle2, AlertCircle, Info, X,
} from 'lucide-react';
import BackLink from '../../components/ui/BackLink';
import Button from '../../components/ui/Button';
import Alert from '../../components/ui/Alert';
import ProblemAlert, { ProblemText } from '../../components/ui/ProblemAlert';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import OfferingStatusBadge from '../../components/offerings/OfferingStatusBadge';
import PublishBar from '../../components/offerings/PublishBar';
import SlotSection from '../../components/offerings/SlotSection';
import SlotFormDialog from '../../components/offerings/SlotFormDialog';
import EditOfferingDialog from '../../components/offerings/EditOfferingDialog';
import useOfferingDetails from '../../hooks/useOfferingDetails';
import { courseOfferingApi } from '../../api/courseOfferingApi';
import { toProblem } from '../../utils/errorMessage';
import {
  SLOT_TYPES, SLOT_TYPE_LABELS, INSTRUCTOR_KIND_LABELS, courseSlotTypes, groupLabel, slotName,
} from '../../constants/courseOfferings';

function Aside({ offering, readOnly, onEdit }) {
  const { sections } = offering;
  const totals = sections.reduce((acc, s) => ({
    capacity: acc.capacity + s.capacity, assigned: acc.assigned + s.assignedCount, remaining: acc.remaining + s.remainingCapacity,
  }), { capacity: 0, assigned: 0, remaining: 0 });
  const editButton = !readOnly && (
    <button type="button" onClick={onEdit} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
      <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit<span className="sr-only"> staff and groups</span>
    </button>
  );

  return (
    <aside className="min-w-0 space-y-6 border-t border-gray-200 pt-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0" aria-label="Offering details">
      <section aria-labelledby="staff-heading">
        <div className="flex items-center justify-between gap-2">
          <h2 id="staff-heading" className="text-sm font-semibold text-gray-950">Teaching staff</h2>
          {editButton}
        </div>
        {offering.instructors.length ? (
          <ul className="mt-2 space-y-1.5 text-sm">
            {offering.instructors.map((ins) => (
              <li key={ins.instructorId || ins.email || ins.fullName} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-gray-900 [overflow-wrap:anywhere]">{ins.fullName}</span>
                <span className={`shrink-0 text-xs font-medium ${ins.instructorId ? 'text-gray-500' : 'text-red-700'}`}>
                  {ins.instructorId ? (INSTRUCTOR_KIND_LABELS[ins.kind] || ins.kind) : 'Not a doctor or TA'}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-gray-500">Added as you assign slots.</p>}
      </section>

      <section aria-labelledby="groups-heading" className="border-t border-gray-200 pt-5">
        <h2 id="groups-heading" className="text-sm font-semibold text-gray-950">Taken by</h2>
        {offering.eligibleGroups.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {offering.eligibleGroups.map((g) => (
              <span key={`${g.major}-${g.semester}`} className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">{groupLabel(g)}</span>
            ))}
          </div>
        ) : <p className="mt-2 text-sm text-gray-500">No groups</p>}
      </section>

      <section aria-labelledby="seats-heading" className="border-t border-gray-200 pt-5">
        <h2 id="seats-heading" className="text-sm font-semibold text-gray-950">Seats</h2>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
          {[['Capacity', totals.capacity], ['Taken', totals.assigned], ['Left', totals.remaining]].map(([label, value]) => (
            <div key={label}>
              <dt className="text-gray-500">{label}</dt>
              <dd className="text-xl font-bold tabular-nums text-gray-950">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </aside>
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
  const [success, setSuccess] = useState(() => (location.state?.created ? 'Saved as a draft.' : location.state?.flash || null));
  const [problem, setProblem] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [slotForm, setSlotForm] = useState(null); // { type, slot?, template? }
  const [editing, setEditing] = useState(false);
  const [deleteSlot, setDeleteSlot] = useState(null);
  const [deletingOffering, setDeletingOffering] = useState(false);
  const [deleteState, setDeleteState] = useState({ loading: false, error: null });

  // Show the flash message once; keep where we came from for the back link.
  useEffect(() => {
    if (location.state?.flash || location.state?.created) navigate(location.pathname, { replace: true, state: { from: location.state.from } });
  }, [location, navigate]);

  const backTo = `/admin/offerings${from ?? (offering ? `?term=${offering.term._id}` : '')}`;
  const back = <BackLink to={backTo}>Course offerings</BackLink>;

  // Refreshes the offering first, so the success message appears together with the new data.
  const done = async (message) => {
    await reload();
    setProblem(null);
    setSuccess(message);
  };

  if (!offering) {
    if (loading) {
      return <p role="status" className="flex items-center justify-center gap-2 py-24 text-gray-500"><Loader2 className="h-5 w-5 animate-spin text-indigo-600" /> Loading course offering…</p>;
    }
    return (
      <div className="space-y-6">
        {back}
        {notFound ? (
          <div className="py-12 text-center">
            <h1 className="text-xl font-bold text-gray-950">Course offering not found</h1>
            <p className="mt-1 text-gray-500">It may have been deleted.</p>
          </div>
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
  const types = SLOT_TYPES.filter((t) => courseSlotTypes(course).includes(t) || sections.some((s) => s.type === t));

  const setPublished = async (publish) => {
    setPublishing(true);
    setSuccess(null);
    setProblem(null);
    try {
      const { message } = await courseOfferingApi.setPublished(offering._id, publish);
      await done(message);
    } catch (err) {
      setProblem(toProblem(err, `Could not ${publish ? 'publish' : 'unpublish'} the offering.`));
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

  const openSlotForm = (form) => { setSuccess(null); setProblem(null); setSlotForm(form); };

  return (
    <div className="space-y-6">
      {back}

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-bold tracking-wide text-indigo-700">{offering.courseCode}</span>
            <OfferingStatusBadge status={offering.status} />
            {loading && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" aria-label="Refreshing" />}
          </div>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-gray-950">{course?.name}</h1>
          <p className="mt-1 text-sm text-gray-500">
            {[
              offering.term.name,
              `${course.creditHours} credit hours`,
              SLOT_TYPES.filter((t) => course.contactHours?.[t]).map((t) => `${SLOT_TYPE_LABELS[t]} ${course.contactHours[t]}h`).join(', '),
            ].filter(Boolean).join(' · ')}
          </p>
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={() => { setSuccess(null); setDeletingOffering(true); }}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg px-3 py-2 text-sm font-semibold text-gray-500 transition-colors hover:bg-red-50 hover:text-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete offering
          </button>
        )}
      </header>

      <PublishBar offering={offering} publishing={publishing} onPublish={() => setPublished(true)} onUnpublish={() => setPublished(false)} />

      {success && (
        <Alert variant="success" icon={CheckCircle2}>
          <div className="flex items-start justify-between gap-4">
            <span>{success}</span>
            <button type="button" onClick={() => setSuccess(null)} aria-label="Dismiss" className="rounded p-0.5 opacity-70 hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"><X className="h-4 w-4" /></button>
          </div>
        </Alert>
      )}
      <ProblemAlert problem={problem} />
      {offering.warnings.length > 0 && (
        <Alert variant="notice" icon={Info}>
          {offering.warnings.map((w) => <p key={w}>{w}</p>)}
        </Alert>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-8">
          {types.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-sm text-gray-500">
              {offering.courseCode} has no class hours, so it needs no slots.
            </p>
          ) : types.map((t) => (
            <SlotSection
              key={t}
              type={t}
              offering={offering}
              slots={sections.filter((s) => s.type === t)}
              readOnly={readOnly}
              onAdd={(type) => openSlotForm({ type })}
              onDuplicate={(slot) => openSlotForm({ type: slot.type, template: slot })}
              onEdit={(slot) => openSlotForm({ type: slot.type, slot })}
              onDelete={(slot) => { setSuccess(null); setDeleteSlot(slot); }}
            />
          ))}
        </div>
        <Aside offering={offering} readOnly={readOnly} onEdit={() => setEditing(true)} />
      </div>

      {slotForm && (
        <SlotFormDialog
          offering={offering}
          type={slotForm.type}
          slot={slotForm.slot}
          template={slotForm.template}
          onClose={() => setSlotForm(null)}
          onSaved={async (message, { keepOpen } = {}) => {
            await done(message);
            if (!keepOpen) setSlotForm(null);
          }}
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
        confirmLabel="Delete"
        loading={deleteState.loading}
        error={deleteState.error && <ProblemText problem={deleteState.error} />}
        onConfirm={confirmDeleteSlot}
        onCancel={closeDelete}
      >
        Not possible while students are in it or a schedule uses it.
      </ConfirmDialog>

      <ConfirmDialog
        open={deletingOffering}
        title={`Delete ${offering.courseCode} from ${offering.term.name}?`}
        confirmLabel="Delete offering"
        loading={deleteState.loading}
        error={deleteState.error && <ProblemText problem={deleteState.error} />}
        onConfirm={confirmDeleteOffering}
        onCancel={closeDelete}
      >
        {sections.length ? `Its ${sections.length} slot${sections.length === 1 ? '' : 's'} go with it. ` : ''}This can&apos;t be undone, and isn&apos;t possible while students are assigned.
      </ConfirmDialog>
    </div>
  );
}
