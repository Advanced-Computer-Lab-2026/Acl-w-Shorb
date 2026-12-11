import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Calendar, Clock, MapPin, CheckCircle, AlertCircle, X, Loader2, QrCode } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import errorMessage from '../../utils/errorMessage';
import Button from '../../components/ui/Button';
import Dialog from '../../components/ui/Dialog';
import PageShell from '../../components/PageShell';
import EmptyState from '../../components/ui/EmptyState';
import QRCodeDisplay from '../../components/appointments/QRCodeDisplay';
import QueuePosition from '../../components/appointments/QueuePosition';
import './MyAppointmentsPage.css';

const STATUS_LABELS = {
  booked: 'Booked',
  checked_in: 'Checked In',
  serving: 'Now Serving',
  completed: 'Completed',
  no_show: 'No Show',
  cancelled: 'Cancelled',
};

const STATUS_COLORS = {
  booked: 'bg-blue-100 text-blue-800',
  checked_in: 'bg-yellow-100 text-yellow-800',
  serving: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-green-100 text-green-800',
  no_show: 'bg-red-100 text-red-800',
  cancelled: 'bg-gray-100 text-gray-800',
};

const STATUS_ICONS = {
  booked: Clock,
  checked_in: AlertCircle,
  serving: QrCode,
  completed: CheckCircle,
  no_show: X,
  cancelled: X,
};

function formatTime(minutes) {
  if (!minutes && minutes !== 0) return '—';
  const h = Math.floor(minutes / 60).toString().padStart(2, '0');
  const m = (minutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

function formatDate(dateStr) {
  return new Date(dateStr).toLocaleDateString('en-GB', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Africa/Cairo',
  });
}

function AppointmentCard({ appointment, onCancel, cancelling, onViewQR }) {
  const status = appointment.status;
  const Icon = STATUS_ICONS[status] || Clock;
  const statusColor = STATUS_COLORS[status] || STATUS_COLORS.booked;
  const statusLabel = STATUS_LABELS[status] || 'Unknown';
  const isActive = ['booked', 'checked_in', 'serving'].includes(status);
  const isPast = ['completed', 'no_show', 'cancelled'].includes(status);

  const advisor = appointment.slot?.advisor;

  return (
    <article className={`relative p-6 rounded-xl border transition-all ${isPast ? 'border-gray-200 bg-gray-50' : 'border-gray-200 hover:border-indigo-300 hover:shadow-md'}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-3">
            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${statusColor}`}>
              <Icon className="h-3 w-3 mr-1" aria-hidden="true" />
              {statusLabel}
            </span>
            {appointment.queuePosition && status === 'checked_in' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-yellow-50 text-yellow-700 text-xs font-medium rounded-full">
                Queue: <span className="font-mono font-bold">{appointment.queuePosition}</span>
              </span>
            )}
          </div>

          <h3 className="text-lg font-semibold text-gray-900 mb-1">{advisor?.fullName || 'Advisor'}</h3>
          <p className="text-sm text-gray-500 mb-3">{advisor?.title || ''} {advisor?.department ? `· ${advisor.department}` : ''}</p>

          <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600 mb-3">
            <span className="flex items-center gap-1.5">
              <Calendar className="h-4 w-4" aria-hidden="true" />
              {formatDate(appointment.appointmentDate)}
            </span>
            <span className="flex items-center gap-1.5">
              <Clock className="h-4 w-4" aria-hidden="true" />
              {formatTime(appointment.slot?.startMinute)} – {formatTime(appointment.slot?.endMinute)}
            </span>
            {appointment.slot?.location && (
              <span className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {appointment.slot.location}
              </span>
            )}
          </div>

          {appointment.studentNote && (
            <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded-lg">
              <span className="font-medium">Your note:</span> {appointment.studentNote}
            </p>
          )}
          {isActive && (
            <QueuePosition
              appointmentId={appointment._id}
              initialStatus={appointment.status}
              initialQueuePosition={appointment.queuePosition}
            />
          )}
        </div>

        <div className="flex flex-col items-end gap-2 shrink-0">
          {isActive && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onViewQR(appointment)}
                className="w-full"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                View QR
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => onCancel(appointment._id)}
                loading={cancelling === appointment._id}
                className="w-full"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Cancel
              </Button>
            </>
          )}
          {isPast && (
            <span className="text-xs text-gray-400 whitespace-nowrap">{statusLabel}</span>
          )}
        </div>
      </div>
    </article>
  );
}

function CancelConfirmDialog({ open, onClose, onConfirm, loading }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cancel Appointment"
      description="Are you sure you want to cancel this appointment? This action cannot be undone."
      size="sm"
      busy={loading}
      onSubmit={onConfirm}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>Keep Appointment</Button>
          <Button type="submit" variant="danger" loading={loading}>Yes, Cancel</Button>
        </>
      }
    />
  );
}

function QRDialog({ open, onClose, appointment }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Your QR Code"
      description={`Show this at the office door to check in for your appointment with ${appointment.slot?.advisor?.fullName || 'your advisor'}`}
      size="md"
      footer={
        <Button type="button" variant="secondary" onClick={onClose} className="w-full">Close</Button>
      }
    >
      <div className="flex flex-col items-center">
        <QRCodeDisplay
          qrCode={appointment.qrCode}
          appointmentId={appointment._id}
          size={256}
        />
        <p className="text-sm text-gray-500 text-center mt-4">Scan at the advisor's office door</p>
      </div>
    </Dialog>
  );
}

