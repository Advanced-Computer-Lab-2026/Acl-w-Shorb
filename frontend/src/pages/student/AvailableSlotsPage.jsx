// Advising Desk: an advising student books office hours, only with their own assigned advisor (the API shows
// and books nothing else). Laid out like the other record lists: title, filters, then the slots table.
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarPlus, Check } from 'lucide-react';
import { appointmentApi } from '../../api/appointmentApi';
import { studentApi } from '../../api/studentApi';
import useAcademicTerms from '../../hooks/useAcademicTerms';
import errorMessage from '../../utils/errorMessage';
import PageShell from '../../components/PageShell';
import Alert from '../../components/ui/Alert';
import Button from '../../components/ui/Button';
import Dialog from '../../components/ui/Dialog';
import EmptyState from '../../components/ui/EmptyState';
import FilterBar from '../../components/ui/FilterBar';
import { SelectField, TextAreaField } from '../../components/ui/FormFields';
import { textLinkClass } from '../../components/ui/oxford';
import '../../components/ui/RecordTable.css';
import '../../components/ui/DataCard.css';
import {
  DAY_LABELS, DAY_OPTIONS, formatAppointmentDateLong, slotTimeRange, sortSlots,
} from '../../constants/appointments';

const MY_APPOINTMENTS = '/student/appointments';

function BookDialog({ slot, advisorName, onClose, onBooked }) {
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await appointmentApi.bookAppointment({ slotId: slot._id, studentNote: note.trim() || undefined });
      onBooked(res.data, slot);
    } catch (err) {
      setError(errorMessage(err, 'The appointment could not be booked.'));
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      title="Book office hours"
      description={`${advisorName} · ${DAY_LABELS[slot.day]} ${slotTimeRange(slot)}${slot.location ? ` · ${slot.location}` : ''}`}
      size="md"
      busy={saving}
      onClose={onClose}
      onSubmit={submit}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving} loadingText="Booking…">Book appointment</Button>
        </>
      )}
    >
      <div className="space-y-4">
        <p className="text-[15px] text-ink">You get the next {DAY_LABELS[slot.day]} this slot meets. Your QR code for checking in will be in My appointments.</p>
        <TextAreaField
          appearance="portal"
          label="What would you like to discuss? (optional)"
          hint="Helps your advisor prepare. Up to 1000 characters."
          value={note}
          onChange={setNote}
          maxLength={1000}
          rows={3}
        />
        <Alert>{error}</Alert>
      </div>
    </Dialog>
  );
}

