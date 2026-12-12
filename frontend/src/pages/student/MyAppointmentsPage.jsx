// Advising Desk: the advising student's office-hour appointments. Upcoming ones lead (with the live queue place,
// the check-in QR code and cancelling); finished ones follow as a record table.
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, Clock, MapPin, QrCode } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import errorMessage from '../../utils/errorMessage';
import PageShell from '../../components/PageShell';
import Button from '../../components/ui/Button';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Dialog from '../../components/ui/Dialog';
import EmptyState from '../../components/ui/EmptyState';
import FilterBar from '../../components/ui/FilterBar';
import RecordPagination from '../../components/ui/RecordPagination';
import TransientStatus from '../../components/ui/TransientStatus';
import { SelectField } from '../../components/ui/FormFields';
import { primaryButtonClass, textLinkClass } from '../../components/ui/oxford';
import AppointmentStatus from '../../components/appointments/AppointmentStatus';
import QRCodeDisplay from '../../components/appointments/QRCodeDisplay';
import QueuePosition from '../../components/appointments/QueuePosition';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';
import {
  APPOINTMENT_STATUS_OPTIONS, formatAppointmentDate, formatAppointmentDateLong, isActiveAppointment, slotTimeRange,
} from '../../constants/appointments';

const BOOK = '/student/appointments/available';
const PAGE_SIZE = 10;
const byDate = (a, b) => new Date(a.appointmentDate) - new Date(b.appointmentDate)
  || (a.slot?.startMinute ?? 0) - (b.slot?.startMinute ?? 0);

function UpcomingAppointment({ appointment, onShowQr, onCancel, onStatusChange }) {
  const { slot } = appointment;
  return (
    <li className="grid gap-4 px-5 py-5 sm:px-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] lg:items-start">
      <div className="min-w-0 space-y-1.5">
        <h3 className="font-serif text-xl font-semibold leading-snug text-ink">{formatAppointmentDateLong(appointment.appointmentDate)}</h3>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-[15px] text-ink">
          <span className="inline-flex items-center gap-1.5 tabular-nums"><Clock aria-hidden="true" className="h-4 w-4 text-muted" />{slotTimeRange(slot) || 'Time not recorded'}</span>
          <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden="true" className="h-4 w-4 text-muted" />{slot?.location || 'Location not given'}</span>
        </p>
        <p className="text-sm text-muted">With {slot?.advisor?.fullName || 'your advisor'}</p>
        {appointment.studentNote && <p className="max-w-prose text-sm text-muted">Your note: <span className="text-ink">{appointment.studentNote}</span></p>}
      </div>
      <QueuePosition
        appointmentId={appointment._id}
        initialStatus={appointment.status}
        initialQueuePosition={appointment.queuePosition}
        onChange={onStatusChange}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:flex-col lg:items-end">
        <Button variant="secondary" size="sm" icon={QrCode} onClick={() => onShowQr(appointment)}>Show QR code</Button>
        {appointment.status !== 'serving' && (
          <button type="button" onClick={() => onCancel(appointment)} className="min-h-9 text-sm font-semibold text-maroon underline decoration-1 underline-offset-4 hover:decoration-2">
            Cancel appointment
          </button>
        )}
      </div>
    </li>
  );
}