export default function MyAppointmentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { terms, loading: termsLoading } = useAcademicTerms();
  const currentTerm = terms.find(t => t.isCurrent);
  const [selectedTermId, setSelectedTermId] = useState(searchParams.get('termId') || '');
  const termId = selectedTermId || currentTerm?._id || '';
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [appointments, setAppointments] = useState([]);
  const [loadedQuery, setLoadedQuery] = useState('');
  const queryKey = `${termId}:${statusFilter}`;
  const loading = Boolean(termId) && loadedQuery !== queryKey;
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(null);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [appointmentToCancel, setAppointmentToCancel] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrAppointment, setQrAppointment] = useState(null);

  // Load appointments when term or status filter changes
  useEffect(() => {
    if (!termId) return undefined;
    let active = true;
    appointmentApi.getMyAppointments({ termId, status: statusFilter || undefined })
      .then(res => {
        if (active) {
          setAppointments(res.data);
          setError('');
        }
      })
      .catch(err => {
        if (active) setError(errorMessage(err, 'Failed to load appointments'));
      })
      .finally(() => {
        if (active) setLoadedQuery(queryKey);
      });
    return () => { active = false; };
  }, [termId, statusFilter, queryKey]);

  // Update URL when filters change
  useEffect(() => {
    const params = new URLSearchParams();
    if (termId) params.set('termId', termId);
    if (statusFilter) params.set('status', statusFilter);
    setSearchParams(params, { replace: true });
  }, [termId, statusFilter, setSearchParams]);

  const handleCancel = (appointmentId) => {
    setAppointmentToCancel(appointmentId);
    setCancelConfirmOpen(true);
  };

  const handleConfirmCancel = async () => {
    if (!appointmentToCancel) return;
    setCancelling(appointmentToCancel);
    setCancelConfirmOpen(false);
    try {
      await appointmentApi.cancelMyAppointment(appointmentToCancel, '');
      // Reload
      const res = await appointmentApi.getMyAppointments({ termId, status: statusFilter || undefined });
      setAppointments(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Failed to cancel appointment'));
    } finally {
      setCancelling(null);
      setAppointmentToCancel(null);
    }
  };

  const handleViewQR = (appointment) => {
    setQrAppointment(appointment);
    setQrOpen(true);
  };

  const termOptions = terms.map(t => (
    <option key={t._id} value={t._id}>{t.name} {t.isCurrent && '(Current)'}</option>
  ));

  const statusOptions = [
    { value: '', label: 'All Statuses' },
    { value: 'booked', label: 'Booked' },
    { value: 'checked_in', label: 'Checked In' },
    { value: 'serving', label: 'Now Serving' },
    { value: 'completed', label: 'Completed' },
    { value: 'no_show', label: 'No Show' },
    { value: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <PageShell title="My Appointments" backTo={null} description="View and manage your office hour appointments">
      <div className="space-y-6">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-4 p-4 bg-gray-50 rounded-xl">
          <div className="flex items-center gap-2">
            <label htmlFor="term-filter" className="text-sm font-medium text-gray-700">Term:</label>
            <select
              id="term-filter"
              value={termId}
              onChange={e => { setError(''); setSelectedTermId(e.target.value); }}
              disabled={termsLoading}
              className="rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 min-w-[280px]"
            >
              {termOptions}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="status-filter" className="text-sm font-medium text-gray-700">Status:</label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={e => { setError(''); setStatusFilter(e.target.value); }}
              className="rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
            >
              {statusOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
          </div>

          {termsLoading && <Loader2 className="h-4 w-4 animate-spin text-gray-400 ml-auto" aria-hidden="true" />}
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4" role="alert">
            <p className="text-red-800">{error}</p>
          </div>
        )}

        {/* Appointments List */}
        <section aria-label="Your appointments">
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map(i => (
                <div key={i} className="p-6 rounded-xl border border-gray-200 bg-white animate-pulse">
                  <div className="h-6 bg-gray-200 rounded w-3/4 mb-3" />
                  <div className="h-4 bg-gray-200 rounded w-1/2 mb-2" />
                  <div className="h-4 bg-gray-200 rounded w-1/3" />
                </div>
              ))}
            </div>
          ) : appointments.length === 0 ? (
            <EmptyState
              title="No appointments yet"
              description={statusFilter
                ? `No appointments with status "${statusOptions.find(o => o.value === statusFilter)?.label}"`
                : 'You haven\'t booked any office hour appointments for this term.'}
              action={<Link to="/student/appointments/available"><Button variant="primary">Browse Available Slots</Button></Link>}
            />
          ) : (
            <div className="space-y-4">
              {appointments.map(appointment => (
                <AppointmentCard
                  key={appointment._id}
                  appointment={appointment}
                  onCancel={handleCancel}
                  cancelling={cancelling}
                  onViewQR={handleViewQR}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <CancelConfirmDialog
        open={cancelConfirmOpen}
        onClose={() => { setCancelConfirmOpen(false); setAppointmentToCancel(null); }}
        onConfirm={handleConfirmCancel}
        loading={cancelling === appointmentToCancel}
      />

      {qrAppointment && (
        <QRDialog
          open={qrOpen}
          onClose={() => { setQrOpen(false); setQrAppointment(null); }}
          appointment={qrAppointment}
        />
      )}
    </PageShell>
  );
}