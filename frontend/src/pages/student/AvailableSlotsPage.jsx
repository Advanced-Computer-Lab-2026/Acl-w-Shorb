import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clock, MapPin, Users, CheckCircle, Loader2 } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import useAuth from '../../context/useAuth';
import errorMessage from '../../utils/errorMessage';
import Button from '../../components/ui/Button';
import Dialog from '../../components/ui/Dialog';
import PageShell from '../../components/PageShell';
import EmptyState from '../../components/ui/EmptyState';
import './AvailableSlotsPage.css';

const DAY_LABELS = { SAT: 'Saturday', SUN: 'Sunday', MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday' };

function formatTime(minutes) {
  const h = Math.floor(minutes / 60).toString().padStart(2, '0');
  const m = (minutes % 60).toString().padStart(2, '0');
  return `${h}:${m}`;
}

function SlotCard({ slot, isBooked, onBook, booking }) {
  const advisor = slot.advisor;

  return (
    <article className={`relative p-6 rounded-xl border transition-all ${isBooked ? 'border-green-200 bg-green-50' : 'border-gray-200 hover:border-indigo-300 hover:shadow-md'}`}>
      {isBooked && (
        <div className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 bg-green-100 text-green-800 text-xs font-medium rounded-full">
          <CheckCircle className="h-3 w-3" aria-hidden="true" />
          Booked
        </div>
      )}

      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-3">
            <div className="flex items-center gap-1.5 px-3 py-1 bg-indigo-50 text-indigo-700 text-sm font-medium rounded-full">
              {DAY_LABELS[slot.day]}
            </div>
            <div className="flex items-center gap-1.5 text-sm font-mono text-gray-900 px-3 py-1 bg-gray-100 rounded-lg">
              <Clock className="h-4 w-4 text-gray-500" aria-hidden="true" />
              {formatTime(slot.startMinute)} – {formatTime(slot.endMinute)}
            </div>
          </div>

          <h3 className="text-lg font-semibold text-gray-900 mb-1">{advisor?.fullName || 'Advisor'}</h3>
          <p className="text-sm text-gray-500 mb-2">{advisor?.title || ''} {advisor?.department ? `· ${advisor.department}` : ''}</p>

          <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600">
            {slot.location && (
              <span className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4" aria-hidden="true" />
                {slot.location}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <Users className="h-4 w-4" aria-hidden="true" />
              Capacity: {slot.capacity} per slot
            </span>
          </div>
        </div>

        <div className="shrink-0">
          {isBooked ? (
            <Button variant="secondary" disabled>Already Booked</Button>
          ) : (
            <Button variant="primary" onClick={() => onBook(slot)} loading={booking === slot._id} className="w-full sm:w-auto">
              Book Appointment
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

function BookConfirmDialog({ open, onClose, onConfirm, slot, loading, note, onNoteChange }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Confirm Booking"
      description={`Book appointment with ${slot?.advisor?.fullName || 'the advisor'} on ${DAY_LABELS[slot?.day]} at ${formatTime(slot?.startMinute)}–${formatTime(slot?.endMinute)}`}
      size="md"
      busy={loading}
      onSubmit={onConfirm}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={loading}>Confirm Booking</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          You are about to book this office hour slot. The appointment will be scheduled for the next available occurrence.
        </p>
        <div>
          <label htmlFor="note" className="block text-sm font-medium text-gray-700 mb-1">Reason for appointment (optional)</label>
          <textarea
            id="note"
            value={note}
            onChange={e => onNoteChange(e.target.value)}
            rows={3}
            placeholder="e.g., Discuss graduation plan, course selection for next term..."
            className="w-full rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
            maxLength={1000}
          />
        </div>
      </div>
    </Dialog>
  );
}

export default function AvailableSlotsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { terms, loading: termsLoading } = useAcademicTerms();
  const currentTerm = terms.find(t => t.isCurrent);
  const [selectedTermId, setSelectedTermId] = useState(searchParams.get('termId') || '');
  const termId = selectedTermId || currentTerm?._id || '';
  const [slots, setSlots] = useState([]);
  const [dayFilter, setDayFilter] = useState(searchParams.get('day') || '');
  const [loadedQuery, setLoadedQuery] = useState('');
  const queryKey = `${termId}:${dayFilter}`;
  const loading = Boolean(termId) && loadedQuery !== queryKey;
  const [error, setError] = useState('');
  const [booking, setBooking] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [studentNote, setStudentNote] = useState('');

  // Load slots when term or day filter changes
  useEffect(() => {
    if (!termId) return undefined;
    let active = true;
    appointmentApi.getAvailableSlots({ termId, day: dayFilter || undefined, studentId: user._id })
      .then(res => {
        if (active) {
          setSlots(res.data);
          setError('');
        }
      })
      .catch(err => {
        if (active) setError(errorMessage(err, 'Failed to load available slots'));
      })
      .finally(() => {
        if (active) setLoadedQuery(queryKey);
      });
    return () => { active = false; };
  }, [termId, dayFilter, user._id, queryKey]);

  // Update URL when filters change
  useEffect(() => {
    const params = new URLSearchParams();
    if (termId) params.set('termId', termId);
    if (dayFilter) params.set('day', dayFilter);
    setSearchParams(params, { replace: true });
  }, [termId, dayFilter, setSearchParams]);

  const handleBook = (slot) => {
    setSelectedSlot(slot);
    setStudentNote('');
    setConfirmOpen(true);
  };

  const handleConfirmBooking = async () => {
    if (!selectedSlot) return;
    setBooking(selectedSlot._id);
    setConfirmOpen(false);
    try {
      await appointmentApi.bookAppointment({ slotId: selectedSlot._id, studentNote });
      // Reload slots
      const res = await appointmentApi.getAvailableSlots({ termId, day: dayFilter || undefined, studentId: user._id });
      setSlots(res.data);
    } catch (err) {
      setError(errorMessage(err, 'Failed to book appointment'));
    } finally {
      setBooking(null);
      setSelectedSlot(null);
    }
  };

  const termOptions = terms.map(t => (
    <option key={t._id} value={t._id}>{t.name} {t.isCurrent && '(Current)'}</option>
  ));

  const dayOptions = [
    { value: '', label: 'All Days' },
    ...Object.entries(DAY_LABELS).map(([value, label]) => ({ value, label })),
  ];

  return (
    <PageShell title="Available Slots" backTo="/student/appointments" backLabel="My Appointments" description="Book an office hour appointment with your advisor">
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
            <label htmlFor="day-filter" className="text-sm font-medium text-gray-700">Day:</label>
            <select
              id="day-filter"
              value={dayFilter}
              onChange={e => { setError(''); setDayFilter(e.target.value); }}
              className="rounded-sm border border-gray-300 px-3 py-2 text-sm focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600"
            >
              {dayOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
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

        {/* Slots Grid */}
        <section aria-label="Available office hour slots">
          {loading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map(i => (
                <div key={i} className="p-6 rounded-xl border border-gray-200 bg-white animate-pulse">
                  <div className="h-6 bg-gray-200 rounded w-3/4 mb-3" />
                  <div className="h-4 bg-gray-200 rounded w-1/2 mb-2" />
                  <div className="h-4 bg-gray-200 rounded w-1/3" />
                </div>
              ))}
            </div>
          ) : slots.length === 0 ? (
            <EmptyState
              title="No available slots"
              description={dayFilter
                ? `No office hour slots on ${DAY_LABELS[dayFilter]} for the selected term.`
                : 'No advisors have published office hour slots for this term yet.'}
              action={<Button variant="secondary" onClick={() => setDayFilter('')}>Clear day filter</Button>}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {slots.map(slot => (
                <SlotCard
                  key={slot._id}
                  slot={slot}
                  isBooked={slot.isBooked}
                  onBook={handleBook}
                  booking={booking}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {selectedSlot && (
        <BookConfirmDialog
          open={confirmOpen}
          onClose={() => { setConfirmOpen(false); setSelectedSlot(null); }}
          onConfirm={handleConfirmBooking}
          slot={selectedSlot}
          loading={booking === selectedSlot._id}
          note={studentNote}
          onNoteChange={setStudentNote}
        />
      )}
    </PageShell>
  );
}