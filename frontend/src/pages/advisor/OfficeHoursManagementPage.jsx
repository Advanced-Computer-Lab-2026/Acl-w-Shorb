// Advising Desk: an Advisor's weekly office-hour slots for a term (create, edit drafts, publish, cancel) and the
// appointments their advising students booked. Only the Advisor's own assigned students can book (API rule).
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCameFrom } from '../../hooks/useBackLink';
import { Plus, Send } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import useAuth from '../../context/useAuth';
import { canWorkInAdvising } from '../../utils/advising';
import errorMessage from '../../utils/errorMessage';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Dialog from '../../components/ui/Dialog';
import FilterBar from '../../components/ui/FilterBar';
import RecordPagination from '../../components/ui/RecordPagination';
import TransientStatus from '../../components/ui/TransientStatus';
import { SelectField, TextField } from '../../components/ui/FormFields';
import { textLinkClass } from '../../components/ui/oxford';
import AppointmentStatus from '../../components/appointments/AppointmentStatus';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';
import {
  DAY_LABELS, DAY_OPTIONS, cairoDay, formatAppointmentDate, formatMinutes, isActiveAppointment, nextDayOn, slotTimeProblem,
  slotTimeRange, sortSlots,
} from '../../constants/appointments';

const PAGE_SIZE = 10;
const maroonLink = 'min-h-9 text-sm font-semibold text-maroon underline decoration-1 underline-offset-4 hover:decoration-2 disabled:opacity-50';
const queueLink = (slotId, termId, date) => `/advisor/now-serving?${new URLSearchParams({ slotId, termId, ...(date ? { date } : {}) })}`;

function SlotFormDialog({ slot, termId, termName, onClose, onSaved }) {
  const [form, setForm] = useState(() => (slot ? {
    day: slot.day,
    startTime: formatMinutes(slot.startMinute),
    endTime: formatMinutes(slot.endMinute),
    location: slot.location || '',
    capacity: String(slot.capacity),
  } : { day: 'SUN', startTime: '10:00', endTime: '11:00', location: '', capacity: '1' }));
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const timeError = submitted ? slotTimeProblem(form.startTime, form.endTime) : '';
  const capacity = Number(form.capacity);
  const capacityError = submitted && !(Number.isInteger(capacity) && capacity >= 1 && capacity <= 20) ? 'Enter a whole number from 1 to 20.' : '';

  const submit = async () => {
    setSubmitted(true);
    if (slotTimeProblem(form.startTime, form.endTime) || !(Number.isInteger(capacity) && capacity >= 1 && capacity <= 20)) return;
    setSaving(true);
    setError('');
    const body = { day: form.day, startTime: form.startTime, endTime: form.endTime, location: form.location.trim(), capacity };
    try {
      if (slot) await appointmentApi.updateSlot(slot._id, body);
      else await appointmentApi.createSlot({ ...body, term: termId });
      onSaved(slot ? 'Slot saved.' : 'Slot added as a draft. Publish it when students can book it.');
    } catch (err) {
      setError(errorMessage(err, 'The slot could not be saved.'));
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      title={slot ? 'Edit slot' : 'Add an office-hour slot'}
      description={`Repeats every week of ${termName || 'the term'}.`}
      size="md"
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} loadingText="Saving…">{slot ? 'Save slot' : 'Add slot'}</Button>
        </>
      )}
    >
      <div className="space-y-4">
        <SelectField appearance="portal" label="Day" value={form.day} onChange={set('day')} options={DAY_OPTIONS} required />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField appearance="portal" label="Starts" type="time" value={form.startTime} onChange={set('startTime')} error={timeError ? ' ' : ''} required />
          <TextField appearance="portal" label="Ends" type="time" value={form.endTime} onChange={set('endTime')} error={timeError} required />
        </div>
        <TextField appearance="portal" label="Location (optional)" value={form.location} onChange={set('location')} placeholder="e.g. C7.301" maxLength={200} />
        <TextField
          appearance="portal"
          label="Students per session"
          type="number"
          inputMode="numeric"
          min={1}
          max={20}
          value={form.capacity}
          onChange={set('capacity')}
          error={capacityError}
          hint={capacityError ? undefined : 'How many students can book each weekly session (1 to 20).'}
          required
        />
        <Alert>{error}</Alert>
      </div>
    </Dialog>
  );
}