export default function AvailableSlotsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { terms, loading: termsLoading, error: termsError, retry: retryTerms } = useAcademicTerms();
  const currentTerm = terms.find((t) => t.isCurrent);
  const termId = searchParams.get('termId') || currentTerm?._id || '';
  const day = searchParams.get('day') || '';

  const [advisorState, setAdvisorState] = useState({ loading: true, advisor: null, error: '' });
  const [advisorAttempt, setAdvisorAttempt] = useState(0);
  const [slotsState, setSlotsState] = useState({ key: '', slots: [], error: '' });
  const [revision, setRevision] = useState(0);
  const [booking, setBooking] = useState(null);
  const [booked, setBooked] = useState(null);

  useEffect(() => {
    let cancelled = false;
    studentApi.getMyAdvisor()
      .then((data) => { if (!cancelled) setAdvisorState({ loading: false, advisor: data.advisor, error: '' }); })
      .catch((err) => { if (!cancelled) setAdvisorState({ loading: false, advisor: null, error: errorMessage(err, 'Could not load your advisor.') }); });
    return () => { cancelled = true; };
  }, [advisorAttempt]);

  const hasAdvisor = Boolean(advisorState.advisor);
  const queryKey = `${termId}:${day}:${revision}`;
  useEffect(() => {
    if (!termId || !hasAdvisor) return undefined;
    let cancelled = false;
    appointmentApi.getAvailableSlots({ termId, day: day || undefined })
      .then((res) => { if (!cancelled) setSlotsState({ key: queryKey, slots: sortSlots(res.data), error: '' }); })
      .catch((err) => { if (!cancelled) setSlotsState({ key: queryKey, slots: [], error: errorMessage(err, 'Office hours could not be loaded.') }); });
    return () => { cancelled = true; };
  }, [termId, day, hasAdvisor, queryKey]);

  const setFilter = useCallback((key, value) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const handleBooked = (appointment, slot) => {
    setBooking(null);
    setBooked({ appointment, slot });
    setRevision((n) => n + 1);
  };

  // Page-level states: the whole task is unavailable (UI.md).
  if (advisorState.loading) {
    return <PageShell title="Book an appointment" backTo={MY_APPOINTMENTS} backLabel="My appointments"><p role="status" className="text-muted">Loading…</p></PageShell>;
  }
  if (advisorState.error) {
    return (
      <PageShell title="Couldn't load your office hours" backTo={MY_APPOINTMENTS} backLabel="My appointments">
        <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
          {advisorState.error}
          <button type="button" className={textLinkClass} onClick={() => { setAdvisorState({ loading: true, advisor: null, error: '' }); setAdvisorAttempt((n) => n + 1); }}>Try again</button>
        </p>
      </PageShell>
    );
  }
  if (!advisorState.advisor) {
    return (
      <PageShell title="No advisor assigned yet" backTo={MY_APPOINTMENTS} backLabel="My appointments">
        <div className="max-w-prose space-y-4 text-ink">
          <p>You can book office hours only with your own advisor. The Coordinator has not assigned one to you yet; once they do, your advisor&apos;s office hours will appear here.</p>
          <Link to={MY_APPOINTMENTS} className={textLinkClass}>View my appointments</Link>
        </div>
      </PageShell>
    );
  }

  const { advisor } = advisorState;
  const loading = Boolean(termId) && slotsState.key !== queryKey;
  const { slots, error } = slotsState;
  const term = terms.find((t) => t._id === termId);

  let content;
  if (termsError) {
    content = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {termsError}
        <button type="button" className={textLinkClass} onClick={retryTerms}>Try again</button>
      </p>
    );
  } else if (termsLoading) {
    content = <p role="status" className="text-muted">Loading terms…</p>;
  } else if (!termId) {
    content = <p className="text-muted">Choose a term to see your advisor&apos;s office hours.</p>;
  } else if (error) {
    content = (
      <p role="alert" className="flex flex-wrap items-center gap-x-3 text-maroon">
        {error}
        <button type="button" className={textLinkClass} onClick={() => setRevision((n) => n + 1)}>Try again</button>
      </p>
    );
  } else if (loading && !slots.length) {
    content = <p role="status" className="text-muted">Loading office hours…</p>;
  } else if (!slots.length) {
    content = day ? (
      <p className="flex flex-wrap items-center gap-x-3 text-muted">
        {advisor.fullName} has no office hours on {DAY_LABELS[day]} this term.
        <button type="button" className={textLinkClass} onClick={() => setFilter('day', '')}>Show all days</button>
      </p>
    ) : (
      <EmptyState
        icon={CalendarPlus}
        title="No office hours published yet"
        description={`${advisor.fullName} has not published office hours for ${term?.name || 'this term'}. Check again later, or email them.`}
        action={<a href={`mailto:${advisor.email}`} className={textLinkClass}>Email {advisor.fullName}</a>}
      />
    );
  } else {
    content = (
      <div aria-busy={loading} className={`data-card record-table-surface transition-opacity ${loading ? 'opacity-60' : ''}`}>
        <div className="relative overflow-x-auto" role="region" aria-label="Office hours" tabIndex={0}>
          <table className="record-table min-w-[36rem]">
            <caption className="sr-only">{advisor.fullName}&apos;s office hours. Each slot repeats every week; booking takes its next date.</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Time</th>
                <th scope="col">Location</th>
                <th scope="col" className="data-center">Students per session</th>
                <th scope="col" className="data-end"><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => (
                <tr key={slot._id} className="[&>*]:!align-middle">
                  <th scope="row" className="!font-semibold">{DAY_LABELS[slot.day] || slot.day}</th>
                  <td className="whitespace-nowrap tabular-nums">{slotTimeRange(slot)}</td>
                  <td>{slot.location || <span className="text-muted">Not given</span>}</td>
                  <td className="data-center tabular-nums">{slot.capacity}</td>
                  <td className="data-end">
                    {slot.isBooked ? (
                      <Link to={MY_APPOINTMENTS} className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-emerald-800 hover:underline">
                        <Check aria-hidden="true" className="h-4 w-4" />Booked<span className="sr-only">: view in My appointments</span>
                      </Link>
                    ) : (
                      <span className="inline-flex justify-end">
                        <Button size="sm" onClick={() => { setBooked(null); setBooking(slot); }} aria-label={`Book ${DAY_LABELS[slot.day]} ${slotTimeRange(slot)}`}>Book</Button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <PageShell
      title="Book an appointment"
      backTo={MY_APPOINTMENTS}
      backLabel="My appointments"
      description={<>Office hours with your advisor, <span className="font-semibold text-ink">{advisor.fullName}</span> (<a href={`mailto:${advisor.email}`} className="text-indigo-600 underline underline-offset-4">{advisor.email}</a>).</>}
    >
      <div className="space-y-6">
        {booked && (
          <Alert variant="success" icon={Check}>
            <p>
              <span className="font-semibold">Booked for {formatAppointmentDateLong(booked.appointment?.appointmentDate)}, {slotTimeRange(booked.slot)}</span>
              {booked.slot.location ? ` in ${booked.slot.location}` : ''}.{' '}
              <Link to={MY_APPOINTMENTS} className="font-semibold text-indigo-600 underline underline-offset-4">Open My appointments</Link> for your check-in QR code.
            </p>
          </Alert>
        )}

        <FilterBar label="Filter office hours" onClear={day ? () => setFilter('day', '') : undefined}>
          <SelectField
            appearance="filter"
            label="Term"
            value={termId}
            onChange={(value) => setFilter('termId', value)}
            disabled={termsLoading || !terms.length}
            options={terms.map((t) => ({ value: t._id, label: t.isCurrent ? `${t.name} (current)` : t.name }))}
          />
          <SelectField appearance="filter" label="Day" value={day} onChange={(value) => setFilter('day', value)} options={DAY_OPTIONS} placeholder="All days" />
        </FilterBar>

        {content}
      </div>

      {booking && (
        <BookDialog slot={booking} advisorName={advisor.fullName} onClose={() => setBooking(null)} onBooked={handleBooked} />
      )}
    </PageShell>
  );
}