export default function MyAppointmentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { terms, loading: termsLoading, error: termsError, retry: retryTerms } = useAcademicTerms();
  const currentTerm = terms.find((t) => t.isCurrent);
  const termId = searchParams.get('termId') || currentTerm?._id || '';
  const status = searchParams.get('status') || '';

  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ key: '', appointments: [], error: '' });
  const [page, setPage] = useState(1);
  const [qrFor, setQrFor] = useState(null);
  const [cancelState, setCancelState] = useState({ appointment: null, saving: false, error: '' });
  const [flash, setFlash] = useState('');

  const queryKey = `${termId}:${status}:${revision}`;
  useEffect(() => {
    if (!termId) return undefined;
    let cancelled = false;
    appointmentApi.getMyAppointments({ termId, status: status || undefined })
      .then((res) => { if (!cancelled) setState({ key: queryKey, appointments: res.data, error: '' }); })
      .catch((err) => { if (!cancelled) setState({ key: queryKey, appointments: [], error: errorMessage(err, 'Your appointments could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [termId, status, queryKey]);

  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const setFilter = (key, value) => {
    setPage(1);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  };

  const confirmCancel = async () => {
    const { appointment } = cancelState;
    setCancelState((s) => ({ ...s, saving: true, error: '' }));
    try {
      await appointmentApi.cancelMyAppointment(appointment._id, '');
      setCancelState({ appointment: null, saving: false, error: '' });
      setFlash(`Your appointment on ${formatAppointmentDateLong(appointment.appointmentDate)} was cancelled. Your advisor has been told.`);
      reload();
    } catch (err) {
      setCancelState((s) => ({ ...s, saving: false, error: errorMessage(err, 'The appointment could not be cancelled.') }));
    }
  };

  const loading = Boolean(termId) && state.key !== queryKey;
  const upcoming = state.appointments.filter(isActiveAppointment).sort(byDate);
  const past = state.appointments.filter((a) => !isActiveAppointment(a)).sort((a, b) => byDate(b, a));
  const totalPages = Math.max(1, Math.ceil(past.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visiblePast = past.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const statusLabel = APPOINTMENT_STATUS_OPTIONS.find((o) => o.value === status)?.label;

  let content;
  if (termsError) {
    content = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {termsError}<button type="button" className={textLinkClass} onClick={retryTerms}>Try again</button>
      </p>
    );
  } else if (termsLoading || (loading && !state.appointments.length)) {
    content = <p role="status" className="text-muted">Loading your appointments…</p>;
  } else if (!termId) {
    content = <p className="text-muted">Choose a term to see your appointments.</p>;
  } else if (state.error) {
    content = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {state.error}<button type="button" className={textLinkClass} onClick={reload}>Try again</button>
      </p>
    );
  } else if (!state.appointments.length) {
    content = status ? (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        No {statusLabel?.toLowerCase()} appointments this term.
        <button type="button" className={textLinkClass} onClick={() => setFilter('status', '')}>Clear filters</button>
      </p>
    ) : (
      <EmptyState
        icon={CalendarDays}
        title="No appointments this term"
        description="Book a slot in your advisor's office hours and your check-in QR code will appear here."
        action={<Link to={BOOK} className={primaryButtonClass}>Book an appointment</Link>}
      />
    );
  } else {
    content = (
      <div aria-busy={loading} className={`space-y-10 transition-opacity ${loading ? 'opacity-60' : ''}`}>
        {upcoming.length > 0 && (
          <section aria-labelledby="upcoming-title" className="space-y-3">
            <h2 id="upcoming-title" className="font-serif text-2xl font-semibold text-ink">Upcoming</h2>
            <ul className="divide-y divide-rule border border-rule bg-white">
              {upcoming.map((appointment) => (
                <UpcomingAppointment
                  key={appointment._id}
                  appointment={appointment}
                  onShowQr={setQrFor}
                  onCancel={(a) => setCancelState({ appointment: a, saving: false, error: '' })}
                  onStatusChange={(next) => { if (next !== appointment.status) reload(); }}
                />
              ))}
            </ul>
          </section>
        )}
        {past.length > 0 && (
          <section aria-labelledby="past-title" className="space-y-3">
            <h2 id="past-title" className="font-serif text-2xl font-semibold text-ink">Past appointments</h2>
            <div className="data-card record-table-surface">
              <div className="relative overflow-x-auto" role="region" aria-labelledby="past-title" tabIndex={0}>
                <table className="record-table min-w-[40rem]">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Time</th>
                      <th scope="col">Advisor</th>
                      <th scope="col">Status</th>
                      <th scope="col">Advisor&apos;s note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiblePast.map((a) => (
                      <tr key={a._id}>
                        <th scope="row" className="whitespace-nowrap !font-normal tabular-nums">{formatAppointmentDate(a.appointmentDate)}</th>
                        <td className="whitespace-nowrap tabular-nums">{slotTimeRange(a.slot)}</td>
                        <td>{a.slot?.advisor?.fullName || <span className="text-muted">Not recorded</span>}</td>
                        <td><AppointmentStatus status={a.status} /></td>
                        <td className="max-w-[24rem] text-sm">{a.advisorNote || <span className="text-muted">None</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && <RecordPagination label="Past appointment pages" pageIndex={currentPage - 1} pageCount={totalPages} onPageChange={(i) => setPage(i + 1)} />}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <PageShell
      title="My appointments"
      backTo={null}
      description="Office-hour appointments with your advisor."
      actions={<Link to={BOOK} className={primaryButtonClass}>Book an appointment</Link>}
    >
      <div className="space-y-6">
        {flash && <TransientStatus message={flash} onDismiss={setFlash} />}

        <FilterBar label="Filter appointments" onClear={status ? () => setFilter('status', '') : undefined}>
          <SelectField
            appearance="filter"
            label="Term"
            value={termId}
            onChange={(value) => setFilter('termId', value)}
            disabled={termsLoading || !terms.length}
            options={terms.map((t) => ({ value: t._id, label: t.isCurrent ? `${t.name} (current)` : t.name }))}
          />
          <SelectField appearance="filter" label="Status" value={status} onChange={(value) => setFilter('status', value)} options={APPOINTMENT_STATUS_OPTIONS} placeholder="All statuses" />
        </FilterBar>

        {content}
      </div>

      {qrFor && (
        <Dialog
          open
          title="Check-in QR code"
          description={`${formatAppointmentDateLong(qrFor.appointmentDate)}, ${slotTimeRange(qrFor.slot)}${qrFor.slot?.location ? ` · ${qrFor.slot.location}` : ''}`}
          size="md"
          onClose={() => setQrFor(null)}
          footer={<Button variant="secondary" onClick={() => setQrFor(null)}>Close</Button>}
        >
          <div className="space-y-4">
            <p className="text-[15px] text-ink">At the office door, scan this code with your phone to join the queue. Check-in opens 30 minutes before the start time and closes 30 minutes after the end.</p>
            <QRCodeDisplay qrCode={qrFor.qrCode} appointmentId={qrFor._id} />
          </div>
        </Dialog>
      )}

      <ConfirmDialog
        open={Boolean(cancelState.appointment)}
        title="Cancel this appointment?"
        confirmLabel="Cancel appointment"
        cancelLabel="Keep it"
        loading={cancelState.saving}
        error={cancelState.error}
        onConfirm={confirmCancel}
        onCancel={() => setCancelState({ appointment: null, saving: false, error: '' })}
      >
        {cancelState.appointment && (
          <p>
            Your place on {formatAppointmentDateLong(cancelState.appointment.appointmentDate)}, {slotTimeRange(cancelState.appointment.slot)} goes to another student and your advisor is notified. You can book again while places are free.
          </p>
        )}
      </ConfirmDialog>
    </PageShell>
  );
}