export default function OfficeHoursManagementPage() {
  const cameFrom = useCameFrom('Back to Office hours');
  const { user } = useAuth();
  const canEdit = canWorkInAdvising(user);
  const [searchParams, setSearchParams] = useSearchParams();
  const { terms, loading: termsLoading, error: termsError, retry: retryTerms } = useAcademicTerms();
  const currentTerm = terms.find((t) => t.isCurrent);
  const termId = searchParams.get('termId') || currentTerm?._id || '';
  const term = terms.find((t) => t._id === termId);

  const [revision, setRevision] = useState(0);
  const [slotsState, setSlotsState] = useState({ key: '', slots: [], error: '' });
  const [aptState, setAptState] = useState({ key: '', appointments: [], error: '' });
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(null); // { slot } while the slot form is open; slot null = new
  const [confirm, setConfirm] = useState({ action: null, slot: null, saving: false, error: '' });
  const [flash, setFlash] = useState('');

  const queryKey = `${termId}:${revision}`;
  useEffect(() => {
    if (!termId) return undefined;
    let cancelled = false;
    appointmentApi.getMySlots({ termId })
      .then((res) => { if (!cancelled) setSlotsState({ key: queryKey, slots: sortSlots(res.data), error: '' }); })
      .catch((err) => { if (!cancelled) setSlotsState({ key: queryKey, slots: [], error: errorMessage(err, 'Your office hours could not be loaded.') }); });
    appointmentApi.getAdvisorAppointments({ termId })
      .then((res) => { if (!cancelled) setAptState({ key: queryKey, appointments: res.data, error: '' }); })
      .catch((err) => { if (!cancelled) setAptState({ key: queryKey, appointments: [], error: errorMessage(err, 'Booked appointments could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [termId, queryKey]);

  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const changeTerm = (value) => {
    setPage(1);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set('termId', value); else next.delete('termId');
      return next;
    }, { replace: true });
  };

  const runConfirm = async () => {
    const { action, slot } = confirm;
    setConfirm((c) => ({ ...c, saving: true, error: '' }));
    try {
      if (action === 'publish') await appointmentApi.publishSlot(slot._id);
      else await appointmentApi.cancelSlot(slot._id);
      setConfirm({ action: null, slot: null, saving: false, error: '' });
      setFlash(action === 'publish'
        ? `${DAY_LABELS[slot.day]} ${slotTimeRange(slot)} is published. Your advising students can book it now.`
        : `${DAY_LABELS[slot.day]} ${slotTimeRange(slot)} was cancelled.`);
      reload();
    } catch (err) {
      setConfirm((c) => ({ ...c, saving: false, error: errorMessage(err, action === 'publish' ? 'The slot could not be published.' : 'The slot could not be cancelled.') }));
    }
  };

  const slotsLoading = Boolean(termId) && slotsState.key !== queryKey;
  const aptLoading = Boolean(termId) && aptState.key !== queryKey;
  const { slots } = slotsState;
  const today = cairoDay();
  const upcoming = aptState.appointments
    .filter((a) => isActiveAppointment(a) && cairoDay(a.appointmentDate) >= today)
    .sort((a, b) => new Date(a.appointmentDate) - new Date(b.appointmentDate) || (a.slot?.startMinute ?? 0) - (b.slot?.startMinute ?? 0));
  const totalPages = Math.max(1, Math.ceil(upcoming.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = upcoming.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const retryRow = (message) => (
    <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
      {message}<button type="button" className={textLinkClass} onClick={reload}>Try again</button>
    </p>
  );

  let slotsContent;
  if (slotsState.error) slotsContent = retryRow(slotsState.error);
  else if (slotsLoading && !slots.length) slotsContent = <p role="status" className="text-muted">Loading slots…</p>;
  else if (!slots.length) {
    slotsContent = (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        No office hours for {term?.name || 'this term'} yet.
        {canEdit && <button type="button" className={textLinkClass} onClick={() => setForm({ slot: null })}>Add your first slot</button>}
      </p>
    );
  } else {
    slotsContent = (
      <div aria-busy={slotsLoading} className={`data-card record-table-surface transition-opacity ${slotsLoading ? 'opacity-60' : ''}`}>
        <div className="relative overflow-x-auto" role="region" aria-labelledby="slots-title" tabIndex={0}>
          <table className="record-table min-w-[44rem]">
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Time</th>
                <th scope="col">Location</th>
                <th scope="col" className="data-center">Students per session</th>
                <th scope="col">Status</th>
                <th scope="col" className="data-end"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => {
                const name = `${DAY_LABELS[slot.day]} ${slotTimeRange(slot)}`;
                return (
                  <tr key={slot._id} className="[&>*]:!align-middle">
                    <th scope="row" className="!font-semibold">{DAY_LABELS[slot.day] || slot.day}</th>
                    <td className="whitespace-nowrap tabular-nums">{slotTimeRange(slot)}</td>
                    <td>{slot.location || <span className="text-muted">Not given</span>}</td>
                    <td className="data-center tabular-nums">{slot.capacity}</td>
                    <td><AppointmentStatus kind="slot" status={slot.status} /></td>
                    <td className="data-end">
                      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
                        {slot.status === 'draft' && canEdit && (
                          <>
                            <button type="button" className={`${textLinkClass} min-h-9`} onClick={() => setForm({ slot })} aria-label={`Edit ${name}`}>Edit</button>
                            <Button size="sm" icon={Send} onClick={() => setConfirm({ action: 'publish', slot, saving: false, error: '' })} aria-label={`Publish ${name}`}>Publish</Button>
                          </>
                        )}
                        {slot.status === 'published' && (
                          <>
                            <Link to={queueLink(slot._id, termId, nextDayOn(slot.day))} className={`${textLinkClass} min-h-9`} aria-label={`Open the next queue for ${name}`}>Open queue</Link>
                            {canEdit && (
                              <button type="button" className={maroonLink} onClick={() => setConfirm({ action: 'cancel', slot, saving: false, error: '' })} aria-label={`Cancel ${name}`}>Cancel</button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  let bookingsContent;
  if (aptState.error) bookingsContent = retryRow(aptState.error);
  else if (aptLoading && !aptState.appointments.length) bookingsContent = <p role="status" className="text-muted">Loading appointments…</p>;
  else if (!upcoming.length) bookingsContent = <p className="text-muted">No upcoming appointments. Your advising students&apos; bookings will appear here.</p>;
  else {
    bookingsContent = (
      <div aria-busy={aptLoading} className={`data-card record-table-surface transition-opacity ${aptLoading ? 'opacity-60' : ''}`}>
        <p aria-live="polite" className="mb-3 text-sm text-muted">{upcoming.length} upcoming {upcoming.length === 1 ? 'appointment' : 'appointments'}</p>
        <div className="relative overflow-x-auto" role="region" aria-labelledby="bookings-title" tabIndex={0}>
          <table className="record-table min-w-[48rem]">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Time</th>
                <th scope="col">Student</th>
                <th scope="col">Reason</th>
                <th scope="col">Status</th>
                <th scope="col" className="data-end"><span className="sr-only">Queue</span></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((a) => (
                <tr key={a._id} className="[&>*]:!align-middle">
                  <th scope="row" className="whitespace-nowrap !font-normal tabular-nums">{formatAppointmentDate(a.appointmentDate)}</th>
                  <td className="whitespace-nowrap tabular-nums">{slotTimeRange(a.slot)}</td>
                  <td className="min-w-[11rem]">
                    {a.student?._id
                      ? <Link to={`/students/${encodeURIComponent(a.student._id)}`} state={cameFrom} className="font-semibold text-indigo-600 hover:underline hover:underline-offset-4">{a.student.fullName}</Link>
                      : <span className="text-muted">Student not found</span>}
                    {a.student?.studentId && <span className="block text-sm tabular-nums text-muted">{a.student.studentId}</span>}
                  </td>
                  <td className="max-w-[22rem] text-sm">{a.studentNote || <span className="text-muted">None given</span>}</td>
                  <td><AppointmentStatus status={a.status} /></td>
                  <td className="data-end">
                    {a.slot?._id && cairoDay(a.appointmentDate) === today && (
                      <Link to={queueLink(a.slot._id, termId, today)} className={`${textLinkClass} min-h-9`}>Queue</Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {totalPages > 1 && <RecordPagination label="Upcoming appointment pages" pageIndex={currentPage - 1} pageCount={totalPages} onPageChange={(i) => setPage(i + 1)} />}
      </div>
    );
  }

  let body;
  if (termsError) {
    body = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {termsError}<button type="button" className={textLinkClass} onClick={retryTerms}>Try again</button>
      </p>
    );
  } else if (termsLoading) body = <p role="status" className="text-muted">Loading terms…</p>;
  else if (!termId) body = <p className="text-muted">Choose a term to manage its office hours.</p>;
  else {
    body = (
      <div className="space-y-10">
        <section aria-labelledby="slots-title" className="space-y-3">
          <h2 id="slots-title" className="font-serif text-2xl font-semibold text-ink">Weekly slots</h2>
          {slotsContent}
        </section>
        <section aria-labelledby="bookings-title" className="space-y-3">
          <h2 id="bookings-title" className="font-serif text-2xl font-semibold text-ink">Upcoming appointments</h2>
          {bookingsContent}
        </section>
      </div>
    );
  }

  return (
    <PageShell
      title="Office hours"
      backTo={null}
      description="Weekly slots your assigned advising students can book, and the appointments they made."
      actions={canEdit && termId && <Button icon={Plus} onClick={() => setForm({ slot: null })}>Add slot</Button>}
    >
      <div className="space-y-6">
        {!canEdit && <Alert variant="notice">You are not in the advising system, so you cannot add or change office hours. You can still open your existing queues.</Alert>}
        {flash && <TransientStatus message={flash} onDismiss={setFlash} />}
        <FilterBar label="Choose a term">
          <SelectField
            appearance="filter"
            label="Term"
            value={termId}
            onChange={changeTerm}
            disabled={termsLoading || !terms.length}
            options={terms.map((t) => ({ value: t._id, label: t.isCurrent ? `${t.name} (current)` : t.name }))}
          />
        </FilterBar>
        {body}
      </div>

      {form && (
        <SlotFormDialog
          slot={form.slot}
          termId={termId}
          termName={term?.name}
          onClose={() => setForm(null)}
          onSaved={(message) => { setForm(null); setFlash(message); reload(); }}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirm.action)}
        title={confirm.action === 'publish' ? 'Publish this slot?' : 'Cancel this slot?'}
        confirmLabel={confirm.action === 'publish' ? 'Publish slot' : 'Cancel slot'}
        cancelLabel={confirm.action === 'publish' ? 'Not yet' : 'Keep slot'}
        confirmVariant={confirm.action === 'publish' ? 'primary' : 'danger'}
        icon={confirm.action === 'publish' ? Send : undefined}
        loading={confirm.saving}
        error={confirm.error}
        onConfirm={runConfirm}
        onCancel={() => setConfirm({ action: null, slot: null, saving: false, error: '' })}
      >
        {confirm.slot && (confirm.action === 'publish' ? (
          <p>Your assigned advising students can book {DAY_LABELS[confirm.slot.day]} {slotTimeRange(confirm.slot)} as soon as it is published. A published slot can&apos;t be edited: to change it, cancel it and add a new one.</p>
        ) : (
          <p>Students who booked {DAY_LABELS[confirm.slot.day]} {slotTimeRange(confirm.slot)} lose their appointments and are notified. This can&apos;t be undone.</p>
        ))}
      </ConfirmDialog>
    </PageShell>
  );
}
